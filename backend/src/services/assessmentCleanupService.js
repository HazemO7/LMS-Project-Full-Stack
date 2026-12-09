const Quiz = require("../models/Quiz");
const QuizAttempt = require("../models/QuizAttempt");
const Assignment = require("../models/Assignment");
const Submission = require("../models/Submission");
const FileAsset = require("../models/FileAsset");
const { stageAssetsForDeletion } = require("./mediaCleanupService");
const AppError = require("../utils/AppError");

const collectSubmissionRefs = (submissions) => ({
    submissionIds: submissions.map((s) => s._id),
    submissionFileIds: submissions.flatMap((s) => s.files || []),
});

const stageUniqueAssetFilter = async (orClauses) => {
    if (orClauses.length === 0) return [];
    const assets = await FileAsset.find({ $or: orClauses }).select("_id storageKey");
    return stageAssetsForDeletion(assets);
};

const buildAssignmentAssetOrClauses = ({ assignmentIds = [], submissionIds = [], referencedFileIds = [] }) => {
    const clauses = [];
    if (assignmentIds.length > 0) clauses.push({ assignment: { $in: assignmentIds } });
    if (submissionIds.length > 0) clauses.push({ submission: { $in: submissionIds } });
    if (referencedFileIds.length > 0) clauses.push({ _id: { $in: referencedFileIds } });
    return clauses;
};

/**
 * Rejects module detach or cross-course moves when any target module still owns quizzes or assignments.
 */
const assertModulesHaveNoAssessments = async (moduleIds = []) => {
    if (!Array.isArray(moduleIds) || moduleIds.length === 0) return;
    const hasQuiz = await Quiz.exists({ module: { $in: moduleIds } });
    if (hasQuiz) {
        throw new AppError("Cannot detach or move a module that contains quizzes or assignments", 409);
    }
    const hasAssignment = await Assignment.exists({ module: { $in: moduleIds } });
    if (hasAssignment) {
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

const sweepSubmissionsAndAssets = async ({ assignmentIds = [], promptFileIds = [], submissionFilter }) => {
    const submissions = await Submission.find(submissionFilter).select("_id files");
    const { submissionIds, submissionFileIds } = collectSubmissionRefs(submissions);
    const clauses = buildAssignmentAssetOrClauses({
        assignmentIds,
        submissionIds,
        referencedFileIds: [...promptFileIds, ...submissionFileIds],
    });
    await stageUniqueAssetFilter(clauses);
    if (submissionIds.length > 0) {
        await Submission.deleteMany({ _id: { $in: submissionIds } });
    }
};

const sweepAndDeleteAssignments = async ({ assignments, submissionFilter, deleteAssignmentsFn }) => {
    const assignmentIds = assignments.map((a) => a._id);
    const promptFileIds = assignments.flatMap((a) => a.attachments || []);

    // Pre-delete sweep preserves parent Assignments on standalone failures so retries stay recoverable.
    await sweepSubmissionsAndAssets({ assignmentIds, promptFileIds, submissionFilter });
    await deleteAssignmentsFn();

    // Post-delete sweep captures any concurrent submission created before parent deletion completed.
    const lateSubs = await Submission.find(submissionFilter).select("_id files");
    if (lateSubs.length > 0) {
        await sweepSubmissionsAndAssets({ assignmentIds: [], promptFileIds: [], submissionFilter });
    }
};

/**
 * Deletes an assignment, cascades its submissions, and stages prompt + submission FileAssets.
 */
const deleteAssignmentWithSubmissions = async (assignmentId) => {
    const assignment = await Assignment.findById(assignmentId).select("_id attachments");
    const assignments = assignment ? [assignment] : [{ _id: assignmentId, attachments: [] }];
    await sweepAndDeleteAssignments({
        assignments,
        submissionFilter: { assignment: assignmentId },
        deleteAssignmentsFn: () => Assignment.findByIdAndDelete(assignmentId),
    });
};

const deleteModuleQuizzes = async (moduleIds) => {
    const quizzes = await Quiz.find({ module: { $in: moduleIds } }).select("_id");
    const quizIds = quizzes.map((q) => q._id);
    if (quizIds.length === 0) return;

    await QuizAttempt.deleteMany({ quiz: { $in: quizIds } });
    await Quiz.deleteMany({ _id: { $in: quizIds } });
    await QuizAttempt.deleteMany({ quiz: { $in: quizIds } });
};

const deleteModuleAssignments = async (moduleIds) => {
    const assignments = await Assignment.find({ module: { $in: moduleIds } }).select("_id attachments");
    const assignmentIds = assignments.map((a) => a._id);
    if (assignmentIds.length === 0) return;

    await sweepAndDeleteAssignments({
        assignments,
        submissionFilter: { assignment: { $in: assignmentIds } },
        deleteAssignmentsFn: () => Assignment.deleteMany({ _id: { $in: assignmentIds } }),
    });
};

/**
 * Deletes all quizzes and assignments inside the given modules along with attempts, submissions, and media.
 */
const deleteModuleAssessments = async (moduleIds = []) => {
    if (!Array.isArray(moduleIds) || moduleIds.length === 0) return;
    await deleteModuleQuizzes(moduleIds);
    await deleteModuleAssignments(moduleIds);
};

const deleteCourseQuizzes = async (courseId) => {
    const quizzes = await Quiz.find({ course: courseId }).select("_id");
    const quizIds = quizzes.map((q) => q._id);

    await Quiz.deleteMany({ course: courseId });
    const attemptFilter = quizIds.length > 0
        ? { $or: [{ course: courseId }, { quiz: { $in: quizIds } }] }
        : { course: courseId };
    await QuizAttempt.deleteMany(attemptFilter);
};

const deleteCourseAssignments = async (courseId) => {
    const assignments = await Assignment.find({ course: courseId }).select("_id attachments");
    const assignmentIds = assignments.map((a) => a._id);
    const subFilter = assignmentIds.length > 0
        ? { $or: [{ course: courseId }, { assignment: { $in: assignmentIds } }] }
        : { course: courseId };

    await sweepAndDeleteAssignments({
        assignments,
        submissionFilter: subFilter,
        deleteAssignmentsFn: () => Assignment.deleteMany({ course: courseId }),
    });
};

/**
 * Deletes all quizzes, attempts, assignments, submissions, and assessment media belonging to a course.
 */
const deleteCourseAssessments = async (courseId) => {
    await deleteCourseQuizzes(courseId);
    await deleteCourseAssignments(courseId);
};

/**
 * Cascades permanent user deletion across QuizAttempts, Submissions, gradedBy refs,
 * and private submission/pending FileAssets while preserving transferred-course enrolled/public assets.
 */
const deleteUserAssessments = async (userId) => {
    await QuizAttempt.deleteMany({ student: userId });

    const studentSubmissions = await Submission.find({ student: userId }).select("_id files");
    const { submissionIds, submissionFileIds } = collectSubmissionRefs(studentSubmissions);

    await Submission.deleteMany({ student: userId });
    await Submission.updateMany({ gradedBy: userId }, { $set: { gradedBy: null } });

    const orClauses = [
        { uploadedBy: userId, visibility: "submission" },
        { uploadedBy: userId, status: { $in: ["pending", "deleting"] } },
    ];
    if (submissionFileIds.length > 0) orClauses.push({ _id: { $in: submissionFileIds } });
    if (submissionIds.length > 0) orClauses.push({ submission: { $in: submissionIds } });

    await stageUniqueAssetFilter(orClauses);
};

module.exports = {
    assertModulesHaveNoAssessments,
    deleteQuizWithAttempts,
    deleteAssignmentWithSubmissions,
    deleteModuleAssessments,
    deleteCourseAssessments,
    deleteUserAssessments,
};
