const express = require('express');
const path = require('path');
const { wrap } = require('../async');
const { db } = require('../database');
const { requireLogin } = require('../middleware');
const media = require('../media');

const router = express.Router();
router.use(requireLogin);

router.get('/', wrap(async (req, res) => {
  const rows = await db().query('SELECT id, title, is_default FROM backgrounds ORDER BY id');
  res.json(rows.map((row) => ({ id: row.id, title: row.title, isDefault: !!row.is_default })));
}));

router.get('/:id/file', wrap(async (req, res) => {
  const rows = await db().query('SELECT file_path, mime_type FROM backgrounds WHERE id = ?', [Number(req.params.id)]);
  const row = rows[0];
  if (!row) return res.status(404).json({ error: 'Фон не найден' });

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', row.mime_type);
  res.sendFile(path.join(media.DATA_DIR, row.file_path));
}));

module.exports = router;
