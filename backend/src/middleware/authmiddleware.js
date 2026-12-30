/**
 * @file JWT authentication, optional authentication, role authorization, and
 * mandatory password-rotation guard middleware.
 */

const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { verifyPasswordChanged } = require("../services/authService");
const logger = require("../utils/logger");
const sanitizeUrlForLog = require("../utils/sanitizeUrlForLog");

/**
 * Returns `true` when the given role has platform-wide administrative privileges.
 *
 * @param {string} role
 * @returns {boolean}
 */
const isAdminRole = (role) => {
    if (role === "admin") return true;
    return role === "super_admin";
};

const USER_SAFE_PROJECTION = "-password -googleId -resetPasswordToken -resetPasswordExpire -resetPasswordTokenCreatedAt -pendingEmailToken";

// Routes permitted while mustChangePassword is true so users can inspect profile, rotate password, or log out.
const PASSWORD_ROTATION_ALLOWLIST = new Set([
    "GET /api/users/me",
    "PUT /api/auth/change-password",
    "POST /api/auth/logout",
]);

const extractBearerToken = (req) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) return null;
    if (!authHeader.startsWith("Bearer")) return null;
    const parts = authHeader.split(" ");
    return parts[1] || null;
};

/**
 * Blocks requests when `mustChangePassword` is set unless the normalized method + path
 * matches `PASSWORD_ROTATION_ALLOWLIST` (stripping query strings via `sanitizeUrlForLog`).
 *
 * @param {import("mongoose").Document} user
 * @param {import("express").Request} req
 * @returns {boolean}
 */
const isBlockedByPasswordRotation = (user, req) => {
    if (user.mustChangePassword !== true) return false;
    const cleanPath = sanitizeUrlForLog(req.originalUrl);
    const signature = `${req.method.toUpperCase()} ${cleanPath}`;
    return !PASSWORD_ROTATION_ALLOWLIST.has(signature);
};

const buildRejection = (status, body, logMsg = null, logMeta = null) => ({
    status,
    body,
    logMsg,
    logMeta,
});

// Reject tokens whose embedded tokenVersion lags behind the user document (revoked on logout/password reset/change).
const isTokenVersionStale = (decoded, user) =>
    (decoded.tokenVersion ?? 0) !== (user.tokenVersion ?? 0);

const validateAuthenticatedUser = (user, decoded, req) => {
    if (!user) {
        return buildRejection(401, { msg: "User no longer exists" }, "Token verified but user no longer exists", {
            userId: decoded.id,
            requestId: req.id,
        });
    }
    if (user.isActive === false) {
        return buildRejection(
            403,
            { msg: "Your account has been suspended. Please contact administration.", code: "ACCOUNT_SUSPENDED" },
            "Suspended account attempted API access",
            { userId: user.id, requestId: req.id }
        );
    }
    if (isTokenVersionStale(decoded, user) || verifyPasswordChanged(user.passwordChangedAt, decoded.iat)) {
        return buildRejection(
            401,
            { msg: "User recently changed password! Please log in again." },
            "Token rejected because password was changed after issuance",
            { userId: user.id, requestId: req.id }
        );
    }
    if (isBlockedByPasswordRotation(user, req)) {
        return buildRejection(403, {
            msg: "You must change your temporary password before continuing.",
            code: "PASSWORD_CHANGE_REQUIRED",
        });
    }
    return null;
};

/**
 * Verifies a Bearer JWT (rejecting media-purpose tokens), loads the sanitized user,
 * and checks active status, `tokenVersion`/password rotation, and mandatory password change.
 *
 * @param {string} token
 * @param {import("express").Request} req
 * @returns {Promise<{ user: import("mongoose").Document|null, rejection: object|null }>}
 */
const authenticateToken = async (token, req) => {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    // Scoped media-session tokens are only valid for file streaming, never Bearer API routes.
    if (decoded.purpose === "media") {
        return {
            user: null,
            rejection: buildRejection(
                401,
                { msg: "Invalid token type" },
                "Media-purpose token rejected on Bearer route",
                { ip: req.ip, requestId: req.id }
            ),
        };
    }
    const user = await User.findById(decoded.id).select(USER_SAFE_PROJECTION);
    const rejection = validateAuthenticatedUser(user, decoded, req);
    return { user, rejection };
};

/**
 * Requires a valid Bearer JWT and attaches the authenticated user to `req.user`.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 * @returns {Promise<import("express").Response|void>}
 */
const protect = async (req, res, next) => {
    const token = extractBearerToken(req);
    if (!token) {
        logger.warn("Missing or invalid authorization header format", { ip: req.ip, requestId: req.id });
        return res.status(401).json({ msg: "No token provided, authorization denied" });
    }
    if (!process.env.JWT_SECRET) {
        return res.status(500).json({ msg: "JWT_SECRET is not configured on the server" });
    }

    try {
        const { user, rejection } = await authenticateToken(token, req);
        if (rejection) {
            if (rejection.logMsg) logger.warn(rejection.logMsg, rejection.logMeta);
            return res.status(rejection.status).json(rejection.body);
        }
        req.user = user;
        return next();
    } catch (error) {
        logger.warn("JWT verification failed", { error: error.message, ip: req.ip, requestId: req.id });
        return res.status(401).json({ msg: "Invalid or expired token", error: error.message });
    }
};

/**
 * Optionally authenticates a request: attaches `req.user` when a valid Bearer token
 * is present, otherwise proceeds anonymously without failing.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 * @returns {Promise<void>}
 */
const optionalProtect = async (req, res, next) => {
    const token = extractBearerToken(req);
    if (!token || !process.env.JWT_SECRET) return next();
    try {
        const { user, rejection } = await authenticateToken(token, req);
        if (!rejection && user) {
            req.user = user;
        }
    } catch {
        // Ignore invalid/expired tokens on optional public routes.
    }
    return next();
};

/**
 * Middleware factory restricting route access to callers holding one of the allowed roles.
 *
 * @param {...string} roles - Permitted role names (e.g. `"super_admin"`, `"admin"`, `"instructor"`).
 * @returns {import("express").RequestHandler}
 */
const authorize = (...roles) => {
    return (req, res, next) => {
        if (!roles.includes(req.user.role)) {
            logger.warn(`Access denied. User role '${req.user.role}' lacks required roles: [${roles.join(", ")}]`, {
                userId: req.user.id,
                requestId: req.id,
                url: sanitizeUrlForLog(req.originalUrl),
            });
            return res.status(403).json({
                msg: `Access denied, requires one of roles: ${roles.join(", ")}`,
            });
        }
        next();
    };
};

module.exports = { protect, optionalProtect, authorize, isAdminRole };
