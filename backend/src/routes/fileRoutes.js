/**
 * @file Protected media upload, session cookie, streaming delivery, and deletion router
 * mounted at `/api/files`.
 */
const express = require("express");
const router = express.Router();

const fileController = require("../controllers/fileController");
const { protect, authorize } = require("../middleware/authmiddleware");
const {
    uploadLimiter,
    mediaSessionLimiter,
    submissionUploadLimiter,
} = require("../middleware/rateLimiter");
const uploadPrecheckMiddleware = require("../middleware/uploadPrecheckMiddleware");

// Static POST routes (`/upload`, `/submission-upload`, `/session`) precede wildcard `/:id`.
router.post(
    "/upload",
    protect,
    authorize("super_admin", "admin", "instructor"),
    uploadLimiter,
    uploadPrecheckMiddleware,
    fileController.uploadFile
);

router.post(
    "/submission-upload",
    protect,
    authorize("student"),
    submissionUploadLimiter,
    uploadPrecheckMiddleware.createUploadPrecheck({ mode: "submission" }),
    fileController.uploadSubmissionFile
);

router.post("/session", protect, mediaSessionLimiter, fileController.createMediaSession);
// Omits `protect` so `<video>`/`<img>`/download requests authenticate inside `fileController.getFile`
// using the HttpOnly `lms_media` cookie issued by `POST /api/files/session`.
router.get("/:id", fileController.getFile);
router.delete(
    "/:id",
    protect,
    authorize("super_admin", "admin", "instructor", "student"),
    fileController.deleteFile
);

/**
 * Express router for `/api/files`.
 * Staff uploads use default `uploadPrecheckMiddleware` + `uploadLimiter`; student submission uploads
 * use `{ mode: "submission" }` precheck + `submissionUploadLimiter`; deletion checks ownership downstream.
 *
 * @type {import("express").Router}
 */
module.exports = router;
