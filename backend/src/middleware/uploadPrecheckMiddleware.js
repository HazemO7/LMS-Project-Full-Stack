const Course = require("../models/Course");
const PlatformSettings = require("../models/PlatformSettings");
const { isAdminRole } = require("./authmiddleware");
const storageService = require("../services/storageService");
const logger = require("../utils/logger");

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const MULTIPART_OVERHEAD_BYTES = 1024 * 1024;
const MIN_FREE_DISK_BYTES = 256 * 1024 * 1024;

const isValidObjectId = (id) => typeof id === "string" && OBJECT_ID_REGEX.test(id);

const computeGlobalCeilingBytes = (settings) => {
    const maxMB = Math.max(
        Number(settings?.maxVideoSizeMB ?? 250),
        Number(settings?.maxDocumentSizeMB ?? 25),
        Number(settings?.maxImageSizeMB ?? 10)
    );
    return maxMB * 1024 * 1024;
};

const exceedsContentLengthCeiling = (req, globalCeilingBytes) => {
    const rawLength = req.headers["content-length"];
    if (rawLength === undefined) return false;
    const parsedLength = Number(rawLength);
    return Number.isFinite(parsedLength) && parsedLength > globalCeilingBytes + MULTIPART_OVERHEAD_BYTES;
};

const verifyUploadCourseAccess = async (req, res) => {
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
    const isOwner = Boolean(course.instructor && course.instructor.equals(req.user._id));
    if (!isAdminRole(req.user.role) && !isOwner) {
        res.status(403).json({ status: "fail", message: "Not authorized to upload media for this course" });
        return null;
    }
    return course;
};

/**
 * Validates upload ownership, size ceiling, directory readiness, and free disk headroom before multer runs.
 */
const uploadPrecheckMiddleware = async (req, res, next) => {
    try {
        const course = await verifyUploadCourseAccess(req, res);
        if (!course) return;

        const settings = await PlatformSettings.getSingleton();
        const globalCeilingBytes = computeGlobalCeilingBytes(settings);
        if (exceedsContentLengthCeiling(req, globalCeilingBytes)) {
            return res.status(413).json({ status: "fail", message: "Uploaded file exceeds maximum allowed size." });
        }

        await storageService.ensureUploadDirs();
        const freeBytes = await storageService.getFreeBytes();
        if (freeBytes < MIN_FREE_DISK_BYTES) {
            return res.status(503).json({ status: "fail", message: "Insufficient storage space available for uploads." });
        }

        req.uploadContext = { course, settings, globalCeilingBytes };
        return next();
    } catch (error) {
        logger.error("Upload precheck error", { error: error?.message, requestId: req.id });
        return res.status(500).json({ status: "error", message: "Failed to prepare upload" });
    }
};

module.exports = uploadPrecheckMiddleware;
