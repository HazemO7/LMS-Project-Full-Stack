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

const verifyModuleStillInCourse = async ({ assignmentId, previousAssignment, courseId, newModuleId }) => {
    if (!newModuleId) return;
    const mod = await Module.findById(newModuleId).select("_id course");
    const course = await Course.findById(courseId).select("_id modules");
    if (mod && course && moduleBelongsToCourse(mod, course)) return;

    await Assignment.updateOne(
        { _id: assignmentId },
        { $set: buildAssignmentRollbackSet(previousAssignment) }
    ).catch(() => {});
    throw new AppError("Selected module moved concurrently; please retry", 409);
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

const createAssignment = (body, userId) =>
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

const buildAssignmentUpdateSet = async ({ body, course, assignment, actor }) => {
    const updateSet = {};
    for (const key of ASSIGNMENT_UPDATE_FIELDS) {
        if (body[key] !== undefined) updateSet[key] = body[key];
    }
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

const persistAssignmentUpdateWithRollback = async ({ assignment, updateSet, validatedAttachmentIds }) => {
    const newlyAttachedIds = validatedAttachmentIds === null
        ? []
        : await attachEnrolledAssets({
            ownerField: "assignment",
            ownerId: assignment._id,
            previousAttachmentIds: assignment.attachments,
            targetIds: validatedAttachmentIds,
        });
    let updated;
    try {
        updated = await Assignment.findByIdAndUpdate(
            assignment._id,
            { $set: updateSet },
            { returnDocument: "after", runValidators: true }
        );
        if (!updated) throw new AppError("Assignment not found", 404);
        if (updateSet.module !== undefined) {
            await verifyModuleStillInCourse({
                assignmentId: assignment._id,
                previousAssignment: assignment,
                courseId: assignment.course,
                newModuleId: updateSet.module,
            });
        }
    } catch (error) {
        await revertNewlyAttachedEnrolledAssets({
            ownerField: "assignment",
            ownerId: assignment._id,
            newlyAttachedIds,
        });
        throw error;
    }
    if (validatedAttachmentIds !== null) {
        await stageRemovedEnrolledAssets(assignment.attachments, validatedAttachmentIds);
    }
    await updated.populate("attachments", PUBLIC_FILE_ASSET_FIELDS);
    return updated;
};

const updateAssignment = (assignmentId, body, userId) => {
    assertValidObjectId(assignmentId, "assignment ID");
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
