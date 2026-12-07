const express = require('express');
const { requireLogin } = require('../middleware');

const router = express.Router();
router.use(requireLogin);

// Серверы для звонков: публичный STUN, а TURN подключается через переменные окружения
router.get('/ice', (req, res) => {
  const iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];
  if (process.env.TURN_URL) {
    iceServers.push({
      urls: process.env.TURN_URL,
      username: process.env.TURN_USERNAME || '',
      credential: process.env.TURN_CREDENTIAL || ''
    });
  }
  res.json({ iceServers });
});

module.exports = router;
