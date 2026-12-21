/**
 * @file HTTP handlers for course quizzes and timed student quiz attempts.
 */

const catchAsync = require("../utils/catchAsync");
const quizService = require("../services/quizService");

/**
 * Lists quizzes for a course scoped to the caller's role and visibility.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const listCourseQuizzes = catchAsync(async (req, res) => {
    const data = await quizService.listCourseQuizzes(req.params.id, req.user);
    return res.status(200).json({ status: "success", data });
});

/**
 * Creates a new quiz for a course the caller is authorized to manage.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const createQuiz = catchAsync(async (req, res) => {
    const data = await quizService.createQuiz(req.body, req.user._id);
    return res.status(201).json({ status: "success", data });
});

/**
 * Returns quiz details scoped to the caller (redacting answer keys for students).
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const getQuizById = catchAsync(async (req, res) => {
    const data = await quizService.getQuizDetail(req.params.id, req.user);
    return res.status(200).json({ status: "success", data });
});

/**
 * Updates an existing quiz definition.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const updateQuiz = catchAsync(async (req, res) => {
    const data = await quizService.updateQuiz(req.params.id, req.body, req.user._id);
    return res.status(200).json({ status: "success", data });
});

/**
 * Deletes a quiz and its associated attempts via the quiz service.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const deleteQuiz = catchAsync(async (req, res) => {
    await quizService.deleteQuiz(req.params.id, req.user._id);
    return res.status(200).json({ status: "success", message: "Quiz deleted successfully" });
});

/**
 * Starts a new quiz attempt or resumes an active attempt for the authenticated student.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const startAttempt = catchAsync(async (req, res) => {
    const { statusCode, data } = await quizService.startQuizAttempt(req.params.id, req.user._id);
    return res.status(statusCode).json({ status: "success", data });
});

/**
 * Retrieves a quiz attempt scoped to the owning student or authorized course staff.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const getAttempt = catchAsync(async (req, res) => {
    const data = await quizService.getQuizAttempt(req.params.attemptId, req.user);
    return res.status(200).json({ status: "success", data });
});

/**
 * Submits answers for an active attempt and returns the graded result.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const submitAttempt = catchAsync(async (req, res) => {
    const data = await quizService.submitQuizAttempt(
        req.params.attemptId,
        req.body.answers,
        req.user._id
    );
    return res.status(200).json({ status: "success", data });
});

module.exports = {
    listCourseQuizzes,
    createQuiz,
    getQuizById,
    updateQuiz,
    deleteQuiz,
    startAttempt,
    getAttempt,
    submitAttempt,
};
