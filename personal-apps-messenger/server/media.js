const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./config');

const AVATAR_DIR = path.join(DATA_DIR, 'avatars');
const BACKGROUND_DIR = path.join(DATA_DIR, 'backgrounds');
const IMAGE_TYPES = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif'
};

function ensureDirs() {
  [AVATAR_DIR, BACKGROUND_DIR].forEach((dir) => fs.mkdirSync(dir, { recursive: true }));
}

function extFor(mime) {
  return IMAGE_TYPES[mime] || null;
}

// Удаляет файл по пути относительно папки данных (только для аватаров и фонов)
function removeRelative(relPath) {
  if (!relPath) return;
  try {
    fs.unlinkSync(path.join(DATA_DIR, relPath));
  } catch (err) {
    // Файла уже нет
  }
}

module.exports = { DATA_DIR, AVATAR_DIR, BACKGROUND_DIR, ensureDirs, extFor, removeRelative };
