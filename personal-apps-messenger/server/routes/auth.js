const express = require('express');
const bcrypt = require('bcryptjs');
const { wrap } = require('../async');
const { db } = require('../database');
const { createUser, findByUserId, findByEmail, isValidEmail } = require('../users');
const { currentUser, requireLogin } = require('../middleware');

const router = express.Router();

function publicUser(user) {
  return {
    userId: user.user_id,
    firstName: user.first_name,
    lastName: user.last_name || '',
    email: user.email,
    isAdmin: !!user.is_admin
  };
}

router.post('/register', wrap(async (req, res) => {
  const firstName = String(req.body.firstName || '').trim();
  const lastName = String(req.body.lastName || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  if (!firstName || firstName.length > 64) {
    return res.status(400).json({ error: 'Укажите имя (до 64 символов)' });
  }
  if (lastName.length > 64) {
    return res.status(400).json({ error: 'Фамилия слишком длинная' });
  }
  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'Укажите корректную почту' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Пароль должен быть не короче 6 символов' });
  }

  try {
    const userId = await createUser({ firstName, lastName, email, password });
    res.status(201).json({
      userId,
      message: 'Заявка отправлена. Сохраните ID и дождитесь подтверждения администратора.'
    });
  } catch (err) {
    res.status(409).json({ error: err.message });
  }
}));

// Вход по ID или по почте
router.post('/login', wrap(async (req, res) => {
  const login = String(req.body.login || req.body.userId || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  const user = login.includes('@') ? await findByEmail(login) : await findByUserId(login);

  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Неверный ID, почта или пароль' });
  }
  if (user.status === 'pending') {
    return res.status(403).json({ error: 'Аккаунт ещё не подтверждён администратором' });
  }
  if (user.status === 'rejected') {
    return res.status(403).json({ error: 'Заявка отклонена' });
  }

  req.session.userId = user.id;
  res.json(publicUser(user));
}));

router.post('/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

router.get('/me', wrap(async (req, res) => {
  const user = await currentUser(req);
  if (!user || user.status !== 'approved') {
    return res.status(401).json({ error: 'Не авторизован' });
  }
  res.json(publicUser(user));
}));

// Смена почты и пароля: нужен текущий пароль
router.patch('/profile', requireLogin, wrap(async (req, res) => {
  const user = req.user;
  const currentPassword = String(req.body.currentPassword || '');
  if (!bcrypt.compareSync(currentPassword, user.password_hash)) {
    return res.status(403).json({ error: 'Неверный текущий пароль' });
  }

  const email = String(req.body.email || '').trim().toLowerCase();
  if (email && email !== user.email) {
    if (!isValidEmail(email)) return res.status(400).json({ error: 'Укажите корректную почту' });
    if (await findByEmail(email)) return res.status(409).json({ error: 'Эта почта уже занята' });
    await db().run('UPDATE users SET email = ? WHERE id = ?', [email, user.id]);
  }

  const newPassword = String(req.body.newPassword || '');
  if (newPassword) {
    if (newPassword.length < 6) return res.status(400).json({ error: 'Новый пароль должен быть не короче 6 символов' });
    await db().run('UPDATE users SET password_hash = ? WHERE id = ?', [bcrypt.hashSync(newPassword, 10), user.id]);
  }

  res.json(publicUser(await currentUser(req)));
}));

module.exports = router;
