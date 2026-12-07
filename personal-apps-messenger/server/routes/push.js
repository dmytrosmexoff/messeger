const express = require('express');
const { wrap } = require('../async');
const { requireLogin } = require('../middleware');
const { publicKey, saveSubscription } = require('../push');

const router = express.Router();
router.use(requireLogin);

router.get('/key', (req, res) => {
  res.json({ publicKey: publicKey() });
});

router.post('/subscribe', wrap(async (req, res) => {
  const sub = req.body;
  if (!sub || typeof sub.endpoint !== 'string' || !sub.keys) {
    return res.status(400).json({ error: 'Неверная подписка' });
  }
  await saveSubscription(req.user.id, sub);
  res.status(201).json({ ok: true });
}));

module.exports = router;
