const { db } = require('./database');

// Значения по умолчанию. Админ меняет их в панели
const DEFAULTS = {
  appName: 'Мессенджер',
  registrationOpen: '1',
  requireApproval: '1',
  allowFiles: '1',
  allowCalls: '1'
};
const BOOLEAN_KEYS = ['registrationOpen', 'requireApproval', 'allowFiles', 'allowCalls'];

async function getSettings() {
  const rows = await db().query('SELECT setting_key, setting_value FROM settings');
  const result = { ...DEFAULTS };
  rows.forEach((row) => { result[row.setting_key] = row.setting_value; });
  return result;
}

async function setSetting(key, value) {
  const exists = await db().query('SELECT 1 FROM settings WHERE setting_key = ?', [key]);
  if (exists.length > 0) {
    await db().run('UPDATE settings SET setting_value = ? WHERE setting_key = ?', [value, key]);
  } else {
    await db().run('INSERT INTO settings (setting_key, setting_value) VALUES (?, ?)', [key, value]);
  }
}

// То, что можно отдать любому посетителю (без служебных значений)
async function publicSettings() {
  const s = await getSettings();
  return {
    appName: s.appName,
    registrationOpen: s.registrationOpen === '1',
    requireApproval: s.requireApproval === '1',
    allowFiles: s.allowFiles === '1',
    allowCalls: s.allowCalls === '1'
  };
}

module.exports = { DEFAULTS, BOOLEAN_KEYS, getSettings, setSetting, publicSettings };
