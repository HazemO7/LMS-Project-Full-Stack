const Quiz = require("../models/Quiz");
const QuizAttempt = require("../models/QuizAttempt");
const AppError = require("../utils/AppError");

/**
 * Rejects module detach or cross-course moves when any target module still owns quizzes.
 */
const assertModulesHaveNoAssessments = async (moduleIds = []) => {
    if (!Array.isArray(moduleIds) || moduleIds.length === 0) return;
    const hasAssessment = await Quiz.exists({ module: { $in: moduleIds } });
    if (hasAssessment) {
        throw new AppError("Cannot detach or move a module that contains quizzes or assignments", 409);
    }
};

/**
 * Deletes a quiz and all of its student attempts (quiz deleted first for concurrency safety).
 */
const deleteQuizWithAttempts = async (quizId) => {
    await Quiz.findByIdAndDelete(quizId);
    await QuizAttempt.deleteMany({ quiz: quizId });
};

/**
 * Deletes all quizzes inside the given modules and their dependent attempts.
 */
const deleteModuleAssessments = async (moduleIds = []) => {
    if (!Array.isArray(moduleIds) || moduleIds.length === 0) return;
    const quizzes = await Quiz.find({ module: { $in: moduleIds } }).select("_id");
    const quizIds = quizzes.map((q) => q._id);
    if (quizIds.length === 0) return;

    await QuizAttempt.deleteMany({ quiz: { $in: quizIds } });
    await Quiz.deleteMany({ _id: { $in: quizIds } });
    await QuizAttempt.deleteMany({ quiz: { $in: quizIds } });
};

/**
 * Deletes all quizzes and quiz attempts belonging to a course.
 */
const deleteCourseAssessments = async (courseId) => {
    const quizzes = await Quiz.find({ course: courseId }).select("_id");
    const quizIds = quizzes.map((q) => q._id);

    await Quiz.deleteMany({ course: courseId });
    const attemptFilter = quizIds.length > 0
        ? { $or: [{ course: courseId }, { quiz: { $in: quizIds } }] }
        : { course: courseId };
    await QuizAttempt.deleteMany(attemptFilter);
};

/**
 * Deletes all student quiz attempts owned by a permanently deleted user.
 */
const deleteUserAssessments = async (userId) => {
    await QuizAttempt.deleteMany({ student: userId });
};

module.exports = {
    assertModulesHaveNoAssessments,
    deleteQuizWithAttempts,
    deleteModuleAssessments,
    deleteCourseAssessments,
    deleteUserAssessments,
};
