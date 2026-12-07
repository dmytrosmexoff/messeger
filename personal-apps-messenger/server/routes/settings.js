const express = require('express');
const { wrap } = require('../async');
const { publicSettings } = require('../settings');

const router = express.Router();

router.get('/', wrap(async (req, res) => {
  res.json(await publicSettings());
}));

module.exports = router;
