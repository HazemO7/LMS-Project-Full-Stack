/**
 * @file URL redaction helper for request and security logs.
 */

// Matches the reset token path segment in `/reset-password/<token>`.
const SECRET_PATH_SEGMENT = /(\/reset-password\/)[^/?#]+/i;

/**
 * Strips query parameters and redacts password-reset tokens from a URL before logging.
 *
 * @param {string|undefined|null} rawUrl - Raw request URL (`req.originalUrl`).
 * @returns {string} Sanitized URL path safe to write to logs.
 */
const sanitizeUrlForLog = (rawUrl) =>
    String(rawUrl || "")
        .split("?")[0]
        .replace(SECRET_PATH_SEGMENT, "$1[REDACTED]");

module.exports = sanitizeUrlForLog;
