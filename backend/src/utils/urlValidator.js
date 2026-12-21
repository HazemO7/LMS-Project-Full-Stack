/**
 * @file Protocol allowlist helper preventing unsafe URL schemes (e.g., `javascript:`, `data:`).
 */

/**
 * Returns `true` only when `value` parses as an absolute URL with `http:` or `https:` protocol.
 *
 * @param {*} value - Candidate URL string.
 * @returns {boolean} Whether `value` is a valid HTTP(S) URL.
 */
const isHttpOrHttpsUrl = (value) => {
    if (typeof value !== "string") return false;
    try {
        const parsed = new URL(value);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
        return false;
    }
};

module.exports = { isHttpOrHttpsUrl };
