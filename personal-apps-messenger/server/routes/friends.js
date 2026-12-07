const express = require('express');
const { wrap } = require('../async');
const { db, stamp } = require('../database');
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

router.get('/', wrap(async (req, res) => {
  const me = req.session.userId;
  const friends = await db().query(`
    SELECT u.id, u.user_id, u.first_name, u.last_name
    FROM friendships f
    JOIN users u ON u.id = CASE WHEN f.user_a = ? THEN f.user_b ELSE f.user_a END
    WHERE ? IN (f.user_a, f.user_b)
    ORDER BY u.first_name
  `, [me, me]);

  const result = [];
  for (const friend of friends) {
    const last = await db().query(`
      SELECT text, created_at FROM messages
      WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)
      ORDER BY id DESC LIMIT 1
    `, [me, friend.id, friend.id, me]);
    const unread = await db().query(`
      SELECT COUNT(*) AS n FROM messages
      WHERE sender_id = ? AND receiver_id = ? AND read_at IS NULL
    `, [friend.id, me]);

    result.push({
      ...publicFriend(friend),
      lastText: last[0] ? last[0].text : '',
      lastAt: last[0] ? last[0].created_at : null,
      unread: Number(unread[0].n)
    });
  }
  res.json(result);
}));

router.post('/', wrap(async (req, res) => {
  const me = req.session.userId;
  const target = await findByUserId(String(req.body.userId || '').trim());

  if (!target || target.status !== 'approved') {
    return res.status(404).json({ error: 'Пользователь с таким ID не найден' });
  }
  if (target.id === me) {
    return res.status(400).json({ error: 'Нельзя добавить самого себя' });
  }

  const a = Math.min(me, target.id);
  const b = Math.max(me, target.id);
  const exists = await db().query('SELECT 1 FROM friendships WHERE user_a = ? AND user_b = ?', [a, b]);
  if (exists.length === 0) {
    await db().run('INSERT INTO friendships (user_a, user_b, created_at) VALUES (?, ?, ?)', [a, b, stamp()]);
  }
  res.status(201).json(publicFriend(target));
}));

module.exports = router;
