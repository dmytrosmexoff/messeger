const path = require('path');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const ensureAdmin = require('./bootstrap');
const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');

ensureAdmin();

// Если SESSION_SECRET не задан, генерируем случайный (сессии сбросятся при перезапуске)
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

app.use(express.static(path.join(__dirname, '..', 'public')));
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);

// Порт фиксированный: 7850
const PORT = 7850;
app.listen(PORT, () => {
  console.log(`Сервер запущен: http://localhost:${PORT}`);
});
