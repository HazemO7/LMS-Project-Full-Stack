/**
 * @file Express rate limiters for auth endpoints, file uploads, media sessions,
 * and gradebook CSV exports.
 */

const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

// Forgot Password: 5 requests per hour per IP
const forgotPasswordLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 5,
    message: { msg: 'Too many password reset requests from this IP, please try again after an hour.' },
    standardHeaders: true,
    legacyHeaders: false,
});

// Reset Password: 10 requests per hour per IP
const resetPasswordLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 10,
    message: { msg: 'Too many password reset attempts from this IP, please try again after an hour.' },
    standardHeaders: true,
    legacyHeaders: false,
});

// Change Password: 5 requests per 15 minutes per IP
const changePasswordLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 5,
    message: { msg: 'Too many password change attempts from this IP, please try again after 15 minutes.' },
    standardHeaders: true,
    legacyHeaders: false,
});

// Login: 20 requests per 15 minutes per IP
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 20,
    message: { message: 'Too many login attempts. Please try again later.' },
    standardHeaders: true,
    legacyHeaders: false,
});

/**
 * Keys authenticated limiters by user ID (so shared NAT/campus IPs do not throttle
 * unrelated accounts), falling back to `ipKeyGenerator` for unauthenticated requests.
 *
 * @param {import("express").Request} req
 * @returns {string}
 */
const userOrIpKeyGenerator = (req) => req.user?._id?.toString() || ipKeyGenerator(req.ip);

// Media upload: 60 requests per 15 minutes per authenticated user
const uploadLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    keyGenerator: userOrIpKeyGenerator,
    message: { status: 'fail', message: 'Too many upload requests. Please try again later.' },
    standardHeaders: true,
    legacyHeaders: false,
});

// Media session cookie minting: 120 requests per 5 minutes per authenticated user
const mediaSessionLimiter = rateLimit({
    windowMs: 5 * 60 * 1000,
    max: 120,
    keyGenerator: userOrIpKeyGenerator,
    message: { status: 'fail', message: 'Too many media session requests. Please try again later.' },
    standardHeaders: true,
    legacyHeaders: false,
});

// Direct S3 upload completion: 60 requests per 15 minutes per authenticated user
const uploadCompleteLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    keyGenerator: userOrIpKeyGenerator,
    message: { status: 'fail', message: 'Too many upload completion requests. Please try again later.' },
    standardHeaders: true,
    legacyHeaders: false,
});

// Student submission upload: 20 requests per 15 minutes per authenticated user
const submissionUploadLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    keyGenerator: userOrIpKeyGenerator,
    message: { status: 'fail', message: 'Too many submission upload requests. Please try again later.' },
    standardHeaders: true,
    legacyHeaders: false,
});

// Student direct S3 submission completion: 20 requests per 15 minutes per authenticated user
const submissionCompleteLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    keyGenerator: userOrIpKeyGenerator,
    message: { status: 'fail', message: 'Too many submission upload completion requests. Please try again later.' },
    standardHeaders: true,
    legacyHeaders: false,
});

// Email change verification requests: 5 requests per 15 minutes per authenticated user
const emailChangeLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    keyGenerator: userOrIpKeyGenerator,
    message: { status: 'fail', message: 'Too many email change requests. Please try again after 15 minutes.' },
    standardHeaders: true,
    legacyHeaders: false,
});

// Gradebook CSV export: 10 requests per 5 minutes per authenticated user
const gradebookExportLimiter = rateLimit({
    windowMs: 5 * 60 * 1000,
    max: 10,
    keyGenerator: userOrIpKeyGenerator,
    message: { status: 'fail', message: 'Too many gradebook export requests. Please try again later.' },
    standardHeaders: true,
    legacyHeaders: false,
});

module.exports = {
    forgotPasswordLimiter,
    resetPasswordLimiter,
    changePasswordLimiter,
    loginLimiter,
    uploadLimiter,
    uploadCompleteLimiter,
    mediaSessionLimiter,
    submissionUploadLimiter,
    submissionCompleteLimiter,
    gradebookExportLimiter,
    emailChangeLimiter,
};
