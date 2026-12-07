const express = require('express');
const fs = require('fs');
const multer = require('multer');
const { wrap } = require('../async');
const { db, stamp } = require('../database');
const { requireLogin } = require('../middleware');
const { findByUserId } = require('../users');
const { notifyUser } = require('../push');
const files = require('../files');

const router = express.Router();
router.use(requireLogin);

// Имена файлов приходят в latin1, переводим в UTF-8, чтобы сохранить кириллицу
function fixName(name) {
  return Buffer.from(name, 'latin1').toString('utf8');
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      const dir = files.userFolder(req.user.user_id);
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (req, file, cb) => cb(null, files.newFileName(fixName(file.originalname)))
  }),
  limits: { fileSize: files.MAX_FILE_SIZE }
});

function uploadFile(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (err) {
      const message = err.code === 'LIMIT_FILE_SIZE' ? 'Файл больше 20 МБ' : 'Не удалось загрузить файл';
      return res.status(400).json({ error: message });
    }
    next();
  });
}

const MESSAGE_SELECT = `
  SELECT m.id, m.text, m.created_at, m.sender_id, m.receiver_id,
         s.user_id AS from_id, r.user_id AS to_id,
         a.id AS att_id, a.original_name AS att_name, a.mime_type AS att_mime, a.file_size AS att_size
  FROM messages m
  JOIN users s ON s.id = m.sender_id
  JOIN users r ON r.id = m.receiver_id
  LEFT JOIN attachments a ON a.message_id = m.id
`;

function toMessage(row) {
  return {
    id: row.id,
    text: row.text,
    created_at: row.created_at,
    from_id: row.from_id,
    to_id: row.to_id,
    attachment: row.att_id
      ? { id: row.att_id, name: row.att_name, mime: row.att_mime, size: row.att_size }
      : null
  };
}

async function loadMessage(id) {
  const rows = await db().query(`${MESSAGE_SELECT} WHERE m.id = ?`, [id]);
  return rows[0] ? toMessage(rows[0]) : null;
}

async function areFriends(a, b) {
  const rows = await db().query('SELECT 1 FROM friendships WHERE user_a = ? AND user_b = ?',
    [Math.min(a, b), Math.max(a, b)]);
  return rows.length > 0;
}

function emitPair(io, a, b, event, payload) {
  if (!io) return;
  io.to(`user:${a}`).to(`user:${b}`).emit(event, payload);
}

// Сообщение сразу уходит по сокетам; если получатель не в сети, отправляем push
async function deliver(req, friend, message, notifyBody) {
  const io = req.app.get('io');
  if (!io) return;
  emitPair(io, req.user.id, friend.id, 'message:new', message);

  const online = await io.in(`user:${friend.id}`).fetchSockets();
  if (online.length === 0) {
    const senderName = [req.user.first_name, req.user.last_name].filter(Boolean).join(' ');
    await notifyUser(friend.id, { title: senderName, body: notifyBody, url: '/chat.html', tag: `chat-${req.user.id}` });
  }
}

// История переписки
router.get('/:userId', wrap(async (req, res) => {
  const me = req.session.userId;
  const friend = await findByUserId(req.params.userId);
  if (!friend || !(await areFriends(me, friend.id))) {
    return res.status(403).json({ error: 'Этот пользователь нет в друзьях' });
  }

  const rows = await db().query(`
    ${MESSAGE_SELECT}
    WHERE (m.sender_id = ? AND m.receiver_id = ?) OR (m.sender_id = ? AND m.receiver_id = ?)
    ORDER BY m.id DESC LIMIT 200
  `, [me, friend.id, friend.id, me]);
  res.json(rows.reverse().map(toMessage));
}));

router.post('/read/:userId', wrap(async (req, res) => {
  const me = req.session.userId;
  const friend = await findByUserId(req.params.userId);
  if (!friend || !(await areFriends(me, friend.id))) {
    return res.status(403).json({ error: 'Этот пользователь нет в друзьях' });
  }

  await db().run(
    'UPDATE messages SET read_at = ? WHERE sender_id = ? AND receiver_id = ? AND read_at IS NULL',
    [stamp(), friend.id, me]
  );
  res.json({ ok: true });
}));

// Текстовое сообщение
router.post('/', wrap(async (req, res) => {
  const me = req.session.userId;
  const text = String(req.body.text || '').trim();
  const friend = await findByUserId(String(req.body.to || ''));

  if (!friend || !(await areFriends(me, friend.id))) {
    return res.status(403).json({ error: 'Этот пользователь нет в друзьях' });
  }
  if (!text || text.length > 2000) {
    return res.status(400).json({ error: 'Сообщение должно быть от 1 до 2000 символов' });
  }

  const id = await db().insert(
    'INSERT INTO messages (sender_id, receiver_id, text, created_at) VALUES (?, ?, ?, ?)',
    [me, friend.id, text, stamp()]
  );
  const message = await loadMessage(id);
  deliver(req, friend, message, text.slice(0, 120)).catch((err) => console.error(err));
  res.status(201).json(message);
}));

// Фото и файлы: сохраняются на диск, в базе только путь
router.post('/file', uploadFile, wrap(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Выберите файл' });

  const me = req.session.userId;
  const friend = await findByUserId(String(req.body.to || ''));
  const text = String(req.body.text || '').trim();
  const relPath = files.relativePath(req.file.path);
  const reject = (status, error) => {
    files.removeFile(relPath);
    return res.status(status).json({ error });
  };

  if (!friend || !(await areFriends(me, friend.id))) return reject(403, 'Этот пользователь нет в друзьях');
  if (text.length > 2000) return reject(400, 'Подпись слишком длинная');

  const createdAt = stamp();
  const originalName = fixName(req.file.originalname);
  const messageId = await db().insert(
    'INSERT INTO messages (sender_id, receiver_id, text, created_at) VALUES (?, ?, ?, ?)',
    [me, friend.id, text, createdAt]
  );
  await db().run(
    'INSERT INTO attachments (message_id, file_path, original_name, mime_type, file_size, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [messageId, relPath, originalName, req.file.mimetype || 'application/octet-stream', req.file.size, createdAt]
  );

  const message = await loadMessage(messageId);
  deliver(req, friend, message, '📎 ' + originalName).catch((err) => console.error(err));
  res.status(201).json(message);
}));

// Удалить своё сообщение у обоих собеседников
router.delete('/:id', wrap(async (req, res) => {
  const me = req.session.userId;
  const id = Number(req.params.id);
  const rows = await db().query('SELECT id, sender_id, receiver_id FROM messages WHERE id = ?', [id]);
  const message = rows[0];
  if (!message || message.sender_id !== me) {
    return res.status(404).json({ error: 'Сообщение не найдено' });
  }

  const attachments = await db().query('SELECT file_path FROM attachments WHERE message_id = ?', [id]);
  attachments.forEach((a) => files.removeFile(a.file_path));
  await db().run('DELETE FROM attachments WHERE message_id = ?', [id]);
  await db().run('DELETE FROM messages WHERE id = ?', [id]);

  emitPair(req.app.get('io'), me, message.receiver_id, 'message:deleted', { id });
  res.json({ ok: true });
}));

// Удалить чат: переписка, файлы и дружба у обоих собеседников
router.delete('/chat/:userId', wrap(async (req, res) => {
  const me = req.session.userId;
  const friend = await findByUserId(req.params.userId);
  if (!friend || !(await areFriends(me, friend.id))) {
    return res.status(403).json({ error: 'Этот пользователь нет в друзьях' });
  }

  const pairWhere = '(sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)';
  const params = [me, friend.id, friend.id, me];

  const attachments = await db().query(`
    SELECT a.file_path FROM attachments a
    JOIN messages m ON m.id = a.message_id
    WHERE (m.sender_id = ? AND m.receiver_id = ?) OR (m.sender_id = ? AND m.receiver_id = ?)
  `, params);
  attachments.forEach((a) => files.removeFile(a.file_path));

  await db().run(`DELETE FROM attachments WHERE message_id IN (SELECT id FROM messages WHERE ${pairWhere})`, params);
  await db().run(`DELETE FROM messages WHERE ${pairWhere}`, params);
  await db().run('DELETE FROM friendships WHERE user_a = ? AND user_b = ?',
    [Math.min(me, friend.id), Math.max(me, friend.id)]);

  const io = req.app.get('io');
  if (io) {
    io.to(`user:${me}`).emit('chat:deleted', { userId: friend.user_id });
    io.to(`user:${friend.id}`).emit('chat:deleted', { userId: req.user.user_id });
  }
  res.json({ ok: true });
}));

module.exports = router;
