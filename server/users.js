const bcrypt = require('bcryptjs');
const { db, stamp } = require('./database');

const MAX_USER_ID = 999999;

// "000012" -> "12". Неверный формат -> null
function normalizeId(value) {
  const text = String(value || '').trim();
  return /^\d{1,6}$/.test(text) ? String(Number(text)) : null;
}

function isValidEmail(value) {
  return value.length <= 128 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

async function findByUserId(value) {
  const userId = normalizeId(value);
  if (userId === null) return null;
  const rows = await db().query('SELECT * FROM users WHERE user_id = ?', [userId]);
  return rows[0] || null;
}

async function findByEmail(email) {
  const rows = await db().query('SELECT * FROM users WHERE email = ?', [email.toLowerCase()]);
  return rows[0] || null;
}

// Следующий ID по порядку: 1, 2, 3... Админ всегда 0
async function nextUserId() {
  const rows = await db().query('SELECT user_id FROM users WHERE is_admin = 0');
  const max = rows.reduce((m, r) => Math.max(m, Number(r.user_id)), 0);
  const next = max + 1;
  if (next > MAX_USER_ID) {
    throw new Error(`Достигнут лимит пользователей (${MAX_USER_ID})`);
  }
  return String(next);
}

async function createUser({ firstName, lastName, email, password, status = 'pending', isAdmin = false }) {
  if (await findByEmail(email)) {
    throw new Error('Эта почта уже зарегистрирована');
  }
  const userId = isAdmin ? '0' : await nextUserId();
  await db().run(`
    INSERT INTO users (user_id, first_name, last_name, email, password_hash, status, is_admin, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `, [userId, firstName, lastName || null, email.toLowerCase(), bcrypt.hashSync(password, 10), status, isAdmin ? 1 : 0, stamp()]);
  return userId;
}

module.exports = { createUser, findByUserId, findByEmail, isValidEmail, normalizeId };
