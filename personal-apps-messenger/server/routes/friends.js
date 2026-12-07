const express = require('express');
const db = require('../db');
const { requireLogin } = require('../middleware');
const { findByUserId } = require('../users');

const router = express.Router();
router.use(requireLogin);

function publicFriend(user) {
  return {
    userId: user.user_id,
    name: [user.first_name, user.last_name].filter(Boolean).join(' ')
  };
}

// Список друзей с последним сообщением и числом непрочитанных
router.get('/', (req, res) => {
  const me = req.session.userId;
  const friends = db.prepare(`
    SELECT u.id, u.user_id, u.first_name, u.last_name
    FROM friendships f
    JOIN users u ON u.id = CASE WHEN f.user_a = ? THEN f.user_b ELSE f.user_a END
    WHERE ? IN (f.user_a, f.user_b)
    ORDER BY u.first_name
  `).all(me, me);

  const lastStmt = db.prepare(`
    SELECT text, created_at FROM messages
    WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)
    ORDER BY id DESC LIMIT 1
  `);
  const unreadStmt = db.prepare(`
    SELECT COUNT(*) AS n FROM messages
    WHERE sender_id = ? AND receiver_id = ? AND read_at IS NULL
  `);

  res.json(friends.map((friend) => {
    const last = lastStmt.get(me, friend.id, friend.id, me);
    return {
      ...publicFriend(friend),
      lastText: last ? last.text : '',
      lastAt: last ? last.created_at : null,
      unread: unreadStmt.get(friend.id, me).n
    };
  }));
});

// Добавление в друзья по ID
router.post('/', (req, res) => {
  const me = req.session.userId;
  const target = findByUserId(String(req.body.userId || '').trim());

  if (!target || target.status !== 'approved') {
    return res.status(404).json({ error: 'Пользователь с таким ID не найден' });
  }
  if (target.id === me) {
    return res.status(400).json({ error: 'Нельзя добавить самого себя' });
  }

  db.prepare('INSERT OR IGNORE INTO friendships (user_a, user_b) VALUES (?, ?)')
    .run(Math.min(me, target.id), Math.max(me, target.id));
  res.status(201).json(publicFriend(target));
});

module.exports = router;
