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

// when a student clicks "complete" on a lesson, we toggle their progress for that lesson
const completeLesson = async (req, res) => {
    try {
        const parsed = parseLessonCompletionIds(req.params.id, req.body.courseId);
        if (parsed.error) return res.status(400).json({ message: parsed.error });
        const { normalizedLessonId, normalizedCourseId } = parsed;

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


const recordPublishedQuizAttempt = (attempt, publishedIds, state) => {
    const qid = String(attempt.quiz);
    if (!publishedIds.has(qid)) return;
    if (attempt.status === 'submitted' && attempt.passed === true) {
        state.passedSet.add(qid);
    }
    const prev = state.bestEarnedByQuiz.get(qid) ?? 0;
    if (attempt.earnedPoints > prev) state.bestEarnedByQuiz.set(qid, attempt.earnedPoints);
};

const clampPointsToMax = (earned, maxPoints) => Math.min(earned, maxPoints);

const summarizeQuizProgress = (publishedQuizzes, finalizedAttempts) => {
    const publishedIds = new Set(publishedQuizzes.map((q) => String(q._id)));
    const state = { passedSet: new Set(), bestEarnedByQuiz: new Map() };
    finalizedAttempts.forEach((attempt) => recordPublishedQuizAttempt(attempt, publishedIds, state));

    const totalPoints = publishedQuizzes.reduce((sum, q) => sum + (q.totalPoints || 0), 0);
    const earnedPoints = publishedQuizzes.reduce((sum, q) => {
        const maxPts = q.totalPoints || 0;
        const bestEarned = state.bestEarnedByQuiz.get(String(q._id)) || 0;
        return sum + clampPointsToMax(bestEarned, maxPts);
    }, 0);
    const passedIds = Array.from(state.passedSet);
    return {
        summary: { passed: passedIds.length, total: publishedQuizzes.length, passedIds },
        quizPoints: { earnedPoints, totalPoints },
    };
};

const recordAssignmentStatus = (sub, aid, state) => {
    if (sub.status === 'submitted' || sub.status === 'graded') state.completedIds.push(aid);
    if (sub.status === 'resubmit_requested') state.resubmitRequestedIds.push(aid);
};

const recordGradedScore = (sub, aid, state) => {
    if (sub.status !== 'graded') return;
    if (typeof sub.score === 'number') state.scoreByAssignment.set(aid, sub.score);
};

const recordPublishedAssignmentSubmission = (sub, publishedIds, state) => {
    const aid = String(sub.assignment);
    if (!publishedIds.has(aid)) return;
    recordAssignmentStatus(sub, aid, state);
    recordGradedScore(sub, aid, state);
};

const summarizeAssignmentProgress = (publishedAssignments, submissions) => {
    const publishedIds = new Set(publishedAssignments.map((a) => String(a._id)));
    const state = { completedIds: [], resubmitRequestedIds: [], scoreByAssignment: new Map() };
    submissions.forEach((sub) => recordPublishedAssignmentSubmission(sub, publishedIds, state));

    const totalPoints = publishedAssignments.reduce((sum, a) => sum + (a.maxPoints || 0), 0);
    const earnedPoints = publishedAssignments.reduce((sum, a) => {
        const maxPts = a.maxPoints || 0;
        const gradedScore = state.scoreByAssignment.get(String(a._id)) || 0;
        return sum + clampPointsToMax(gradedScore, maxPts);
    }, 0);
    return {
        summary: {
            completed: state.completedIds.length,
            total: publishedAssignments.length,
            completedIds: state.completedIds,
            resubmitRequestedIds: state.resubmitRequestedIds,
        },
        assignmentPoints: { earnedPoints, totalPoints },
    };
};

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

const collectCourseLessonIds = (course) =>
    course.modules.flatMap((m) => (Array.isArray(m.lesson) ? m.lesson.map((l) => l._id) : []));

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

// get overall course progress for the logged-in user, including percentage and completed lessons

const getCourseProgress = async (req, res) => {
    try {
        const courseId = req.params.id;
        if (!isValidObjectId(courseId)) {
            return res.status(400).json({ message: "Invalid course ID" });
        }

        const course = await Course.findById(courseId).populate({
            path: 'modules',
            populate: { path: 'lesson' }
        });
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
