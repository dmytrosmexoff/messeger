const express = require('express');
const db = require('../db');
const { requireAdmin } = require('../middleware');

const router = express.Router();
router.use(requireAdmin);

const ACTIONS = { approve: 'approved', reject: 'rejected' };

router.get('/requests', (req, res) => {
  const rows = db.prepare(`
    SELECT id, login, display_name, created_at
    FROM users WHERE status = 'pending'
    ORDER BY created_at
  `).all();
  res.json(rows);
});

router.post('/requests/:id/:action', (req, res) => {
  const status = ACTIONS[req.params.action];
  if (!status) return res.status(400).json({ error: 'Неизвестное действие' });

  db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, req.params.id);
  res.json({ ok: true });
});

module.exports = router;
