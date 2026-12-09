const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const express = require('express');
const multer = require('multer');
const path = require('path');
const { wrap } = require('../async');
const { db, stamp } = require('../database');
const { requireAdmin } = require('../middleware');
const { normalizeId, isValidEmail, findByEmail } = require('../users');
const { publicSettings, setSetting, BOOLEAN_KEYS } = require('../settings');
const media = require('../media');

const router = express.Router();
router.use(requireAdmin);

const ACTIONS = { approve: 'approved', reject: 'rejected' };

const uploadBackground = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      media.ensureDirs();
      cb(null, media.BACKGROUND_DIR);
    },
    filename: (req, file, cb) => {
      cb(null, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${media.extFor(file.mimetype)}`);
    }
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!media.extFor(file.mimetype)) {
      return cb(new Error('Формат не поддерживается. Используйте PNG, JPG, WEBP или GIF. Фото с iPhone (HEIC) сохраните как JPG'));
    }
    cb(null, true);
  }
});

function handleBackgroundUpload(req, res, next) {
  uploadBackground.single('file')(req, res, (err) => {
    if (err) {
      const message = err.code === 'LIMIT_FILE_SIZE' ? 'Фон больше 8 МБ' : err.message;
      return res.status(400).json({ error: message });
    }
    next();
  });
}

// ----- Пользователи -----
router.get('/users', wrap(async (req, res) => {
  const rows = await db().query(`
    SELECT user_id, first_name, last_name, email, status, is_admin, created_at,
           font_size, bg_dark_desktop, bg_light_desktop, bg_dark_mobile, bg_light_mobile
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

router.post('/users/:userId/reset-password', wrap(async (req, res) => {
  const userId = normalizeId(req.params.userId);
  if (userId === null) return res.status(400).json({ error: 'Неверный ID' });

  const password = crypto.randomBytes(8).toString('base64url').slice(0, 10);
  await db().run('UPDATE users SET password_hash = ? WHERE user_id = ? AND is_admin = 0',
    [bcrypt.hashSync(password, 10), userId]);
  res.json({ password });
}));

// ----- Изменение настроек пользователя админом -----
const SLOT_COLUMNS = {
  dark_desktop: 'bg_dark_desktop',
  light_desktop: 'bg_light_desktop',
  dark_mobile: 'bg_dark_mobile',
  light_mobile: 'bg_light_mobile'
};
const FONT_SIZES = ['small', 'medium', 'large', 'huge'];
const USER_STATUSES = ['approved', 'pending', 'rejected'];

router.patch('/users/:userId', wrap(async (req, res) => {
  const userId = normalizeId(req.params.userId);
  if (userId === null) return res.status(400).json({ error: 'Неверный ID' });

  const rows = await db().query('SELECT * FROM users WHERE user_id = ?', [userId]);
  const user = rows[0];
  if (!user) return res.status(404).json({ error: 'Пользователь не найден' });
  if (user.is_admin) return res.status(400).json({ error: 'Настройки администратора меняются в его профиле' });

  const body = req.body || {};
  const updates = {};

  if (typeof body.firstName === 'string') {
    const name = body.firstName.trim();
    if (!name || name.length > 64) return res.status(400).json({ error: 'Имя: от 1 до 64 символов' });
    updates.first_name = name;
  }
  if (typeof body.lastName === 'string') {
    const name = body.lastName.trim();
    if (name.length > 64) return res.status(400).json({ error: 'Фамилия слишком длинная' });
    updates.last_name = name || null;
  }
  if (typeof body.email === 'string') {
    const email = body.email.trim().toLowerCase();
    if (!isValidEmail(email)) return res.status(400).json({ error: 'Укажите корректную почту' });
    const other = await findByEmail(email);
    if (other && other.user_id !== userId) return res.status(409).json({ error: 'Эта почта уже занята' });
    updates.email = email;
  }
  if (typeof body.status === 'string') {
    if (!USER_STATUSES.includes(body.status)) return res.status(400).json({ error: 'Неизвестный статус' });
    updates.status = body.status;
  }
  if (typeof body.fontSize === 'string') {
    if (!FONT_SIZES.includes(body.fontSize)) return res.status(400).json({ error: 'Неизвестный размер текста' });
    updates.font_size = body.fontSize;
  }
  if (body.backgrounds && typeof body.backgrounds === 'object') {
    for (const [slot, column] of Object.entries(SLOT_COLUMNS)) {
      if (!(slot in body.backgrounds)) continue;
      const value = body.backgrounds[slot];
      if (value === null || value === '' || value === undefined) {
        updates[column] = null;
      } else {
        const id = Number(value);
        const found = await db().query('SELECT id FROM backgrounds WHERE id = ?', [id]);
        if (!found[0]) return res.status(400).json({ error: 'Фон не найден' });
        updates[column] = id;
      }
    }
  }

  const columns = Object.keys(updates);
  if (columns.length > 0) {
    const setSql = columns.map((column) => `${column} = ?`).join(', ');
    await db().run(`UPDATE users SET ${setSql} WHERE id = ?`, [...columns.map((c) => updates[c]), user.id]);
  }
  res.json({ ok: true });
}));

// ----- Настройки мессенджера -----
router.get('/settings', wrap(async (req, res) => {
  res.json(await publicSettings());
}));

router.put('/settings', wrap(async (req, res) => {
  const body = req.body || {};
  if (typeof body.appName === 'string') {
    const name = body.appName.trim().slice(0, 40);
    if (name) await setSetting('appName', name);
  }
  for (const key of BOOLEAN_KEYS) {
    if (key in body) await setSetting(key, body[key] ? '1' : '0');
  }
  res.json(await publicSettings());
}));

// ----- Фоны чатов -----
router.get('/backgrounds', wrap(async (req, res) => {
  const rows = await db().query('SELECT id, title, is_default, device, theme FROM backgrounds ORDER BY id');
  res.json(rows.map((row) => ({
    id: row.id, title: row.title, isDefault: !!row.is_default, device: row.device, theme: row.theme
  })));
}));

router.post('/backgrounds', handleBackgroundUpload, wrap(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Выберите файл' });

  const title = String(req.body.title || '').trim().slice(0, 120) || 'Фон';
  const device = ['mobile', 'desktop'].includes(req.body.device) ? req.body.device : 'both';
  const theme = ['dark', 'light'].includes(req.body.theme) ? req.body.theme : 'both';
  const relPath = path.relative(media.DATA_DIR, req.file.path);
  const count = await db().query('SELECT COUNT(*) AS n FROM backgrounds');
  const isDefault = Number(count[0].n) === 0 ? 1 : 0;

  const id = await db().insert(
    'INSERT INTO backgrounds (title, file_path, mime_type, is_default, created_at, device, theme) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [title, relPath, req.file.mimetype, isDefault, stamp(), device, theme]
  );
  res.status(201).json({ id, title, isDefault: !!isDefault, device, theme });
}));

router.put('/backgrounds/:id/default', wrap(async (req, res) => {
  const id = Number(req.params.id);
  await db().run('UPDATE backgrounds SET is_default = 0');
  await db().run('UPDATE backgrounds SET is_default = 1 WHERE id = ?', [id]);
  res.json({ ok: true });
}));

router.delete('/backgrounds/:id', wrap(async (req, res) => {
  const id = Number(req.params.id);
  const rows = await db().query('SELECT file_path FROM backgrounds WHERE id = ?', [id]);
  if (!rows[0]) return res.status(404).json({ error: 'Фон не найден' });

  media.removeRelative(rows[0].file_path);
  for (const column of ['bg_dark_desktop', 'bg_light_desktop', 'bg_dark_mobile', 'bg_light_mobile']) {
    await db().run(`UPDATE users SET ${column} = NULL WHERE ${column} = ?`, [id]);
  }
  await db().run('DELETE FROM backgrounds WHERE id = ?', [id]);
  res.json({ ok: true });
}));

// ----- Мелодии входящего звонка (до 50 МБ) -----
const uploadRingtone = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      media.ensureDirs();
      cb(null, media.RINGTONE_DIR);
    },
    filename: (req, file, cb) => {
      cb(null, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${media.audioExtFor(file.mimetype)}`);
    }
  }),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!media.audioExtFor(file.mimetype)) {
      return cb(new Error('Формат не поддерживается. Используйте MP3, WAV, OGG или M4A'));
    }
    cb(null, true);
  }
});

function handleRingtoneUpload(req, res, next) {
  uploadRingtone.single('file')(req, res, (err) => {
    if (err) {
      const message = err.code === 'LIMIT_FILE_SIZE' ? 'Мелодия больше 50 МБ' : err.message;
      return res.status(400).json({ error: message });
    }
    next();
  });
}

router.get('/ringtones', wrap(async (req, res) => {
  const rows = await db().query('SELECT id, title, is_active, file_size FROM ringtones ORDER BY id');
  res.json(rows.map((row) => ({ id: row.id, title: row.title, isActive: !!row.is_active, size: row.file_size })));
}));

router.post('/ringtones', handleRingtoneUpload, wrap(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Выберите файл' });

  const title = String(req.body.title || '').trim().slice(0, 120) || req.file.originalname.slice(0, 120);
  const relPath = path.relative(media.DATA_DIR, req.file.path);
  const count = await db().query('SELECT COUNT(*) AS n FROM ringtones');
  const isActive = Number(count[0].n) === 0 ? 1 : 0;

  const id = await db().insert(
    'INSERT INTO ringtones (title, file_path, mime_type, file_size, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [title, relPath, req.file.mimetype, req.file.size, isActive, stamp()]
  );
  res.status(201).json({ id, title, isActive: !!isActive, size: req.file.size });
}));

router.put('/ringtones/:id/active', wrap(async (req, res) => {
  const id = Number(req.params.id);
  const rows = await db().query('SELECT id FROM ringtones WHERE id = ?', [id]);
  if (!rows[0]) return res.status(404).json({ error: 'Мелодия не найдена' });

  await db().run('UPDATE ringtones SET is_active = 0');
  await db().run('UPDATE ringtones SET is_active = 1 WHERE id = ?', [id]);
  res.json({ ok: true });
}));

router.delete('/ringtones/:id', wrap(async (req, res) => {
  const id = Number(req.params.id);
  const rows = await db().query('SELECT file_path FROM ringtones WHERE id = ?', [id]);
  if (!rows[0]) return res.status(404).json({ error: 'Мелодия не найдена' });

  media.removeRelative(rows[0].file_path);
  await db().run('DELETE FROM ringtones WHERE id = ?', [id]);
  res.json({ ok: true });
}));

// ----- Статистика -----
// 14 дней для графиков: границы каждого дня в формате базы
function dayBuckets(count) {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const days = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const start = new Date(today.getTime() - i * 86400000);
    const end = new Date(start.getTime() + 86400000);
    days.push({ date: start.toISOString().slice(0, 10), start: stamp(start), end: stamp(end) });
  }
  return days;
}

router.get('/stats', wrap(async (req, res) => {
  const count = async (sql, params = []) => Number((await db().query(sql, params))[0].n);
  const sum = async (sql, params = []) => Number((await db().query(sql, params))[0].total);

  const byStatus = await db().query('SELECT status, COUNT(*) AS n FROM users GROUP BY status');
  const statusCount = { approved: 0, pending: 0, rejected: 0 };
  byStatus.forEach((row) => { statusCount[row.status] = Number(row.n); });

  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const days = dayBuckets(14);

  const series = { usersTotal: [], messages: [], recalled: [], files: [], filesMb: [], friendships: [], backgrounds: [], ringtones: [] };
  for (const day of days) {
    series.usersTotal.push({ date: day.date, value: await count('SELECT COUNT(*) AS n FROM users WHERE created_at < ?', [day.end]) });
    series.messages.push({ date: day.date, value: await count('SELECT COUNT(*) AS n FROM messages WHERE created_at >= ? AND created_at < ?', [day.start, day.end]) });
    series.recalled.push({ date: day.date, value: await count('SELECT COUNT(*) AS n FROM messages WHERE recalled_at >= ? AND recalled_at < ?', [day.start, day.end]) });
    series.files.push({ date: day.date, value: await count('SELECT COUNT(*) AS n FROM attachments WHERE created_at >= ? AND created_at < ?', [day.start, day.end]) });
    const bytes = await sum('SELECT COALESCE(SUM(file_size), 0) AS total FROM attachments WHERE created_at >= ? AND created_at < ?', [day.start, day.end]);
    series.filesMb.push({ date: day.date, value: Number((bytes / (1024 * 1024)).toFixed(2)) });
    series.friendships.push({ date: day.date, value: await count('SELECT COUNT(*) AS n FROM friendships WHERE created_at < ?', [day.end]) });
    series.backgrounds.push({ date: day.date, value: await count('SELECT COUNT(*) AS n FROM backgrounds WHERE created_at < ?', [day.end]) });
    series.ringtones.push({ date: day.date, value: await count('SELECT COUNT(*) AS n FROM ringtones WHERE created_at < ?', [day.end]) });
  }

  const files = await db().query('SELECT COUNT(*) AS n, COALESCE(SUM(file_size), 0) AS total FROM attachments');
  const io = req.app.get('io');
  const onlineSockets = io ? await io.fetchSockets() : [];
  const onlineUsers = new Set(onlineSockets
    .map((socket) => socket.request.session && socket.request.session.userId)
    .filter(Boolean));

  res.json({
    users: {
      total: statusCount.approved + statusCount.pending + statusCount.rejected,
      approved: statusCount.approved,
      pending: statusCount.pending,
      rejected: statusCount.rejected,
      online: onlineUsers.size
    },
    messages: {
      total: await count('SELECT COUNT(*) AS n FROM messages'),
      today: await count('SELECT COUNT(*) AS n FROM messages WHERE created_at >= ?', [stamp(todayStart)]),
      recalled: await count('SELECT COUNT(*) AS n FROM messages WHERE recalled_at IS NOT NULL')
    },
    files: {
      count: Number(files[0].n),
      totalMb: (Number(files[0].total) / (1024 * 1024)).toFixed(1)
    },
    friendships: await count('SELECT COUNT(*) AS n FROM friendships'),
    backgrounds: await count('SELECT COUNT(*) AS n FROM backgrounds'),
    ringtones: await count('SELECT COUNT(*) AS n FROM ringtones'),
    series
  });
}));

module.exports = router;
