const crypto = require('crypto');
const jwt = require('jsonwebtoken');

/**
 * Generates a secure random reset token and its sha256 hash
 * @returns {Object} { plainToken, hashedToken }
 */
const generateResetToken = () => {
    const plainToken = crypto.randomBytes(32).toString('hex');
    const hashedToken = crypto.createHash('sha256').update(plainToken).digest('hex');
    
    return { plainToken, hashedToken };
};

/**
 * Hashes a given plain token for DB comparison
 * @param {string} plainToken 
 * @returns {string} hashedToken
 */
const hashToken = (plainToken) => {
    return crypto.createHash('sha256').update(plainToken).digest('hex');
};

/**
 * Verifies if the password was changed after the JWT was issued
 * @param {Date} passwordChangedAt 
 * @param {number} jwtTimestamp (iat)
 * @returns {boolean} true if changed after token issued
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

const buildMediaCookieOptions = (req) => ({
    httpOnly: true,
    sameSite: 'lax',
    path: '/api/files',
    secure: isSecureCookieRequest(req),
});

const clearMediaCookie = (res, req) => {
    res.clearCookie(MEDIA_COOKIE_NAME, buildMediaCookieOptions(req));
};

const buildTokenVersionFilter = (userId, decodedVersion) => {
    const version = decodedVersion ?? 0;
    const versionMatch = version === 0
        ? { $or: [{ tokenVersion: 0 }, { tokenVersion: { $exists: false } }] }
        : { tokenVersion: version };
    return { _id: userId, ...versionMatch };
};

const replaceUserPassword = async ({ User, user, newPasswordHash, extraFilter = {}, clearReset = false }) => {
    const filter = { ...buildTokenVersionFilter(user._id, user.tokenVersion ?? 0), ...extraFilter };
    const update = {
        $set: {
            password: newPasswordHash,
            passwordChangedAt: new Date(),
            mustChangePassword: false,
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

const extractBearerToken = (req) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    return authHeader.slice(7).trim() || null;
};

const isRevocablePayload = (decoded) =>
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
    revokeBearerSessionOnLogout,
};
