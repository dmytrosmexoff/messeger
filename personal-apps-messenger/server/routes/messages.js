const express = require('express');
const db = require('../db');
const { requireLogin } = require('../middleware');
const { findByUserId } = require('../users');

const router = express.Router();
router.use(requireLogin);

const MESSAGE_SELECT = `
  SELECT m.id, m.text, m.created_at, s.user_id AS from_id, r.user_id AS to_id
  FROM messages m
  JOIN users s ON s.id = m.sender_id
  JOIN users r ON r.id = m.receiver_id
`;

function areFriends(a, b) {
  return !!db.prepare('SELECT 1 FROM friendships WHERE user_a = ? AND user_b = ?')
    .get(Math.min(a, b), Math.max(a, b));
}

// История переписки с другом
router.get('/:userId', (req, res) => {
  const me = req.session.userId;
  const friend = findByUserId(req.params.userId);
  if (!friend || !areFriends(me, friend.id)) {
    return res.status(403).json({ error: 'Этот пользователь нет в друзьях' });
  }

  const rows = db.prepare(`
    ${MESSAGE_SELECT}
    WHERE (m.sender_id = ? AND m.receiver_id = ?) OR (m.sender_id = ? AND m.receiver_id = ?)
    ORDER BY m.id DESC LIMIT 200
  `).all(me, friend.id, friend.id, me).reverse();

  res.json(rows);
});

// Отметить сообщения друга прочитанными
router.post('/read/:userId', (req, res) => {
  const me = req.session.userId;
  const friend = findByUserId(req.params.userId);
  if (!friend || !areFriends(me, friend.id)) {
    return res.status(403).json({ error: 'Этот пользователь нет в друзьях' });
  }

  db.prepare(`
    UPDATE messages SET read_at = datetime('now')
    WHERE sender_id = ? AND receiver_id = ? AND read_at IS NULL
  `).run(friend.id, me);
  res.json({ ok: true });
});

// Отправка сообщения
router.post('/', (req, res) => {
  const me = req.session.userId;
  const text = String(req.body.text || '').trim();
  const friend = findByUserId(String(req.body.to || ''));

  if (!friend || !areFriends(me, friend.id)) {
    return res.status(403).json({ error: 'Этот пользователь нет в друзьях' });
  }
  if (!text || text.length > 2000) {
    return res.status(400).json({ error: 'Сообщение должно быть от 1 до 2000 символов' });
  }

  const info = db.prepare('INSERT INTO messages (sender_id, receiver_id, text) VALUES (?, ?, ?)')
    .run(me, friend.id, text);
  const message = db.prepare(`${MESSAGE_SELECT} WHERE m.id = ?`).get(info.lastInsertRowid);

  // Сообщение сразу уходит отправителю и получателю в реальном времени
  const io = req.app.get('io');
  if (io) {
    io.to(`user:${me}`).to(`user:${friend.id}`).emit('message:new', message);
  }
  res.status(201).json(message);
});

module.exports = router;
