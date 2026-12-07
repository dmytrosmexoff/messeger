const fs = require('fs');
const { DATA_DIR, SETUP_FILE } = require('./config');

fs.mkdirSync(DATA_DIR, { recursive: true });

function isSetupDone() {
  return fs.existsSync(SETUP_FILE);
}

function saveSetup(data) {
  fs.writeFileSync(SETUP_FILE, JSON.stringify(data, null, 2));
}

module.exports = { isSetupDone, saveSetup };
