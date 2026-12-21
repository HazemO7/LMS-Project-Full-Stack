/**
 * @file Short-lived scoped `lms_media` JWT cookie issuance and grant verification for `/api/files`.
 */

const jwt = require("jsonwebtoken");
const AppError = require("../utils/AppError");
const { MEDIA_COOKIE_NAME, buildMediaCookieOptions } = require("./authService");

// Short 5-minute TTL and 8-course cap keep the lms_media cookie bounded and reduce replay exposure.
const MEDIA_TTL_SECONDS = 300;
const MAX_MEDIA_GRANTS = 8;

const isValidMediaPayload = (decoded) =>
    Boolean(
        decoded
        && decoded.purpose === "media"
        && typeof decoded.userId === "string"
        && typeof decoded.role === "string"
        && Array.isArray(decoded.grants)
    );

/**
 * Verifies an HS256 media cookie JWT and enforces `purpose === "media"`.
 *
 * @param {string|null|undefined} token - Raw JWT read from the `lms_media` cookie.
 * @returns {object|null} Decoded media payload if valid, otherwise null.
 */
const verifyMediaToken = (token) => {
    if (!token || !process.env.JWT_SECRET) return null;
    try {
        // Pin HS256 and require purpose="media" so bearer auth JWTs cannot be replayed here.
        const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
        return isValidMediaPayload(decoded) ? decoded : null;
    } catch {
        return null;
    }
};

const isRetainedGrant = (grant, courseIdStr, nowSec) =>
    Boolean(
        grant
        && typeof grant.courseId === "string"
        && typeof grant.exp === "number"
        && grant.exp > nowSec
        && grant.courseId !== courseIdStr
    );

const filterRetainedGrants = (existingToken, userId, courseIdStr, nowSec) => {
    // Discard prior grants on user switch so a new account never inherits another user's access.
    if (!existingToken || existingToken.userId !== userId) return [];
    return existingToken.grants.filter((grant) => isRetainedGrant(grant, courseIdStr, nowSec));
};

const capGrantsToLimit = (grants) => {
    if (grants.length <= MAX_MEDIA_GRANTS) return grants;
    // Evict earliest-expiring grants first so active recent courses remain accessible.
    return [...grants].sort((a, b) => a.exp - b.exp).slice(-MAX_MEDIA_GRANTS);
};

/**
 * Merges a course grant into the user's media grant list, resetting on account switch
 * and evicting the earliest-expiring grant beyond 8 courses.
 *
 * @param {string|null|undefined} incomingCookieToken - Existing `lms_media` cookie value, if any.
 * @param {object} user - Authenticated user with `_id` or `id`.
 * @param {string|import("mongoose").Types.ObjectId} courseId - Course to grant access for.
 * @returns {{ grants: Array<{ courseId: string, exp: number }>, expiresAt: number }}
 */
const mergeCourseGrant = (incomingCookieToken, user, courseId) => {
    const nowSec = Math.floor(Date.now() / 1000);
    const userId = String(user._id || user.id);
    const courseIdStr = String(courseId);
    const existing = verifyMediaToken(incomingCookieToken);

    const retained = filterRetainedGrants(existing, userId, courseIdStr, nowSec);
    const grantExp = nowSec + MEDIA_TTL_SECONDS;
    const grants = capGrantsToLimit([...retained, { courseId: courseIdStr, exp: grantExp }]);
    return { grants, expiresAt: grantExp * 1000 };
};

/**
 * Signs and attaches the shared `Path=/api/files` HttpOnly media cookie.
 *
 * @param {import("express").Request} req - Express request (reads existing cookie and TLS flag).
 * @param {import("express").Response} res - Express response receiving the `Set-Cookie` header.
 * @param {object} user - Authenticated user with `_id`/`id` and `role`.
 * @param {string|import("mongoose").Types.ObjectId} courseId - Course ID granted by the session.
 * @returns {{ courseId: string, expiresAt: number }} Granted course ID and epoch-ms expiry.
 * @throws {AppError} 500 if `JWT_SECRET` is missing.
 */
const issueMediaSessionCookie = (req, res, user, courseId) => {
    if (!process.env.JWT_SECRET) {
        throw new AppError("JWT_SECRET is not configured on the server", 500);
    }

    const incomingToken = req.cookies?.[MEDIA_COOKIE_NAME] || null;
    const { grants, expiresAt } = mergeCourseGrant(incomingToken, user, courseId);
    const token = jwt.sign(
        {
            userId: String(user._id || user.id),
            role: user.role,
            purpose: "media",
            grants,
        },
        process.env.JWT_SECRET,
        { algorithm: "HS256", expiresIn: MEDIA_TTL_SECONDS }
    );

    // buildMediaCookieOptions sets httpOnly, sameSite="lax", path="/api/files", and secure when appropriate.
    res.cookie(MEDIA_COOKIE_NAME, token, {
        ...buildMediaCookieOptions(req),
        maxAge: MEDIA_TTL_SECONDS * 1000,
    });

    return { courseId: String(courseId), expiresAt };
};

/**
 * Checks whether a verified media token contains an unexpired grant for `courseId`.
 *
 * @param {object|null|undefined} decoded - Verified payload from `verifyMediaToken`.
 * @param {string|import("mongoose").Types.ObjectId} courseId - Course identifier to check.
 * @returns {boolean}
 */
const hasActiveCourseGrant = (decoded, courseId) => {
    if (!decoded || !Array.isArray(decoded.grants)) return false;
    const nowSec = Math.floor(Date.now() / 1000);
    const targetId = String(courseId);
    return decoded.grants.some(
        (grant) => grant?.courseId === targetId && Number(grant.exp) > nowSec
    );
};

module.exports = {
    MEDIA_TTL_SECONDS,
    MAX_MEDIA_GRANTS,
    verifyMediaToken,
    mergeCourseGrant,
    issueMediaSessionCookie,
    hasActiveCourseGrant,
};
