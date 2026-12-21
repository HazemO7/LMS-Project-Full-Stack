/**
 * @file HTTP handlers for course assignments, student submissions, and grading.
 */

const catchAsync = require("../utils/catchAsync");
const assignmentService = require("../services/assignmentService");
const submissionService = require("../services/submissionService");

/**
 * Lists assignments for a course scoped to the caller's role and visibility.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const listCourseAssignments = catchAsync(async (req, res) => {
    const data = await assignmentService.listCourseAssignments(req.params.id, req.user);
    return res.status(200).json({ status: "success", data });
});

/**
 * Creates a new assignment for a course the caller is authorized to manage.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const createAssignment = catchAsync(async (req, res) => {
    const data = await assignmentService.createAssignment(req.body, req.user._id);
    return res.status(201).json({ status: "success", data });
});

/**
 * Retrieves detail for a single assignment scoped to the caller.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const getAssignmentById = catchAsync(async (req, res) => {
    const data = await assignmentService.getAssignmentDetail(req.params.id, req.user);
    return res.status(200).json({ status: "success", data });
});

/**
 * Updates an existing assignment.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const updateAssignment = catchAsync(async (req, res) => {
    const data = await assignmentService.updateAssignment(req.params.id, req.body, req.user._id);
    return res.status(200).json({ status: "success", data });
});

/**
 * Deletes an assignment and its dependent data via the assignment service.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const deleteAssignment = catchAsync(async (req, res) => {
    await assignmentService.deleteAssignment(req.params.id, req.user._id);
    return res.status(200).json({ status: "success", message: "Assignment deleted successfully" });
});

/**
 * Creates or updates the authenticated student's submission for an assignment.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const upsertSubmission = catchAsync(async (req, res) => {
    const { statusCode, data } = await submissionService.upsertStudentSubmission(
        req.params.id,
        req.body,
        req.user._id
    );
    return res.status(statusCode).json({ status: "success", data });
});

/**
 * Lists submissions for an assignment for authorized staff.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const listSubmissions = catchAsync(async (req, res) => {
    const data = await submissionService.listAssignmentSubmissions(
        req.params.id,
        req.query,
        req.user._id
    );
    return res.status(200).json({ status: "success", data });
});

/**
 * Records a grade, feedback, or resubmission request for a student submission.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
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
