const express = require('express');
const fs = require('fs');
const multer = require('multer');
const { wrap } = require('../async');
const { db, stamp, conversationKey } = require('../database');
const { requireLogin } = require('../middleware');
const { findByUserId } = require('../users');
const { notifyUser } = require('../push');
const friendships = require('../friendships');
const files = require('../files');
const { publicSettings } = require('../settings');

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
         m.read_at, m.edited_at, m.reply_to_id,
         s.user_id AS from_id, r.user_id AS to_id,
         a.id AS att_id, a.original_name AS att_name, a.mime_type AS att_mime, a.file_size AS att_size,
         rp.text AS rp_text, rp.recalled_at AS rp_recalled, rpu.first_name AS rp_name
  FROM messages m
  JOIN users s ON s.id = m.sender_id
  JOIN users r ON r.id = m.receiver_id
  LEFT JOIN attachments a ON a.message_id = m.id
  LEFT JOIN messages rp ON rp.id = m.reply_to_id
  LEFT JOIN users rpu ON rpu.id = rp.sender_id
`;

// Сообщение видно пользователю, если оно не отозвано и не скрыто именно для него
const VISIBLE_FOR = `m.recalled_at IS NULL AND ((m.sender_id = ? AND m.hidden_by_sender = 0) OR (m.receiver_id = ? AND m.hidden_by_receiver = 0))`;

function toMessage(row) {
  return {
    id: row.id,
    text: row.text,
    created_at: row.created_at,
    from_id: row.from_id,
    to_id: row.to_id,
    readAt: !!row.read_at,
    edited: !!row.edited_at,
    editedAt: row.edited_at || null,
    attachment: row.att_id
      ? { id: row.att_id, name: row.att_name, mime: row.att_mime, size: row.att_size }
      : null,
    replyTo: row.reply_to_id
      ? {
          id: row.reply_to_id,
          name: row.rp_name || '',
          text: row.rp_recalled ? 'Сообщение удалено' : (row.rp_text || '📎 Вложение')
        }
      : null
  };
}

async function loadMessage(id) {
  const rows = await db().query(`${MESSAGE_SELECT} WHERE m.id = ?`, [id]);
  return rows[0] ? toMessage(rows[0]) : null;
}

// Ответ допустим только на сообщение из той же переписки
async function resolveReply(replyTo, me, friendId) {
  const id = Number(replyTo);
  if (!id) return null;
  const rows = await db().query('SELECT id FROM messages WHERE id = ? AND conversation_key = ?',
    [id, conversationKey(me, friendId)]);
  return rows[0] ? rows[0].id : null;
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

async function requireFriend(req, res, userId) {
  const friend = await findByUserId(userId);
  if (!friend || !(await friendships.areFriends(req.session.userId, friend.id))) {
    res.status(403).json({ error: 'Этот пользователь нет в друзьях' });
    return null;
  }
  return friend;
}

// История переписки: только видимые для текущего пользователя сообщения
router.get('/:userId', wrap(async (req, res) => {
  const me = req.session.userId;
  const friend = await requireFriend(req, res, req.params.userId);
  if (!friend) return;

  const rows = await db().query(`
    ${MESSAGE_SELECT}
    WHERE m.conversation_key = ? AND ${VISIBLE_FOR}
    ORDER BY m.id DESC LIMIT 200
  `, [conversationKey(me, friend.id), me, me]);
  res.json(rows.reverse().map(toMessage));
}));

// Отметка прочтения: собеседник увидит две галочки
router.post('/read/:userId', wrap(async (req, res) => {
  const me = req.session.userId;
  const friend = await requireFriend(req, res, req.params.userId);
  if (!friend) return;

  await db().run(
    'UPDATE messages SET read_at = ? WHERE conversation_key = ? AND sender_id = ? AND receiver_id = ? AND read_at IS NULL',
    [stamp(), conversationKey(me, friend.id), friend.id, me]
  );
  const io = req.app.get('io');
  if (io) io.to(`user:${friend.id}`).emit('chat:read', { userId: req.user.user_id });
  res.json({ ok: true });
}));

// Текстовое сообщение, можно ответить на другое
router.post('/', wrap(async (req, res) => {
  const me = req.session.userId;
  const text = String(req.body.text || '').trim();
  const friend = await requireFriend(req, res, String(req.body.to || ''));
  if (!friend) return;

  if (!text || text.length > 2000) {
    return res.status(400).json({ error: 'Сообщение должно быть от 1 до 2000 символов' });
  }

  const replyId = await resolveReply(req.body.replyTo, me, friend.id);
  const id = await db().insert(
    'INSERT INTO messages (sender_id, receiver_id, conversation_key, text, created_at, reply_to_id) VALUES (?, ?, ?, ?, ?, ?)',
    [me, friend.id, conversationKey(me, friend.id), text, stamp(), replyId]
  );
  await friendships.showForBoth(me, friend.id);

  const message = await loadMessage(id);
  deliver(req, friend, message, text.slice(0, 120)).catch((err) => console.error(err));
  res.status(201).json(message);
}));

// Фото, файлы и голосовые: сохраняются на диск, в базе только путь
router.post('/file', uploadFile, wrap(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Выберите файл' });
  if (!(await publicSettings()).allowFiles) {
    files.removeFile(files.relativePath(req.file.path));
    return res.status(403).json({ error: 'Отправка файлов отключена администратором' });
  }

  const me = req.session.userId;
  const friend = await findByUserId(String(req.body.to || ''));
  const text = String(req.body.text || '').trim();
  const relPath = files.relativePath(req.file.path);
  const reject = (status, error) => res.status(status).json({ error });

  if (!friend || !(await friendships.areFriends(me, friend.id))) {
    files.removeFile(relPath);
    return reject(403, 'Этот пользователь нет в друзьях');
  }
  if (text.length > 2000) {
    files.removeFile(relPath);
    return reject(400, 'Подпись слишком длинная');
  }

  const createdAt = stamp();
  const originalName = fixName(req.file.originalname);
  const replyId = await resolveReply(req.body.replyTo, me, friend.id);
  const messageId = await db().insert(
    'INSERT INTO messages (sender_id, receiver_id, conversation_key, text, created_at, reply_to_id) VALUES (?, ?, ?, ?, ?, ?)',
    [me, friend.id, conversationKey(me, friend.id), text, createdAt, replyId]
  );
  await db().run(
    'INSERT INTO attachments (message_id, file_path, original_name, mime_type, file_size, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [messageId, relPath, originalName, req.file.mimetype || 'application/octet-stream', req.file.size, createdAt]
  );
  await friendships.showForBoth(me, friend.id);

  const message = await loadMessage(messageId);
  deliver(req, friend, message, '📎 ' + originalName).catch((err) => console.error(err));
  res.status(201).json(message);
}));

// Редактирование своего текстового сообщения
router.patch('/:id', wrap(async (req, res) => {
  const me = req.session.userId;
  const id = Number(req.params.id);
  const rows = await db().query('SELECT id, sender_id, receiver_id, recalled_at FROM messages WHERE id = ?', [id]);
  const message = rows[0];
  if (!message || message.sender_id !== me || message.recalled_at) {
    return res.status(404).json({ error: 'Сообщение не найдено' });
  }

  const attachments = await db().query('SELECT COUNT(*) AS n FROM attachments WHERE message_id = ?', [id]);
  if (Number(attachments[0].n) > 0) {
    return res.status(400).json({ error: 'Файлы нельзя редактировать' });
  }

  const text = String(req.body.text || '').trim();
  if (!text || text.length > 2000) {
    return res.status(400).json({ error: 'Сообщение должно быть от 1 до 2000 символов' });
  }

  const editedAt = stamp();
  await db().run('UPDATE messages SET text = ?, edited_at = ? WHERE id = ?', [text, editedAt, id]);
  emitPair(req.app.get('io'), me, message.receiver_id, 'message:edited', { id, text, editedAt });
  res.json({ id, text, editedAt });
}));

// «Удалить у всех»: сообщение отзывается, но остаётся в базе с меткой времени
router.delete('/:id', wrap(async (req, res) => {
  const me = req.session.userId;
  const id = Number(req.params.id);
  const rows = await db().query('SELECT id, sender_id, receiver_id FROM messages WHERE id = ?', [id]);
  const message = rows[0];
  if (!message || message.sender_id !== me) {
    return res.status(404).json({ error: 'Сообщение не найдено' });
  }

  await db().run('UPDATE messages SET recalled_at = ? WHERE id = ? AND recalled_at IS NULL', [stamp(), id]);
  emitPair(req.app.get('io'), me, message.receiver_id, 'message:deleted', { ids: [id] });
  res.json({ ok: true });
}));

// Удалить выбранные сообщения пачкой. scope = 'me' (скрыть у себя) или 'all' (отозвать у всех, только свои)
router.post('/delete-many', wrap(async (req, res) => {
  const me = req.session.userId;
  const scope = req.body.scope === 'all' ? 'all' : 'me';
  const ids = (Array.isArray(req.body.ids) ? req.body.ids : []).map(Number).filter(Number.isInteger);
  if (ids.length === 0) return res.status(400).json({ error: 'Выберите сообщения' });

  const io = req.app.get('io');
  const done = [];
  for (const id of ids) {
    const rows = await db().query('SELECT id, sender_id, receiver_id FROM messages WHERE id = ?', [id]);
    const message = rows[0];
    if (!message || (message.sender_id !== me && message.receiver_id !== me)) continue;

    if (scope === 'all') {
      if (message.sender_id !== me) continue;
      await db().run('UPDATE messages SET recalled_at = ? WHERE id = ? AND recalled_at IS NULL', [stamp(), id]);
      emitPair(io, me, message.receiver_id, 'message:deleted', { ids: [id] });
    } else {
      const column = message.sender_id === me ? 'hidden_by_sender' : 'hidden_by_receiver';
      await db().run(`UPDATE messages SET ${column} = 1 WHERE id = ?`, [id]);
      if (io) io.to(`user:${me}`).emit('message:hidden', { ids: [id] });
    }
    done.push(id);
  }
  res.json({ ids: done });
}));

// «Удалить чат»: переписка скрывается только для меня, у собеседника остаётся
router.delete('/chat/:userId', wrap(async (req, res) => {
  const me = req.session.userId;
  const friend = await requireFriend(req, res, req.params.userId);
  if (!friend) return;

  await db().run(`
    UPDATE messages SET
      hidden_by_sender = CASE WHEN sender_id = ? THEN 1 ELSE hidden_by_sender END,
      hidden_by_receiver = CASE WHEN receiver_id = ? THEN 1 ELSE hidden_by_receiver END
    WHERE conversation_key = ?
  `, [me, me, conversationKey(me, friend.id)]);
  await friendships.setHiddenForMe(me, friend.id, true);

  const io = req.app.get('io');
  if (io) io.to(`user:${me}`).emit('chat:deleted', { userId: friend.user_id });
  res.json({ ok: true });
}));

module.exports = router;
