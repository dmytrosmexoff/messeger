const fs = require('fs');
const path = require('path');
const webpush = require('web-push');
const { DATA_DIR } = require('./config');
const { db, stamp } = require('./database');

// Ключи VAPID создаются один раз и хранятся в папке данных
const VAPID_FILE = path.join(DATA_DIR, 'vapid.json');
let keys = null;

function getKeys() {
  if (!keys) {
    if (fs.existsSync(VAPID_FILE)) {
      keys = JSON.parse(fs.readFileSync(VAPID_FILE, 'utf-8'));
    } else {
      keys = webpush.generateVAPIDKeys();
      fs.writeFileSync(VAPID_FILE, JSON.stringify(keys));
    }
    webpush.setVapidDetails('mailto:admin@messenger.local', keys.publicKey, keys.privateKey);
  }
  return keys;
}

function publicKey() {
  return getKeys().publicKey;
}

async function saveSubscription(userId, subscription) {
  const existing = await db().query('SELECT id FROM push_subscriptions WHERE endpoint = ?', [subscription.endpoint]);
  if (existing.length > 0) {
    await db().run('UPDATE push_subscriptions SET user_id = ?, subscription = ? WHERE endpoint = ?',
      [userId, JSON.stringify(subscription), subscription.endpoint]);
    return;
  }
  await db().run('INSERT INTO push_subscriptions (user_id, endpoint, subscription, created_at) VALUES (?, ?, ?, ?)',
    [userId, subscription.endpoint, JSON.stringify(subscription), stamp()]);
}

// Отправляет уведомление всем устройствам пользователя
async function notifyUser(userId, payload) {
  getKeys();
  const rows = await db().query('SELECT id, subscription FROM push_subscriptions WHERE user_id = ?', [userId]);
  for (const row of rows) {
    try {
      await webpush.sendNotification(JSON.parse(row.subscription), JSON.stringify(payload));
    } catch (err) {
      // 404 и 410 означают, что подписка больше не действует
      if (err.statusCode === 404 || err.statusCode === 410) {
        await db().run('DELETE FROM push_subscriptions WHERE id = ?', [row.id]);
      } else {
        console.error('Ошибка отправки уведомления:', err.statusCode || err.message);
      }
    }
  }
}

module.exports = { publicKey, saveSubscription, notifyUser };
