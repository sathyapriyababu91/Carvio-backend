
const express = require("express");

const router = express.Router();

const upload = require("../middleware/upload.middleware");
const { verifyVehicleVideo } = require("../controller/vehicleVideo.controller");

router.post("/video", upload.single("video"), verifyVehicleVideo);

module.exports = router;
