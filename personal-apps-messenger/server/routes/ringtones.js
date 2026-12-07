const express = require('express');
const path = require('path');
const { wrap } = require('../async');
const { db } = require('../database');
const { requireLogin } = require('../middleware');
const media = require('../media');

const router = express.Router();
router.use(requireLogin);

// Адрес активной мелодии для входящего звонка (null, если админ не загрузил мелодию)
router.get('/active', wrap(async (req, res) => {
  const rows = await db().query('SELECT id FROM ringtones WHERE is_active = 1 LIMIT 1');
  res.json({ url: rows[0] ? `/api/ringtones/${rows[0].id}/file` : null });
}));

router.get('/:id/file', wrap(async (req, res) => {
  const rows = await db().query('SELECT file_path, mime_type FROM ringtones WHERE id = ?', [Number(req.params.id)]);
  const row = rows[0];
  if (!row) return res.status(404).json({ error: 'Мелодия не найдена' });

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', row.mime_type);
  res.sendFile(path.join(media.DATA_DIR, row.file_path));
}));

module.exports = router;
