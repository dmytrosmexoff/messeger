const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('./db');

// Уникальный 7-значный ID для входа и добавления в друзья
function generateUserId() {
  let userId;
  do {
    userId = String(crypto.randomInt(1000000, 10000000));
  } while (db.prepare('SELECT 1 FROM users WHERE user_id = ?').get(userId));
  return userId;
}

function isValidEmail(value) {
  return value.length <= 128 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function findByUserId(userId) {
  return db.prepare('SELECT * FROM users WHERE user_id = ?').get(userId);
}

function findByEmail(email) {
  return db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase());
}

function createUser({ firstName, lastName, email, password, status = 'pending', isAdmin = false }) {
  if (findByEmail(email)) {
    throw new Error('Эта почта уже зарегистрирована');
  }
  const userId = generateUserId();
  db.prepare(`
    INSERT INTO users (user_id, first_name, last_name, email, password_hash, status, is_admin)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(userId, firstName, lastName || null, email.toLowerCase(), bcrypt.hashSync(password, 10), status, isAdmin ? 1 : 0);
  return userId;
}

module.exports = { createUser, findByUserId, findByEmail, isValidEmail };
