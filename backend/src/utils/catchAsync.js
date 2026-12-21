/**
 * @file Express async handler wrapper forwarding rejected promises to `next`.
 */

/**
 * Wraps an async Express middleware or route handler so unhandled rejections pass to Express error middleware.
 *
 * @param {Function} fn - Async Express handler `(req, res, next) => Promise<*>`.
 * @returns {Function} Wrapped Express middleware function.
 */
const catchAsync = fn => {
    return (req, res, next) => {
        fn(req, res, next).catch(next);
    };
};

module.exports = catchAsync;
