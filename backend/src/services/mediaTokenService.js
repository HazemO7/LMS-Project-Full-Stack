const jwt = require("jsonwebtoken");
const AppError = require("../utils/AppError");
const { MEDIA_COOKIE_NAME, buildMediaCookieOptions } = require("./authService");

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
 * Verifies an HS256 media cookie JWT and enforces purpose === "media".
 */
const verifyMediaToken = (token) => {
    if (!token || !process.env.JWT_SECRET) return null;
    try {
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
    if (!existingToken || existingToken.userId !== userId) return [];
    return existingToken.grants.filter((grant) => isRetainedGrant(grant, courseIdStr, nowSec));
};

const capGrantsToLimit = (grants) => {
    if (grants.length <= MAX_MEDIA_GRANTS) return grants;
    return [...grants].sort((a, b) => a.exp - b.exp).slice(-MAX_MEDIA_GRANTS);
};

/**
 * Merges a course grant into the user's media grant list, resetting on account switch
 * and evicting the earliest-expiring grant beyond 8 courses.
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
 * Signs and attaches the shared Path=/api/files HttpOnly media cookie.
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

    res.cookie(MEDIA_COOKIE_NAME, token, {
        ...buildMediaCookieOptions(req),
        maxAge: MEDIA_TTL_SECONDS * 1000,
    });

    return { courseId: String(courseId), expiresAt };
};

/**
 * Checks whether a verified media token contains an unexpired grant for courseId.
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
