const catchAsync = require("../utils/catchAsync");
const { parseGradebookQuery } = require("../validators/gradebookValidator");
const gradebookService = require("../services/gradebookService");
const logger = require("../utils/logger");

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
