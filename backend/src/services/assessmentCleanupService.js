/**
 * @file Cascade cleanup and detach guards for quizzes, attempts, assignments, submissions, and assessment media.
 */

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
 * @param {Array<string|Object>} [moduleIds=[]] - Module IDs being detached or reassigned.
 * @returns {Promise<void>}
 * @throws {AppError} 409 when any module still contains a quiz or assignment.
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
 * @param {string|Object} quizId - Target quiz ID.
 * @returns {Promise<void>}
 */
const deleteQuizWithAttempts = async (quizId) => {
    // Delete parent quiz first so no new attempt can start while existing attempts are removed.
    await Quiz.findByIdAndDelete(quizId);
    await QuizAttempt.deleteMany({ quiz: quizId });
};

/**
 * Finds matching submissions, stages all linked prompt/submission FileAssets into PendingDeletion,
 * and then deletes those submission documents.
 * @param {Object} params - Sweep parameters.
 * @param {Array<string|Object>} [params.assignmentIds=[]] - Assignment IDs whose attached assets should be staged.
 * @param {Array<string|Object>} [params.promptFileIds=[]] - Prompt attachment FileAsset IDs referenced directly on assignments.
 * @param {Object} params.submissionFilter - MongoDB filter identifying submissions to remove.
 * @returns {Promise<void>}
 */
const sweepSubmissionsAndAssets = async ({ assignmentIds = [], promptFileIds = [], submissionFilter }) => {
    const submissions = await Submission.find(submissionFilter).select("_id files");
    const { submissionIds, submissionFileIds } = collectSubmissionRefs(submissions);
    const clauses = buildAssignmentAssetOrClauses({
        assignmentIds,
        submissionIds,
        referencedFileIds: [...promptFileIds, ...submissionFileIds],
    });
    // Enqueue PendingDeletion rows before deleting Submission documents so asset refs stay discoverable on failure.
    await stageUniqueAssetFilter(clauses);
    if (submissionIds.length > 0) {
        await Submission.deleteMany({ _id: { $in: submissionIds } });
    }
};

/**
 * Performs a pre-delete sweep, removes parent assignments, and runs a post-delete sweep to catch races.
 * @param {Object} params - Sweep/delete configuration.
 * @param {Array<Object>} params.assignments - Assignment projections containing `_id` and `attachments`.
 * @param {Object} params.submissionFilter - MongoDB filter for child submissions.
 * @param {Function} params.deleteAssignmentsFn - Callback that deletes the parent Assignment documents.
 * @returns {Promise<void>}
 */
const sweepAndDeleteAssignments = async ({ assignments, submissionFilter, deleteAssignmentsFn }) => {
    const assignmentIds = assignments.map((a) => a._id);
    const promptFileIds = assignments.flatMap((a) => a.attachments || []);

    // Pre-delete sweep preserves parent Assignments on standalone failures so retries stay recoverable.
    await sweepSubmissionsAndAssets({ assignmentIds, promptFileIds, submissionFilter });
    await deleteAssignmentsFn();

    // Post-delete sweep captures any concurrent prompt attachment or submission created before parent deletion completed.
    await sweepSubmissionsAndAssets({ assignmentIds, promptFileIds: [], submissionFilter });
};

/**
 * Deletes an assignment, cascades its submissions, and stages prompt + submission FileAssets.
 * @param {string|Object} assignmentId - Target assignment ID.
 * @returns {Promise<void>}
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

    // Sweep attempts before and after removing quizzes to stay retry-safe and catch concurrent starts.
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
 * @param {Array<string|Object>} [moduleIds=[]] - Module IDs being deleted.
 * @returns {Promise<void>}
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
    // Match by quiz IDs as well as course so attempts with drifted course refs are still removed.
    const attemptFilter = quizIds.length > 0
        ? { $or: [{ course: courseId }, { quiz: { $in: quizIds } }] }
        : { course: courseId };
    await QuizAttempt.deleteMany(attemptFilter);
};

const deleteCourseAssignments = async (courseId) => {
    const assignments = await Assignment.find({ course: courseId }).select("_id attachments");
    const assignmentIds = assignments.map((a) => a._id);
    // Match by assignment IDs as well as course to sweep submissions even if course refs drifted.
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
 * @param {string|Object} courseId - Target course ID.
 * @returns {Promise<void>}
 */
const deleteCourseAssessments = async (courseId) => {
    await deleteCourseQuizzes(courseId);
    await deleteCourseAssignments(courseId);
};

/**
 * Cascades permanent user deletion across QuizAttempts, Submissions, gradedBy refs,
 * and private submission/pending FileAssets while preserving transferred-course enrolled/public assets.
 * @param {string|Object} userId - ID of the user being permanently deleted.
 * @returns {Promise<void>}
 */
const deleteUserAssessments = async (userId) => {
    await QuizAttempt.deleteMany({ student: userId });

    const studentSubmissions = await Submission.find({ student: userId }).select("_id files");
    const { submissionIds, submissionFileIds } = collectSubmissionRefs(studentSubmissions);

    await Submission.deleteMany({ student: userId });
    // Clear instructor references without deleting other students' graded submissions.
    await Submission.updateMany({ gradedBy: userId }, { $set: { gradedBy: null } });

    // Only stage private submission uploads or unfinished pending/deleting uploads so course media survives.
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
