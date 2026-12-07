// Дружба хранится в одной строке на пару. Скрытие в списке только для одного из пользователей.
const { db, stamp } = require('./database');

function pair(a, b) {
  return [Math.min(a, b), Math.max(a, b)];
}

async function areFriends(a, b) {
  const [x, y] = pair(a, b);
  const rows = await db().query('SELECT 1 FROM friendships WHERE user_a = ? AND user_b = ?', [x, y]);
  return rows.length > 0;
}

// Создаёт дружбу, если её ещё нет. Возвращает true, если создана
async function ensureFriendship(a, b) {
  if (await areFriends(a, b)) return false;
  const [x, y] = pair(a, b);
  await db().run('INSERT INTO friendships (user_a, user_b, created_at) VALUES (?, ?, ?)', [x, y, stamp()]);
  return true;
}

// Скрыть или показать друга только у одного пользователя
async function setHiddenForMe(me, other, hidden) {
  const [x, y] = pair(me, other);
  const column = me === x ? 'hidden_for_a' : 'hidden_for_b';
  await db().run(`UPDATE friendships SET ${column} = ? WHERE user_a = ? AND user_b = ?`, [hidden ? 1 : 0, x, y]);
}

// Новое сообщение возвращает чат в списки обоих собеседников
async function showForBoth(a, b) {
  const [x, y] = pair(a, b);
  await db().run('UPDATE friendships SET hidden_for_a = 0, hidden_for_b = 0 WHERE user_a = ? AND user_b = ?', [x, y]);
}

module.exports = { areFriends, ensureFriendship, setHiddenForMe, showForBoth };
