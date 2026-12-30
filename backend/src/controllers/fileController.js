/**
 * @file HTTP handlers for streamed file uploads, media session cookie minting,
 * authenticated file delivery, and two-phase pending asset deletion.
 */

const crypto = require("crypto");
const path = require("path");
const { Transform } = require("stream");
const multer = require("multer");
const Course = require("../models/Course");
const ConsumedUploadTicket = require("../models/ConsumedUploadTicket");
const Enrollment = require("../models/Enrollment");
const FileAsset = require("../models/FileAsset");
const User = require("../models/User");
const { isAdminRole } = require("../middleware/authmiddleware");
const {
    withSuperAdminLock,
    runOptionalTransaction,
} = require("../services/governanceLockService");
const { resolveCurriculumActor } = require("../services/curriculumService");
const storageService = require("../services/storageService");
const fileValidationService = require("../services/fileValidationService");
const mediaTokenService = require("../services/mediaTokenService");
const fileDeliveryService = require("../services/fileDeliveryService");
const directUploadService = require("../services/directUploadService");
const { stageAssetsForDeletion } = require("../services/mediaCleanupService");
const AppError = require("../utils/AppError");

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const STAFF_ROLES = new Set(["instructor", "admin", "super_admin"]);
// Spare headroom for multipart headers/boundaries beyond the raw file size limit.
const MULTIPART_OVERHEAD_BYTES = 1024 * 1024;
// After rejecting an oversized upload, cap drained tail bytes before cutting off the socket.
const OVERFLOW_DRAIN_CAP_BYTES = 512 * 1024;
const OVERFLOW_CUTOFF_FAST_MS = 20;
const OVERFLOW_CUTOFF_IDLE_MS = 100;

const isValidObjectId = (id) => typeof id === "string" && OBJECT_ID_REGEX.test(id);
const isPublishedOrUnsetCourse = (course) => !course.status || course.status === "published";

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

const createUploadSizeLimitError = () =>
    new AppError("Uploaded file exceeds maximum allowed size.", 413);

const armOverflowCutoffTimer = (budgetState, delayMs) => {
    if (budgetState.settled) return;
    if (budgetState.cutoffTimer) clearTimeout(budgetState.cutoffTimer);
    budgetState.cutoffTimer = setTimeout(() => {
        budgetState.onCutoff(budgetState.limitError);
    }, delayMs);
    budgetState.cutoffTimer.unref?.();
};

const attachPostLimitDrainWatch = (req, budgetState) => {
    const onData = (chunk) => {
        budgetState.overflowBytes += chunk.length;
        if (!budgetState.fastCutoffArmed && budgetState.overflowBytes > OVERFLOW_DRAIN_CAP_BYTES) {
            budgetState.fastCutoffArmed = true;
            armOverflowCutoffTimer(budgetState, OVERFLOW_CUTOFF_FAST_MS);
        }
    };
    budgetState.cleanupDrainWatch = () => req.removeListener("data", onData);
    req.on("data", onData);
};

/**
 * Stops piping an oversized request into Busboy and arms a brief drain/cutoff timer
 * so the client can read the 413 response without buffering the entire rejected body.
 *
 * @param {import("express").Request} req
 * @param {import("stream").Transform} meter
 * @param {import("stream").Writable} busboy
 * @param {object} budgetState
 * @returns {void}
 */
const tripRequestByteBudget = (req, meter, busboy, budgetState) => {
    if (budgetState.exceeded) return;
    budgetState.exceeded = true;
    budgetState.limitError = createUploadSizeLimitError();
    req.unpipe(meter);
    meter.unpipe(busboy);
    attachPostLimitDrainWatch(req, budgetState);
    armOverflowCutoffTimer(budgetState, OVERFLOW_CUTOFF_IDLE_MS);
    busboy.destroy(budgetState.limitError);
};

const destroyMeterOnAbort = (req, meter) => {
    if (!req.complete && !meter.destroyed) meter.destroy();
};

/**
 * Wraps the incoming request stream in a byte-counting Transform before Busboy
 * so chunked uploads without an honest `Content-Length` still enforce `maxRequestBytes`.
 *
 * @param {number} maxRequestBytes
 * @param {object} budgetState
 * @returns {(req: import("express").Request, busboy: import("stream").Writable) => void}
 */
const createBudgetedStreamHandler = (maxRequestBytes, budgetState) => (req, busboy) => {
    if (!Number.isFinite(maxRequestBytes)) {
        req.pipe(busboy);
        return;
    }
    const meter = new Transform({
        transform(chunk, _encoding, callback) {
            budgetState.receivedBytes += chunk.length;
            if (budgetState.receivedBytes <= maxRequestBytes) {
                callback(null, chunk);
                return;
            }
            tripRequestByteBudget(req, meter, busboy, budgetState);
            callback();
        },
    });
    req.once("close", () => destroyMeterOnAbort(req, meter));
    req.pipe(meter);
    meter.pipe(busboy);
};

const createTempDiskUpload = (maxFileSizeBytes, streamHandler) => {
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
        limits: { fileSize: maxFileSizeBytes, files: 1, fields: 0, parts: 1 },
        streamHandler,
    }).single("file");
};

const clearBudgetWatchers = (budgetState) => {
    budgetState.settled = true;
    if (budgetState.cutoffTimer) {
        clearTimeout(budgetState.cutoffTimer);
        budgetState.cutoffTimer = null;
    }
    if (budgetState.cleanupDrainWatch) {
        budgetState.cleanupDrainWatch();
        budgetState.cleanupDrainWatch = null;
    }
};

/**
 * Runs a single-file Multer disk upload under both file-size and total-request byte limits.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {number} ceilingBytes
 * @param {number} maxRequestBytes
 * @returns {Promise<void>}
 */
const runMulterMiddleware = (req, res, ceilingBytes, maxRequestBytes) =>
    new Promise((resolve, reject) => {
        const budgetState = {
            receivedBytes: 0,
            overflowBytes: 0,
            exceeded: false,
            fastCutoffArmed: false,
            settled: false,
            cutoffTimer: null,
            cleanupDrainWatch: null,
            limitError: null,
            onCutoff: null,
        };
        const settle = (err) => {
            if (budgetState.settled) return;
            clearBudgetWatchers(budgetState);
            if (err) return reject(err);
            return resolve();
        };
        budgetState.onCutoff = settle;
        const streamHandler = createBudgetedStreamHandler(maxRequestBytes, budgetState);
        const uploadMiddleware = createTempDiskUpload(ceilingBytes, streamHandler);
        uploadMiddleware(req, res, settle);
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

/**
 * Persists a validated staff media asset under `withSuperAdminLock` so course ownership
 * and actor status cannot change between validation and DB insertion.
 *
 * @param {import("express").Request} req
 * @param {object} validated
 * @param {string} storageKey
 * @returns {Promise<import("mongoose").Document>}
 */
const recordConsumedTicket = async (ticketId, ticketExpiresAt) => {
    if (!ticketId || !ticketExpiresAt) return;
    await ConsumedUploadTicket.create({ _id: ticketId, expiresAt: ticketExpiresAt });
};

const persistCourseAssetRecord = ({ req, courseId, size, validated, storageKey, ticketId, ticketExpiresAt }) =>
    withSuperAdminLock(async () => {
        const { actor, error: actorError } = await resolveCurriculumActor(req.user._id, true);
        if (actorError) throw new AppError(actorError.body.message, actorError.status);

        const course = await Course.findById(courseId).select("_id instructor");
        if (!course) throw new AppError("Course not found", 404);
        if (!isCourseUploadOwnerOrAdmin(course, actor)) {
            throw new AppError("Not authorized to upload media for this course", 403);
        }
        const asset = await FileAsset.create({
            course: course._id,
            uploadedBy: actor._id,
            status: "pending",
            visibility: "enrolled",
            kind: validated.kind,
            originalName: validated.originalName,
            storageKey,
            mimeType: validated.mimeType,
            size,
        });
        await recordConsumedTicket(ticketId, ticketExpiresAt);
        return asset;
    });

const persistValidatedAsset = (req, validated, storageKey) =>
    persistCourseAssetRecord({
        req,
        courseId: req.uploadContext.course._id,
        size: req.file.size,
        validated,
        storageKey,
    });

const resolveActiveStudentForUpload = async (userId) => {
    const actor = await User.findById(userId).select("_id role isActive");
    if (!actor) throw new AppError("User no longer exists", 401);
    if (actor.isActive === false || actor.role !== "student") {
        throw new AppError("Not authorized to upload submission files", 403);
    }
    return actor;
};

const loadPublishedUploadCourse = async (courseId) => {
    const course = await Course.findById(courseId).select("_id status");
    if (!course) throw new AppError("Course not found", 404);
    if (!isPublishedOrUnsetCourse(course)) {
        throw new AppError("Course is not currently available", 403);
    }
    return course;
};

/**
 * Confirms the course is published and fences the enrollment row with a write
 * inside the transaction so concurrent unenrollment conflicts cleanly.
 *
 * @param {import("mongoose").Types.ObjectId|string} actorId
 * @param {import("mongoose").Types.ObjectId|string} courseId
 * @returns {Promise<import("mongoose").Document>}
 */
const verifySubmissionEnrollment = async (actorId, courseId) => {
    const course = await loadPublishedUploadCourse(courseId);
    const fenced = await Enrollment.updateOne(
        { user: actorId, course: course._id },
        { $set: { updatedAt: new Date() } }
    );
    if (!fenced.matchedCount) {
        throw new AppError("You must be enrolled to upload submission files", 403);
    }
    return course;
};

/**
 * Post-insert compensation check used when running without multi-document transactions
 * (non-production standalone MongoDB); deletes the asset if eligibility raced away.
 *
 * @param {import("mongoose").Types.ObjectId|string} assetId
 * @param {import("mongoose").Types.ObjectId|string} actorId
 * @param {import("mongoose").Types.ObjectId|string} courseId
 * @returns {Promise<void>}
 */
const verifyStandaloneSubmissionAsset = async (assetId, actorId, courseId, ticketId) => {
    try {
        await resolveActiveStudentForUpload(actorId);
        await loadPublishedUploadCourse(courseId);
        const enrolled = await Enrollment.exists({ user: actorId, course: courseId });
        if (!enrolled) {
            throw new AppError("You must be enrolled to upload submission files", 403);
        }
    } catch (error) {
        await FileAsset.deleteOne({ _id: assetId }).catch(() => {});
        if (ticketId) await ConsumedUploadTicket.deleteOne({ _id: ticketId }).catch(() => {});
        throw error;
    }
};

const persistSubmissionAssetRecord = ({ req, courseId, size, validated, storageKey, ticketId, ticketExpiresAt }) =>
    runOptionalTransaction(async (session) => {
        const actor = await resolveActiveStudentForUpload(req.user._id);
        const course = await verifySubmissionEnrollment(actor._id, courseId);
        const asset = await FileAsset.create({
            course: course._id,
            uploadedBy: actor._id,
            status: "pending",
            visibility: "submission",
            kind: validated.kind,
            originalName: validated.originalName,
            storageKey,
            mimeType: validated.mimeType,
            size,
        });
        await recordConsumedTicket(ticketId, ticketExpiresAt);
        if (!session) {
            await verifyStandaloneSubmissionAsset(asset._id, actor._id, course._id, ticketId);
        }
        return asset;
    });

const persistSubmissionAsset = (req, validated, storageKey) =>
    persistSubmissionAssetRecord({
        req,
        courseId: req.uploadContext.course._id,
        size: req.file.size,
        validated,
        storageKey,
    });

/**
 * Validates magic bytes and policy limits, promotes the temp file into final storage,
 * and delegates DB record creation to `persistFn`.
 *
 * @param {import("express").Request} req
 * @param {{ promoted: boolean, promotedPath: string|null, storageKey: string|null }} state
 * @param {Function} persistFn
 * @returns {Promise<import("mongoose").Document>}
 */
const finalizeValidatedUpload = async (req, state, persistFn) => {
    const tmpPath = resolveUploadTmpPath(req);
    const validated = await fileValidationService.validateUploadedFile({
        tmpPath,
        originalName: req.file.originalname,
        size: req.file.size,
        settings: req.uploadContext.settings,
        allowedKinds: req.uploadContext.allowedKinds,
    });
    const storageKey = `${crypto.randomUUID()}${validated.ext}`;
    state.storageKey = storageKey;
    state.promotedPath = await storageService.promoteTempFile(tmpPath, storageKey);
    state.promoted = true;

    return persistFn(req, validated, storageKey);
};

const resolveUploadCeilings = (uploadContext) => {
    const ceilingBytes = uploadContext.maxFileSizeBytes ?? uploadContext.globalCeilingBytes;
    const maxRequestBytes = uploadContext.maxRequestBytes ?? (ceilingBytes + MULTIPART_OVERHEAD_BYTES);
    return { ceilingBytes, maxRequestBytes };
};

/**
 * Pause unread bytes and close the connection after replying on early upload errors
 * so keep-alive sockets are not poisoned by an unconsumed multipart body.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {void}
 */
const ensureEarlyErrorConnectionClose = (req, res) => {
    if (req.readableEnded || req.destroyed) return;
    req.pause();
    res.set("Connection", "close");
    res.once("finish", () => {
        const timer = setTimeout(() => {
            if (!req.destroyed) req.destroy();
        }, 25);
        timer.unref?.();
    });
};

const defaultFormatSuccess = (asset) => ({
    status: 201,
    body: { status: "success", data: buildPublicAssetResponse(asset) },
});

const handleSingleUpload = async ({ req, res, next, persistFn, formatSuccessResponse = defaultFormatSuccess }) => {
    const state = { promoted: false, promotedPath: null, storageKey: null };
    attachUploadAbortCleanup(req, res, state);

    try {
        const { ceilingBytes, maxRequestBytes } = resolveUploadCeilings(req.uploadContext);
        await runMulterMiddleware(req, res, ceilingBytes, maxRequestBytes);
        if (!req.file) {
            await cleanupFailedUploadPaths({ promoted: false, tmpPath: req.uploadTmpPath, promotedPath: null, storageKey: null });
            return res.status(400).json({ status: "fail", message: "No file uploaded" });
        }

        const asset = await finalizeValidatedUpload(req, state, persistFn);
        const formatted = formatSuccessResponse(asset);
        return res.status(formatted.status).json(formatted.body);
    } catch (error) {
        ensureEarlyErrorConnectionClose(req, res);
        await cleanupFailedUploadPaths({
            promoted: state.promoted,
            tmpPath: resolveUploadTmpPath(req),
            promotedPath: state.promotedPath,
            storageKey: state.storageKey,
        });
        return next(mapUploadError(error));
    }
};

/**
 * Streams a single staff upload to UPLOAD_ROOT/tmp, validates magic bytes & kind limits,
 * promotes atomically to UPLOAD_ROOT/files, and cleans up .tmp/orphan files on failure.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 * @returns {Promise<import("express").Response|void>}
 */
const uploadFile = (req, res, next) =>
    handleSingleUpload({ req, res, next, persistFn: persistValidatedAsset });

/**
 * Streams a single student submission upload (documents/images only) under student ceiling limits.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 * @returns {Promise<import("express").Response|void>}
 */
const uploadSubmissionFile = (req, res, next) =>
    handleSingleUpload({ req, res, next, persistFn: persistSubmissionAsset });

/**
 * Returns the active storage driver and whether direct-to-S3 uploads are enabled.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {import("express").Response}
 */
const getUploadConfig = (req, res) =>
    res.status(200).json({
        status: "success",
        data: {
            storageDriver: storageService.getStorageDriver(),
            directUpload: storageService.isS3Driver(),
        },
    });

const handlePresign = async ({ req, res, next, mode }) => {
    try {
        const data = await directUploadService.createPresignedUpload({ req, mode });
        return res.status(200).json({ status: "success", data });
    } catch (error) {
        return next(error);
    }
};

const handleComplete = async ({ req, res, next, mode, persistFn }) => {
    try {
        const asset = await directUploadService.completePresignedUpload({ req, mode, persistFn });
        return res.status(201).json({ status: "success", data: buildPublicAssetResponse(asset) });
    } catch (error) {
        return next(error);
    }
};

/**
 * Mints a presigned S3 PUT URL and upload ticket for staff course media uploads.
 */
const presignUpload = (req, res, next) =>
    handlePresign({ req, res, next, mode: "course" });

/**
 * Validates and promotes a staged staff upload in S3 into a pending FileAsset.
 */
const completeUpload = (req, res, next) =>
    handleComplete({ req, res, next, mode: "course", persistFn: persistCourseAssetRecord });

/**
 * Mints a presigned S3 PUT URL and upload ticket for enrolled student submissions.
 */
const presignSubmissionUpload = (req, res, next) =>
    handlePresign({ req, res, next, mode: "submission" });

/**
 * Validates and promotes a staged student submission upload in S3 into a pending FileAsset.
 */
const completeSubmissionUpload = (req, res, next) =>
    handleComplete({ req, res, next, mode: "submission", persistFn: persistSubmissionAssetRecord });

const canCreateCourseMediaSession = async (user, course) => {
    if (isAdminRole(user.role)) return true;
    if (user.role === "instructor") {
        return Boolean(course.instructor && course.instructor.equals(user._id));
    }
    if (user.role === "student") {
        if (!isPublishedOrUnsetCourse(course)) return false;
        return Boolean(await Enrollment.exists({ user: user._id, course: course._id }));
    }
    return false;
};

/**
 * Issues or refreshes a shared Path=/api/files HttpOnly cookie granting media access for a course.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 * @returns {Promise<import("express").Response|void>}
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
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 * @returns {Promise<import("express").Response|void>}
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

        const isPublic =
            fileDeliveryService.isPublicPublishedThumbnail(asset)
            || fileDeliveryService.isPublicAvatar(asset);
        const authErr = await fileDeliveryService.authorizeFileAccess(req, asset, isPublic);
        if (authErr) return res.status(authErr.status).json({ status: "fail", message: authErr.message });

        return await fileDeliveryService.streamValidatedFile({ req, res, asset, isPublic });
    } catch (error) {
        return next(error);
    }
};

const failOutcome = (status, message) => ({ status, body: { status: "fail", message } });

const resolveDeleteActor = async (userId) => {
    const actor = await User.findById(userId).select("_id role isActive");
    if (!actor) return { error: failOutcome(401, "User no longer exists") };
    if (actor.isActive === false) {
        return { error: failOutcome(403, "Your account has been suspended. Please contact administration.") };
    }
    return { actor };
};

const isUploaderOrAdmin = (asset, actor) => {
    if (isAdminRole(actor.role)) return true;
    return Boolean(asset.uploadedBy && asset.uploadedBy.equals(actor._id));
};

const authorizeStudentFileDelete = async (asset, actor) => {
    if (asset.visibility !== "submission" || !asset.uploadedBy?.equals(actor._id)) {
        return failOutcome(403, "Not authorized to delete this file");
    }
    const course = await Course.findById(asset.course).select("_id status");
    if (!course || !isPublishedOrUnsetCourse(course)) {
        return failOutcome(403, "Not authorized to delete this file");
    }
    const enrolled = await Enrollment.exists({ user: actor._id, course: course._id });
    return enrolled ? null : failOutcome(403, "Not authorized to delete this file");
};

const authorizePendingDeleteActor = async (asset, actor) => {
    if (actor.role === "student") {
        return authorizeStudentFileDelete(asset, actor);
    }
    if (!STAFF_ROLES.has(actor.role) || !isUploaderOrAdmin(asset, actor)) {
        return failOutcome(403, "Not authorized to delete this file");
    }
    return null;
};

/**
 * Atomically transitions a `pending` asset to `deleting` so attached files or concurrent
 * delete requests cannot be removed twice.
 *
 * @param {import("mongoose").Types.ObjectId|string} assetId
 * @returns {Promise<{ claimed?: import("mongoose").Document, error?: { status: number, body: object } }>}
 */
const claimPendingAssetForDelete = async (assetId) => {
    const claimed = await FileAsset.findOneAndUpdate(
        { _id: assetId, status: "pending" },
        { $set: { status: "deleting", lesson: null, assignment: null, submission: null } },
        { returnDocument: "after" }
    );
    if (claimed) return { claimed };

    const latest = await FileAsset.findById(assetId).select("status");
    if (!latest || latest.status === "deleting") {
        return { error: failOutcome(404, "File not found") };
    }
    return { error: failOutcome(409, "Cannot delete an attached file") };
};

const stageClaimedAssetWithRecovery = async (claimed, session) => {
    try {
        await stageAssetsForDeletion([claimed]);
    } catch (error) {
        if (!session) {
            await FileAsset.updateOne(
                { _id: claimed._id, status: "deleting" },
                { $set: { status: "pending" } },
                { session: null }
            ).catch(() => {});
        }
        throw error;
    }
};

const executePendingFileDelete = async (req, session) => {
    const { actor, error: actorError } = await resolveDeleteActor(req.user._id);
    if (actorError) return actorError;

    const asset = await FileAsset.findById(req.params.id);
    if (!asset || asset.status === "deleting") {
        return failOutcome(404, "File not found");
    }
    const authError = await authorizePendingDeleteActor(asset, actor);
    if (authError) return authError;

    const { claimed, error: claimError } = await claimPendingAssetForDelete(asset._id);
    if (claimError) return claimError;

    await stageClaimedAssetWithRecovery(claimed, session);
    return { status: 200, body: { status: "success", message: "File deleted successfully" } };
};

/**
 * Deletes an unattached pending FileAsset post-commit via PendingDeletion.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 * @returns {Promise<import("express").Response|void>}
 */
const deleteFile = async (req, res, next) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ status: "fail", message: "Invalid file ID" });
        }
        const outcome = await runOptionalTransaction((session) => executePendingFileDelete(req, session));
        return res.status(outcome.status).json(outcome.body);
    } catch (error) {
        return next(error);
    }
};

module.exports = {
    getUploadConfig,
    presignUpload,
    completeUpload,
    presignSubmissionUpload,
    completeSubmissionUpload,
    uploadFile,
    uploadSubmissionFile,
    createMediaSession,
    getFile,
    deleteFile,
    handleSingleUpload,
};
