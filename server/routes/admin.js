const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const express = require('express');
const { wrap } = require('../async');
const { db } = require('../database');
const { requireAdmin } = require('../middleware');
const { normalizeId } = require('../users');

const router = express.Router();
router.use(requireAdmin);

const ACTIONS = { approve: 'approved', reject: 'rejected' };

router.get('/users', wrap(async (req, res) => {
  const rows = await db().query(`
    SELECT user_id, first_name, last_name, email, status, is_admin, created_at
    FROM users
    ORDER BY created_at DESC
  `);
  res.json(rows);
}));

router.post('/users/:userId/:action', wrap(async (req, res) => {
  const status = ACTIONS[req.params.action];
  const userId = normalizeId(req.params.userId);
  if (!status) return res.status(400).json({ error: 'Неизвестное действие' });
  if (userId === null) return res.status(400).json({ error: 'Неверный ID' });

  await db().run('UPDATE users SET status = ? WHERE user_id = ? AND is_admin = 0', [status, userId]);
  res.json({ ok: true });
}));

// Восстановление доступа: администратор выдаёт временный пароль
router.post('/users/:userId/reset-password', wrap(async (req, res) => {
  const userId = normalizeId(req.params.userId);
  if (userId === null) return res.status(400).json({ error: 'Неверный ID' });

  const password = crypto.randomBytes(8).toString('base64url').slice(0, 10);
  await db().run('UPDATE users SET password_hash = ? WHERE user_id = ? AND is_admin = 0',
    [bcrypt.hashSync(password, 10), userId]);
  res.json({ password });
}));

module.exports = router;
