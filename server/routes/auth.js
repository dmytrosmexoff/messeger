const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { currentUser } = require('../middleware');

const router = express.Router();

router.post('/register', (req, res) => {
  const login = String(req.body.login || '').trim().toLowerCase();
  const displayName = String(req.body.displayName || '').trim();
  const password = String(req.body.password || '');

  if (!/^[a-z0-9_]{3,32}$/.test(login)) {
    return res.status(400).json({ error: 'Логин: 3–32 символа, латиница, цифры и _' });
  }
  if (displayName.length < 1 || displayName.length > 64) {
    return res.status(400).json({ error: 'Укажите имя (до 64 символов)' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Пароль должен быть не короче 6 символов' });
  }
  if (db.prepare('SELECT id FROM users WHERE login = ?').get(login)) {
    return res.status(409).json({ error: 'Этот логин уже занят' });
  }

  db.prepare(`
    INSERT INTO users (login, display_name, password_hash)
    VALUES (?, ?, ?)
  `).run(login, displayName, bcrypt.hashSync(password, 10));

  res.status(201).json({ message: 'Заявка отправлена. Дождитесь подтверждения администратора.' });
});

router.post('/login', (req, res) => {
  const login = String(req.body.login || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const user = db.prepare('SELECT * FROM users WHERE login = ?').get(login);

  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Неверный логин или пароль' });
  }
  if (user.status === 'pending') {
    return res.status(403).json({ error: 'Аккаунт ещё не подтверждён администратором' });
  }
  if (user.status === 'rejected') {
    return res.status(403).json({ error: 'Заявка отклонена' });
  }

  req.session.userId = user.id;
  res.json({ login: user.login, displayName: user.display_name, isAdmin: !!user.is_admin });
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

router.get('/me', (req, res) => {
  const user = currentUser(req);
  if (!user || user.status !== 'approved') {
    return res.status(401).json({ error: 'Не авторизован' });
  }
  res.json({ login: user.login, displayName: user.display_name, isAdmin: !!user.is_admin });
});

module.exports = router;
