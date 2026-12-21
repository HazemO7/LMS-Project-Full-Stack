/**
 * @file Course progress HTTP handlers for toggling lesson completion and
 * computing unified lesson, quiz, assignment, and gradebook progress.
 */

const Progress = require('../models/Progress');
const Course = require('../models/Course');
const Module = require('../models/Module');
const Lesson = require('../models/Lesson');
const Enrollment = require('../models/Enrollment');
const User = require('../models/User');
const Quiz = require('../models/Quiz');
const QuizAttempt = require('../models/QuizAttempt');
const Assignment = require('../models/Assignment');
const Submission = require('../models/Submission');
const { expireOverdueAttemptsForStudent } = require('../services/quizService');
const {
    collectCourseLessonIds,
    summarizeQuizProgress,
    summarizeAssignmentProgress,
} = require('../services/gradebookCalculationService');
const { withSuperAdminLock, runOptionalTransaction } = require('../services/governanceLockService');
const logger = require('../utils/logger');

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const isValidObjectId = (id) => typeof id === 'string' && OBJECT_ID_REGEX.test(id);
const isUnpublishedCourse = (course) => Boolean(course.status && course.status !== 'published');

const collectLessonModules = async (lesson) => {
    const listed = await Module.find({ lesson: lesson._id }).select('_id course');
    if (!lesson.module) return listed;
    const pointedId = lesson.module.toString();
    if (listed.some((m) => m._id.toString() === pointedId)) return listed;
    const pointed = await Module.findById(lesson.module).select('_id course');
    return pointed ? [...listed, pointed] : listed;
};

/**
 * Checks whether a lesson belongs to `courseId` via either direct `Module.course`
 * links or the course's `modules` array.
 *
 * @param {import("mongoose").Document} lesson
 * @param {string} courseId
 * @returns {Promise<boolean>}
 */
const lessonBelongsToCourse = async (lesson, courseId) => {
    const holderMods = await collectLessonModules(lesson);
    if (holderMods.length === 0) return false;
    const canonicalCourseId = courseId.toLowerCase();
    if (holderMods.some((m) => m.course && m.course.toString() === canonicalCourseId)) return true;
    const modIds = holderMods.map((m) => m._id);
    return Boolean(await Course.exists({ _id: canonicalCourseId, modules: { $in: modIds } }));
};

const verifyLessonCourseMembership = async (lessonId, courseId) => {
    const lesson = await Lesson.findById(lessonId).select('_id module');
    if (!lesson) return { status: 404, message: 'Lesson not found' };
    if (!(await lessonBelongsToCourse(lesson, courseId))) {
        return { status: 400, message: 'Lesson does not belong to the specified course' };
    }
    return null;
};

const verifyCourseAccessForCompletion = async (actor, courseId) => {
    const course = await Course.findById(courseId).select('_id status');
    if (!course) return { status: 404, message: 'Course not found' };
    if (actor.role === 'student' && isUnpublishedCourse(course)) {
        return { status: 403, message: 'Course is not currently available' };
    }
    const enrollment = await Enrollment.findOne({ user: actor._id, course: courseId });
    if (!enrollment && actor.role === 'student') {
        return { status: 403, message: 'You must be enrolled to complete lessons' };
    }
    return null;
};

/**
 * Toggles a user's lesson completion record after re-checking account status,
 * enrollment/course visibility, and lesson membership inside `withSuperAdminLock`.
 *
 * @param {import("express").Request} req
 * @param {string} lessonId
 * @param {string} courseId
 * @returns {Promise<{ status: number, message?: string, progress?: import("mongoose").Document }>}
 */
const executeLessonCompletion = async (req, lessonId, courseId) => {
    const actor = await User.findById(req.user._id).select('_id role isActive');
    if (!actor) return { status: 401, message: 'User no longer exists' };
    if (actor.isActive === false) {
        return { status: 403, message: 'Your account has been suspended. Please contact administration.' };
    }

    const accessErr = await verifyCourseAccessForCompletion(actor, courseId);
    if (accessErr) return accessErr;

    const membershipErr = await verifyLessonCourseMembership(lessonId, courseId);
    if (membershipErr) return membershipErr;

    let progress = await Progress.findOne({ user: actor._id, lesson: lessonId });
    if (progress) {
        progress.completed = !progress.completed;
        await progress.save();
    } else {
        progress = await Progress.create({
            user: actor._id,
            course: courseId,
            lesson: lessonId,
            completed: true,
        });
    }
    return { status: 200, progress };
};

const handleLessonCompletionError = (error, req, res) => {
    if (error && error.isOperational) {
        return res.status(error.statusCode).json({ message: error.message });
    }
    logger.error("Lesson completion error", { error: error?.message, lessonId: req.params.id, requestId: req.id });
    return res.status(500).json({ message: "Failed to update lesson progress" });
};

const parseLessonCompletionIds = (lessonId, courseId) => {
    if (!courseId) return { error: "courseId is required in request body" };
    if (!isValidObjectId(lessonId) || !isValidObjectId(courseId)) {
        return { error: "Invalid lesson or course ID" };
    }
    return {
        normalizedLessonId: lessonId.toLowerCase(),
        normalizedCourseId: courseId.toLowerCase(),
    };
};

/**
 * Toggles completion state for a lesson in a course under `withSuperAdminLock`.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
// when a student clicks "complete" on a lesson, we toggle their progress for that lesson
const completeLesson = async (req, res) => {
    try {
        const parsed = parseLessonCompletionIds(req.params.id, req.body.courseId);
        if (parsed.error) return res.status(400).json({ message: parsed.error });
        const { normalizedLessonId, normalizedCourseId } = parsed;

        // Serialize against unenrollment, account suspension, and curriculum restructuring.
        const outcome = await withSuperAdminLock(() =>
            executeLessonCompletion(req, normalizedLessonId, normalizedCourseId)
        );
        if (outcome.status !== 200) {
            return res.status(outcome.status).json({ message: outcome.message });
        }

        const { progress } = outcome;
        logger.info(`Lesson progress toggled to ${progress.completed ? 'complete' : 'incomplete'}`, {
            lessonId: normalizedLessonId, courseId: normalizedCourseId, userId: req.user._id, completed: progress.completed, requestId: req.id,
        });

        return res.status(200).json({ status: "success", data: progress });
    } catch (error) {
        return handleLessonCompletionError(error, req, res);
    }
};


/**
 * Reads published assessments and student attempts/submissions inside one optional
 * transaction so progress ratios and earned/total points stay mutually consistent.
 *
 * @param {import("mongoose").Types.ObjectId} courseId
 * @param {import("mongoose").Types.ObjectId} userId
 * @returns {Promise<{ publishedQuizzes: Array, finalizedAttempts: Array, publishedAssignments: Array, submissions: Array }>}
 */
const loadUnifiedProgressSnapshot = (courseId, userId) =>
    runOptionalTransaction(async () => {
        const publishedQuizzes = await Quiz.find({ course: courseId, isPublished: true })
            .select('_id totalPoints')
            .lean();
        const finalizedAttempts = await QuizAttempt.find({
            course: courseId,
            student: userId,
            status: { $in: ['submitted', 'expired'] },
        })
            .select('quiz earnedPoints passed status')
            .lean();
        const publishedAssignments = await Assignment.find({ course: courseId, isPublished: true })
            .select('_id maxPoints')
            .lean();
        const submissions = await Submission.find({ course: courseId, student: userId })
            .select('assignment status score')
            .lean();
        return { publishedQuizzes, finalizedAttempts, publishedAssignments, submissions };
    });

/**
 * Expires overdue quiz attempts first, then merges lesson, quiz, assignment, and
 * gradebook point totals into a unified breakdown.
 *
 * @param {import("mongoose").Types.ObjectId} courseId
 * @param {import("mongoose").Types.ObjectId} userId
 * @param {{ completed: number, total: number, completedIds: Array }} lessonStats
 * @returns {Promise<object>}
 */
const computeUnifiedProgressBreakdown = async (courseId, userId, lessonStats) => {
    await expireOverdueAttemptsForStudent({ courseId, studentId: userId });

    const {
        publishedQuizzes,
        finalizedAttempts,
        publishedAssignments,
        submissions,
    } = await loadUnifiedProgressSnapshot(courseId, userId);

    const { summary: quizzes, quizPoints } = summarizeQuizProgress(publishedQuizzes, finalizedAttempts);
    const { summary: assignments, assignmentPoints } = summarizeAssignmentProgress(publishedAssignments, submissions);

    const overallCompleted = lessonStats.completed + quizzes.passed + assignments.completed;
    const overallTotal = lessonStats.total + quizzes.total + assignments.total;
    const overallPercentage = overallTotal === 0 ? 0 : Math.round((overallCompleted / overallTotal) * 100);

    return {
        overall: { completed: overallCompleted, total: overallTotal, percentage: overallPercentage },
        lessons: lessonStats,
        quizzes,
        assignments,
        gradebook: {
            earnedPoints: quizPoints.earnedPoints + assignmentPoints.earnedPoints,
            totalPoints: quizPoints.totalPoints + assignmentPoints.totalPoints,
        },
    };
};

const verifyStudentProgressAccess = async (user, course) => {
    if (user.role !== 'student') return null;
    if (isUnpublishedCourse(course)) {
        return { status: 403, message: "Course is not currently available" };
    }
    const enrolled = await Enrollment.exists({ user: user._id, course: course._id });
    return enrolled ? null : { status: 403, message: "You must be enrolled to view course progress" };
};

const computeLessonProgressStats = async (course, userId) => {
    const currentLessonIds = collectCourseLessonIds(course);
    const totalLessons = currentLessonIds.length;
    const completedDocs = totalLessons === 0
        ? []
        : await Progress.find({
            user: userId,
            course: course._id,
            completed: true,
            lesson: { $in: currentLessonIds },
        });
    const completedCount = completedDocs.length;
    return {
        percentage: totalLessons === 0 ? 0 : Math.round((completedCount / totalLessons) * 100),
        completedCount,
        totalLessons,
        completedLessons: completedDocs.map((p) => p.lesson),
    };
};

/**
 * Returns overall course progress for the authenticated user, including legacy lesson
 * fields alongside unified quiz, assignment, and gradebook summaries.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response|void>}
 */
const getCourseProgress = async (req, res) => {
    try {
        const courseId = req.params.id;
        if (!isValidObjectId(courseId)) {
            return res.status(400).json({ message: "Invalid course ID" });
        }

        const course = await Course.findById(courseId).populate("modules", "lesson");
        if (!course) return res.status(404).json({ message: "Course not found" });

        const accessErr = await verifyStudentProgressAccess(req.user, course);
        if (accessErr) return res.status(accessErr.status).json({ message: accessErr.message });

        const lessonData = await computeLessonProgressStats(course, req.user._id);
        const unified = await computeUnifiedProgressBreakdown(course._id, req.user._id, {
            completed: lessonData.completedCount,
            total: lessonData.totalLessons,
            completedIds: lessonData.completedLessons,
        });

        res.status(200).json({ status: "success", ...lessonData, ...unified });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

module.exports = { completeLesson, getCourseProgress };
