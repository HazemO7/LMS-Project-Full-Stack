/**
 * @file Authenticated user avatar precheck middleware, attachment persistence,
 * replacement staging via PendingDeletion, and removal helpers.
 */

const ConsumedUploadTicket = require('../models/ConsumedUploadTicket');
const FileAsset = require('../models/FileAsset');
const PlatformSettings = require('../models/PlatformSettings');
const User = require('../models/User');
const { runOptionalTransaction } = require('./governanceLockService');
const { stageAssetsForDeletion } = require('./mediaCleanupService');
const { USER_SAFE_PROJECTION, sanitizeUser } = require('./adminGovernanceHelper');
const storageService = require('./storageService');
const AppError = require('../utils/AppError');
const logger = require('../utils/logger');

const MAX_AVATAR_SIZE_MB = 5;
const MULTIPART_OVERHEAD_BYTES = 1024 * 1024;
const MIN_FREE_DISK_BYTES = 256 * 1024 * 1024;
const AVATAR_ALLOWED_KINDS = ['image'];

const resolveAvatarLimitMB = (settings) =>
    Math.min(Number(settings?.maxImageSizeMB ?? 10), MAX_AVATAR_SIZE_MB);

const exceedsAvatarContentLength = (req, ceilingBytes) => {
    const rawLength = req.headers['content-length'];
    if (rawLength === undefined) return false;
    const parsedLength = Number(rawLength);
    return Number.isFinite(parsedLength) && parsedLength > ceilingBytes + MULTIPART_OVERHEAD_BYTES;
};

const checkDiskHeadroomAndDirs = async (res) => {
    await storageService.ensureUploadDirs();
    const freeBytes = await storageService.getFreeBytes();
    if (freeBytes < MIN_FREE_DISK_BYTES) {
        res.status(503).json({ status: 'fail', message: 'Insufficient storage space available for uploads.' });
        return false;
    }
    return true;
};

const buildAvatarSettings = (settings, limitMB) => {
    const plain = settings?.toObject ? settings.toObject() : { ...(settings || {}) };
    plain.maxImageSizeMB = limitMB;
    return plain;
};

/**
 * Pre-stream middleware validating storage driver, avatar size cap (<= 5 MB),
 * Content-Length, and local disk headroom before Multer streams the image.
 *
 * @returns {import("express").RequestHandler}
 */
const createAvatarUploadPrecheck = () => async (req, res, next) => {
    try {
        if (storageService.isS3Driver()) {
            return res.status(400).json({
                status: 'fail',
                message: 'Direct S3 upload is enabled; use /api/users/me/avatar/presign and /api/users/me/avatar/complete',
            });
        }
        const settings = await PlatformSettings.getSingleton();
        const limitMB = resolveAvatarLimitMB(settings);
        const ceilingBytes = limitMB * 1024 * 1024;

        if (exceedsAvatarContentLength(req, ceilingBytes)) {
            return res.status(413).json({ status: 'fail', message: 'Uploaded file exceeds maximum allowed size.' });
        }
        if (!(await checkDiskHeadroomAndDirs(res))) return undefined;

        req.uploadContext = {
            settings: buildAvatarSettings(settings, limitMB),
            maxFileSizeBytes: ceilingBytes,
            maxRequestBytes: ceilingBytes + MULTIPART_OVERHEAD_BYTES,
            mode: 'avatar',
            allowedKinds: AVATAR_ALLOWED_KINDS,
        };
        return next();
    } catch (error) {
        logger.error('Avatar upload precheck error', { error: error?.message, requestId: req.id });
        return res.status(500).json({ status: 'error', message: 'Failed to prepare upload' });
    }
};

const loadActiveAvatarUser = async (userId) => {
    const user = await User.findById(userId).select('_id avatar isActive');
    if (!user) throw new AppError('User no longer exists', 401);
    if (user.isActive === false) {
        throw new AppError('Your account has been suspended. Please contact administration.', 403);
    }
    return user;
};

const stageReplacedAvatarIfPresent = async (previousAvatarId) => {
    if (!previousAvatarId) return;
    const previousAsset = await FileAsset.findById(previousAvatarId).select('_id storageKey');
    if (previousAsset) {
        await stageAssetsForDeletion([previousAsset]);
    }
};

const recordConsumedTicket = async (ticketId, ticketExpiresAt) => {
    if (!ticketId || !ticketExpiresAt) return;
    await ConsumedUploadTicket.create({ _id: ticketId, expiresAt: ticketExpiresAt });
};

/**
 * Creates a public `avatar` FileAsset, attaches it to `User.avatar`, optionally records
 * a consumed S3 upload ticket, and stages the previous avatar for durable deletion.
 *
 * @param {{ userId: string|object, validated: object, storageKey: string, size: number, ticketId?: string, ticketExpiresAt?: Date }} params
 * @returns {Promise<{ updatedUser: object, asset: object }>}
 */
const attachNewAvatar = ({ userId, validated, storageKey, size, ticketId, ticketExpiresAt }) =>
    runOptionalTransaction(async () => {
        const user = await loadActiveAvatarUser(userId);
        const previousAvatarId = user.avatar;

        const asset = await FileAsset.create({
            course: null,
            uploadedBy: user._id,
            status: 'attached',
            visibility: 'avatar',
            kind: 'image',
            originalName: validated.originalName,
            storageKey,
            mimeType: validated.mimeType,
            size,
        });
        await recordConsumedTicket(ticketId, ticketExpiresAt);

        const updatedUser = await User.findByIdAndUpdate(
            user._id,
            { $set: { avatar: asset._id } },
            { returnDocument: 'after' }
        ).select(USER_SAFE_PROJECTION);

        await stageReplacedAvatarIfPresent(previousAvatarId);
        return { updatedUser: sanitizeUser(updatedUser), asset };
    });

/**
 * Clears `User.avatar` and stages any previously attached avatar FileAsset for durable deletion.
 *
 * @param {string|object} userId - Authenticated user ID.
 * @returns {Promise<object>} Sanitized updated user document.
 */
const removeUserAvatar = (userId) =>
    runOptionalTransaction(async () => {
        const user = await loadActiveAvatarUser(userId);
        const previousAvatarId = user.avatar;

        const updatedUser = await User.findByIdAndUpdate(
            user._id,
            { $set: { avatar: null } },
            { returnDocument: 'after' }
        ).select(USER_SAFE_PROJECTION);

        await stageReplacedAvatarIfPresent(previousAvatarId);
        return sanitizeUser(updatedUser);
    });

module.exports = {
    MAX_AVATAR_SIZE_MB,
    createAvatarUploadPrecheck,
    attachNewAvatar,
    removeUserAvatar,
};
