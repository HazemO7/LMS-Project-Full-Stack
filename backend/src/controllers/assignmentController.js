const catchAsync = require("../utils/catchAsync");
const assignmentService = require("../services/assignmentService");
const submissionService = require("../services/submissionService");

const listCourseAssignments = catchAsync(async (req, res) => {
    const data = await assignmentService.listCourseAssignments(req.params.id, req.user);
    return res.status(200).json({ status: "success", data });
});

const createAssignment = catchAsync(async (req, res) => {
    const data = await assignmentService.createAssignment(req.body, req.user._id);
    return res.status(201).json({ status: "success", data });
});

const getAssignmentById = catchAsync(async (req, res) => {
    const data = await assignmentService.getAssignmentDetail(req.params.id, req.user);
    return res.status(200).json({ status: "success", data });
});

const updateAssignment = catchAsync(async (req, res) => {
    const data = await assignmentService.updateAssignment(req.params.id, req.body, req.user._id);
    return res.status(200).json({ status: "success", data });
});

const deleteAssignment = catchAsync(async (req, res) => {
    await assignmentService.deleteAssignment(req.params.id, req.user._id);
    return res.status(200).json({ status: "success", message: "Assignment deleted successfully" });
});

const upsertSubmission = catchAsync(async (req, res) => {
    const { statusCode, data } = await submissionService.upsertStudentSubmission(
        req.params.id,
        req.body,
        req.user._id
    );
    return res.status(statusCode).json({ status: "success", data });
});

const listSubmissions = catchAsync(async (req, res) => {
    const data = await submissionService.listAssignmentSubmissions(
        req.params.id,
        req.query,
        req.user._id
    );
    return res.status(200).json({ status: "success", data });
});

const gradeSubmission = catchAsync(async (req, res) => {
    const data = await submissionService.gradeSubmission(
        req.params.submissionId,
        req.body,
        req.user._id
    );
    return res.status(200).json({ status: "success", data });
});

module.exports = {
    listCourseAssignments,
    createAssignment,
    getAssignmentById,
    updateAssignment,
    deleteAssignment,
    upsertSubmission,
    listSubmissions,
    gradeSubmission,
};
