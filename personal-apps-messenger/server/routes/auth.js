const express = require('express');
const bcrypt = require('bcryptjs');
const { createUser, findByUserId } = require('../users');
const { currentUser } = require('../middleware');

const router = express.Router();

function publicUser(user) {
  return {
    userId: user.user_id,
    firstName: user.first_name,
    lastName: user.last_name || '',
    isAdmin: !!user.is_admin
  };
}

router.post('/register', (req, res) => {
  const firstName = String(req.body.firstName || '').trim();
  const lastName = String(req.body.lastName || '').trim();
  const password = String(req.body.password || '');

  if (!firstName || firstName.length > 64) {
    return res.status(400).json({ error: 'Укажите имя (до 64 символов)' });
  }
  if (lastName.length > 64) {
    return res.status(400).json({ error: 'Фамилия слишком длинная' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Пароль должен быть не короче 6 символов' });
  }

  const userId = createUser({ firstName, lastName, password });
  res.status(201).json({
    userId,
    message: 'Заявка отправлена. Сохраните ID и дождитесь подтверждения администратора.'
  });
});

router.post('/login', (req, res) => {
  const userId = String(req.body.userId || '').trim();
  const password = String(req.body.password || '');
  const user = /^\d{7}$/.test(userId) ? findByUserId(userId) : null;

  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Неверный ID или пароль' });
  }
  if (user.status === 'pending') {
    return res.status(403).json({ error: 'Аккаунт ещё не подтверждён администратором' });
  }
  if (user.status === 'rejected') {
    return res.status(403).json({ error: 'Заявка отклонена' });
  }

  req.session.userId = user.id;
  res.json(publicUser(user));
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

router.get('/me', (req, res) => {
  const user = currentUser(req);
  if (!user || user.status !== 'approved') {
    return res.status(401).json({ error: 'Не авторизован' });
  }
  res.json(publicUser(user));
});

module.exports = router;
