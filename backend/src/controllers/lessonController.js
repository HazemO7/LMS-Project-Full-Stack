/**
 * @file Lesson CRUD HTTP handlers with parent-module ownership verification,
 * media attachment lifecycle management, and governance-locked writes.
 */

const mongoose = require('mongoose');
const Lesson = require('../models/Lesson');
const Module = require('../models/Module');
const Progress = require('../models/Progress');
const { withSuperAdminLock } = require("../services/governanceLockService");
const { resolveCurriculumActor } = require("../services/curriculumService");
const {
    PUBLIC_FILE_ASSET_FIELDS,
    stageLessonAssetsForDeletion,
} = require("../services/mediaCleanupService");
const {
    validateLessonMediaInput,
    applyLessonMediaChanges,
} = require("../services/lessonMediaService");
const {
    resolveCourseFromModule,
    resolveHolderCoursesForModule,
    resolveCourseFromLesson,
} = require("../middleware/courseOwnershipGuard");
const { isAdminRole } = require("../middleware/authmiddleware");
const logger = require('../utils/logger');

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const REPARENT_ERROR_MSG = "Changing a lesson's parent module is not supported";
const UNAUTHORIZED_MSG = "Not authorized to modify this course curriculum";
const LESSON_MEDIA_POPULATE = [
    { path: "videoFile", select: PUBLIC_FILE_ASSET_FIELDS },
    { path: "attachments", select: PUBLIC_FILE_ASSET_FIELDS },
];

const isValidObjectId = (id) => {
    if (typeof id !== "string") return false;
    return OBJECT_ID_REGEX.test(id);
};

const isOwnedCourse = (course, userId) =>
    Boolean(course && course.instructor && course.instructor.equals(userId));

const verifyModuleCourseOwnership = async (mod, user) => {
    if (isAdminRole(user.role)) return null;
    const course = await resolveCourseFromModule(mod);
    return isOwnedCourse(course, user._id) ? null : { status: 403, message: UNAUTHORIZED_MSG };
};

/**
 * Validates the optional parent module for lesson creation; only admins may create detached lessons.
 *
 * @param {string|undefined} moduleId
 * @param {import("mongoose").Document} user
 * @returns {Promise<{ mod?: import("mongoose").Document|null, error?: { status: number, message: string } }>}
 */
const authorizeLessonParentModule = async (moduleId, user) => {
    if (!moduleId) {
        return isAdminRole(user.role) ? { mod: null } : { error: { status: 403, message: UNAUTHORIZED_MSG } };
    }
    if (!isValidObjectId(moduleId)) return { error: { status: 400, message: "Invalid module ID" } };

    const mod = await Module.findById(moduleId);
    if (!mod) return { error: { status: 404, message: "Module not found" } };
    const ownershipErr = await verifyModuleCourseOwnership(mod, user);
    return ownershipErr ? { error: ownershipErr } : { mod };
};

const handleLessonMutationError = (res, req, actionLabel, error) => {
    if (error && error.name === "ValidationError") {
        return res.status(400).json({ message: error.message });
    }
    if (error && error.isOperational) {
        return res.status(error.statusCode).json({ message: error.message });
    }
    logger.error(`${actionLabel} error`, { error: error?.message, lessonId: req.params.id, requestId: req.id });
    return res.status(500).json({ message: `Failed to ${actionLabel.toLowerCase()}` });
};

const sendLessonOutcome = (res, outcome) =>
    res.status(outcome.status).json(outcome.body || { message: outcome.message });

const executeLessonCreate = async (req) => {
    const { actor, error: actorError } = await resolveCurriculumActor(req.user._id, false);
    if (actorError) return actorError;

    const { module, title, description, content, videoUrl, externalLinks, order } = req.body;
    const { mod, error: authErr } = await authorizeLessonParentModule(module, actor);
    if (authErr) return authErr;

    const parentCourse = mod ? await resolveCourseFromModule(mod) : null;
    const validatedMedia = await validateLessonMediaInput({
        body: req.body,
        existingLesson: null,
        courseId: parentCourse?._id || null,
        actor,
        isAdmin: isAdminRole(actor.role),
    });

    const parentModuleId = module || null;
    const lessonPayload = {
        module: parentModuleId,
        title,
        description,
        content,
        videoSourceType: validatedMedia.videoSourceType,
        videoUrl,
        videoFile: validatedMedia.videoFileId,
        attachments: validatedMedia.attachmentIds,
        order: order ?? 0,
    };
    if (externalLinks !== undefined) lessonPayload.externalLinks = externalLinks;

    const lesson = await Lesson.create(lessonPayload);
    if (parentModuleId) {
        await Module.updateOne({ _id: parentModuleId }, { $addToSet: { lesson: lesson._id } });
    }
    await applyLessonMediaChanges({
        lessonId: lesson._id,
        previousVideoFileId: null,
        previousAttachmentIds: [],
        validated: validatedMedia,
    });
    await lesson.populate(LESSON_MEDIA_POPULATE);
    return { status: 201, lesson };
};

/**
 * Creates a lesson, links it to its parent module, and attaches validated media assets
 * under `withSuperAdminLock`.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const createLesson = async (req, res) => {
    try {
        // Serialize against course ownership transfers and module/course deletion.
        const outcome = await withSuperAdminLock(() => executeLessonCreate(req));
        if (outcome.status !== 201) {
            return sendLessonOutcome(res, outcome);
        }

        logger.info("Lesson created successfully", {
            lessonId: outcome.lesson._id,
            moduleId: req.body.module,
            requestId: req.id,
        });
        return res.status(201).json(outcome.lesson);
    } catch (error) {
        return handleLessonMutationError(res, req, "Create lesson", error);
    }
};

/**
 * Lists all lessons with populated public video and attachment metadata.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<void>}
 */
const getLessons = async (req, res) => {
    try {
        const lessons = await Lesson.find().populate(LESSON_MEDIA_POPULATE);
        res.status(200).json(lessons);
    } catch (error) {
        logger.error("Get lessons error", { error: error.message, requestId: req.id });
        res.status(500).json({ message: "Failed to load lessons" });
    }
};

/**
 * Fetches a single lesson by ID with populated public video and attachment metadata.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response|void>}
 */
const getLessonById = async (req, res) => {
    try {
        const lesson = await Lesson.findById(req.params.id).populate(LESSON_MEDIA_POPULATE);
        if (!lesson) {
            return res.status(404).json({ message: 'Lesson not found' });
        }
        res.status(200).json(lesson);
    } catch (error) {
        logger.error("Get lesson by ID error", { error: error.message, requestId: req.id });
        res.status(500).json({ message: "Failed to load lesson" });
    }
};

const isClearedModuleError = (requestedModule, currentModuleId) => {
    if (requestedModule === null) return currentModuleId !== null;
    if (requestedModule === "") return currentModuleId !== null;
    return false;
};

/**
 * Rejects attempts to move an existing lesson to a different module or detach it.
 *
 * @param {string|null|undefined} requestedModule
 * @param {import("mongoose").Types.ObjectId|null} currentModuleId
 * @returns {string|null} Validation error message, or `null` when unchanged.
 */
const validateLessonModuleUnchanged = (requestedModule, currentModuleId) => {
    if (requestedModule === undefined) return null;
    if (requestedModule === null || requestedModule === "") {
        return isClearedModuleError(requestedModule, currentModuleId) ? REPARENT_ERROR_MSG : null;
    }
    if (!isValidObjectId(requestedModule)) {
        return "Invalid module ID";
    }
    const requestedObjectId = new mongoose.Types.ObjectId(requestedModule);
    if (!currentModuleId) return REPARENT_ERROR_MSG;
    return requestedObjectId.equals(currentModuleId) ? null : REPARENT_ERROR_MSG;
};

const OPTIONAL_LESSON_FIELDS = ["title", "description", "content", "videoUrl", "externalLinks", "order"];

const buildLessonUpdateFields = (body, validatedMedia) => {
    const updateFields = {
        videoSourceType: validatedMedia.videoSourceType,
        videoFile: validatedMedia.videoFileId,
        attachments: validatedMedia.attachmentIds,
    };
    for (const field of OPTIONAL_LESSON_FIELDS) {
        if (body[field] !== undefined) updateFields[field] = body[field];
    }
    return updateFields;
};

const collectLessonHolderModules = async (lesson) => {
    const listedModules = await Module.find({ lesson: lesson._id }).select("_id course");
    if (!lesson.module) return listedModules;
    const pointedId = lesson.module.toString();
    if (listedModules.some((mod) => mod._id.toString() === pointedId)) return listedModules;
    const pointedMod = await Module.findById(lesson.module).select("_id course");
    return pointedMod ? [...listedModules, pointedMod] : listedModules;
};

const moduleCoursesAllOwned = async (mod, actorId) => {
    const courses = await resolveHolderCoursesForModule(mod);
    if (courses.length === 0) return false;
    return courses.every((course) => isOwnedCourse(course, actorId));
};

/**
 * Verifies a non-admin caller owns every course referencing every module that holds the lesson.
 * Checking all holders prevents mutating a lesson shared with another instructor's course.
 *
 * @param {import("mongoose").Document} actor
 * @param {import("mongoose").Document} lesson
 * @returns {Promise<boolean>}
 */
const assertCallerCanMutateLesson = async (actor, lesson) => {
    if (isAdminRole(actor.role)) return true;
    const holders = await collectLessonHolderModules(lesson);
    if (holders.length === 0) return false;
    for (const mod of holders) {
        if (!(await moduleCoursesAllOwned(mod, actor._id))) return false;
    }
    return true;
};

const executeLessonUpdate = async (req) => {
    const { actor, error: actorError } = await resolveCurriculumActor(req.user._id, false);
    if (actorError) return actorError;

    const existingLesson = await Lesson.findById(req.params.id);
    if (!existingLesson) return { status: 404, message: 'Lesson not found' };

    const allowed = await assertCallerCanMutateLesson(actor, existingLesson);
    if (!allowed) return { status: 403, message: UNAUTHORIZED_MSG };

    const moduleError = validateLessonModuleUnchanged(req.body.module, existingLesson.module || null);
    if (moduleError) return { status: 400, message: moduleError };

    const parentCourse = await resolveCourseFromLesson(existingLesson);
    const validatedMedia = await validateLessonMediaInput({
        body: req.body,
        existingLesson,
        courseId: parentCourse?._id || null,
        actor,
        isAdmin: isAdminRole(actor.role),
    });

    const lesson = await Lesson.findByIdAndUpdate(
        req.params.id,
        buildLessonUpdateFields(req.body, validatedMedia),
        { returnDocument: "after", runValidators: true }
    );
    if (!lesson) return { status: 404, message: 'Lesson not found' };

    await applyLessonMediaChanges({
        lessonId: lesson._id,
        previousVideoFileId: existingLesson.videoFile || null,
        previousAttachmentIds: existingLesson.attachments || [],
        validated: validatedMedia,
    });
    await lesson.populate(LESSON_MEDIA_POPULATE);
    return { status: 200, lesson };
};

/**
 * Updates lesson fields and reconciles attached media assets under `withSuperAdminLock`.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const updateLesson = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ message: "Invalid lesson ID" });
        }

        const outcome = await withSuperAdminLock(() => executeLessonUpdate(req));
        if (outcome.status !== 200) {
            return sendLessonOutcome(res, outcome);
        }

        logger.info("Lesson updated successfully", { lessonId: outcome.lesson._id, requestId: req.id });
        return res.status(200).json(outcome.lesson);
    } catch (error) {
        return handleLessonMutationError(res, req, "Update lesson", error);
    }
};

const executeLessonDelete = async (req) => {
    const { actor, error: actorError } = await resolveCurriculumActor(req.user._id, false);
    if (actorError) return actorError;

    const lesson = await Lesson.findById(req.params.id);
    if (!lesson) return { status: 404, message: 'Lesson not found' };

    const allowed = await assertCallerCanMutateLesson(actor, lesson);
    if (!allowed) {
        return { status: 403, message: UNAUTHORIZED_MSG };
    }

    await Progress.deleteMany({ lesson: lesson._id });
    await Module.updateMany({ lesson: lesson._id }, { $pull: { lesson: lesson._id } });
    await Lesson.findByIdAndDelete(lesson._id);
    await stageLessonAssetsForDeletion([lesson._id], [lesson]);
    return { status: 200 };
};

/**
 * Deletes a lesson, cleans up progress and module references, and stages its media for deletion
 * under `withSuperAdminLock`.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
const deleteLesson = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ message: "Invalid lesson ID" });
        }

        const outcome = await withSuperAdminLock(() => executeLessonDelete(req));
        if (outcome.status !== 200) {
            return sendLessonOutcome(res, outcome);
        }

        logger.info("Lesson deleted successfully", { lessonId: req.params.id, requestId: req.id });
        return res.status(200).json({ message: 'Lesson deleted successfully' });
    } catch (error) {
        return handleLessonMutationError(res, req, "Delete lesson", error);
    }
};

module.exports = {
    createLesson,
    getLessons,
    getLessonById,
    updateLesson,
    deleteLesson,
};
