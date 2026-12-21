/**
 * @file Password policy validation, bcrypt byte-limit guard, and temporary password generation.
 */
const crypto = require('crypto');

// bcrypt silently truncates inputs beyond 72 UTF-8 bytes; reject oversized passwords explicitly.
const MAX_BCRYPT_BYTES = 72;

/**
 * Checks whether a password string exceeds bcrypt's 72-byte UTF-8 input ceiling.
 *
 * @param {*} password - Candidate password value.
 * @returns {boolean} `true` if `password` is a string longer than 72 UTF-8 bytes.
 */
const isPasswordOverByteLimit = (password) =>
    typeof password === 'string' && Buffer.byteLength(password, 'utf8') > MAX_BCRYPT_BYTES;

/**
 * Validates a password against the security policy:
 * - Length >= 8 characters and <= 72 UTF-8 bytes (bcrypt ceiling)
 * - At least one uppercase letter, lowercase letter, digit, and special character
 *
 * @param {*} password - Candidate password to validate.
 * @returns {boolean} `true` if valid, `false` otherwise.
 */
const validatePasswordPolicy = (password) => {
    if (typeof password !== 'string' || password.length < 8) return false;
    if (isPasswordOverByteLimit(password)) return false;

    const hasUppercase = /[A-Z]/.test(password);
    const hasLowercase = /[a-z]/.test(password);
    const hasNumber = /\d/.test(password);
    const hasSpecial = /[!@#$%^&*(),.?":{}|<>]/.test(password);

    return hasUppercase && hasLowercase && hasNumber && hasSpecial;
};

/**
 * Generates a cryptographically random temporary password satisfying `validatePasswordPolicy`.
 * Uses visually unambiguous character sets and enforces a minimum length of 10 characters.
 *
 * @param {number} [length=12] - Desired password length (clamped to at least 10).
 * @returns {string} Shuffled temporary password.
 */
const generateTemporaryPassword = (length = 12) => {
    const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const lower = 'abcdefghijkmnopqrstuvwxyz';
    const digits = '23456789';
    const special = '!@#$%^&*';
    const all = upper + lower + digits + special;

    const pick = (chars) => chars[crypto.randomInt(0, chars.length)];
    const required = [pick(upper), pick(lower), pick(digits), pick(special)];
    const targetLength = Math.max(length, 10);

    for (let i = required.length; i < targetLength; i += 1) {
        required.push(pick(all));
    }

    // Fisher-Yates shuffle using crypto.randomInt
    for (let i = required.length - 1; i > 0; i -= 1) {
        const j = crypto.randomInt(0, i + 1);
        [required[i], required[j]] = [required[j], required[i]];
    }

    return required.join('');
};

module.exports = {
    MAX_BCRYPT_BYTES,
    isPasswordOverByteLimit,
    validatePasswordPolicy,
    generateTemporaryPassword
};
