const bcrypt = require('bcryptjs');
const db = require('./db');

// Создаёт первого администратора из переменных окружения, если его ещё нет
function ensureAdmin() {
  const exists = db.prepare('SELECT id FROM users WHERE is_admin = 1').get();
  if (exists) return;

  const login = process.env.ADMIN_LOGIN;
  const password = process.env.ADMIN_PASSWORD;
  if (!login || !password) {
    console.warn('Задайте ADMIN_LOGIN и ADMIN_PASSWORD для создания администратора');
    return;
  }

  db.prepare(`
    INSERT INTO users (login, display_name, password_hash, status, is_admin)
    VALUES (?, ?, ?, 'approved', 1)
  `).run(login.toLowerCase(), 'Администратор', bcrypt.hashSync(password, 10));
}

module.exports = ensureAdmin;
