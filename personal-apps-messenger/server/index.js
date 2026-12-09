const path = require('path');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const { Server } = require('socket.io');
const { isSetupDone, readSetup } = require('./setup');
const { connectDatabase } = require('./database');
const { currentUser } = require('./middleware');
const { wrap } = require('./async');
const { attachCalls } = require('./calls');
const setupRoutes = require('./routes/setup');
const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');
const friendsRoutes = require('./routes/friends');
const messagesRoutes = require('./routes/messages');
const filesRoutes = require('./routes/files');
const pushRoutes = require('./routes/push');
const iceRoutes = require('./routes/ice');
const settingsRoutes = require('./routes/settings');
const backgroundRoutes = require('./routes/backgrounds');
const ringtoneRoutes = require('./routes/ringtones');
const linkRoutes = require('./routes/links');

const sessionSecret = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const sessionMiddleware = session({
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 1000 * 60 * 60 * 24 * 30
  }
});

const app = express();
app.use(express.json());
app.use(sessionMiddleware);

// До первоначальной настройки пускаем только страницу настройки
app.use((req, res, next) => {
  if (isSetupDone() || req.path.startsWith('/api/setup')) return next();
  if (req.path.startsWith('/api/')) {
    return res.status(503).json({ error: 'Сначала выполните первоначальную настройку' });
  }
  const isPage = req.path === '/' || req.path.endsWith('.html');
  if (isPage && req.path !== '/setup.html') return res.redirect('/setup.html');
  next();
});

// Уже вошедшего пользователя не пускаем на страницы входа и регистрации
const AUTH_PAGES = ['/', '/index.html', '/login.html', '/register.html'];
app.use(wrap(async (req, res, next) => {
  if (!AUTH_PAGES.includes(req.path)) return next();
  const user = await currentUser(req);
  if (!user || user.status !== 'approved') return next();
  res.redirect('/chat.html');
}));

app.use(express.static(path.join(__dirname, '..', 'public'), {
  setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache')
}));
app.use('/api/setup', setupRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/friends', friendsRoutes);
app.use('/api/messages', messagesRoutes);
app.use('/api/files', filesRoutes);
app.use('/api/push', pushRoutes);
app.use('/api/calls', iceRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/backgrounds', backgroundRoutes);
app.use('/api/ringtones', ringtoneRoutes);
app.use('/api/links', linkRoutes);

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Ошибка сервера' });
});

const server = http.createServer(app);
const io = new Server(server);
io.engine.use(sessionMiddleware);
attachCalls(io);
app.set('io', io);

const PORT = 7850;

// Если настройка выполнена, сначала подключаемся к выбранной базе
async function start() {
  const setup = readSetup();
  if (setup) await connectDatabase(setup.external || null);
  server.listen(PORT, () => {
    console.log(`Сервер запущен: http://umbrel.local:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Не удалось запустить сервер:', err.message);
  process.exit(1);
});
