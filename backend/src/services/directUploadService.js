/**
 * @file Orchestrates two-step direct-to-S3 uploads (`presign` -> browser PUT -> `complete`)
 * using HS256-signed upload tickets, server-side HeadObject + magic-byte checks, and rollback cleanup.
 */
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const Course = require("../models/Course");
const ConsumedUploadTicket = require("../models/ConsumedUploadTicket");
const Enrollment = require("../models/Enrollment");
const FileAsset = require("../models/FileAsset");
const GovernanceLock = require("../models/GovernanceLock");
const PlatformSettings = require("../models/PlatformSettings");
const User = require("../models/User");
const { isAdminRole } = require("../middleware/authmiddleware");
const { resolveCurriculumActor } = require("./curriculumService");
const { acquireLeaseLock, releaseLeaseLock } = require("./governanceLockService");
const fileValidationService = require("./fileValidationService");
const storageService = require("./storageService");
const AppError = require("../utils/AppError");

const UPLOAD_TICKET_PURPOSE = "upload_ticket";
const SUBMISSION_ALLOWED_KINDS = ["document", "image"];
const AVATAR_ALLOWED_KINDS = ["image"];
const MAX_AVATAR_SIZE_MB = 5;
const DEFAULT_UPLOAD_TTL_SECONDS = 300;
const MIN_TTL_SECONDS = 60;
const MAX_TTL_SECONDS = 3600;
const HEAD_INSPECTION_BYTES = 512;
const COMPLETE_LOCK_LEASE_MS = 30_000;
const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const SAFE_UUID_REGEX = /^[0-9a-fA-F-]{36}$/;

const isPublishedOrUnsetCourse = (course) => !course.status || course.status === "published";
const resolveAllowedKinds = (mode) => {
    if (mode === "avatar") return AVATAR_ALLOWED_KINDS;
    if (mode === "submission") return SUBMISSION_ALLOWED_KINDS;
    return undefined;
};

const resolveEffectiveSettings = (mode, settings) => {
    if (mode !== "avatar") return settings;
    const plain = settings?.toObject ? settings.toObject() : { ...(settings || {}) };
    plain.maxImageSizeMB = Math.min(Number(settings?.maxImageSizeMB ?? 10), MAX_AVATAR_SIZE_MB);
    return plain;
};

const resolveUploadTtlSeconds = () => {
    const parsed = Number(process.env.S3_PRESIGN_UPLOAD_TTL_SECONDS);
    if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_UPLOAD_TTL_SECONDS;
    return Math.min(Math.max(Math.floor(parsed), MIN_TTL_SECONDS), MAX_TTL_SECONDS);
};

const assertS3DirectUploadEnabled = () => {
    if (!storageService.isS3Driver()) {
        throw new AppError("Direct S3 upload is not enabled on the current storage driver", 400);
    }
    storageService.assertS3Config();
};

const assertJwtSecretConfigured = () => {
    if (!process.env.JWT_SECRET) {
        throw new AppError("JWT_SECRET is not configured on the server", 500);
    }
};

const signUploadTicket = (payload, ttlSeconds) => {
    assertJwtSecretConfigured();
    return jwt.sign(
        { ...payload, purpose: UPLOAD_TICKET_PURPOSE },
        process.env.JWT_SECRET,
        { algorithm: "HS256", expiresIn: Math.max(ttlSeconds + 300, 600) }
    );
};

const isNonEmptyString = (val) => typeof val === "string" && val.length > 0;

const matchesPattern = (val, regex) => typeof val === "string" && regex.test(val);

const hasRequiredTicketFields = (decoded) => {
    if (!decoded || decoded.purpose !== UPLOAD_TICKET_PURPOSE) return false;
    return [decoded.userId, decoded.mode, decoded.stagingKey, decoded.originalName].every(isNonEmptyString);
};

const isValidTicketClaims = (decoded) => {
    if (!hasRequiredTicketFields(decoded)) return false;
    if (!matchesPattern(decoded.fileUuid, SAFE_UUID_REGEX)) return false;
    if (decoded.mode === "avatar") return true;
    return matchesPattern(decoded.courseId, OBJECT_ID_REGEX);
};

const verifyTicketSignature = (token) => {
    assertJwtSecretConfigured();
    try {
        return jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
    } catch {
        throw new AppError("Invalid or expired upload ticket", 400);
    }
};

const verifyUploadTicket = ({ token, expectedUserId, expectedMode }) => {
    const decoded = verifyTicketSignature(token);
    if (!isValidTicketClaims(decoded)) {
        throw new AppError("Invalid or expired upload ticket", 400);
    }
    if (decoded.userId !== String(expectedUserId) || decoded.mode !== expectedMode) {
        throw new AppError("Upload ticket does not match the current user or upload type", 403);
    }
    return decoded;
};

const isCourseUploadOwnerOrAdmin = (course, user) => {
    if (isAdminRole(user.role)) return true;
    return Boolean(course.instructor && course.instructor.equals(user._id));
};

const authorizeCoursePresign = async (userId, courseId) => {
    const { actor, error: actorError } = await resolveCurriculumActor(userId, true);
    if (actorError) throw new AppError(actorError.body.message, actorError.status);

    const course = await Course.findById(courseId).select("_id instructor");
    if (!course) throw new AppError("Course not found", 404);
    if (!isCourseUploadOwnerOrAdmin(course, actor)) {
        throw new AppError("Not authorized to upload media for this course", 403);
    }
    return course;
};

const loadActiveSubmissionStudent = async (userId) => {
    const actor = await User.findById(userId).select("_id role isActive");
    if (!actor) throw new AppError("User no longer exists", 401);
    if (actor.isActive === false || actor.role !== "student") {
        throw new AppError("Not authorized to upload submission files", 403);
    }
    return actor;
};

const loadPublishedSubmissionCourse = async (courseId) => {
    const course = await Course.findById(courseId).select("_id status");
    if (!course) throw new AppError("Course not found", 404);
    if (!isPublishedOrUnsetCourse(course)) {
        throw new AppError("Course is not currently available", 403);
    }
    return course;
};

const assertStudentEnrolled = async (actorId, courseId) => {
    const enrolled = await Enrollment.exists({ user: actorId, course: courseId });
    if (!enrolled) {
        throw new AppError("You must be enrolled in this published course to upload submission files", 403);
    }
};

const authorizeSubmissionPresign = async (userId, courseId) => {
    const actor = await loadActiveSubmissionStudent(userId);
    const course = await loadPublishedSubmissionCourse(courseId);
    await assertStudentEnrolled(actor._id, course._id);
    return course;
};

const authorizeAvatarPresign = async (userId) => {
    const actor = await User.findById(userId).select("_id role isActive");
    if (!actor) throw new AppError("User no longer exists", 401);
    if (actor.isActive === false) {
        throw new AppError("Your account has been suspended. Please contact administration.", 403);
    }
    return null;
};

const authorizePresignAccess = ({ userId, courseId, mode }) => {
    if (mode === "avatar") return authorizeAvatarPresign(userId);
    return mode === "submission"
        ? authorizeSubmissionPresign(userId, courseId)
        : authorizeCoursePresign(userId, courseId);
};

/**
 * Authorizes an upload request, validates declared metadata against `PlatformSettings`,
 * and returns a presigned S3 PUT URL paired with a signed `uploadTicket`.
 */
const createPresignedUpload = async ({ req, mode }) => {
    assertS3DirectUploadEnabled();
    const course = await authorizePresignAccess({
        userId: req.user._id,
        courseId: req.body.courseId,
        mode,
    });
    const settings = resolveEffectiveSettings(mode, await PlatformSettings.getSingleton());
    const meta = fileValidationService.resolvePreUploadFileMeta({
        originalName: req.body.originalName,
        size: req.body.size,
        settings,
        allowedKinds: resolveAllowedKinds(mode),
    });

    const fileUuid = crypto.randomUUID();
    const stagingKey = `${fileUuid}${meta.canonicalExt}`;
    const ttlSeconds = resolveUploadTtlSeconds();
    const uploadUrl = await storageService.createPresignedPutUrl({
        stagingKey,
        contentType: meta.mimeType,
        contentLength: req.body.size,
        expiresIn: ttlSeconds,
    });

    const ticketClaims = {
        userId: String(req.user._id),
        role: req.user.role,
        ...(mode !== "avatar" && course ? { courseId: String(course._id) } : {}),
        mode,
        stagingKey,
        fileUuid,
        originalName: meta.originalName,
        expectedSize: req.body.size,
        expectedContentType: meta.mimeType,
    };
    const uploadTicket = signUploadTicket(ticketClaims, ttlSeconds);

    return {
        mode: "s3",
        method: "PUT",
        uploadUrl,
        headers: {
            "Content-Type": meta.mimeType,
            "x-amz-server-side-encryption": "AES256",
        },
        uploadTicket,
        expiresAt: Date.now() + ttlSeconds * 1000,
    };
};

const assertTicketNotFinalized = async (fileUuid) => {
    const consumed = await ConsumedUploadTicket.exists({ _id: fileUuid });
    if (consumed) {
        throw new AppError("Upload ticket has already been finalized", 409);
    }
    const alreadyExists = await FileAsset.exists({ storageKey: new RegExp(`^${fileUuid}\\.`) });
    if (alreadyExists) {
        throw new AppError("Upload ticket has already been finalized", 409);
    }
};

const cleanupPromotedIfUnpersisted = async (storageKey) => {
    const persisted = await FileAsset.exists({ storageKey }).catch(() => true);
    if (!persisted) {
        await storageService.deleteObject(storageKey).catch(() => {});
    }
};

const ownsActiveCompletionLock = async (lockKey, ownerToken) => {
    const owned = await GovernanceLock.exists({
        _id: lockKey,
        ownerToken,
        expiresAt: { $gt: new Date() },
    }).catch(() => false);
    return Boolean(owned);
};

const cleanupFailedCompletion = async ({ ticket, state, error, lockKey, ownerToken }) => {
    if (!state.promoted) {
        if (error?.statusCode === 409) return;
        if (!(await ownsActiveCompletionLock(lockKey, ownerToken))) return;
        await storageService.deleteStagingObject(ticket.stagingKey).catch(() => {});
        return;
    }
    if (!state.storageKey) return;
    // Skip final-object cleanup if our lease expired; the reaper sweeps genuine orphans safely.
    if (!(await ownsActiveCompletionLock(lockKey, ownerToken))) return;
    await cleanupPromotedIfUnpersisted(state.storageKey);
};

const isDuplicateStorageKeyError = (error) => {
    if (error?.code !== 11000) return false;
    const msg = String(error.message || "");
    return msg.includes("storageKey") || msg.includes("consumeduploadtickets");
};

const mapCompletionError = (error) =>
    isDuplicateStorageKeyError(error)
        ? new AppError("Upload ticket has already been finalized", 409)
        : error;

const assertMatchesExpectedSize = (headSize, expectedSize) => {
    if (Number.isFinite(expectedSize) && headSize !== expectedSize) {
        throw new AppError("Uploaded file size does not match presigned upload metadata.", 400);
    }
};

const validateAndPromoteStagedFile = async ({ ticket, head, mode, state }) => {
    const settings = resolveEffectiveSettings(mode, await PlatformSettings.getSingleton());
    const headBuffer = await storageService.readStagingHeadBytes(
        ticket.stagingKey,
        HEAD_INSPECTION_BYTES,
        head.etag
    );
    const validated = fileValidationService.validateUploadedBuffer({
        headBuffer,
        originalName: ticket.originalName,
        size: head.size,
        settings,
        allowedKinds: resolveAllowedKinds(mode),
    });
    assertMatchesExpectedSize(head.size, ticket.expectedSize);
    const storageKey = `${ticket.fileUuid}${validated.ext}`;
    state.storageKey = storageKey;

    await storageService.promoteStagedObject({
        stagingKey: ticket.stagingKey,
        storageKey,
        contentType: validated.mimeType,
        expectedEtag: head.etag,
    });
    state.promoted = true;
    return { validated, storageKey };
};

const executeLockedCompletion = async ({ ticket, req, mode, persistFn, lockKey, ownerToken }) => {
    await assertTicketNotFinalized(ticket.fileUuid);
    const head = await storageService.headStagingObject(ticket.stagingKey);
    if (!head) {
        throw new AppError("Uploaded file not found in staging storage", 404);
    }

    const state = { promoted: false, storageKey: null };
    try {
        const { validated, storageKey } = await validateAndPromoteStagedFile({
            ticket,
            head,
            mode,
            state,
        });
        const ticketExpiresAt = ticket.exp ? new Date(ticket.exp * 1000) : new Date(Date.now() + 600_000);
        return await persistFn({
            req,
            courseId: ticket.courseId,
            size: head.size,
            validated,
            storageKey,
            ticketId: ticket.fileUuid,
            ticketExpiresAt,
        });
    } catch (error) {
        await cleanupFailedCompletion({ ticket, state, error, lockKey, ownerToken });
        throw mapCompletionError(error);
    }
};

/**
 * Verifies an `uploadTicket`, serializes completion per ticket UUID, validates size and
 * leading magic bytes bound to object ETag, promotes to `files/`, and persists the asset.
 */
const completePresignedUpload = async ({ req, mode, persistFn }) => {
    assertS3DirectUploadEnabled();
    const ticket = verifyUploadTicket({
        token: req.body.uploadTicket,
        expectedUserId: req.user._id,
        expectedMode: mode,
    });

    const lockKey = `upload_complete:${ticket.fileUuid}`;
    const ownerToken = crypto.randomUUID();
    const acquired = await acquireLeaseLock(lockKey, ownerToken, COMPLETE_LOCK_LEASE_MS);
    if (!acquired) {
        throw new AppError("Upload completion is already in progress. Please retry.", 409);
    }

    try {
        return await executeLockedCompletion({ ticket, req, mode, persistFn, lockKey, ownerToken });
    } finally {
        await releaseLeaseLock(lockKey, ownerToken);
    }
};

module.exports = {
    createPresignedUpload,
    completePresignedUpload,
};
