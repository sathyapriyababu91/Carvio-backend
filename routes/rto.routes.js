const express = require("express");
const router = express.Router();

const {
  getStates,
  getRTOsByState,
  searchRTO,
} = require("../controller/rto.controller");

// Get All States
router.get("/states", getStates);

// Get All Offices Of A State (?state=TN)
router.get("/offices", getRTOsByState);

// Search RTO
router.get("/search", searchRTO);

module.exports = router;