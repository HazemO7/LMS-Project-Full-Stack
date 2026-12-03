const crypto = require("crypto");
const path = require("path");
const multer = require("multer");
const Course = require("../models/Course");
const Enrollment = require("../models/Enrollment");
const FileAsset = require("../models/FileAsset");
const { isAdminRole } = require("../middleware/authmiddleware");
const { MEDIA_COOKIE_NAME } = require("../services/authService");
const { withSuperAdminLock } = require("../services/governanceLockService");
const { resolveCurriculumActor } = require("../services/curriculumService");
const storageService = require("../services/storageService");
const fileValidationService = require("../services/fileValidationService");
const mediaTokenService = require("../services/mediaTokenService");
const { stageAssetsForDeletion } = require("../services/mediaCleanupService");
const { prevalidateRange, buildContentDisposition } = require("../utils/rangePrevalidation");
const AppError = require("../utils/AppError");
const logger = require("../utils/logger");

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const CLIENT_ABORT_CODES = new Set(["ECONNABORTED", "EPIPE", "ECONNRESET"]);
const CONFLICTING_SEND_HEADERS = [
    "Content-Type",
    "Content-Disposition",
    "Accept-Ranges",
    "ETag",
    "Last-Modified",
    "Content-Security-Policy",
];

const isValidObjectId = (id) => typeof id === "string" && OBJECT_ID_REGEX.test(id);

const buildPublicAssetResponse = (asset) => ({
    _id: asset._id,
    course: asset.course,
    kind: asset.kind,
    visibility: asset.visibility,
    originalName: asset.originalName,
    mimeType: asset.mimeType,
    size: asset.size,
    status: asset.status,
});

const createTempDiskUpload = (globalCeilingBytes) => {
    const storage = multer.diskStorage({
        destination: (req, file, cb) => cb(null, storageService.getTmpDir()),
        filename: (req, file, cb) => {
            const tmpName = `${crypto.randomUUID()}.tmp`;
            req.uploadTmpPath = path.join(storageService.getTmpDir(), tmpName);
            cb(null, tmpName);
        },
    });
    return multer({
        storage,
        defParamCharset: "utf8",
        limits: { fileSize: globalCeilingBytes, files: 1, fields: 0, parts: 1 },
    }).single("file");
};

const runMulterMiddleware = (req, res, uploadMiddleware) =>
    new Promise((resolve, reject) => {
        uploadMiddleware(req, res, (err) => {
            if (err) return reject(err);
            return resolve();
        });
    });

const cleanupFailedUploadPaths = async ({ promoted, tmpPath, promotedPath }) => {
    if (!promoted && tmpPath) {
        await storageService.safeUnlink(tmpPath).catch(() => {});
    }
    if (promotedPath) {
        await storageService.safeUnlink(promotedPath).catch(() => {});
    }
};

const finalizeValidatedUpload = async (req, state) => {
    const tmpPath = req.uploadTmpPath || req.file.path;
    const validated = await fileValidationService.validateUploadedFile({
        tmpPath,
        originalName: req.file.originalname,
        size: req.file.size,
        settings: req.uploadContext.settings,
    });
    const storageKey = `${crypto.randomUUID()}${validated.ext}`;
    state.promotedPath = await storageService.promoteTempFile(tmpPath, storageKey);
    state.promoted = true;

    return FileAsset.create({
        course: req.uploadContext.course._id,
        uploadedBy: req.user._id,
        status: "pending",
        visibility: "enrolled",
        kind: validated.kind,
        originalName: validated.originalName,
        storageKey,
        mimeType: validated.mimeType,
        size: req.file.size,
    });
};

/**
 * Streams a single file upload to UPLOAD_ROOT/tmp, validates magic bytes & kind limits,
 * promotes atomically to UPLOAD_ROOT/files, and cleans up .tmp/orphan files on failure.
 */
const uploadFile = async (req, res, next) => {
    const state = { promoted: false, promotedPath: null };
    res.on("close", () => {
        if (!state.promoted && !res.writableFinished && req.uploadTmpPath) {
            storageService.safeUnlink(req.uploadTmpPath).catch(() => {});
        }
    });

    try {
        const uploadMiddleware = createTempDiskUpload(req.uploadContext.globalCeilingBytes);
        await runMulterMiddleware(req, res, uploadMiddleware);
        if (!req.file) {
            await cleanupFailedUploadPaths({ promoted: false, tmpPath: req.uploadTmpPath, promotedPath: null });
            return res.status(400).json({ status: "fail", message: "No file uploaded" });
        }

        const asset = await finalizeValidatedUpload(req, state);
        return res.status(201).json({ status: "success", data: buildPublicAssetResponse(asset) });
    } catch (error) {
        await cleanupFailedUploadPaths({
            promoted: state.promoted,
            tmpPath: req.uploadTmpPath || req.file?.path,
            promotedPath: state.promotedPath,
        });
        if (error?.name === "MulterError" && error.code === "LIMIT_PART_COUNT") {
            return next(new AppError("Too many multipart parts.", 400));
        }
        if (error?.code === "ENOSPC") {
            return next(new AppError("Storage volume is full.", 503));
        }
        return next(error);
    }
};

const canCreateCourseMediaSession = async (user, course) => {
    if (isAdminRole(user.role)) return true;
    if (user.role === "instructor") {
        return Boolean(course.instructor && course.instructor.equals(user._id));
    }
    if (user.role === "student") {
        if (course.status && course.status !== "published") return false;
        return Boolean(await Enrollment.exists({ user: user._id, course: course._id }));
    }
    return false;
};

/**
 * Issues or refreshes a shared Path=/api/files HttpOnly cookie granting media access for a course.
 */
const createMediaSession = async (req, res, next) => {
    try {
        const courseId = req.body?.courseId;
        if (!isValidObjectId(courseId)) {
            return res.status(400).json({ status: "fail", message: "Valid courseId is required" });
        }

        const course = await Course.findById(courseId).select("_id status instructor");
        if (!course) {
            return res.status(404).json({ status: "fail", message: "Course not found" });
        }

        const allowed = await canCreateCourseMediaSession(req.user, course);
        if (!allowed) {
            return res.status(403).json({ status: "fail", message: "Not authorized to access media for this course" });
        }

        const sessionData = mediaTokenService.issueMediaSessionCookie(req, res, req.user, course._id);
        return res.status(200).json({ status: "success", data: sessionData });
    } catch (error) {
        return next(error);
    }
};

const isPublicPublishedThumbnail = (asset) =>
    asset.status === "attached"
    && asset.visibility === "public"
    && (!asset.course.status || asset.course.status === "published");

const isRoleAllowedForAttachedAsset = (decoded, asset) => {
    if (isAdminRole(decoded.role)) return true;
    if (decoded.role === "instructor") {
        return Boolean(asset.course.instructor && String(asset.course.instructor) === decoded.userId);
    }
    if (decoded.role === "student") {
        return !asset.course.status || asset.course.status === "published";
    }
    return false;
};

const checkAssetRoleOrPendingAccess = (decoded, asset) => {
    if (asset.status === "pending") {
        const allowedPending = decoded.userId === String(asset.uploadedBy) || isAdminRole(decoded.role);
        return allowedPending ? null : { status: 403, message: "Access denied for pending media asset" };
    }
    if (!isRoleAllowedForAttachedAsset(decoded, asset)) {
        return { status: 403, message: "Access denied for this course media" };
    }
    return null;
};

const authorizeProtectedAssetRequest = (req, asset) => {
    const decoded = mediaTokenService.verifyMediaToken(req.cookies?.[MEDIA_COOKIE_NAME]);
    if (!decoded) {
        return { status: 401, message: "Media session required" };
    }
    req.user = { id: decoded.userId };

    if (!mediaTokenService.hasActiveCourseGrant(decoded, asset.course._id)) {
        return { status: 403, message: "Access denied for this course media" };
    }
    return checkAssetRoleOrPendingAccess(decoded, asset);
};

const authorizeFileAccess = (req, asset, isPublic) => {
    if (isPublic) return null;
    return authorizeProtectedAssetRequest(req, asset);
};

const buildDeliveryHeaders = (asset, isPublic, isDownload) => {
    const cacheControl = isPublic ? "public, max-age=300" : "private, no-store";
    const headers = {
        "Content-Type": asset.mimeType,
        "Content-Disposition": buildContentDisposition(asset.originalName, isDownload),
        "Cache-Control": cacheControl,
        "Accept-Ranges": "bytes",
        "X-Content-Type-Options": "nosniff",
    };
    if (asset.mimeType === "application/pdf") {
        headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'self'; object-src 'self'";
    }
    return { headers, cacheControl };
};

const stripStreamHeaders = (res, keepContentRange) => {
    for (const header of CONFLICTING_SEND_HEADERS) {
        res.removeHeader(header);
    }
    if (!keepContentRange) {
        res.removeHeader("Content-Range");
    }
};

const SEND_ERROR_MESSAGES = {
    416: "Range Not Satisfiable",
    404: "File not found",
    403: "Access denied",
};

const resolveSendErrorStatus = (err) => {
    if (err.statusCode) return err.statusCode;
    if (err.status) return err.status;
    return err.code === "ENOENT" ? 404 : 500;
};

const handleSendFileError = ({ err, req, res, size, cacheControl }) => {
    if (!err || CLIENT_ABORT_CODES.has(err.code)) return;
    if (res.headersSent) {
        logger.error("Post-header file stream error", {
            error: err.message,
            code: err.code,
            fileId: req.params.id,
            requestId: req.id,
        });
        res.destroy(err);
        return;
    }

    const status = resolveSendErrorStatus(err);
    stripStreamHeaders(res, status === 416);

    if (status === 416) {
        res.set("Cache-Control", cacheControl);
        res.set("Content-Range", `bytes */${size}`);
    }
    if (SEND_ERROR_MESSAGES[status]) {
        res.status(status).json({ status: "fail", message: SEND_ERROR_MESSAGES[status] });
        return;
    }

    logger.error("Unexpected file stream error", {
        error: err.message,
        code: err.code,
        fileId: req.params.id,
        requestId: req.id,
    });
    res.status(500).json({ status: "error", message: "Failed to stream file" });
};

const streamValidatedFile = ({ req, res, asset, isPublic }) => {
    const { headers, cacheControl } = buildDeliveryHeaders(asset, isPublic, req.query.download === "1");
    const rangeResult = prevalidateRange(req, asset.size);
    if (rangeResult.action === "unsatisfiable") {
        res.set("Cache-Control", cacheControl);
        res.set("Content-Range", rangeResult.contentRange);
        return res.status(416).json({ status: "fail", message: "Range Not Satisfiable" });
    }

    const safePath = storageService.resolveSafeFilePath(asset.storageKey);
    return res.sendFile(
        path.basename(safePath),
        { root: storageService.getFilesDir(), dotfiles: "deny", index: false, cacheControl: false, headers },
        (err) => handleSendFileError({ err, req, res, size: asset.size, cacheControl })
    );
};

/**
 * Serves public published thumbnails or cookie-authorized media with Range pre-validation.
 */
const getFile = async (req, res, next) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ status: "fail", message: "Invalid file ID" });
        }

        const asset = await FileAsset.findById(req.params.id).populate("course", "status instructor").lean();
        if (!asset || asset.status === "deleting" || !asset.course) {
            return res.status(404).json({ status: "fail", message: "File not found" });
        }

        const isPublic = isPublicPublishedThumbnail(asset);
        const authErr = authorizeFileAccess(req, asset, isPublic);
        if (authErr) return res.status(authErr.status).json({ status: "fail", message: authErr.message });

        return streamValidatedFile({ req, res, asset, isPublic });
    } catch (error) {
        return next(error);
    }
};

const executePendingFileDelete = async (req) => {
    const { actor, error: actorError } = await resolveCurriculumActor(req.user._id, true);
    if (actorError) return actorError;

    const asset = await FileAsset.findById(req.params.id);
    if (!asset || asset.status === "deleting") {
        return { status: 404, body: { status: "fail", message: "File not found" } };
    }

    const isUploader = Boolean(asset.uploadedBy && asset.uploadedBy.equals(actor._id));
    if (!isAdminRole(actor.role) && !isUploader) {
        return { status: 403, body: { status: "fail", message: "Not authorized to delete this file" } };
    }
    if (asset.status === "attached") {
        return { status: 409, body: { status: "fail", message: "Cannot delete an attached file" } };
    }

    await stageAssetsForDeletion([asset]);
    return { status: 200, body: { status: "success", message: "File deleted successfully" } };
};

/**
 * Deletes an unattached pending FileAsset post-commit via PendingDeletion.
 */
const deleteFile = async (req, res, next) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ status: "fail", message: "Invalid file ID" });
        }
        const outcome = await withSuperAdminLock(() => executePendingFileDelete(req));
        return res.status(outcome.status).json(outcome.body);
    } catch (error) {
        return next(error);
    }
};

module.exports = {
    uploadFile,
    createMediaSession,
    getFile,
    deleteFile,
};
