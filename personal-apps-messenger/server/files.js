const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DATA_DIR } = require('./config');

// Структура: uploads/ГГГГ/ММ/ID_пользователя/файл
const UPLOAD_ROOT = path.join(DATA_DIR, 'uploads');
const MAX_FILE_SIZE = 20 * 1024 * 1024;

function userFolder(userId, date = new Date()) {
  const year = String(date.getUTCFullYear());
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return path.join(UPLOAD_ROOT, year, month, String(userId));
}

function safeName(name) {
  return name.replace(/[\/\\:*?"<>|\x00-\x1f]/g, '_').slice(0, 120) || 'file';
}

function newFileName(originalName) {
  return `${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${safeName(originalName)}`;
}

function relativePath(absPath) {
  return path.relative(UPLOAD_ROOT, absPath);
}

function absolutePath(relPath) {
  return path.join(UPLOAD_ROOT, relPath);
}

function removeFile(relPath) {
  try {
    fs.unlinkSync(absolutePath(relPath));
  } catch (err) {
    // Файла уже нет, ничего делать не нужно
  }
}

module.exports = { MAX_FILE_SIZE, userFolder, newFileName, relativePath, absolutePath, removeFile };
