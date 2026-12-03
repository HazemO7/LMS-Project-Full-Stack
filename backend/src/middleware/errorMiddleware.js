const AppError = require('../utils/AppError');
const logger = require('../utils/logger');
const sanitizeUrlForLog = require('../utils/sanitizeUrlForLog');

const MULTER_BAD_REQUEST_CODES = new Set(['LIMIT_UNEXPECTED_FILE', 'LIMIT_FILE_COUNT']);

const isMulterBadRequestCode = (code) =>
    MULTER_BAD_REQUEST_CODES.has(code) || String(code || '').startsWith('LIMIT_FIELD_');

const formatMulterBadRequest = (err) =>
    new AppError(err.message || 'Invalid multipart upload payload.', 400);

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
