const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'messenger.db');
const SETUP_FILE = path.join(DATA_DIR, 'setup.json');

module.exports = { DATA_DIR, DB_PATH, SETUP_FILE };
