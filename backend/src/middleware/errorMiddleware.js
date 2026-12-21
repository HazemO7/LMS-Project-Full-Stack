/**
 * @file Express global error-handling middleware normalizing Multer errors and
 * separating operational responses from unexpected server failures.
 */

const AppError = require('../utils/AppError');
const logger = require('../utils/logger');
const sanitizeUrlForLog = require('../utils/sanitizeUrlForLog');

const MULTER_BAD_REQUEST_CODES = new Set(['LIMIT_UNEXPECTED_FILE', 'LIMIT_FILE_COUNT']);

const isMulterBadRequestCode = (code) =>
    MULTER_BAD_REQUEST_CODES.has(code) || String(code || '').startsWith('LIMIT_FIELD_');

const formatMulterBadRequest = (err) =>
    new AppError(err.message || 'Invalid multipart upload payload.', 400);

/**
 * Converts Multer upload limit errors into operational `AppError` instances with
 * appropriate HTTP status codes (413 for size limit, 400 for malformed field counts).
 *
 * @param {Error & { name?: string, code?: string }} err
 * @returns {Error}
 */
const normalizeMulterError = (err) => {
    if (err?.name !== 'MulterError') return err;
    if (err.code === 'LIMIT_FILE_SIZE') {
        return new AppError('Uploaded file exceeds the maximum allowed size.', 413);
    }
    if (isMulterBadRequestCode(err.code)) {
        return formatMulterBadRequest(err);
    }
    return err;
};

/**
 * In production, exposes messages only for `err.isOperational` errors; unexpected
 * errors are logged with sanitized URLs and masked behind a generic 500 payload.
 *
 * @param {Error & { isOperational?: boolean, statusCode?: number, status?: string }} err
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {import("express").Response}
 */
const sendProductionError = (err, req, res) => {
    if (err.isOperational) {
        return res.status(err.statusCode).json({
            status: err.status,
            message: err.message,
        });
    }

    // Programming or other unknown error: don't leak error details or sensitive headers/query strings
    logger.error(err.message, {
        stack: err.stack,
        method: req.method,
        url: sanitizeUrlForLog(req.originalUrl || req.url),
        ip: req.ip,
        userId: req.user ? req.user.id : 'unauthenticated',
        requestId: req.id,
    });

    return res.status(500).json({
        status: 'error',
        message: 'Something went very wrong!',
    });
};

/**
 * Global Express error handler. Delegates to Express's default handler if headers
 * were already sent; otherwise returns full diagnostics in development or delegates
 * to `sendProductionError` in all other environments.
 *
 * @param {Error & { statusCode?: number, status?: string }} err
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 * @returns {import("express").Response|void}
 */
const globalErrorHandler = (err, req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }

    const normalizedErr = normalizeMulterError(err);
    normalizedErr.statusCode = normalizedErr.statusCode || 500;
    normalizedErr.status = normalizedErr.status || 'error';

    // Development vs Production error response handling
    if (process.env.NODE_ENV === 'development') {
        return res.status(normalizedErr.statusCode).json({
            status: normalizedErr.status,
            error: normalizedErr,
            message: normalizedErr.message,
            stack: normalizedErr.stack,
        });
    }

    return sendProductionError(normalizedErr, req, res);
};

module.exports = globalErrorHandler;
