const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { wrap } = require('../async');
const { db } = require('../database');
const { createUser, findByUserId, findByEmail, isValidEmail } = require('../users');
const { currentUser, requireLogin } = require('../middleware');
const { publicSettings } = require('../settings');
const media = require('../media');

const router = express.Router();

function publicUser(user) {
  return {
    userId: user.user_id,
    firstName: user.first_name,
    lastName: user.last_name || '',
    email: user.email,
    isAdmin: !!user.is_admin
  };
}

// Профиль: аватар и признак, что аватар загружен
async function profileOf(user) {
  return {
    ...publicUser(user),
    hasAvatar: !!user.avatar_path,
    fontSize: user.font_size || 'medium'
  };
}

const uploadAvatar = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      media.ensureDirs();
      cb(null, media.AVATAR_DIR);
    },
    filename: (req, file, cb) => {
      cb(null, `${req.user.user_id}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.${media.extFor(file.mimetype)}`);
    }
  }),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!media.extFor(file.mimetype)) {
      return cb(new Error('Аватар: используйте PNG, JPG, WEBP или GIF'));
    }
    cb(null, true);
  }
});

function handleAvatarUpload(req, res, next) {
  uploadAvatar.single('avatar')(req, res, (err) => {
    if (err) {
      const message = err.code === 'LIMIT_FILE_SIZE' ? 'Аватар больше 2 МБ' : err.message;
      return res.status(400).json({ error: message });
    }
    next();
  });
}

router.post('/register', wrap(async (req, res) => {
  const firstName = String(req.body.firstName || '').trim();
  const lastName = String(req.body.lastName || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  const settings = await publicSettings();
  if (!settings.registrationOpen) {
    return res.status(403).json({ error: 'Регистрация закрыта администратором' });
  }
  if (!firstName || firstName.length > 64) {
    return res.status(400).json({ error: 'Укажите имя (до 64 символов)' });
  }
  if (lastName.length > 64) {
    return res.status(400).json({ error: 'Фамилия слишком длинная' });
  }
  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'Укажите корректную почту' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Пароль должен быть не короче 6 символов' });
  }

  try {
    const userId = await createUser({
      firstName,
      lastName,
      email,
      password,
      status: settings.requireApproval ? 'pending' : 'approved'
    });
    const message = settings.requireApproval
      ? 'Заявка отправлена. Сохраните ID и дождитесь подтверждения администратора.'
      : 'Аккаунт создан. Войдите по ID и паролю.';
    res.status(201).json({ userId, message });
  } catch (err) {
    res.status(409).json({ error: err.message });
  }
}));

// Вход по ID или по почте
router.post('/login', wrap(async (req, res) => {
  const login = String(req.body.login || req.body.userId || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  const user = login.includes('@') ? await findByEmail(login) : await findByUserId(login);

  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Неверный ID, почта или пароль' });
  }
  if (user.status === 'pending') {
    return res.status(403).json({ error: 'Аккаунт ещё не подтверждён администратором' });
  }
  if (user.status === 'rejected') {
    return res.status(403).json({ error: 'Заявка отклонена' });
  }

  req.session.userId = user.id;
  res.json(publicUser(user));
}));

router.post('/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

router.get('/me', wrap(async (req, res) => {
  const user = await currentUser(req);
  if (!user || user.status !== 'approved') {
    return res.status(401).json({ error: 'Не авторизован' });
  }
  res.json(await profileOf(user));
}));

// Смена почты и пароля: нужен текущий пароль
router.patch('/profile', requireLogin, wrap(async (req, res) => {
  const user = req.user;
  const currentPassword = String(req.body.currentPassword || '');
  if (!bcrypt.compareSync(currentPassword, user.password_hash)) {
    return res.status(403).json({ error: 'Неверный текущий пароль' });
  }

  const email = String(req.body.email || '').trim().toLowerCase();
  if (email && email !== user.email) {
    if (!isValidEmail(email)) return res.status(400).json({ error: 'Укажите корректную почту' });
    if (await findByEmail(email)) return res.status(409).json({ error: 'Эта почта уже занята' });
    await db().run('UPDATE users SET email = ? WHERE id = ?', [email, user.id]);
  }

  const newPassword = String(req.body.newPassword || '');
  if (newPassword) {
    if (newPassword.length < 6) return res.status(400).json({ error: 'Новый пароль должен быть не короче 6 символов' });
    await db().run('UPDATE users SET password_hash = ? WHERE id = ?', [bcrypt.hashSync(newPassword, 10), user.id]);
  }

  res.json(await profileOf(await currentUser(req)));
}));

// Выбор фона для устройства и темы. backgroundId = null означает «фон по умолчанию»
router.patch('/background', requireLogin, wrap(async (req, res) => {
  const device = req.body.device === 'mobile' ? 'mobile' : 'desktop';
  const theme = req.body.theme === 'light' ? 'light' : 'dark';
  const column = media.slotColumn(device, theme);

  const raw = req.body.backgroundId;
  if (raw === null || raw === undefined || raw === '') {
    await db().run(`UPDATE users SET ${column} = NULL WHERE id = ?`, [req.user.id]);
  } else {
    const id = Number(raw);
    const rows = await db().query('SELECT id FROM backgrounds WHERE id = ?', [id]);
    if (!rows[0]) return res.status(404).json({ error: 'Фон не найден' });
    await db().run(`UPDATE users SET ${column} = ? WHERE id = ?`, [id, req.user.id]);
  }
  res.json(await profileOf(await currentUser(req)));
}));

// Размер текста: small, medium (по умолчанию), large, huge
const FONT_SIZES = ['small', 'medium', 'large', 'huge'];
router.patch('/font-size', requireLogin, wrap(async (req, res) => {
  const size = String(req.body.fontSize || '');
  if (!FONT_SIZES.includes(size)) return res.status(400).json({ error: 'Неизвестный размер текста' });
  await db().run('UPDATE users SET font_size = ? WHERE id = ?', [size, req.user.id]);
  res.json(await profileOf(await currentUser(req)));
}));

// Аватар: сохраняется в файлы, в базе только путь
router.post('/avatar', requireLogin, handleAvatarUpload, wrap(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Выберите картинку' });

  const relPath = path.relative(media.DATA_DIR, req.file.path);
  const oldPath = req.user.avatar_path;
  await db().run('UPDATE users SET avatar_path = ? WHERE id = ?', [relPath, req.user.id]);
  if (oldPath && oldPath !== relPath) media.removeRelative(oldPath);

  res.json(await profileOf(await currentUser(req)));
}));

router.get('/avatar/:userId', requireLogin, wrap(async (req, res) => {
  const user = await findByUserId(req.params.userId);
  if (!user || !user.avatar_path) return res.status(404).json({ error: 'Аватар не найден' });

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.sendFile(path.join(media.DATA_DIR, user.avatar_path));
}));

module.exports = router;
