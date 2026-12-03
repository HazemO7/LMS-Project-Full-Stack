const SECRET_PATH_SEGMENT = /(\/reset-password\/)[^/?#]+/i;

const sanitizeUrlForLog = (rawUrl) =>
    String(rawUrl || "")
        .split("?")[0]
        .replace(SECRET_PATH_SEGMENT, "$1[REDACTED]");

module.exports = sanitizeUrlForLog;
