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
    uploadCompleteLimiter,
    mediaSessionLimiter,
    submissionUploadLimiter,
    submissionCompleteLimiter,
} = require("../middleware/rateLimiter");
const uploadPrecheckMiddleware = require("../middleware/uploadPrecheckMiddleware");
const {
    presignUploadSchema,
    completeUploadSchema,
    validateUploadBody,
} = require("../validators/fileUploadValidator");

// Static routes (`/config`, `/presign`, `/complete`, `/upload`, `/submission-*`, `/session`) precede wildcard `/:id`.
router.get("/config", protect, fileController.getUploadConfig);

router.post(
    "/presign",
    protect,
    authorize("super_admin", "admin", "instructor"),
    uploadLimiter,
    validateUploadBody(presignUploadSchema),
    fileController.presignUpload
);

router.post(
    "/complete",
    protect,
    authorize("super_admin", "admin", "instructor"),
    uploadCompleteLimiter,
    validateUploadBody(completeUploadSchema),
    fileController.completeUpload
);

router.post(
    "/submission-presign",
    protect,
    authorize("student"),
    submissionUploadLimiter,
    validateUploadBody(presignUploadSchema),
    fileController.presignSubmissionUpload
);

router.post(
    "/submission-complete",
    protect,
    authorize("student"),
    submissionCompleteLimiter,
    validateUploadBody(completeUploadSchema),
    fileController.completeSubmissionUpload
);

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
