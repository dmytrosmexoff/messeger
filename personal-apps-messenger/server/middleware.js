const { db } = require('./database');
const { wrap } = require('./async');

async function currentUser(req) {
  if (!req.session.userId) return null;
  const rows = await db().query('SELECT * FROM users WHERE id = ?', [req.session.userId]);
  return rows[0] || null;
}

const requireLogin = wrap(async (req, res, next) => {
  const user = await currentUser(req);
  if (!user || user.status !== 'approved') {
    return res.status(401).json({ error: 'Не авторизован' });
  }
  req.user = user;
  next();
});

const requireAdmin = wrap(async (req, res, next) => {
  const user = await currentUser(req);
  if (!user || !user.is_admin) {
    return res.status(403).json({ error: 'Доступ только для администратора' });
  }
  next();
});

module.exports = { currentUser, requireLogin, requireAdmin };
