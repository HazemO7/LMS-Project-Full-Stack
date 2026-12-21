/**
 * @file Custom operational error class carrying HTTP status metadata for global error handling.
 */

/**
 * Error subclass for expected HTTP failures handled by `errorMiddleware`.
 * Marks instances with `isOperational = true` so callers can distinguish client/domain errors from crashes.
 */
class AppError extends Error {
    /**
     * @param {string} message - Human-readable error message.
     * @param {number} statusCode - HTTP status code (4xx sets `status` to `"fail"`, otherwise `"error"`).
     */
    constructor(message, statusCode) {
        super(message);

        this.statusCode = statusCode;
        this.status = `${statusCode}`.startsWith('4') ? 'fail' : 'error';
        this.isOperational = true;

        Error.captureStackTrace(this, this.constructor);
    }
}

module.exports = AppError;
