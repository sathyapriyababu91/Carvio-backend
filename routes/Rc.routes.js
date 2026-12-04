// backend/routes/rc.routes.js
// main.js:  app.use("/rc", rcRoutes);

const express = require("express");
const router = express.Router();
const { verifyRc } = require("../controller/rc.controller");

// 10 checks / hour / IP (swap for express-rate-limit or redis in production)
const hits = new Map();
const rateLimit = (req, res, next) => {
  const now = Date.now();
  const list = (hits.get(req.ip) || []).filter((t) => now - t < 3600000);
  if (list.length >= 10) {
    return res
      .status(429)
      .json({ success: false, message: "Too many checks. Try again later." });
  }
  list.push(now);
  hits.set(req.ip, list);
  next();
};

// To allow only logged-in users, add your auth middleware before rateLimit:
// router.post("/verify", yourAuthMiddleware, rateLimit, verifyRc);
router.post("/verify", rateLimit, verifyRc);

module.exports = router;