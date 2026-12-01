
const express = require("express");
const router = express.Router();

const {
  searchRegistration,
} = require("../controller/registration.controller");

router.get("/search", searchRegistration);

module.exports = router;
