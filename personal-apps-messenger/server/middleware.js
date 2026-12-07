const db = require('./db');

function currentUser(req) {
  if (!req.session.userId) return null;
  return db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);
}

function requireLogin(req, res, next) {
  const user = currentUser(req);
  if (!user || user.status !== 'approved') {
    return res.status(401).json({ error: 'Не авторизован' });
  }
  req.user = user;
  next();
}

function requireAdmin(req, res, next) {
  const user = currentUser(req);
  if (!user || !user.is_admin) {
    return res.status(403).json({ error: 'Доступ только для администратора' });
  }
  next();
}

module.exports = { currentUser, requireLogin, requireAdmin };
