const express = require('express');
const { wrap } = require('../async');
const { isSetupDone, saveSetup } = require('../setup');
const { connectDatabase, testConnection } = require('../database');
const { createUser, isValidEmail } = require('../users');

const router = express.Router();
const STORAGES = ['sqlite', 'mysql', 'postgres'];
const DEFAULT_PORTS = { mysql: 3306, postgres: 5432 };

function readExternal(body) {
  const storage = STORAGES.includes(body.storage) ? body.storage : 'sqlite';
  if (storage === 'sqlite') return { storage };

  const cfg = {
    storage,
    host: String(body.host || '').trim(),
    port: Number(body.port) || DEFAULT_PORTS[storage],
    database: String(body.database || '').trim(),
    user: String(body.user || '').trim(),
    password: String(body.password || '')
  };
  if (!cfg.host || !cfg.database || !cfg.user) {
    throw new Error('Заполните адрес сервера, имя базы и логин');
  }
  return cfg;
}

async function checkExternal(cfg) {
  try {
    await testConnection(cfg);
  } catch (err) {
    throw new Error('Не удалось подключиться: ' + err.message);
  }
}

router.get('/status', (req, res) => {
  res.json({ done: isSetupDone() });
});

router.post('/test', wrap(async (req, res) => {
  try {
    const cfg = readExternal(req.body);
    if (cfg.storage === 'sqlite') {
      return res.status(400).json({ error: 'Выберите внешнюю базу для проверки' });
    }
    await checkExternal(cfg);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
}));

router.post('/init', wrap(async (req, res) => {
  if (isSetupDone()) {
    return res.status(403).json({ error: 'Настройка уже выполнена' });
  }

  try {
    const external = readExternal(req.body);
    if (external.storage !== 'sqlite') await checkExternal(external);

    const firstName = String(req.body.firstName || '').trim();
    const lastName = String(req.body.lastName || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!firstName || firstName.length > 64) {
      return res.status(400).json({ error: 'Укажите имя администратора' });
    }
    if (lastName.length > 64) {
      return res.status(400).json({ error: 'Фамилия слишком длинная' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Укажите корректную почту администратора' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Пароль должен быть не короче 6 символов' });
    }

    // Все данные пишутся в выбранную базу, поэтому подключаемся к ней до создания админа
    const target = external.storage === 'sqlite' ? null : external;
    await connectDatabase(target);

    const userId = await createUser({ firstName, lastName, email, password, status: 'approved', isAdmin: true });

    saveSetup({
      storage: external.storage,
      external: target,
      createdAt: new Date().toISOString()
    });

    res.json({ userId });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
}));

module.exports = router;
