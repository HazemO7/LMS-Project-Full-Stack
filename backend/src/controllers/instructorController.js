const catchAsync = require("../utils/catchAsync");
const {
    parseDashboardQuery,
    parsePendingSubmissionsQuery,
} = require("../validators/instructorValidator");
const instructorService = require("../services/instructorService");

const getDashboard = catchAsync(async (req, res) => {
    const query = parseDashboardQuery(req.query);
    const data = await instructorService.getInstructorDashboard(req.user._id, query, req.id);
    return res.status(200).json({ status: "success", data });
});

const getPendingSubmissions = catchAsync(async (req, res) => {
    const query = parsePendingSubmissionsQuery(req.query);
    const data = await instructorService.listPendingSubmissions(req.user._id, query, req.id);
    return res.status(200).json({ status: "success", data });
});

module.exports = {
    getDashboard,
    getPendingSubmissions,
};
