/**
 * @file Course assignment listing, detail projection, and locked CRUD lifecycle with prompt media rollback.
 */

const mongoose = require("mongoose");
const Course = require("../models/Course");
const Module = require("../models/Module");
const Enrollment = require("../models/Enrollment");
const User = require("../models/User");
const Assignment = require("../models/Assignment");
const Submission = require("../models/Submission");
const FileAsset = require("../models/FileAsset");
const { isAdminRole } = require("../middleware/authmiddleware");
const {
    withGovernanceLock,
    withSuperAdminLock,
} = require("./governanceLockService");
const { isValidObjectId, resolveCurriculumActor } = require("./curriculumService");
const {
    validateEnrolledAttachments,
    attachEnrolledAssets,
    revertNewlyAttachedEnrolledAssets,
    stageRemovedEnrolledAssets,
} = require("./lessonMediaService");
const { deleteAssignmentWithSubmissions } = require("./assessmentCleanupService");
const AppError = require("../utils/AppError");

const PUBLIC_FILE_ASSET_FIELDS = FileAsset.PUBLIC_FILE_ASSET_FIELDS;
const MAX_PROMPT_ATTACHMENTS = 10;
const ASSIGNMENT_UPDATE_FIELDS = [
    "module",
    "order",
    "title",
    "instructions",
    "maxPoints",
    "dueDate",
    "allowLateSubmission",
    "isPublished",
];

const assertValidObjectId = (id, label = "ID") => {
    if (!isValidObjectId(String(id || ""))) {
        throw new AppError(`Invalid ${label}`, 400);
    }
};

const isPublishedOrUnsetCourse = (course) => !course.status || course.status === "published";

const isCourseManager = (course, actor) => {
    if (isAdminRole(actor.role)) return true;
    return actor.role === "instructor" && Boolean(course.instructor?.equals(actor._id));
};

const resolveAssignmentManagerActor = async (userId) => {
    const { actor, error } = await resolveCurriculumActor(userId, true);
    if (error) {
        throw new AppError(error.body?.message || "Not authorized", error.status);
    }
    return actor;
};

const resolveAssignmentReaderActor = async (userId) => {
    const actor = await User.findById(userId).select("_id role isActive");
    if (!actor) throw new AppError("User no longer exists", 401);
    if (actor.isActive === false) {
        throw new AppError("Your account has been suspended. Please contact administration.", 403);
    }
    return actor;
};

const assertCourseOwnership = (course, actor) => {
    if (!isCourseManager(course, actor)) {
        throw new AppError("Not authorized to manage assignments for this course", 403);
    }
};

const assertStudentCourseAccess = async (studentId, course) => {
    if (!isPublishedOrUnsetCourse(course)) {
        throw new AppError("Course is not currently available", 403);
    }
    const enrolled = await Enrollment.exists({ user: studentId, course: course._id });
    if (!enrolled) {
        throw new AppError("You must be enrolled to access this course content", 403);
    }
};

const moduleBelongsToCourse = (mod, course) => {
    // Support legacy modules whose back-reference `course` is null by checking `course.modules`.
    if (mod.course) return mod.course.equals(course._id);
    return (course.modules || []).some((m) => m.equals(mod._id));
};

const assertModuleBelongsToCourse = async (moduleId, course) => {
    if (!moduleId) return null;
    const mod = await Module.findById(moduleId).select("_id course");
    if (!mod) throw new AppError("Selected module was not found", 400);
    if (!moduleBelongsToCourse(mod, course)) {
        throw new AppError("Selected module does not belong to this course", 400);
    }
    return mod._id;
};

/**
 * Writes a no-op `updatedAt` touch on the module (and legacy parent course) to conflict with
 * concurrent detach/move transactions during assignment updates.
 * @param {Object} mod - Loaded Module document projection.
 * @param {Object} course - Loaded Course document projection.
 * @returns {Promise<boolean>} True if membership still matched atomically.
 */
const fenceModuleMembership = async (mod, course) => {
    const now = new Date();
    if (mod.course) {
        const res = await Module.updateOne({ _id: mod._id, course: course._id }, { $set: { updatedAt: now } });
        return res.matchedCount === 1;
    }
    const modRes = await Module.updateOne({ _id: mod._id, course: null }, { $set: { updatedAt: now } });
    if (modRes.matchedCount !== 1) return false;
    const courseRes = await Course.updateOne({ _id: course._id, modules: mod._id }, { $set: { updatedAt: now } });
    return courseRes.matchedCount === 1;
};

/**
 * Validates and transaction-fences that `moduleId` belongs to `course`.
 * @param {string|Object|null} moduleId - Target module ID, or null/empty for ungrouped.
 * @param {Object} course - Owning Course document.
 * @returns {Promise<Object|null>} Verified module ObjectId or null.
 * @throws {AppError} 400 if the module does not exist or does not belong to the course.
 */
const fenceModuleBelongsToCourse = async (moduleId, course) => {
    if (!moduleId) return null;
    const mod = await Module.findById(moduleId).select("_id course");
    if (!mod) throw new AppError("Selected module was not found", 400);
    if (!moduleBelongsToCourse(mod, course)) {
        throw new AppError("Selected module does not belong to this course", 400);
    }
    if (!(await fenceModuleMembership(mod, course))) {
        throw new AppError("Selected module does not belong to this course", 400);
    }
    return mod._id;
};

const buildAssignmentRollbackSet = (previousAssignment) => ({
    module: previousAssignment.module,
    order: previousAssignment.order,
    title: previousAssignment.title,
    instructions: previousAssignment.instructions,
    attachments: previousAssignment.attachments,
    maxPoints: previousAssignment.maxPoints,
    dueDate: previousAssignment.dueDate,
    allowLateSubmission: previousAssignment.allowLateSubmission,
    isPublished: previousAssignment.isPublished,
});

const isLoadedModuleInCourse = (mod, course) => {
    if (!mod) return false;
    if (!course) return false;
    return moduleBelongsToCourse(mod, course);
};

/**
 * Re-checks module membership after updating the assignment to catch non-transactional standalone races.
 * @param {string|Object} courseId - Course owning the assignment.
 * @param {string|Object|null} newModuleId - Newly assigned module ID.
 * @returns {Promise<void>}
 * @throws {AppError} 409 if the module moved concurrently.
 */
const verifyModuleStillInCourse = async (courseId, newModuleId) => {
    if (!newModuleId) return;
    const mod = await Module.findById(newModuleId).select("_id course");
    const course = await Course.findById(courseId).select("_id modules");
    if (isLoadedModuleInCourse(mod, course)) return;
    throw new AppError("Selected module moved concurrently; please retry", 409);
};

/**
 * Best-effort restore of the previous assignment document after a post-update verification failure.
 * @param {string|Object} assignmentId - Assignment ID to restore.
 * @param {Object} previousAssignment - Snapshot taken before the update.
 * @returns {Promise<boolean>} True if the previous state was written back.
 */
const tryRestorePreviousAssignment = async (assignmentId, previousAssignment) => {
    try {
        const res = await Assignment.updateOne(
            { _id: assignmentId },
            { $set: buildAssignmentRollbackSet(previousAssignment) }
        );
        return res?.matchedCount === 1;
    } catch {
        return false;
    }
};

const loadCourseOrFail = async (courseId) => {
    const course = await Course.findById(courseId).select("_id instructor status modules");
    if (!course) throw new AppError("Course not found", 404);
    return course;
};

const loadAssignmentOrFail = async (assignmentId) => {
    const assignment = await Assignment.findById(assignmentId);
    if (!assignment) throw new AppError("Assignment not found", 404);
    return assignment;
};

/**
 * Aggregates total and pending-grading (`submitted`) submission counts per assignment in a course.
 * @param {string|Object} courseId - Course ObjectId.
 * @returns {Promise<Map<string, { submissionCount: number, pendingGradingCount: number }>>} Map keyed by assignment ID string.
 */
const aggregateCourseSubmissionCounts = async (courseId) => {
    const rows = await Submission.aggregate([
        { $match: { course: courseId } },
        {
            $group: {
                _id: "$assignment",
                submissionCount: { $sum: 1 },
                pendingGradingCount: {
                    $sum: { $cond: [{ $eq: ["$status", "submitted"] }, 1, 0] },
                },
            },
        },
    ]);
    return new Map(rows.map((r) => [String(r._id), r]));
};

const listAssignmentsForManager = async (courseId) => {
    const [assignments, countsById] = await Promise.all([
        Assignment.find({ course: courseId })
            .populate("attachments", PUBLIC_FILE_ASSET_FIELDS)
            .sort({ module: 1, order: 1, createdAt: 1 })
            .lean(),
        aggregateCourseSubmissionCounts(courseId),
    ]);
    return assignments.map((assignment) => {
        const counts = countsById.get(String(assignment._id));
        return {
            ...assignment,
            submissionCount: counts?.submissionCount || 0,
            pendingGradingCount: counts?.pendingGradingCount || 0,
        };
    });
};

const buildCompactSubmissionSummary = (sub) => {
    if (!sub) return null;
    return {
        _id: sub._id,
        status: sub.status,
        isLate: sub.isLate,
        score: sub.score,
        submittedAt: sub.submittedAt,
        submissionCount: sub.submissionCount,
    };
};

const listAssignmentsForStudent = async (course, studentId) => {
    await assertStudentCourseAccess(studentId, course);
    const [assignments, submissions] = await Promise.all([
        Assignment.find({ course: course._id, isPublished: true })
            .populate("attachments", PUBLIC_FILE_ASSET_FIELDS)
            .sort({ module: 1, order: 1, createdAt: 1 })
            .lean(),
        Submission.find({ course: course._id, student: studentId })
            .select("assignment status isLate score submittedAt submissionCount")
            .lean(),
    ]);
    const subByAssignment = new Map(submissions.map((s) => [String(s.assignment), s]));
    return assignments.map((assignment) => ({
        ...assignment,
        mySubmission: buildCompactSubmissionSummary(subByAssignment.get(String(assignment._id))),
    }));
};

/**
 * Lists assignments for a course tailored to the caller's role (all + counts for managers, published + own summary for students).
 * @param {string} courseId - Target course ID.
 * @param {Object} user - Authenticated request user carrying `_id`.
 * @returns {Promise<Array<Object>>} Role-scoped assignment list.
 * @throws {AppError} 400 on invalid ID, 401/403 on unauthorized access, or 404 when the course is missing.
 */
const listCourseAssignments = async (courseId, user) => {
    assertValidObjectId(courseId, "course ID");
    const course = await loadCourseOrFail(courseId);
    const actor = await resolveAssignmentReaderActor(user._id);

    if (isCourseManager(course, actor)) {
        return listAssignmentsForManager(course._id);
    }
    if (actor.role === "student") {
        return listAssignmentsForStudent(course, actor._id);
    }
    throw new AppError("Access denied", 403);
};

const formatStudentSubmissionDetail = (sub) => {
    if (!sub) return null;
    return {
        ...sub,
        gradedBy: sub.gradedBy ? { _id: sub.gradedBy._id, name: sub.gradedBy.name } : null,
    };
};

const getAssignmentDetailForStudent = async (assignment, course, studentId) => {
    await assertStudentCourseAccess(studentId, course);
    if (!assignment.isPublished) {
        throw new AppError("Assignment is not currently available", 403);
    }
    const sub = await Submission.findOne({ assignment: assignment._id, student: studentId })
        .populate("files", PUBLIC_FILE_ASSET_FIELDS)
        .populate("gradedBy", "_id name")
        .lean();
    return {
        ...assignment.toObject(),
        submission: formatStudentSubmissionDetail(sub),
    };
};

const getAssignmentDetailForManager = async (assignment) => {
    const [submissionCount, pendingGradingCount] = await Promise.all([
        Submission.countDocuments({ assignment: assignment._id }),
        Submission.countDocuments({ assignment: assignment._id, status: "submitted" }),
    ]);
    return {
        ...assignment.toObject(),
        submissionCount,
        pendingGradingCount,
    };
};

/**
 * Loads a single assignment with role-scoped submission counts or the caller's own submission detail.
 * @param {string} assignmentId - Target assignment ID.
 * @param {Object} user - Authenticated request user carrying `_id`.
 * @returns {Promise<Object>} Populated assignment view tailored to manager or enrolled student.
 * @throws {AppError} 400 on invalid ID, 401/403 on unauthorized/unpublished access, or 404 when missing.
 */
const getAssignmentDetail = async (assignmentId, user) => {
    assertValidObjectId(assignmentId, "assignment ID");
    const assignment = await Assignment.findById(assignmentId).populate("attachments", PUBLIC_FILE_ASSET_FIELDS);
    if (!assignment) throw new AppError("Assignment not found", 404);

    const [course, actor] = await Promise.all([
        loadCourseOrFail(assignment.course),
        resolveAssignmentReaderActor(user._id),
    ]);

    if (isCourseManager(course, actor)) {
        return getAssignmentDetailForManager(assignment);
    }
    if (actor.role === "student") {
        return getAssignmentDetailForStudent(assignment, course, actor._id);
    }
    throw new AppError("Access denied", 403);
};

/**
 * Creates a course assignment under `super_admin_mutation` lock, pre-attaching prompt assets with rollback on failure.
 * @param {Object} body - Validated assignment creation payload.
 * @param {string|Object} userId - Authenticated manager user ID.
 * @returns {Promise<Object>} Newly created assignment populated with public attachment fields.
 * @throws {AppError} 400/403/404/409 on validation, authorization, or concurrent governance lock failure.
 */
const createAssignment = (body, userId) =>
    // Serialize against course ownership transfers and user deletion via the shared super-admin lock.
    withSuperAdminLock(async () => {
        const actor = await resolveAssignmentManagerActor(userId);
        const course = await loadCourseOrFail(body.course);
        assertCourseOwnership(course, actor);

        const moduleId = await assertModuleBelongsToCourse(body.module, course);
        const attachmentIds = await validateEnrolledAttachments({
            rawAttachments: body.attachments || [],
            existingAttachmentIds: [],
            existingOwnerId: null,
            ownerField: "assignment",
            courseId: course._id,
            actor,
            isAdmin: isAdminRole(actor.role),
            maxCount: MAX_PROMPT_ATTACHMENTS,
        });

        // Pre-allocate the ID so prompt FileAssets can bind to this assignment before document creation.
        const assignmentId = new mongoose.Types.ObjectId();
        const newlyAttachedIds = await attachEnrolledAssets({
            ownerField: "assignment",
            ownerId: assignmentId,
            previousAttachmentIds: [],
            targetIds: attachmentIds,
        });
        let assignment;
        try {
            assignment = await Assignment.create({
                ...body,
                _id: assignmentId,
                course: course._id,
                module: moduleId,
                attachments: attachmentIds,
                createdBy: actor._id,
            });
        } catch (error) {
            await revertNewlyAttachedEnrolledAssets({
                ownerField: "assignment",
                ownerId: assignmentId,
                newlyAttachedIds,
            });
            throw error;
        }
        await assignment.populate("attachments", PUBLIC_FILE_ASSET_FIELDS);
        return assignment;
    });

/**
 * Prevents lowering `maxPoints` below an already-graded submission's numeric score.
 * @param {string|Object} assignmentId - Assignment ID being edited.
 * @param {number|undefined} newMaxPoints - Proposed point cap, if included in the update.
 * @returns {Promise<void>}
 * @throws {AppError} 409 if an existing graded score exceeds `newMaxPoints`.
 */
const assertMaxPointsAboveGradedScores = async (assignmentId, newMaxPoints) => {
    if (newMaxPoints === undefined) return;
    const highest = await Submission.findOne({
        assignment: assignmentId,
        status: "graded",
        score: { $ne: null },
    })
        .sort({ score: -1 })
        .select("score");
    if (highest && newMaxPoints < highest.score) {
        throw new AppError(
            `Cannot lower maxPoints (${newMaxPoints}) below an existing graded score (${highest.score})`,
            409
        );
    }
};

const copyDefinedAssignmentFields = (body) => {
    const updateSet = {};
    for (const key of ASSIGNMENT_UPDATE_FIELDS) {
        if (body[key] !== undefined) updateSet[key] = body[key];
    }
    return updateSet;
};

const buildAssignmentUpdateSet = async ({ body, course, assignment, actor }) => {
    const updateSet = copyDefinedAssignmentFields(body);
    if (body.module !== undefined) {
        updateSet.module = await fenceModuleBelongsToCourse(body.module, course);
    }
    let validatedAttachmentIds = null;
    if (body.attachments !== undefined) {
        validatedAttachmentIds = await validateEnrolledAttachments({
            rawAttachments: body.attachments,
            existingAttachmentIds: assignment.attachments,
            existingOwnerId: assignment._id,
            ownerField: "assignment",
            courseId: course._id,
            actor,
            isAdmin: isAdminRole(actor.role),
            maxCount: MAX_PROMPT_ATTACHMENTS,
        });
        updateSet.attachments = validatedAttachmentIds;
    }
    return { updateSet, validatedAttachmentIds };
};

const attachValidatedPromptAssets = (assignment, validatedAttachmentIds) => {
    if (validatedAttachmentIds === null) return Promise.resolve([]);
    return attachEnrolledAssets({
        ownerField: "assignment",
        ownerId: assignment._id,
        previousAttachmentIds: assignment.attachments,
        targetIds: validatedAttachmentIds,
    });
};

/**
 * Compensates a failed assignment update by restoring the previous document (when persisted) before reverting newly attached assets.
 * @param {Object} params - Rollback state.
 * @param {Object} params.assignment - Original assignment document before update.
 * @param {Array<Object>} params.newlyAttachedIds - Prompt FileAsset IDs bound during this attempt.
 * @param {boolean} params.persisted - Whether `findByIdAndUpdate` committed before throwing.
 * @returns {Promise<void>}
 */
const rollbackFailedAssignmentUpdate = async ({ assignment, newlyAttachedIds, persisted }) => {
    // Only unbind assets if the prior assignment document is safely in place; otherwise live refs would break.
    const canRevertAssets = !persisted || (await tryRestorePreviousAssignment(assignment._id, assignment));
    if (!canRevertAssets) return;
    await revertNewlyAttachedEnrolledAssets({
        ownerField: "assignment",
        ownerId: assignment._id,
        newlyAttachedIds,
    });
};

const resolveRetainedPromptAttachmentIds = (validatedAttachmentIds, updated) => {
    if (validatedAttachmentIds !== null) return validatedAttachmentIds;
    return updated.attachments || [];
};

/**
 * Attaches new prompt assets, updates the assignment with rollback on error, and stages removed assets only after success.
 * @param {Object} params - Update execution context.
 * @param {Object} params.assignment - Original assignment document.
 * @param {Object} params.updateSet - Validated `$set` fields.
 * @param {Array<Object>|null} params.validatedAttachmentIds - Replacement attachment IDs, or null if untouched.
 * @returns {Promise<Object>} Updated assignment populated with public attachment fields.
 */
const persistAssignmentUpdateWithRollback = async ({ assignment, updateSet, validatedAttachmentIds }) => {
    const newlyAttachedIds = await attachValidatedPromptAssets(assignment, validatedAttachmentIds);
    let updated = null;
    try {
        updated = await Assignment.findByIdAndUpdate(
            assignment._id,
            { $set: updateSet },
            { returnDocument: "after", runValidators: true }
        );
        if (!updated) throw new AppError("Assignment not found", 404);
        if (updateSet.module !== undefined) {
            await verifyModuleStillInCourse(assignment.course, updateSet.module);
        }
    } catch (error) {
        await rollbackFailedAssignmentUpdate({
            assignment,
            newlyAttachedIds,
            persisted: Boolean(updated),
        });
        throw error;
    }
    const retainedIds = resolveRetainedPromptAttachmentIds(validatedAttachmentIds, updated);
    await stageRemovedEnrolledAssets(assignment.attachments, retainedIds, {
        ownerField: "assignment",
        ownerId: assignment._id,
    });
    await updated.populate("attachments", PUBLIC_FILE_ASSET_FIELDS);
    return updated;
};

/**
 * Updates an assignment under a per-assignment governance lock, validating ownership, `maxPoints`, module membership, and prompt attachments.
 * @param {string} assignmentId - Target assignment ID.
 * @param {Object} body - Partial assignment update payload.
 * @param {string|Object} userId - Authenticated manager user ID.
 * @returns {Promise<Object>} Updated and populated assignment document.
 * @throws {AppError} 400/403/404/409 on validation, authorization, or lock conflict.
 */
const updateAssignment = (assignmentId, body, userId) => {
    assertValidObjectId(assignmentId, "assignment ID");
    // Normalize hex casing so concurrent requests for the same ObjectId contend on one lock key.
    const canonicalId = String(assignmentId).toLowerCase();
    return withGovernanceLock(`assignment:${canonicalId}`, async () => {
        const actor = await resolveAssignmentManagerActor(userId);
        const assignment = await loadAssignmentOrFail(assignmentId);
        const course = await loadCourseOrFail(assignment.course);
        assertCourseOwnership(course, actor);

        await assertMaxPointsAboveGradedScores(assignment._id, body.maxPoints);
        const { updateSet, validatedAttachmentIds } = await buildAssignmentUpdateSet({
            body,
            course,
            assignment,
            actor,
        });

        return persistAssignmentUpdateWithRollback({ assignment, updateSet, validatedAttachmentIds });
    });
};

/**
 * Deletes an assignment and cascades its submissions and staged media under the super-admin lock.
 * @param {string} assignmentId - Target assignment ID.
 * @param {string|Object} userId - Authenticated manager user ID.
 * @returns {Promise<void>}
 * @throws {AppError} 400/403/404/409 on invalid ID, ownership mismatch, missing record, or lock conflict.
 */
const deleteAssignment = (assignmentId, userId) => {
    assertValidObjectId(assignmentId, "assignment ID");
    return withSuperAdminLock(async () => {
        const actor = await resolveAssignmentManagerActor(userId);
        const assignment = await loadAssignmentOrFail(assignmentId);
        const course = await loadCourseOrFail(assignment.course);
        assertCourseOwnership(course, actor);
        await deleteAssignmentWithSubmissions(assignment._id);
    });
};

module.exports = {
    listCourseAssignments,
    getAssignmentDetail,
    createAssignment,
    updateAssignment,
    deleteAssignment,
};
