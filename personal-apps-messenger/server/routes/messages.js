const express = require('express');
const { wrap } = require('../async');
const { db, stamp } = require('../database');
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

async function areFriends(a, b) {
  const rows = await db().query('SELECT 1 FROM friendships WHERE user_a = ? AND user_b = ?',
    [Math.min(a, b), Math.max(a, b)]);
  return rows.length > 0;
}

router.get('/:userId', wrap(async (req, res) => {
  const me = req.session.userId;
  const friend = await findByUserId(req.params.userId);
  if (!friend || !(await areFriends(me, friend.id))) {
    return res.status(403).json({ error: 'Этот пользователь нет в друзьях' });
  }

  const rows = await db().query(`
    ${MESSAGE_SELECT}
    WHERE (m.sender_id = ? AND m.receiver_id = ?) OR (m.sender_id = ? AND m.receiver_id = ?)
    ORDER BY m.id DESC LIMIT 200
  `, [me, friend.id, friend.id, me]);
  res.json(rows.reverse());
}));

router.post('/read/:userId', wrap(async (req, res) => {
  const me = req.session.userId;
  const friend = await findByUserId(req.params.userId);
  if (!friend || !(await areFriends(me, friend.id))) {
    return res.status(403).json({ error: 'Этот пользователь нет в друзьях' });
  }

  await db().run(
    'UPDATE messages SET read_at = ? WHERE sender_id = ? AND receiver_id = ? AND read_at IS NULL',
    [stamp(), friend.id, me]
  );
  res.json({ ok: true });
}));

router.post('/', wrap(async (req, res) => {
  const me = req.session.userId;
  const text = String(req.body.text || '').trim();
  const friend = await findByUserId(String(req.body.to || ''));

  if (!friend || !(await areFriends(me, friend.id))) {
    return res.status(403).json({ error: 'Этот пользователь нет в друзьях' });
  }
  if (!text || text.length > 2000) {
    return res.status(400).json({ error: 'Сообщение должно быть от 1 до 2000 символов' });
  }

  const createdAt = stamp();
  const id = await db().insert(
    'INSERT INTO messages (sender_id, receiver_id, text, created_at) VALUES (?, ?, ?, ?)',
    [me, friend.id, text, createdAt]
  );
  const message = { id, text, created_at: createdAt, from_id: req.user.user_id, to_id: friend.user_id };

  const io = req.app.get('io');
  if (io) {
    io.to(`user:${me}`).to(`user:${friend.id}`).emit('message:new', message);
  }
  res.status(201).json(message);
}));

module.exports = router;
