/**
 * @file Authentication helpers for reset tokens, password rotation, JWT version fencing, and `lms_media` cookie lifecycle.
 */

const crypto = require('crypto');
const jwt = require('jsonwebtoken');

/**
 * Generates a secure random reset token and its SHA-256 hash.
 * @returns {{ plainToken: string, hashedToken: string }} Plain token for emailing and hex hash for DB storage.
 */
const generateResetToken = () => {
    const plainToken = crypto.randomBytes(32).toString('hex');
    const hashedToken = crypto.createHash('sha256').update(plainToken).digest('hex');
    
    return { plainToken, hashedToken };
};

/**
 * Hashes a plain reset token with SHA-256 for database lookup.
 * @param {string} plainToken - Raw hex reset token from client input.
 * @returns {string} Hex-encoded SHA-256 digest.
 */
const hashToken = (plainToken) => {
    return crypto.createHash('sha256').update(plainToken).digest('hex');
};

/**
 * Checks whether the user's password was changed after the JWT `iat` timestamp.
 * @param {Date|null|undefined} passwordChangedAt - Timestamp of the last password change.
 * @param {number} jwtTimestamp - Token issued-at (`iat`) Unix timestamp in seconds.
 * @returns {boolean} True if the password changed after the token was issued.
 */
const verifyPasswordChanged = (passwordChangedAt, jwtTimestamp) => {
    if (passwordChangedAt) {
        // passwordChangedAt is a Date object. Convert to seconds.
        const changedTimestamp = parseInt(passwordChangedAt.getTime() / 1000, 10);
        return jwtTimestamp < changedTimestamp;
    }
    return false; // Not changed
};

const MEDIA_COOKIE_NAME = 'lms_media';

const isSecureCookieRequest = (req) =>
    process.env.COOKIE_SECURE === 'true'
    || (process.env.NODE_ENV === 'production' && Boolean(req?.secure));

/**
 * Builds cookie attributes for the `lms_media` session cookie used by browser media elements.
 * @param {Object} req - Express request inspected for HTTPS termination in production.
 * @returns {Object} Express cookie options (`httpOnly`, `sameSite`, `path`, `secure`).
 */
const buildMediaCookieOptions = (req) => ({
    httpOnly: true,
    sameSite: 'lax',
    // Scope the cookie to file streaming so media credentials are not sent to unrelated API routes.
    path: '/api/files',
    secure: isSecureCookieRequest(req),
});

/**
 * Clears the `lms_media` cookie using the exact path/security flags used when setting it.
 * @param {Object} res - Express response object.
 * @param {Object} req - Express request object.
 * @returns {void}
 */
const clearMediaCookie = (res, req) => {
    res.clearCookie(MEDIA_COOKIE_NAME, buildMediaCookieOptions(req));
};

/**
 * Builds a MongoDB filter matching a user document at the expected `tokenVersion`.
 * @param {string|Object} userId - User ObjectId.
 * @param {number|undefined} decodedVersion - Expected token version (defaults to `0`).
 * @returns {Object} MongoDB filter object for optimistic session-version checks.
 */
const buildTokenVersionFilter = (userId, decodedVersion) => {
    const version = decodedVersion ?? 0;
    // Treat missing `tokenVersion` as 0 to remain compatible with legacy user documents.
    const versionMatch = version === 0
        ? { $or: [{ tokenVersion: 0 }, { tokenVersion: { $exists: false } }] }
        : { tokenVersion: version };
    return { _id: userId, ...versionMatch };
};

/**
 * Atomically replaces a user's password hash, bumps `tokenVersion` to invalidate existing JWTs,
 * and optionally clears reset-token fields.
 * @param {Object} params - Update options.
 * @param {Object} params.User - Mongoose User model.
 * @param {Object} params.user - Loaded User document supplying `_id` and current `tokenVersion`.
 * @param {string} params.newPasswordHash - Bcrypt hash of the new password.
 * @param {Object} [params.extraFilter={}] - Additional atomic match predicates (e.g. reset token check).
 * @param {boolean} [params.clearReset=false] - When true, unsets password-reset token fields.
 * @returns {Promise<Object|null>} Updated User document, or null if the version/filter check raced.
 */
const replaceUserPassword = async ({ User, user, newPasswordHash, extraFilter = {}, clearReset = false }) => {
    const filter = { ...buildTokenVersionFilter(user._id, user.tokenVersion ?? 0), ...extraFilter };
    const update = {
        $set: {
            password: newPasswordHash,
            passwordChangedAt: new Date(),
            mustChangePassword: false,
        },
        $addToSet: {
            authProviders: 'local',
        },
        $inc: { tokenVersion: 1 },
    };
    if (clearReset) {
        update.$unset = {
            resetPasswordToken: 1,
            resetPasswordExpire: 1,
            resetPasswordTokenCreatedAt: 1,
        };
    }
    return User.findOneAndUpdate(filter, update, { returnDocument: 'after' });
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Looks up a user by exact lowercased email first, falling back to a case-insensitive
 * anchored regex match for legacy mixed-case email records.
 * @param {Object} UserModel - Mongoose User model.
 * @param {string} rawEmail - Raw email address from request input.
 * @returns {Promise<Object|null>} Matching User document or null.
 */
const findUserByNormalizedEmail = async (UserModel, rawEmail) => {
    const normalizedEmail = String(rawEmail || '').trim().toLowerCase();
    if (!normalizedEmail) return null;
    const exact = await UserModel.findOne({ email: normalizedEmail });
    if (exact) return exact;
    return UserModel.findOne({
        email: { $regex: `^${escapeRegex(normalizedEmail)}$`, $options: 'i' },
    });
};

/**
 * Signs a 1-day Bearer JWT embedding the user ID, role, and monotonic `tokenVersion`.
 * @param {Object} user - User document providing `_id`, `role`, and optional `tokenVersion`.
 * @returns {string|null} Signed JWT string, or `null` when `JWT_SECRET` is not configured.
 */
const issueAuthToken = (user) => {
    const rawSecret = process.env.JWT_SECRET;
    if (!String(rawSecret || '').trim()) return null;
    return jwt.sign(
        {
            id: user._id,
            role: user.role,
            // Bound to user.tokenVersion so logout/password changes revoke issued tokens immediately.
            tokenVersion: user.tokenVersion ?? 0,
        },
        rawSecret,
        { expiresIn: '1d' }
    );
};

const extractBearerToken = (req) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    return authHeader.slice(7).trim() || null;
};

const isRevocablePayload = (decoded) =>
    // Reject media-scoped tokens so an `lms_media` JWT can never revoke a full bearer session.
    Boolean(decoded?.id) && decoded.purpose !== 'media';

const verifyLogoutToken = (req) => {
    const token = extractBearerToken(req);
    if (!token || !process.env.JWT_SECRET) return null;
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        return isRevocablePayload(decoded) ? decoded : null;
    } catch {
        return null;
    }
};

/**
 * Best-effort server-side revocation of a bearer JWT on logout by incrementing `tokenVersion`.
 * @param {Object} User - Mongoose User model.
 * @param {Object} req - Express request carrying an optional `Authorization: Bearer` header.
 * @returns {Promise<string|null>} Revoked user ID string, or null when missing, invalid, suspended, or already rotated.
 */
const revokeBearerSessionOnLogout = async (User, req) => {
    const decoded = verifyLogoutToken(req);
    if (!decoded) return null;
    try {
        const filter = {
            ...buildTokenVersionFilter(decoded.id, decoded.tokenVersion ?? 0),
            isActive: { $ne: false },
        };
        const updated = await User.findOneAndUpdate(filter, { $inc: { tokenVersion: 1 } });
        return updated ? String(decoded.id) : null;
    } catch {
        return null;
    }
};

module.exports = {
    MEDIA_COOKIE_NAME,
    generateResetToken,
    hashToken,
    verifyPasswordChanged,
    buildMediaCookieOptions,
    clearMediaCookie,
    buildTokenVersionFilter,
    replaceUserPassword,
    findUserByNormalizedEmail,
    issueAuthToken,
    revokeBearerSessionOnLogout,
};
