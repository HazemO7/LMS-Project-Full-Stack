/**
 * @file HTTP handlers for course gradebook matrix queries and streaming CSV exports.
 */

const catchAsync = require("../utils/catchAsync");
const { parseGradebookQuery } = require("../validators/gradebookValidator");
const gradebookService = require("../services/gradebookService");
const logger = require("../utils/logger");

/**
 * Returns paginated, filtered course gradebook rows for authorized staff.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const getCourseGradebook = catchAsync(async (req, res) => {
    const query = parseGradebookQuery(req.query);
    const data = await gradebookService.getCourseGradebook(
        req.params.id,
        req.user._id,
        query,
        req.id
    );
    return res.status(200).json({ status: "success", data });
});

/**
 * Streams a CSV export of the course gradebook; destroys the socket instead of calling
 * `next(err)` if failure occurs after response headers have been sent.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 * @returns {Promise<void>}
 */
const exportCourseGradebookCsv = async (req, res, next) => {
    try {
        await gradebookService.streamCourseGradebookCsv(
            req.params.id,
            req.user._id,
            res,
            req.id
        );
    } catch (err) {
        if (res.headersSent) {
            logger.error("Post-header gradebook CSV stream error", {
                error: err.message,
                courseId: req.params.id,
                requestId: req.id,
            });
            res.destroy(err);
            return;
        }
        next(err);
    }
};

module.exports = {
    getCourseGradebook,
    exportCourseGradebookCsv,
};
