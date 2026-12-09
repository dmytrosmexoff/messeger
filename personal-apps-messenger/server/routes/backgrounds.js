const express = require('express');
const path = require('path');
const { wrap } = require('../async');
const { db } = require('../database');
const { requireLogin } = require('../middleware');
const media = require('../media');

const router = express.Router();
router.use(requireLogin);

// Устройство и тема приходят из браузера; некорректные значения отбрасываются
function parseScope(query) {
  const device = query.device === 'mobile' ? 'mobile' : 'desktop';
  const theme = query.theme === 'light' ? 'light' : 'dark';
  return { device, theme };
}

router.get('/', wrap(async (req, res) => {
  const { device, theme } = parseScope(req.query);
  const rows = await db().query(`
    SELECT id, title, is_default FROM backgrounds
    WHERE (device = ? OR device = 'both') AND (theme = ? OR theme = 'both')
    ORDER BY id
  `, [device, theme]);
  res.json(rows.map((row) => ({ id: row.id, title: row.title, isDefault: !!row.is_default })));
}));

// Фон, который увидит пользователь на этом устройстве в этой теме
router.get('/current', wrap(async (req, res) => {
  const { device, theme } = parseScope(req.query);
  const column = media.slotColumn(device, theme);
  const own = req.user[column];

  if (own) {
    const rows = await db().query('SELECT id FROM backgrounds WHERE id = ?', [own]);
    if (rows[0]) return res.json({ backgroundId: rows[0].id, own: true });
  }

  const rows = await db().query(`
    SELECT id FROM backgrounds
    WHERE (device = ? OR device = 'both') AND (theme = ? OR theme = 'both')
    ORDER BY is_default DESC, id LIMIT 1
  `, [device, theme]);
  res.json({ backgroundId: rows[0] ? rows[0].id : null, own: false });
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
