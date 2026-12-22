/**
 * @file Pre-stream upload validation middleware checking authorization, dynamic
 * platform size ceilings, `Content-Length`, and free disk headroom before Multer runs.
 */

const Course = require("../models/Course");
const Enrollment = require("../models/Enrollment");
const PlatformSettings = require("../models/PlatformSettings");
const User = require("../models/User");
const { isAdminRole } = require("./authmiddleware");
const storageService = require("../services/storageService");
const logger = require("../utils/logger");

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
// Allowance for multipart form boundaries/headers on top of the configured max file size.
const MULTIPART_OVERHEAD_BYTES = 1024 * 1024;
// Refuse uploads before streaming if the storage volume drops below 256 MB free.
const MIN_FREE_DISK_BYTES = 256 * 1024 * 1024;
const SUBMISSION_ALLOWED_KINDS = ["document", "image"];

const isValidObjectId = (id) => typeof id === "string" && OBJECT_ID_REGEX.test(id);
const isPublishedOrUnsetCourse = (course) => !course.status || course.status === "published";

/**
 * Computes the staff upload ceiling from the largest configured kind limit
 * (video/document/image) in `PlatformSettings`.
 *
 * @param {object} settings
 * @returns {number} Maximum bytes allowed for a single staff upload.
 */
const computeGlobalCeilingBytes = (settings) => {
    const maxMB = Math.max(
        Number(settings?.maxVideoSizeMB ?? 250),
        Number(settings?.maxDocumentSizeMB ?? 25),
        Number(settings?.maxImageSizeMB ?? 10)
    );
    return maxMB * 1024 * 1024;
};

/**
 * Computes the student submission upload ceiling (documents and images only; excludes video).
 *
 * @param {object} settings
 * @returns {number} Maximum bytes allowed for a single student submission upload.
 */
const computeStudentCeilingBytes = (settings) => {
    const maxMB = Math.max(
        Number(settings?.maxDocumentSizeMB ?? 25),
        Number(settings?.maxImageSizeMB ?? 10)
    );
    return maxMB * 1024 * 1024;
};

/**
 * Rejects obviously oversized uploads via the `Content-Length` header early;
 * chunked/absent headers are still bounded later by the streaming byte meter in `fileController`.
 *
 * @param {import("express").Request} req
 * @param {number} ceilingBytes
 * @returns {boolean}
 */
const exceedsContentLengthCeiling = (req, ceilingBytes) => {
    const rawLength = req.headers["content-length"];
    if (rawLength === undefined) return false;
    const parsedLength = Number(rawLength);
    return Number.isFinite(parsedLength) && parsedLength > ceilingBytes + MULTIPART_OVERHEAD_BYTES;
};

const loadTargetUploadCourse = async (req, res) => {
    const courseId = req.query.courseId;
    if (!isValidObjectId(courseId)) {
        res.status(400).json({ status: "fail", message: "Valid courseId query parameter is required" });
        return null;
    }
    const course = await Course.findById(courseId);
    if (!course) {
        res.status(404).json({ status: "fail", message: "Course not found" });
        return null;
    }
    return course;
};

const verifyCourseUploadAccess = async (req, res) => {
    const course = await loadTargetUploadCourse(req, res);
    if (!course) return null;

    const isOwner = Boolean(course.instructor && course.instructor.equals(req.user._id));
    if (!isAdminRole(req.user.role) && !isOwner) {
        res.status(403).json({ status: "fail", message: "Not authorized to upload media for this course" });
        return null;
    }
    return course;
};

const resolveActiveSubmissionStudent = async (req, res) => {
    const actor = await User.findById(req.user._id).select("_id role isActive");
    if (!actor) {
        res.status(401).json({ status: "fail", message: "User no longer exists" });
        return null;
    }
    if (actor.isActive === false || actor.role !== "student") {
        res.status(403).json({ status: "fail", message: "Not authorized to upload submission files" });
        return null;
    }
    return actor;
};

const verifySubmissionUploadAccess = async (req, res) => {
    const course = await loadTargetUploadCourse(req, res);
    if (!course) return null;

    const actor = await resolveActiveSubmissionStudent(req, res);
    if (!actor) return null;

    const enrolled = isPublishedOrUnsetCourse(course)
        && Boolean(await Enrollment.exists({ user: actor._id, course: course._id }));
    if (!enrolled) {
        res.status(403).json({ status: "fail", message: "You must be enrolled in this published course to upload submission files" });
        return null;
    }
    return course;
};

const checkDiskHeadroomAndDirs = async (res) => {
    await storageService.ensureUploadDirs();
    const freeBytes = await storageService.getFreeBytes();
    if (freeBytes < MIN_FREE_DISK_BYTES) {
        res.status(503).json({ status: "fail", message: "Insufficient storage space available for uploads." });
        return false;
    }
    return true;
};

const buildUploadContext = ({ mode, course, settings, ceilingBytes }) => {
    const maxRequestBytes = ceilingBytes + MULTIPART_OVERHEAD_BYTES;
    if (mode === "submission") {
        return {
            course,
            settings,
            maxFileSizeBytes: ceilingBytes,
            maxRequestBytes,
            mode: "submission",
            allowedKinds: SUBMISSION_ALLOWED_KINDS,
        };
    }
    return {
        course,
        settings,
        globalCeilingBytes: ceilingBytes,
        maxFileSizeBytes: ceilingBytes,
        maxRequestBytes,
        mode: "course",
    };
};

const resolveAccessAndCeiling = async ({ mode, req, res }) => {
    const course = mode === "submission"
        ? await verifySubmissionUploadAccess(req, res)
        : await verifyCourseUploadAccess(req, res);
    if (!course) return null;

    const settings = await PlatformSettings.getSingleton();
    const ceilingBytes = mode === "submission"
        ? computeStudentCeilingBytes(settings)
        : computeGlobalCeilingBytes(settings);
    return { course, settings, ceilingBytes };
};

const rejectLocalUploadInS3Mode = (mode, res) => {
    const message = mode === "submission"
        ? "Direct S3 upload is enabled; use /api/files/submission-presign and /api/files/submission-complete"
        : "Direct S3 upload is enabled; use /api/files/presign and /api/files/complete";
    res.status(400).json({ status: "fail", message });
    return null;
};

const prepareUploadContext = async ({ mode, req, res }) => {
    if (storageService.isS3Driver()) {
        return rejectLocalUploadInS3Mode(mode, res);
    }
    const resolved = await resolveAccessAndCeiling({ mode, req, res });
    if (!resolved) return null;

    if (exceedsContentLengthCeiling(req, resolved.ceilingBytes)) {
        res.status(413).json({ status: "fail", message: "Uploaded file exceeds maximum allowed size." });
        return null;
    }
    if (!(await checkDiskHeadroomAndDirs(res))) return null;
    return buildUploadContext({ mode, ...resolved });
};

/**
 * Creates a pre-stream upload guard for "course" (staff/video+docs+images) or "submission" (student/docs+images).
 *
 * @param {{ mode?: "course"|"submission" }} [options]
 * @returns {import("express").RequestHandler}
 */
const createUploadPrecheck = ({ mode = "course" } = {}) => async (req, res, next) => {
    try {
        const uploadContext = await prepareUploadContext({ mode, req, res });
        if (!uploadContext) return;

        req.uploadContext = uploadContext;
        return next();
    } catch (error) {
        logger.error("Upload precheck error", { error: error?.message, requestId: req.id });
        return res.status(500).json({ status: "error", message: "Failed to prepare upload" });
    }
};

const uploadPrecheckMiddleware = createUploadPrecheck({ mode: "course" });
uploadPrecheckMiddleware.createUploadPrecheck = createUploadPrecheck;

module.exports = uploadPrecheckMiddleware;
