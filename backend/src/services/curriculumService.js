/**
 * @file Authorization, validation, progress cleanup, and cascade mutations for courses and modules.
 */

const mongoose = require("mongoose");
const Course = require("../models/Course");
const Module = require("../models/Module");
const Lesson = require("../models/Lesson");
const Enrollment = require("../models/Enrollment");
const Progress = require("../models/Progress");
const User = require("../models/User");
const FileAsset = require("../models/FileAsset");
const { isAdminRole } = require("../middleware/authmiddleware");
const {
    resolveCourseFromModule,
    resolveHolderCoursesForModule,
} = require("../middleware/courseOwnershipGuard");
const {
    PUBLIC_FILE_ASSET_FIELDS,
    stageCourseAssetsForDeletion,
    stageLessonAssetsForDeletion,
} = require("./mediaCleanupService");
const {
    validateCourseThumbnailInput,
    applyCourseThumbnailChange,
} = require("./courseThumbnailService");
const {
    assertModulesHaveNoAssessments,
    deleteModuleAssessments,
    deleteCourseAssessments,
} = require("./assessmentCleanupService");

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const PUBLIC_INSTRUCTOR_FIELDS = "name specialty bio";
const CURRICULUM_ROLES = new Set(["instructor", "admin", "super_admin"]);

const buildCurriculumActorError = (status, message, useFailStatus, extra = {}) => ({
    status,
    body: useFailStatus ? { status: "fail", message, ...extra } : { message, ...extra },
});

/**
 * Reloads the authenticated user and verifies active status plus curriculum-editing role.
 * @param {string|Object} userId - Authenticated user ID.
 * @param {boolean} [useFailStatus=false] - Wrap error bodies with `status: "fail"` when true.
 * @returns {Promise<{ actor: Object } | { error: Object }>} Actor projection or HTTP error outcome.
 */
const resolveCurriculumActor = async (userId, useFailStatus = false) => {
    const actor = await User.findById(userId).select("_id role isActive");
    if (!actor) {
        return { error: buildCurriculumActorError(401, "User no longer exists", useFailStatus) };
    }
    if (actor.isActive === false) {
        return {
            error: buildCurriculumActorError(
                403,
                "Your account has been suspended. Please contact administration.",
                useFailStatus,
                { code: "ACCOUNT_SUSPENDED" }
            ),
        };
    }
    if (!CURRICULUM_ROLES.has(actor.role)) {
        return { error: buildCurriculumActorError(403, "Forbidden: insufficient role privileges", useFailStatus) };
    }
    return { actor };
};

/**
 * Checks whether a value is a 24-character hex MongoDB ObjectId string.
 * @param {*} id - Candidate identifier.
 * @returns {boolean} True when `id` is a valid hex ObjectId string.
 */
const isValidObjectId = (id) => {
    if (typeof id !== "string") return false;
    return OBJECT_ID_REGEX.test(id);
};

const buildListError = (message, useFailStatus) => ({
    error: { status: 400, body: useFailStatus ? { status: "fail", message } : { message } },
});

const dedupeValidObjectIds = (rawList, itemErrorMsg, useFailStatus) => {
    const uniqueIds = [];
    const seen = new Set();
    for (const rawId of rawList) {
        if (!isValidObjectId(rawId)) return buildListError(itemErrorMsg, useFailStatus);
        const canonicalId = new mongoose.Types.ObjectId(rawId).toString();
        if (!seen.has(canonicalId)) {
            seen.add(canonicalId);
            uniqueIds.push(canonicalId);
        }
    }
    return { uniqueIds };
};

/**
 * Validates an optional array of ObjectId strings and returns deduplicated canonical ID strings.
 * @param {*} rawList - Incoming array (or `undefined` to signal no update).
 * @param {string} listErrorMsg - Error message when `rawList` is not an array.
 * @param {string} itemErrorMsg - Error message when any element is not a valid ObjectId.
 * @param {boolean} [useFailStatus=false] - Wrap error bodies with `status: "fail"` when true.
 * @returns {{ uniqueIds: Array<string>|null } | { error: Object }} Deduplicated IDs, `null` if omitted, or HTTP 400 error outcome.
 */
const parseIdList = (rawList, listErrorMsg, itemErrorMsg, useFailStatus = false) => {
    if (rawList === undefined) return { uniqueIds: null };
    if (!Array.isArray(rawList)) return buildListError(listErrorMsg, useFailStatus);
    return dedupeValidObjectIds(rawList, itemErrorMsg, useFailStatus);
};

const isModuleForeignToCourse = (mod, courseIdStr, existingModuleIdSet) => {
    if (mod.course) return mod.course.toString() !== courseIdStr;
    return !existingModuleIdSet.has(mod._id.toString());
};

const hasForeignModules = async (course, requestedModules, uniqueModuleIds, previousModuleIds) => {
    const otherCourses = await Course.find({
        _id: { $ne: course._id },
        modules: { $in: uniqueModuleIds },
    }).select("_id");
    if (otherCourses.length > 0) return true;

    const existingSet = new Set(previousModuleIds);
    const courseIdStr = course._id.toString();
    return requestedModules.some((mod) => isModuleForeignToCourse(mod, courseIdStr, existingSet));
};

const assertCallerCanAttachModules = async (course, uniqueModuleIds, previousModuleIds, user) => {
    if (!uniqueModuleIds || uniqueModuleIds.length === 0) return null;

    const requestedModules = await Module.find({ _id: { $in: uniqueModuleIds } }).select("_id course");
    if (requestedModules.length !== uniqueModuleIds.length) {
        return { status: 404, body: { status: "fail", message: "One or more modules were not found" } };
    }
    if (isAdminRole(user.role)) return null;

    const foreign = await hasForeignModules(course, requestedModules, uniqueModuleIds, previousModuleIds);
    if (foreign) {
        return { status: 403, body: { status: "fail", message: "Not authorized to attach modules from another course" } };
    }
    return null;
};

const collectModuleLessonIds = async (moduleIds) => {
    if (moduleIds.length === 0) return [];
    const modules = await Module.find({ _id: { $in: moduleIds } }).select("_id lesson");
    const listedIds = modules.flatMap((m) => m.lesson || []);
    // Query both back-references and listed IDs so legacy lessons without `module` set are included.
    const lessons = await Lesson.find({
        $or: [{ module: { $in: moduleIds } }, { _id: { $in: listedIds } }],
    }).select("_id");
    return lessons.map((l) => l._id);
};

const clearCourseProgressForRemovedModules = async (courseId, removedModuleIds, remainingModuleIds) => {
    const removedLessonIds = await collectModuleLessonIds(removedModuleIds);
    if (removedLessonIds.length === 0) return;

    const remainingLessonIds = await collectModuleLessonIds(remainingModuleIds);
    // Keep progress rows for lessons still reachable through another retained module in the same course.
    const deleteFilter = remainingLessonIds.length > 0
        ? { course: courseId, lesson: { $in: removedLessonIds, $nin: remainingLessonIds } }
        : { course: courseId, lesson: { $in: removedLessonIds } };
    await Progress.deleteMany(deleteFilter);
};

const detachRemovedModules = async (courseId, uniqueModuleIds, previousModuleIds) => {
    const newModuleSet = new Set(uniqueModuleIds);
    const removedModuleIds = previousModuleIds.filter((id) => !newModuleSet.has(id));
    if (removedModuleIds.length === 0) return;

    await clearCourseProgressForRemovedModules(courseId, removedModuleIds, uniqueModuleIds);
    await Module.updateMany(
        { _id: { $in: removedModuleIds }, course: courseId },
        { $set: { course: null } }
    );
};

const unlinkModulesFromOtherCourses = async ({ updatedCourseId, uniqueModuleIds, previousParentCourseIds, isAdmin }) => {
    if (!isAdmin || uniqueModuleIds.length === 0) return;
    const movedSet = new Set(uniqueModuleIds.map(String));
    const affectedCourses = await Course.find({
        _id: { $ne: updatedCourseId },
        $or: [{ modules: { $in: uniqueModuleIds } }, { _id: { $in: previousParentCourseIds } }],
    }).select("_id modules");

    for (const other of affectedCourses) {
        const remainingIds = (other.modules || []).filter((id) => !movedSet.has(id.toString()));
        await clearCourseProgressForRemovedModules(other._id, uniqueModuleIds, remainingIds);
    }
    await Course.updateMany(
        { _id: { $ne: updatedCourseId }, modules: { $in: uniqueModuleIds } },
        { $pull: { modules: { $in: uniqueModuleIds } } }
    );
};

const collectPreviousParentCourseIds = async (uniqueModuleIds, updatedCourseId) => {
    if (uniqueModuleIds.length === 0) return [];
    const prevModules = await Module.find({ _id: { $in: uniqueModuleIds } }).select("course");
    const targetIdStr = updatedCourseId.toString();
    const ids = prevModules
        .map((m) => (m.course ? m.course.toString() : null))
        .filter((id) => id && id !== targetIdStr);
    return Array.from(new Set(ids));
};

/**
 * Synchronizes module back-references, admin-moved FileAsset course ownership, progress cleanup,
 * and cross-course module unlinking after a course's `modules` list changes.
 * @param {Object} params - Sync parameters.
 * @param {Object} params.courseId - Original course ID.
 * @param {Object} params.updatedCourseId - Target course ID after update.
 * @param {Array<string>|null} params.uniqueModuleIds - New module ID list, or null if untouched.
 * @param {Array<string>} params.previousModuleIds - Previous module ID list.
 * @param {boolean} params.isAdmin - Enables cross-course moves and FileAsset course reassignment.
 * @returns {Promise<void>}
 */
const syncCourseModules = async ({ courseId, updatedCourseId, uniqueModuleIds, previousModuleIds, isAdmin }) => {
    if (uniqueModuleIds === null) return;
    const previousParentCourseIds = await collectPreviousParentCourseIds(uniqueModuleIds, updatedCourseId);
    if (uniqueModuleIds.length > 0) {
        await Module.updateMany({ _id: { $in: uniqueModuleIds } }, { $set: { course: updatedCourseId } });
        if (isAdmin) {
            const movedLessonIds = await collectModuleLessonIds(uniqueModuleIds);
            if (movedLessonIds.length > 0) {
                // Re-point non-deleting lesson assets so media access checks follow the new owning course.
                await FileAsset.updateMany(
                    { lesson: { $in: movedLessonIds }, status: { $ne: "deleting" } },
                    { $set: { course: updatedCourseId } }
                );
            }
        }
    }
    await detachRemovedModules(courseId, uniqueModuleIds, previousModuleIds);
    await unlinkModulesFromOtherCourses({ updatedCourseId, uniqueModuleIds, previousParentCourseIds, isAdmin });
};

const canModifyCourse = (course, user) => {
    if (isAdminRole(user.role)) return true;
    if (!course.instructor) return false;
    return course.instructor.toString() === user._id.toString();
};

const loadAuthorizableCourse = async (courseId, actor) => {
    const course = await Course.findById(courseId);
    if (!course) {
        return { error: { status: 404, body: { status: "fail", message: "Course not found" } } };
    }
    if (!canModifyCourse(course, actor)) {
        return { error: { status: 403, body: { status: "fail", message: "Not authorized to update this course" } } };
    }
    return { course };
};

const applyValidatedCourseUpdate = async ({ req, course, updateFields, thumbnailValidation }) => {
    const finalFields = { ...updateFields };
    if (thumbnailValidation.changed) {
        finalFields.thumbnail = thumbnailValidation.targetAsset ? thumbnailValidation.targetAsset._id : null;
    }

    const updatedCourse = await Course.findByIdAndUpdate(
        req.params.id,
        finalFields,
        { returnDocument: "after", runValidators: true }
    );

    await applyCourseThumbnailChange({
        previousThumbnailId: course.thumbnail || null,
        validation: thumbnailValidation,
    });

    await updatedCourse.populate([
        { path: "instructor", select: PUBLIC_INSTRUCTOR_FIELDS },
        { path: "thumbnail", select: PUBLIC_FILE_ASSET_FIELDS },
    ]);
    return updatedCourse;
};

const assertRemovedModulesHaveNoMedia = async (uniqueModuleIds, previousModuleIds) => {
    if (uniqueModuleIds === null) return null;
    const retainedSet = new Set(uniqueModuleIds);
    const removedModuleIds = previousModuleIds.filter((id) => !retainedSet.has(id));
    if (removedModuleIds.length === 0) return null;

    const removedLessonIds = await collectModuleLessonIds(removedModuleIds);
    if (removedLessonIds.length === 0) return null;

    const retainedLessonIds = await collectModuleLessonIds(uniqueModuleIds);
    const retainedLessonSet = new Set(retainedLessonIds.map(String));
    const detachedLessonIds = removedLessonIds.filter((id) => !retainedLessonSet.has(String(id)));
    if (detachedLessonIds.length === 0) return null;

    const hasMedia = await FileAsset.exists({ lesson: { $in: detachedLessonIds }, status: "attached" });
    return hasMedia
        ? { status: 409, body: { status: "fail", message: "Cannot detach modules containing lessons with attached media" } }
        : null;
};

const collectForeignCourseListedIds = async (courseId, uniqueModuleIds) => {
    if (uniqueModuleIds.length === 0) return [];
    const otherCourses = await Course.find({
        _id: { $ne: courseId },
        modules: { $in: uniqueModuleIds },
    }).select("modules");
    const incomingSet = new Set(uniqueModuleIds);
    const listed = [];
    for (const other of otherCourses) {
        for (const id of other.modules || []) {
            const idStr = id.toString();
            if (incomingSet.has(idStr)) listed.push(idStr);
        }
    }
    return listed;
};

const collectCrossCourseMovedModuleIds = async (courseId, uniqueModuleIds) => {
    if (!uniqueModuleIds || uniqueModuleIds.length === 0) return [];
    const targetIdStr = courseId.toString();
    const [mods, listedInOther] = await Promise.all([
        Module.find({ _id: { $in: uniqueModuleIds } }).select("_id course"),
        collectForeignCourseListedIds(courseId, uniqueModuleIds),
    ]);
    const foreignPointed = mods
        .filter((mod) => mod.course && mod.course.toString() !== targetIdStr)
        .map((mod) => mod._id.toString());
    return Array.from(new Set([...foreignPointed, ...listedInOther]));
};

const collectAssessmentGuardedModuleIds = async (courseId, uniqueModuleIds, previousModuleIds) => {
    if (uniqueModuleIds === null) return [];
    const retainedSet = new Set(uniqueModuleIds);
    const removedModuleIds = previousModuleIds.filter((id) => !retainedSet.has(id));
    const movedModuleIds = await collectCrossCourseMovedModuleIds(courseId, uniqueModuleIds);
    return Array.from(new Set([...removedModuleIds, ...movedModuleIds]));
};

/**
 * Updates course metadata, thumbnail, and module membership after verifying ownership,
 * media detach guards, and assessment detach/move guards.
 * @param {Object} req - Express request carrying `user._id`, `params.id`, and optional `body.thumbnail`.
 * @param {Object} updateFields - Pre-validated scalar course fields to update.
 * @param {Array<string>|null} uniqueModuleIds - Deduplicated target module IDs, or null if omitted.
 * @returns {Promise<{ status: number, data?: Object, body?: Object }>} Outcome descriptor for the controller.
 */
const executeCourseUpdate = async (req, updateFields, uniqueModuleIds) => {
    const { actor, error: actorError } = await resolveCurriculumActor(req.user._id, true);
    if (actorError) return actorError;

    const { course, error: courseError } = await loadAuthorizableCourse(req.params.id, actor);
    if (courseError) return courseError;

    const previousModuleIds = (course.modules || []).map((id) => id.toString());
    const attachError = await assertCallerCanAttachModules(course, uniqueModuleIds, previousModuleIds, actor);
    if (attachError) return attachError;

    const detachError = await assertRemovedModulesHaveNoMedia(uniqueModuleIds, previousModuleIds);
    if (detachError) return detachError;

    const guardedModuleIds = await collectAssessmentGuardedModuleIds(course._id, uniqueModuleIds, previousModuleIds);
    await assertModulesHaveNoAssessments(guardedModuleIds);

    const isAdmin = isAdminRole(actor.role);
    const thumbnailValidation = await validateCourseThumbnailInput({
        course,
        rawThumbnail: req.body.thumbnail,
        actor,
        isAdmin,
    });

    const updatedCourse = await applyValidatedCourseUpdate({
        req,
        course,
        updateFields,
        thumbnailValidation,
    });

    await syncCourseModules({
        courseId: course._id,
        updatedCourseId: updatedCourse._id,
        uniqueModuleIds,
        previousModuleIds,
        isAdmin,
    });
    return { status: 200, data: updatedCourse };
};

const sharedChildConflict = (child, holder) => ({
    status: 409,
    body: { message: `Cannot delete curriculum while a ${child} is listed by another ${holder}` },
});

const buildLessonDeleteCriteria = async (moduleIds, lessonIds) => {
    const criteria = [];
    if (moduleIds.length > 0) criteria.push({ module: { $in: moduleIds } });
    if (lessonIds.length > 0) criteria.push({ _id: { $in: lessonIds }, module: null });
    if (criteria.length === 0) return { ids: [] };

    const lessons = await Lesson.find({ $or: criteria }).select("_id");
    const ids = lessons.map((lesson) => lesson._id);
    // Abort with 409 if any lesson is still referenced by another module so shared curriculum isn't orphaned.
    const sharedLesson = ids.length > 0 && await Module.exists({
        _id: { $nin: moduleIds },
        lesson: { $in: ids },
    });
    if (sharedLesson) return { error: sharedChildConflict("lesson", "module") };
    return { ids };
};

const deleteCourseModulesAndLessons = async (course) => {
    const courseModules = await Module.find({
        $or: [
            { course: course._id },
            { _id: { $in: course.modules || [] }, course: null },
        ],
    }).select("_id lesson");

    const moduleIds = courseModules.map((m) => m._id);
    if (moduleIds.length === 0) return null;
    const sharedModule = await Course.exists({
        _id: { $ne: course._id },
        modules: { $in: moduleIds },
    });
    if (sharedModule) return sharedChildConflict("module", "course");

    const lessonIds = courseModules.flatMap((m) => m.lesson || []);
    const { ids, error } = await buildLessonDeleteCriteria(moduleIds, lessonIds);
    if (error) return error;

    if (ids.length > 0) await Lesson.deleteMany({ _id: { $in: ids } });
    await Module.deleteMany({ _id: { $in: moduleIds }, course: { $in: [null, course._id] } });
    return null;
};

/**
 * Deletes a course and cascades modules, lessons, assessments, enrollments, progress, and media cleanup.
 * @param {Object} req - Express request carrying `user._id` and `params.id`.
 * @returns {Promise<{ status: number, body?: Object }>} Outcome descriptor for the controller.
 */
const executeCourseDelete = async (req) => {
    const { actor, error: actorError } = await resolveCurriculumActor(req.user._id, true);
    if (actorError) return actorError;

    const course = await Course.findById(req.params.id);
    if (!course) {
        return { status: 404, body: { status: "fail", message: "Course not found" } };
    }
    if (!canModifyCourse(course, actor)) {
        return { status: 403, body: { status: "fail", message: "Not authorized to delete this course" } };
    }

    // Remove dependent curriculum, assessments, and student records before deleting the course document.
    const conflict = await deleteCourseModulesAndLessons(course);
    if (conflict) return { ...conflict, body: { status: "fail", ...conflict.body } };
    await deleteCourseAssessments(course._id);
    await Enrollment.deleteMany({ course: course._id });
    await Progress.deleteMany({ course: course._id });
    await Course.findByIdAndDelete(course._id);
    // Stage course-scoped FileAssets into PendingDeletion after the Course row is removed.
    await stageCourseAssetsForDeletion(course._id);
    return { status: 200 };
};

const buildOtherModuleMap = (otherModules) => {
    const map = new Map();
    for (const mod of otherModules) {
        for (const lid of mod.lesson || []) {
            const key = lid.toString();
            if (!map.has(key)) map.set(key, []);
            map.get(key).push(mod);
        }
    }
    return map;
};

const callerOwnsModuleDoc = async (modDoc, userId, courseCache) => {
    if (!modDoc) return false;
    const modKey = modDoc._id.toString();
    if (!courseCache.has(modKey)) {
        courseCache.set(modKey, await resolveHolderCoursesForModule(modDoc));
    }
    const courses = courseCache.get(modKey);
    if (!courses || courses.length === 0) return false;
    return courses.every((course) => course.instructor && course.instructor.toString() === userId.toString());
};

const checkPointedModuleOwnership = async (pointedModId, ctx) => {
    if (!pointedModId || pointedModId === ctx.existingModuleId) return true;
    const sourceMod = await Module.findById(pointedModId).select("_id course");
    return callerOwnsModuleDoc(sourceMod, ctx.userId, ctx.courseCache);
};

const checkOtherHoldersOwnership = async (otherHolders, ctx) => {
    for (const holder of otherHolders) {
        const ownsHolder = await callerOwnsModuleDoc(holder, ctx.userId, ctx.courseCache);
        if (!ownsHolder) return false;
    }
    return true;
};

const verifySingleLessonAttachable = async (les, ctx) => {
    const lesIdStr = les._id.toString();
    const otherHolders = ctx.otherModuleMap.get(lesIdStr) || [];
    const pointedModId = les.module ? les.module.toString() : null;

    if (pointedModId === ctx.existingModuleId && otherHolders.length === 0) return true;
    if (!pointedModId && otherHolders.length === 0) {
        return ctx.existingLessonSet.has(lesIdStr);
    }

    const pointedOk = await checkPointedModuleOwnership(pointedModId, ctx);
    if (!pointedOk) return false;
    return checkOtherHoldersOwnership(otherHolders, ctx);
};

const verifyAllLessonsAttachable = async (requestedLessons, ctx) => {
    for (const les of requestedLessons) {
        const allowed = await verifySingleLessonAttachable(les, ctx);
        if (!allowed) {
            return { status: 403, body: { message: "Not authorized to attach lessons from another instructor's course" } };
        }
    }
    return null;
};

const assertCallerCanAttachLessons = async (existingModule, uniqueLessonIds, previousLessonIds, user) => {
    if (!uniqueLessonIds || uniqueLessonIds.length === 0) return null;

    const requestedLessons = await Lesson.find({ _id: { $in: uniqueLessonIds } }).select("_id module");
    if (requestedLessons.length !== uniqueLessonIds.length) {
        return { status: 404, body: { message: "One or more lessons were not found" } };
    }
    if (isAdminRole(user.role)) return null;

    const otherModules = await Module.find({
        _id: { $ne: existingModule._id },
        lesson: { $in: uniqueLessonIds },
    }).select("_id course lesson");

    return verifyAllLessonsAttachable(requestedLessons, {
        existingModuleId: existingModule._id.toString(),
        existingLessonSet: new Set(previousLessonIds),
        otherModuleMap: buildOtherModuleMap(otherModules),
        courseCache: new Map(),
        userId: user._id,
    });
};

const detachRemovedLessons = async (existingModuleId, uniqueLessonIds, previousLessonIds) => {
    const newLessonSet = new Set(uniqueLessonIds);
    const removedLessonIds = previousLessonIds.filter((id) => !newLessonSet.has(id));
    if (removedLessonIds.length === 0) return;

    await Lesson.updateMany(
        { _id: { $in: removedLessonIds }, module: existingModuleId },
        { $set: { module: null } }
    );
};

const clearCrossCourseLessonProgress = async (existingModule, uniqueLessonIds) => {
    const holderCourses = await resolveHolderCoursesForModule(existingModule);
    const holderCourseIds = holderCourses.map((c) => c._id);
    const filter = holderCourseIds.length > 0
        ? { lesson: { $in: uniqueLessonIds }, course: { $nin: holderCourseIds } }
        : { lesson: { $in: uniqueLessonIds } };
    await Progress.deleteMany(filter);
};

const clearOrphanedLessonProgressInCourse = async (course, removedLessonIds) => {
    const courseModules = await Module.find({
        $or: [{ course: course._id }, { _id: { $in: course.modules || [] } }],
    }).select("_id");
    const courseModuleIds = courseModules.map((m) => m._id);
    const remainingLessonIds = await collectModuleLessonIds(courseModuleIds);
    const remainingSet = new Set(remainingLessonIds.map(String));
    const orphanedIds = removedLessonIds.filter((id) => !remainingSet.has(String(id)));
    if (orphanedIds.length > 0) {
        await Progress.deleteMany({ course: course._id, lesson: { $in: orphanedIds } });
    }
};

const clearRemovedLessonProgressForModule = async (existingModule, removedLessonIds) => {
    if (removedLessonIds.length === 0) return;
    const holderCourses = await resolveHolderCoursesForModule(existingModule);
    for (const course of holderCourses) {
        await clearOrphanedLessonProgressInCourse(course, removedLessonIds);
    }
};

const syncModuleLessons = async ({ existingModule, updatedModuleId, uniqueLessonIds, previousLessonIds, targetCourseId }) => {
    if (uniqueLessonIds === null) return;
    const newLessonSet = new Set(uniqueLessonIds);
    const removedLessonIds = previousLessonIds.filter((id) => !newLessonSet.has(id));
    if (uniqueLessonIds.length > 0) {
        await clearCrossCourseLessonProgress(existingModule, uniqueLessonIds);
        await Lesson.updateMany({ _id: { $in: uniqueLessonIds } }, { $set: { module: updatedModuleId } });
        if (targetCourseId) {
            await FileAsset.updateMany(
                { lesson: { $in: uniqueLessonIds }, status: { $ne: "deleting" } },
                { $set: { course: targetCourseId } }
            );
        }
        await Module.updateMany(
            { _id: { $ne: existingModule._id }, lesson: { $in: uniqueLessonIds } },
            { $pull: { lesson: { $in: uniqueLessonIds } } }
        );
    }
    await detachRemovedLessons(existingModule._id, uniqueLessonIds, previousLessonIds);
    await clearRemovedLessonProgressForModule(existingModule, removedLessonIds);
};

const MODULE_FORBIDDEN = { status: 403, body: { message: "Not authorized to modify this course curriculum" } };

const moduleOwnershipError = (course, user) => {
    if (isAdminRole(user.role)) return null;
    if (!course) return MODULE_FORBIDDEN;
    if (canModifyCourse(course, user)) return null;
    return MODULE_FORBIDDEN;
};

const canActorMutateModule = async (moduleDoc, actor) => {
    if (isAdminRole(actor.role)) return null;
    const courses = await resolveHolderCoursesForModule(moduleDoc);
    if (courses.length === 0) return MODULE_FORBIDDEN;
    return courses.every((c) => canModifyCourse(c, actor)) ? null : MODULE_FORBIDDEN;
};

const authorizeModuleCourseOnCreate = async (courseId, user) => {
    if (!courseId) return isAdminRole(user.role) ? null : MODULE_FORBIDDEN;
    if (!isValidObjectId(courseId)) return { status: 400, body: { message: "Invalid course ID" } };

    const course = await Course.findById(courseId);
    if (!course) return { status: 404, body: { message: "Course not found" } };
    return moduleOwnershipError(course, user);
};

/**
 * Creates a curriculum module (course-less modules allowed for admins only) and attaches it to its course.
 * @param {Object} req - Express request carrying `user._id` and module body fields.
 * @returns {Promise<{ status: number, module?: Object, body?: Object }>} Outcome descriptor for the controller.
 */
const executeModuleCreate = async (req) => {
    const { actor, error: actorError } = await resolveCurriculumActor(req.user._id);
    if (actorError) return actorError;

    const { title, description, content, course, order } = req.body;
    const authErr = await authorizeModuleCourseOnCreate(course, actor);
    if (authErr) return authErr;

    const moduleDoc = await Module.create({
        title,
        description,
        content,
        course: course || null,
        order: order ?? 0,
    });
    if (course) {
        await Course.updateOne({ _id: course }, { $addToSet: { modules: moduleDoc._id } });
    }
    return { status: 201, module: moduleDoc };
};

const assertModuleCanHoldLessonMedia = async (existingModule, uniqueLessonIds) => {
    const targetCourse = await resolveCourseFromModule(existingModule);
    const targetCourseId = existingModule.course || targetCourse?._id || null;
    if (targetCourseId || !uniqueLessonIds || uniqueLessonIds.length === 0) {
        return { targetCourseId };
    }
    const hasAttachedMedia = await FileAsset.exists({
        lesson: { $in: uniqueLessonIds },
        status: "attached",
    });
    if (hasAttachedMedia) {
        return {
            error: {
                status: 409,
                body: { message: "Cannot move lessons with attached media into a module without a course" },
            },
        };
    }
    return { targetCourseId: null };
};

const assertRemovedLessonsHaveNoMedia = async (uniqueLessonIds, previousLessonIds) => {
    if (uniqueLessonIds === null) return null;
    const retainedSet = new Set(uniqueLessonIds);
    const removedLessonIds = previousLessonIds.filter((id) => !retainedSet.has(id));
    if (removedLessonIds.length === 0) return null;

    const hasMedia = await FileAsset.exists({ lesson: { $in: removedLessonIds }, status: "attached" });
    return hasMedia
        ? { status: 409, body: { message: "Cannot detach lessons with attached media from a module" } }
        : null;
};

/**
 * Updates module metadata and lesson membership after ownership, media-attachment, and orphan-media guards.
 * @param {Object} req - Express request carrying `user._id` and `params.id`.
 * @param {Object} updateFields - Pre-validated module fields to update.
 * @param {Array<string>|null} uniqueLessonIds - Deduplicated target lesson IDs, or null if omitted.
 * @returns {Promise<{ status: number, module?: Object, body?: Object }>} Outcome descriptor for the controller.
 */
const executeModuleUpdate = async (req, updateFields, uniqueLessonIds) => {
    const { actor, error: actorError } = await resolveCurriculumActor(req.user._id);
    if (actorError) return actorError;

    const existingModule = await Module.findById(req.params.id);
    if (!existingModule) return { status: 404, body: { message: "Module not found" } };

    const ownershipError = await canActorMutateModule(existingModule, actor);
    if (ownershipError) return ownershipError;

    const previousLessonIds = (existingModule.lesson || []).map((id) => id.toString());
    const attachmentError = await assertCallerCanAttachLessons(existingModule, uniqueLessonIds, previousLessonIds, actor);
    if (attachmentError) return attachmentError;

    const detachError = await assertRemovedLessonsHaveNoMedia(uniqueLessonIds, previousLessonIds);
    if (detachError) return detachError;

    const { targetCourseId, error: mediaMoveError } = await assertModuleCanHoldLessonMedia(existingModule, uniqueLessonIds);
    if (mediaMoveError) return mediaMoveError;

    const updatedModule = await Module.findByIdAndUpdate(req.params.id, updateFields, { returnDocument: "after" });
    if (!updatedModule) return { status: 404, body: { message: "Module not found" } };

    await syncModuleLessons({
        existingModule,
        updatedModuleId: updatedModule._id,
        uniqueLessonIds,
        previousLessonIds,
        targetCourseId,
    });
    return { status: 200, module: updatedModule };
};

const isModuleSharedWithOtherCourse = (mod, course) => {
    const ownerCourseId = mod.course || course?._id || null;
    return Course.exists({ _id: { $ne: ownerCourseId }, modules: mod._id });
};

const deleteModuleLessonsAndProgress = async (mod) => {
    const { ids, error } = await buildLessonDeleteCriteria([mod._id], mod.lesson || []);
    if (error) return error;
    if (ids.length > 0) {
        // Snapshot media references before deleting Lesson docs so PendingDeletion staging catches all linked assets.
        const lessonsToDelete = await Lesson.find({ _id: { $in: ids } }).select("_id videoFile attachments");
        await Progress.deleteMany({ lesson: { $in: ids } });
        await Lesson.deleteMany({ _id: { $in: ids } });
        await stageLessonAssetsForDeletion(ids, lessonsToDelete);
    }
    return null;
};

/**
 * Deletes a module after verifying ownership and non-sharing, cascading lessons, progress, assessments, and course refs.
 * @param {Object} req - Express request carrying `user._id` and `params.id`.
 * @returns {Promise<{ status: number, moduleId?: Object, body?: Object }>} Outcome descriptor for the controller.
 */
const executeModuleDelete = async (req) => {
    const { actor, error: actorError } = await resolveCurriculumActor(req.user._id);
    if (actorError) return actorError;

    const mod = await Module.findById(req.params.id);
    if (!mod) return { status: 404, body: { message: "Module not found" } };

    const course = await resolveCourseFromModule(mod);
    const ownershipError = moduleOwnershipError(course, actor);
    if (ownershipError) return ownershipError;

    const sharedModule = await isModuleSharedWithOtherCourse(mod, course);
    if (sharedModule) return sharedChildConflict("module", "course");

    const deleteError = await deleteModuleLessonsAndProgress(mod);
    if (deleteError) return deleteError;

    await deleteModuleAssessments([mod._id]);
    await Course.updateMany({ modules: mod._id }, { $pull: { modules: mod._id } });
    await Module.findByIdAndDelete(mod._id);
    return { status: 200, moduleId: mod._id };
};

module.exports = {
    PUBLIC_INSTRUCTOR_FIELDS,
    isValidObjectId,
    parseIdList,
    resolveCurriculumActor,
    executeCourseUpdate,
    executeCourseDelete,
    executeModuleCreate,
    executeModuleUpdate,
    executeModuleDelete,
};
