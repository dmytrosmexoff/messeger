const express = require('express');
const db = require('../db');
const { requireAdmin } = require('../middleware');

const router = express.Router();
router.use(requireAdmin);

const ACTIONS = { approve: 'approved', reject: 'rejected' };

// Все пользователи и заявки
router.get('/users', (req, res) => {
  const rows = db.prepare(`
    SELECT user_id, first_name, last_name, status, is_admin, created_at
    FROM users
    ORDER BY created_at DESC
  `).all();
  res.json(rows);
});

router.post('/users/:userId/:action', (req, res) => {
  const status = ACTIONS[req.params.action];
  if (!status) return res.status(400).json({ error: 'Неизвестное действие' });

  db.prepare('UPDATE users SET status = ? WHERE user_id = ? AND is_admin = 0')
    .run(status, req.params.userId);
  res.json({ ok: true });
});

module.exports = router;
