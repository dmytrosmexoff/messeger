const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./config');

const AVATAR_DIR = path.join(DATA_DIR, 'avatars');
const BACKGROUND_DIR = path.join(DATA_DIR, 'backgrounds');
const RINGTONE_DIR = path.join(DATA_DIR, 'ringtones');
const AUDIO_TYPES = {
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'aac'
};
const IMAGE_TYPES = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif'
};

function ensureDirs() {
  [AVATAR_DIR, BACKGROUND_DIR, RINGTONE_DIR].forEach((dir) => fs.mkdirSync(dir, { recursive: true }));
}

function audioExtFor(mime) {
  return AUDIO_TYPES[mime] || null;
}

// Фон хранится отдельно для каждого устройства и темы: колонка users.bg_<тема>_<устройство>
const SLOT_COLUMNS = {
  dark_desktop: 'bg_dark_desktop',
  light_desktop: 'bg_light_desktop',
  dark_mobile: 'bg_dark_mobile',
  light_mobile: 'bg_light_mobile'
};

function slotColumn(device, theme) {
  return SLOT_COLUMNS[`${theme}_${device}`] || null;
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

module.exports = { DATA_DIR, AVATAR_DIR, BACKGROUND_DIR, RINGTONE_DIR, ensureDirs, extFor, audioExtFor, removeRelative, slotColumn };
