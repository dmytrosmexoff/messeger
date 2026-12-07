const express = require('express');
const { wrap } = require('../async');
const { db } = require('../database');
const { requireLogin } = require('../middleware');
const files = require('../files');

const router = express.Router();
router.use(requireLogin);

// Картинки открываются в чате, остальное скачивается
const INLINE_IMAGES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp',
  'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/x-m4a'];

router.get('/:id', wrap(async (req, res) => {
  const me = req.session.userId;
  const rows = await db().query(`
    SELECT a.file_path, a.original_name, a.mime_type, m.sender_id, m.receiver_id
    FROM attachments a
    JOIN messages m ON m.id = a.message_id
    WHERE a.id = ?
  `, [Number(req.params.id)]);
  const row = rows[0];

  if (!row || (row.sender_id !== me && row.receiver_id !== me)) {
    return res.status(404).json({ error: 'Файл не найден' });
  }

  const absPath = files.absolutePath(row.file_path);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (INLINE_IMAGES.includes(row.mime_type)) {
    res.setHeader('Content-Type', row.mime_type);
    return res.sendFile(absPath);
  }
  res.download(absPath, row.original_name);
}));

module.exports = router;
