const Progress = require('../models/Progress');
const Course = require('../models/Course');
const Module = require('../models/Module');
const Lesson = require('../models/Lesson');
const Enrollment = require('../models/Enrollment');
const User = require('../models/User');
const { withSuperAdminLock } = require('../services/governanceLockService');
const logger = require('../utils/logger');

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const isValidObjectId = (id) => typeof id === 'string' && OBJECT_ID_REGEX.test(id);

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
    if (actor.role === 'student' && course.status && course.status !== 'published') {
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

// when a student clicks "complete" on a lesson, we toggle their progress for that lesson
const completeLesson = async (req, res) => {
    try {
        const lessonId = req.params.id;
        const { courseId } = req.body;

        if (!courseId) return res.status(400).json({ message: "courseId is required in request body" });
        if (!isValidObjectId(lessonId) || !isValidObjectId(courseId)) {
            return res.status(400).json({ message: "Invalid lesson or course ID" });
        }
        const normalizedLessonId = lessonId.toLowerCase();
        const normalizedCourseId = courseId.toLowerCase();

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
        if (error && error.isOperational) {
            return res.status(error.statusCode).json({ message: error.message });
        }
        logger.error("Lesson completion error", { error: error?.message, lessonId: req.params.id, requestId: req.id });
        return res.status(500).json({ message: "Failed to update lesson progress" });
    }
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

        if (req.user.role === 'student') {
            if (course.status && course.status !== 'published') {
                return res.status(403).json({ message: "Course is not currently available" });
            }
            const enrolled = await Enrollment.exists({ user: req.user._id, course: courseId });
            if (!enrolled) {
                return res.status(403).json({ message: "You must be enrolled to view course progress" });
            }
        }

        const currentLessonIds = course.modules.flatMap((m) =>
            Array.isArray(m.lesson) ? m.lesson.map((l) => l._id) : []
        );
        const totalLessons = currentLessonIds.length;

        const completedDocs = totalLessons === 0
            ? []
            : await Progress.find({
                user: req.user._id,
                course: courseId,
                completed: true,
                lesson: { $in: currentLessonIds },
            });

        const completedCount = completedDocs.length;
        const percentage = totalLessons === 0 ? 0 : Math.round((completedCount / totalLessons) * 100);

        res.status(200).json({
            status: "success",
            percentage,
            completedCount,
            totalLessons,
            completedLessons: completedDocs.map(p => p.lesson)
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

module.exports = { completeLesson, getCourseProgress };
