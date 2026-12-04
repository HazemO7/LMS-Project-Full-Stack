const crypto = require("crypto");
const path = require("path");
const multer = require("multer");
const Course = require("../models/Course");
const Enrollment = require("../models/Enrollment");
const FileAsset = require("../models/FileAsset");
const { isAdminRole } = require("../middleware/authmiddleware");
const { withSuperAdminLock } = require("../services/governanceLockService");
const { resolveCurriculumActor } = require("../services/curriculumService");
const storageService = require("../services/storageService");
const fileValidationService = require("../services/fileValidationService");
const mediaTokenService = require("../services/mediaTokenService");
const fileDeliveryService = require("../services/fileDeliveryService");
const { stageAssetsForDeletion } = require("../services/mediaCleanupService");
const AppError = require("../utils/AppError");

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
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

const shouldUnlinkPromotedFile = async (storageKey) => {
    if (!storageKey) return true;
    try {
        return !(await FileAsset.exists({ storageKey }));
    } catch {
        return false;
    }
};

const cleanupFailedUploadPaths = async ({ promoted, tmpPath, promotedPath, storageKey }) => {
    if (!promoted && tmpPath) {
        await storageService.safeUnlink(tmpPath).catch(() => {});
    }
    if (promotedPath && (await shouldUnlinkPromotedFile(storageKey))) {
        await storageService.safeUnlink(promotedPath).catch(() => {});
    }
};

const shouldCleanupAbortedTemp = (req, res, state) => {
    if (state.promoted || res.writableFinished) return false;
    return Boolean(req.uploadTmpPath);
};

const attachUploadAbortCleanup = (req, res, state) => {
    res.on("close", () => {
        if (shouldCleanupAbortedTemp(req, res, state)) {
            storageService.safeUnlink(req.uploadTmpPath).catch(() => {});
        }
    });
};

const resolveUploadTmpPath = (req) => {
    if (req.uploadTmpPath) return req.uploadTmpPath;
    return req.file ? req.file.path : null;
};

const mapUploadError = (error) => {
    if (!error) return error;
    if (error.name === "MulterError" && error.code === "LIMIT_PART_COUNT") {
        return new AppError("Too many multipart parts.", 400);
    }
    if (error.code === "ENOSPC") {
        return new AppError("Storage volume is full.", 503);
    }
    return error;
};

const isCourseUploadOwnerOrAdmin = (course, user) => {
    if (isAdminRole(user.role)) return true;
    return Boolean(course.instructor && course.instructor.equals(user._id));
};

const persistValidatedAsset = (req, validated, storageKey) =>
    withSuperAdminLock(async () => {
        const { actor, error: actorError } = await resolveCurriculumActor(req.user._id, true);
        if (actorError) throw new AppError(actorError.body.message, actorError.status);

        const course = await Course.findById(req.uploadContext.course._id).select("_id instructor");
        if (!course) throw new AppError("Course not found", 404);
        if (!isCourseUploadOwnerOrAdmin(course, actor)) {
            throw new AppError("Not authorized to upload media for this course", 403);
        }
        return FileAsset.create({
            course: course._id,
            uploadedBy: actor._id,
            status: "pending",
            visibility: "enrolled",
            kind: validated.kind,
            originalName: validated.originalName,
            storageKey,
            mimeType: validated.mimeType,
            size: req.file.size,
        });
    });

const finalizeValidatedUpload = async (req, state) => {
    const tmpPath = resolveUploadTmpPath(req);
    const validated = await fileValidationService.validateUploadedFile({
        tmpPath,
        originalName: req.file.originalname,
        size: req.file.size,
        settings: req.uploadContext.settings,
    });
    const storageKey = `${crypto.randomUUID()}${validated.ext}`;
    state.storageKey = storageKey;
    state.promotedPath = await storageService.promoteTempFile(tmpPath, storageKey);
    state.promoted = true;

    return persistValidatedAsset(req, validated, storageKey);
};

/**
 * Streams a single file upload to UPLOAD_ROOT/tmp, validates magic bytes & kind limits,
 * promotes atomically to UPLOAD_ROOT/files, and cleans up .tmp/orphan files on failure.
 */
const uploadFile = async (req, res, next) => {
    const state = { promoted: false, promotedPath: null, storageKey: null };
    attachUploadAbortCleanup(req, res, state);

    try {
        const uploadMiddleware = createTempDiskUpload(req.uploadContext.globalCeilingBytes);
        await runMulterMiddleware(req, res, uploadMiddleware);
        if (!req.file) {
            await cleanupFailedUploadPaths({ promoted: false, tmpPath: req.uploadTmpPath, promotedPath: null, storageKey: null });
            return res.status(400).json({ status: "fail", message: "No file uploaded" });
        }

        const asset = await finalizeValidatedUpload(req, state);
        return res.status(201).json({ status: "success", data: buildPublicAssetResponse(asset) });
    } catch (error) {
        await cleanupFailedUploadPaths({
            promoted: state.promoted,
            tmpPath: resolveUploadTmpPath(req),
            promotedPath: state.promotedPath,
            storageKey: state.storageKey,
        });
        return next(mapUploadError(error));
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

/**
 * Serves public published thumbnails or cookie-authorized media with Range pre-validation.
 */
const getFile = async (req, res, next) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ status: "fail", message: "Invalid file ID" });
        }

        const asset = await FileAsset.findById(req.params.id).populate("course", "status instructor thumbnail").lean();
        if (fileDeliveryService.isAssetUnavailable(asset)) {
            return res.status(404).json({ status: "fail", message: "File not found" });
        }

        const isPublic = fileDeliveryService.isPublicPublishedThumbnail(asset);
        const authErr = fileDeliveryService.authorizeFileAccess(req, asset, isPublic);
        if (authErr) return res.status(authErr.status).json({ status: "fail", message: authErr.message });

        return fileDeliveryService.streamValidatedFile({ req, res, asset, isPublic });
    } catch (error) {
        return next(error);
    }
};

const isUploaderOrAdmin = (asset, actor) => {
    if (isAdminRole(actor.role)) return true;
    return Boolean(asset.uploadedBy && asset.uploadedBy.equals(actor._id));
};

const executePendingFileDelete = async (req) => {
    const { actor, error: actorError } = await resolveCurriculumActor(req.user._id, true);
    if (actorError) return actorError;

    const asset = await FileAsset.findById(req.params.id);
    if (!asset || asset.status === "deleting") {
        return { status: 404, body: { status: "fail", message: "File not found" } };
    }
    if (!isUploaderOrAdmin(asset, actor)) {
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
