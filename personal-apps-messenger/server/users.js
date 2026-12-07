const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('./db');

// Генерирует уникальный 7-значный ID для входа
function generateUserId() {
  let userId;
  do {
    userId = String(crypto.randomInt(1000000, 10000000));
  } while (db.prepare('SELECT 1 FROM users WHERE user_id = ?').get(userId));
  return userId;
}

function createUser({ firstName, lastName, password, status = 'pending', isAdmin = false }) {
  const userId = generateUserId();
  db.prepare(`
    INSERT INTO users (user_id, first_name, last_name, password_hash, status, is_admin)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(userId, firstName, lastName || null, bcrypt.hashSync(password, 10), status, isAdmin ? 1 : 0);
  return userId;
}

function findByUserId(userId) {
  return db.prepare('SELECT * FROM users WHERE user_id = ?').get(userId);
}

module.exports = { createUser, findByUserId };
