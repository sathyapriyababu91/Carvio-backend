
const express = require('express');
const router = express.Router();

const {
  submitFeedback,
} = require('../controller/feedback.controller');

// Submit feedback
router.post('/', submitFeedback);

module.exports = router;
