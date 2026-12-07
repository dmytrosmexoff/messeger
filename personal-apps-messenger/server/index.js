const path = require('path');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const { isSetupDone } = require('./setup');
const setupRoutes = require('./routes/setup');
const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');

const sessionSecret = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const app = express();
app.use(express.json());
app.use(session({
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 1000 * 60 * 60 * 24 * 30
  }
}));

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

app.use(express.static(path.join(__dirname, '..', 'public')));
app.use('/api/setup', setupRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);

const PORT = 7850;
app.listen(PORT, () => {
  console.log(`Сервер запущен: http://localhost:${PORT}`);
});
