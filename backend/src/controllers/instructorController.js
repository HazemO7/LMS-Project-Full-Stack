/**
 * @file HTTP handlers for the instructor studio dashboard and pending-submissions queue.
 */

const catchAsync = require("../utils/catchAsync");
const {
    parseDashboardQuery,
    parsePendingSubmissionsQuery,
} = require("../validators/instructorValidator");
const instructorService = require("../services/instructorService");

/**
 * Returns instructor dashboard metrics and course summaries scoped by validated query params.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const getDashboard = catchAsync(async (req, res) => {
    const query = parseDashboardQuery(req.query);
    const data = await instructorService.getInstructorDashboard(req.user._id, query, req.id);
    return res.status(200).json({ status: "success", data });
});

/**
 * Returns pending assignment submissions awaiting grading for the instructor's scope.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const getPendingSubmissions = catchAsync(async (req, res) => {
    const query = parsePendingSubmissionsQuery(req.query);
    const data = await instructorService.listPendingSubmissions(req.user._id, query, req.id);
    return res.status(200).json({ status: "success", data });
});

module.exports = {
    getDashboard,
    getPendingSubmissions,
};
