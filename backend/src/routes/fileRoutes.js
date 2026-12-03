const express = require("express");
const router = express.Router();

const fileController = require("../controllers/fileController");
const { protect, authorize } = require("../middleware/authmiddleware");
const { uploadLimiter, mediaSessionLimiter } = require("../middleware/rateLimiter");
const uploadPrecheckMiddleware = require("../middleware/uploadPrecheckMiddleware");

router.post(
    "/upload",
    protect,
    authorize("super_admin", "admin", "instructor"),
    uploadLimiter,
    uploadPrecheckMiddleware,
    fileController.uploadFile
);

router.post("/session", protect, mediaSessionLimiter, fileController.createMediaSession);
router.get("/:id", fileController.getFile);
router.delete("/:id", protect, authorize("super_admin", "admin", "instructor"), fileController.deleteFile);

module.exports = router;
