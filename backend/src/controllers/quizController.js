const catchAsync = require("../utils/catchAsync");
const quizService = require("../services/quizService");

const listCourseQuizzes = catchAsync(async (req, res) => {
    const data = await quizService.listCourseQuizzes(req.params.id, req.user);
    return res.status(200).json({ status: "success", data });
});

const createQuiz = catchAsync(async (req, res) => {
    const data = await quizService.createQuiz(req.body, req.user._id);
    return res.status(201).json({ status: "success", data });
});

const getQuizById = catchAsync(async (req, res) => {
    const data = await quizService.getQuizDetail(req.params.id, req.user);
    return res.status(200).json({ status: "success", data });
});

const updateQuiz = catchAsync(async (req, res) => {
    const data = await quizService.updateQuiz(req.params.id, req.body, req.user._id);
    return res.status(200).json({ status: "success", data });
});

const deleteQuiz = catchAsync(async (req, res) => {
    await quizService.deleteQuiz(req.params.id, req.user._id);
    return res.status(200).json({ status: "success", message: "Quiz deleted successfully" });
});

const startAttempt = catchAsync(async (req, res) => {
    const { statusCode, data } = await quizService.startQuizAttempt(req.params.id, req.user._id);
    return res.status(statusCode).json({ status: "success", data });
});

const getAttempt = catchAsync(async (req, res) => {
    const data = await quizService.getQuizAttempt(req.params.attemptId, req.user);
    return res.status(200).json({ status: "success", data });
});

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
