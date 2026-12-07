const express = require('express');
const { wrap } = require('../async');
const { db, conversationKey } = require('../database');
const { requireLogin } = require('../middleware');
const { findByUserId } = require('../users');
const friendships = require('../friendships');

const router = express.Router();
router.use(requireLogin);

function publicFriend(user) {
  return {
    userId: user.user_id,
    name: [user.first_name, user.last_name].filter(Boolean).join(' ')
  };
}

// Список друзей: скрытые для меня не показываются
router.get('/', wrap(async (req, res) => {
  const me = req.session.userId;
  const friends = await db().query(`
    SELECT u.id, u.user_id, u.first_name, u.last_name
    FROM friendships f
    JOIN users u ON u.id = CASE WHEN f.user_a = ? THEN f.user_b ELSE f.user_a END
    WHERE (f.user_a = ? AND f.hidden_for_a = 0) OR (f.user_b = ? AND f.hidden_for_b = 0)
    ORDER BY u.first_name
  `, [me, me, me]);

  const result = [];
  for (const friend of friends) {
    const key = conversationKey(me, friend.id);
    const last = await db().query(`
      SELECT m.text, m.created_at FROM messages m
      WHERE m.conversation_key = ? AND m.recalled_at IS NULL
        AND ((m.sender_id = ? AND m.hidden_by_sender = 0) OR (m.receiver_id = ? AND m.hidden_by_receiver = 0))
      ORDER BY m.id DESC LIMIT 1
    `, [key, me, me]);
    const unread = await db().query(`
      SELECT COUNT(*) AS n FROM messages m
      WHERE m.conversation_key = ? AND m.receiver_id = ? AND m.read_at IS NULL
        AND m.recalled_at IS NULL AND m.hidden_by_receiver = 0
    `, [key, me]);

    result.push({
      ...publicFriend(friend),
      lastText: last[0] ? last[0].text : '',
      lastAt: last[0] ? last[0].created_at : null,
      unread: Number(unread[0].n)
    });
  }
  res.json(result);
}));

// Добавление по ID. Если дружба была скрыта, она возвращается в список
router.post('/', wrap(async (req, res) => {
  const me = req.session.userId;
  const target = await findByUserId(String(req.body.userId || '').trim());

  if (!target || target.status !== 'approved') {
    return res.status(404).json({ error: 'Пользователь с таким ID не найден' });
  }
  if (target.id === me) {
    return res.status(400).json({ error: 'Нельзя добавить самого себя' });
  }

  await friendships.ensureFriendship(me, target.id);
  await friendships.setHiddenForMe(me, target.id, false);
  res.status(201).json(publicFriend(target));
}));

module.exports = router;
