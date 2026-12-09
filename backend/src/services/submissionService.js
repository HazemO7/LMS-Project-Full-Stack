const mongoose = require("mongoose");
const Course = require("../models/Course");
const Enrollment = require("../models/Enrollment");
const User = require("../models/User");
const Assignment = require("../models/Assignment");
const Submission = require("../models/Submission");
const FileAsset = require("../models/FileAsset");
const { isAdminRole } = require("../middleware/authmiddleware");
const { withGovernanceLock } = require("./governanceLockService");
const { isValidObjectId, resolveCurriculumActor } = require("./curriculumService");
const {
    validateSubmissionFiles,
    attachSubmissionFiles,
    revertNewlyAttachedSubmissionFiles,
    stageRemovedSubmissionFiles,
} = require("./submissionMediaService");
const AppError = require("../utils/AppError");

const PUBLIC_FILE_ASSET_FIELDS = FileAsset.PUBLIC_FILE_ASSET_FIELDS;
const SUBMISSION_FILTER_STATUSES = new Set(["all", "submitted", "resubmit_requested", "graded", "late"]);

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

const resolveManagerActor = async (userId) => {
    const { actor, error } = await resolveCurriculumActor(userId, true);
    if (error) {
        throw new AppError(error.body?.message || "Not authorized", error.status);
    }
    return actor;
};

const resolveActiveStudent = async (userId) => {
    const actor = await User.findById(userId).select("_id role isActive");
    if (!actor) throw new AppError("User no longer exists", 401);
    if (actor.isActive === false) {
        throw new AppError("Your account has been suspended. Please contact administration.", 403);
    }
    if (actor.role !== "student") {
        throw new AppError("Forbidden: insufficient role privileges", 403);
    }
    return actor;
};

const loadAssignmentAndCourse = async (assignmentId) => {
    const assignment = await Assignment.findById(assignmentId);
    if (!assignment) throw new AppError("Assignment not found", 404);
    const course = await Course.findById(assignment.course).select("_id instructor status");
    if (!course) throw new AppError("Course not found", 404);
    return { assignment, course };
};

const assertStudentSubmissionAccess = async (studentId, course, assignment) => {
    if (!isPublishedOrUnsetCourse(course)) {
        throw new AppError("Course is not currently available", 403);
    }
    if (!assignment.isPublished) {
        throw new AppError("Assignment is not currently available", 403);
    }
    const enrolled = await Enrollment.exists({ user: studentId, course: course._id });
    if (!enrolled) {
        throw new AppError("You must be enrolled to submit this assignment", 403);
    }
};

const fencePublishedAssignment = async (assignmentId) => {
    const fenced = await Assignment.updateOne(
        { _id: assignmentId, isPublished: true },
        { $set: { updatedAt: new Date() } }
    );
    if (fenced.matchedCount) return;
    if (await Assignment.exists({ _id: assignmentId })) {
        throw new AppError("Assignment is not currently available", 403);
    }
    throw new AppError("Assignment not found", 404);
};

const fenceStudentEnrollment = async (studentId, courseId) => {
    const fenced = await Enrollment.updateOne(
        { user: studentId, course: courseId },
        { $set: { updatedAt: new Date() } }
    );
    if (!fenced.matchedCount) {
        throw new AppError("You must be enrolled to submit this assignment", 403);
    }
};

const assertNonEmptySubmissionPayload = ({ text, externalUrl, fileIds }) => {
    if (text || externalUrl || fileIds.length > 0) return;
    throw new AppError("Submission must include text, an external URL, or at least one file", 400);
};

const computeIsLate = (assignment, now) =>
    Boolean(assignment.dueDate && now.getTime() > assignment.dueDate.getTime());

const assertLateSubmissionAllowed = (assignment, isLate) => {
    if (isLate && !assignment.allowLateSubmission) {
        throw new AppError("Assignment deadline has passed and late submissions are not allowed", 403);
    }
};

const populateSubmissionResponse = async (submission) => {
    await submission.populate({ path: "files", select: PUBLIC_FILE_ASSET_FIELDS });
    await submission.populate({ path: "gradedBy", select: "_id name" });
    const obj = submission.toObject();
    return {
        ...obj,
        gradedBy: obj.gradedBy ? { _id: obj.gradedBy._id, name: obj.gradedBy.name } : null,
    };
};

const checkIntegrityConditions = async ({ assignmentId, studentId, courseId }) => {
    const assignmentExists = Boolean(await Assignment.exists({ _id: assignmentId }));
    const activeUser = Boolean(await User.exists({ _id: studentId, isActive: { $ne: false } }));
    const enrolled = Boolean(await Enrollment.exists({ user: studentId, course: courseId }));
    return { assignmentExists, activeUser, enrolled };
};

const restoreDeniedSubmissionEdit = (existing, newSubmissionCount) =>
    Submission.updateOne(
        { _id: existing._id, submissionCount: newSubmissionCount },
        {
            $set: {
                status: existing.status,
                text: existing.text,
                externalUrl: existing.externalUrl,
                files: existing.files,
                submittedAt: existing.submittedAt,
                isLate: existing.isLate,
                submissionCount: existing.submissionCount,
            },
        }
    ).catch(() => {});

const recoverFailedIntegrity = async ({ submissionId, existing, newSubmissionCount, assignmentExists }) => {
    if (!existing || !assignmentExists) {
        await Submission.deleteOne({ _id: submissionId }).catch(() => {});
        return;
    }
    await restoreDeniedSubmissionEdit(existing, newSubmissionCount);
};

const throwIntegrityError = ({ assignmentExists, activeUser }) => {
    if (!assignmentExists) throw new AppError("Assignment not found", 404);
    if (!activeUser) throw new AppError("User account is no longer active", 401);
    throw new AppError("You must be enrolled to submit this assignment", 403);
};

const isIntegrityPassing = (conditions) =>
    Boolean(conditions.assignmentExists && conditions.activeUser && conditions.enrolled);

const verifyPostWriteIntegrity = async ({ assignmentId, studentId, courseId, submissionId, existing, newSubmissionCount }) => {
    const conditions = await checkIntegrityConditions({ assignmentId, studentId, courseId });
    if (isIntegrityPassing(conditions)) return;

    await recoverFailedIntegrity({
        submissionId,
        existing,
        newSubmissionCount,
        assignmentExists: conditions.assignmentExists,
    });
    throwIntegrityError(conditions);
};

const createFirstSubmission = async ({ assignment, course, studentId, body, targetFileIds }) => {
    const now = new Date();
    const isLate = computeIsLate(assignment, now);
    assertLateSubmissionAllowed(assignment, isLate);

    const submissionId = new mongoose.Types.ObjectId();
    const newlyAttachedIds = await attachSubmissionFiles({
        submissionId,
        studentId,
        courseId: course._id,
        previousFileIds: [],
        targetIds: targetFileIds,
    });
    let created;
    try {
        created = await Submission.create({
            _id: submissionId,
            assignment: assignment._id,
            course: course._id,
            student: studentId,
            status: "submitted",
            text: body.text || "",
            externalUrl: body.externalUrl || "",
            files: targetFileIds,
            submissionCount: 1,
            originalSubmittedAt: now,
            submittedAt: now,
            isLate,
        });
        await verifyPostWriteIntegrity({
            assignmentId: assignment._id,
            studentId,
            courseId: course._id,
            submissionId: created._id,
            existing: null,
            newSubmissionCount: 1,
        });
    } catch (error) {
        await revertNewlyAttachedSubmissionFiles({ submissionId, newlyAttachedIds });
        throw error;
    }
    return { statusCode: 201, data: await populateSubmissionResponse(created) };
};

const buildEditUpdateSet = ({ assignment, existing, body, targetFileIds }) => {
    const now = new Date();
    const base = {
        text: body.text || "",
        externalUrl: body.externalUrl || "",
        files: targetFileIds,
        submittedAt: now,
    };
    if (existing.status === "resubmit_requested") {
        // Resubmissions bypass dueDate/allowLateSubmission and keep original isLate & feedback.
        return { ...base, status: "submitted" };
    }
    const isLate = computeIsLate(assignment, now);
    assertLateSubmissionAllowed(assignment, isLate);
    return { ...base, isLate };
};

const applyExistingSubmissionUpdate = async ({ existing, updateSet, assignmentId, courseId }) => {
    const updated = await Submission.findOneAndUpdate(
        { _id: existing._id, status: existing.status },
        { $set: updateSet, $inc: { submissionCount: 1 } },
        { returnDocument: "after", runValidators: true }
    );
    if (!updated) {
        throw new AppError("Submission status changed concurrently; please refresh and retry", 409);
    }
    await verifyPostWriteIntegrity({
        assignmentId,
        studentId: existing.student,
        courseId,
        submissionId: updated._id,
        existing,
        newSubmissionCount: updated.submissionCount,
    });
    return updated;
};

const updateExistingSubmission = async ({ assignment, course, existing, body, targetFileIds }) => {
    const updateSet = buildEditUpdateSet({ assignment, existing, body, targetFileIds });
    const newlyAttachedIds = await attachSubmissionFiles({
        submissionId: existing._id,
        studentId: existing.student,
        courseId: course._id,
        previousFileIds: existing.files,
        targetIds: targetFileIds,
    });
    let updated;
    try {
        updated = await applyExistingSubmissionUpdate({
            existing,
            updateSet,
            assignmentId: assignment._id,
            courseId: course._id,
        });
    } catch (error) {
        await revertNewlyAttachedSubmissionFiles({ submissionId: existing._id, newlyAttachedIds });
        throw error;
    }
    await stageRemovedSubmissionFiles(existing.files, targetFileIds);
    return { statusCode: 200, data: await populateSubmissionResponse(updated) };
};

const upsertStudentSubmission = (assignmentId, body, userId) => {
    assertValidObjectId(assignmentId, "assignment ID");
    const canonicalAssignmentId = String(assignmentId).toLowerCase();
    const canonicalUserId = String(userId).toLowerCase();
    return withGovernanceLock(`submission:${canonicalAssignmentId}:${canonicalUserId}`, async () => {
        const actor = await resolveActiveStudent(userId);
        const { assignment, course } = await loadAssignmentAndCourse(assignmentId);
        await assertStudentSubmissionAccess(actor._id, course, assignment);

        const existing = await Submission.findOne({ assignment: assignment._id, student: actor._id });
        if (existing && existing.status === "graded") {
            throw new AppError("Graded submissions cannot be edited", 403);
        }

        const targetFileIds = await validateSubmissionFiles({
            rawFiles: body.files || [],
            courseId: course._id,
            studentId: actor._id,
            existingSubmissionId: existing ? existing._id : null,
        });
        assertNonEmptySubmissionPayload({ text: body.text, externalUrl: body.externalUrl, fileIds: targetFileIds });

        await fencePublishedAssignment(assignment._id);
        await fenceStudentEnrollment(actor._id, course._id);

        if (!existing) {
            return createFirstSubmission({ assignment, course, studentId: actor._id, body, targetFileIds });
        }
        return updateExistingSubmission({ assignment, course, existing, body, targetFileIds });
    });
};

const buildSubmissionListFilter = (assignmentId, statusParam = "all") => {
    if (!SUBMISSION_FILTER_STATUSES.has(statusParam)) {
        throw new AppError("Invalid submission status filter", 400);
    }
    const filter = { assignment: assignmentId };
    if (statusParam === "late") {
        filter.isLate = true;
    } else if (statusParam !== "all") {
        filter.status = statusParam;
    }
    return filter;
};

const formatManagerSubmissionRow = (sub) => ({
    ...sub,
    gradedBy: sub.gradedBy ? { _id: sub.gradedBy._id, name: sub.gradedBy.name } : null,
});

const listAssignmentSubmissions = async (assignmentId, query, userId) => {
    assertValidObjectId(assignmentId, "assignment ID");
    const actor = await resolveManagerActor(userId);
    const { assignment, course } = await loadAssignmentAndCourse(assignmentId);
    if (!isCourseManager(course, actor)) {
        throw new AppError("Not authorized to view submissions for this assignment", 403);
    }

    const filter = buildSubmissionListFilter(assignment._id, query?.status || "all");
    const rows = await Submission.find(filter)
        .populate("student", "_id name email")
        .populate("files", PUBLIC_FILE_ASSET_FIELDS)
        .populate("gradedBy", "_id name")
        .sort({ submittedAt: -1 })
        .lean();

    return rows.map(formatManagerSubmissionRow);
};

const buildGradedUpdateSet = (body, maxPoints, graderId) => {
    if (typeof body.score !== "number" || body.score < 0 || body.score > maxPoints) {
        throw new AppError(`Score must be between 0 and ${maxPoints}`, 400);
    }
    const updateSet = {
        status: "graded",
        score: body.score,
        gradedBy: graderId,
        gradedAt: new Date(),
    };
    if (body.feedback !== undefined) {
        updateSet.feedback = body.feedback;
    }
    return updateSet;
};

const buildResubmitUpdateSet = (body) => {
    if (!body.feedback || !body.feedback.trim()) {
        throw new AppError("Feedback is required when requesting resubmission", 400);
    }
    return {
        status: "resubmit_requested",
        feedback: body.feedback.trim(),
        score: null,
        gradedBy: null,
        gradedAt: null,
    };
};

const buildGradeUpdateSet = (body, maxPoints, graderId) =>
    body.status === "graded"
        ? buildGradedUpdateSet(body, maxPoints, graderId)
        : buildResubmitUpdateSet(body);

const buildGradeFilter = (submissionId, expectedSubmissionCount) => {
    const filter = { _id: submissionId };
    if (expectedSubmissionCount !== undefined) {
        filter.submissionCount = expectedSubmissionCount;
    }
    return filter;
};

const applyConditionalGradeUpdate = async ({ submissionId, body, assignment, actorId }) => {
    const updateSet = buildGradeUpdateSet(body, assignment.maxPoints, actorId);
    const filter = buildGradeFilter(submissionId, body.expectedSubmissionCount);
    const updated = await Submission.findOneAndUpdate(
        filter,
        { $set: updateSet },
        { returnDocument: "after", runValidators: true }
    );
    if (updated) return updated;

    if (await Submission.exists({ _id: submissionId })) {
        throw new AppError("Student updated this submission concurrently; please review the latest version", 409);
    }
    throw new AppError("Submission not found", 404);
};

const populateGradedSubmission = async (updated) => {
    await updated.populate({ path: "student", select: "_id name email" });
    await updated.populate({ path: "files", select: PUBLIC_FILE_ASSET_FIELDS });
    await updated.populate({ path: "gradedBy", select: "_id name" });
    const obj = updated.toObject();
    return {
        ...obj,
        gradedBy: obj.gradedBy ? { _id: obj.gradedBy._id, name: obj.gradedBy.name } : null,
    };
};

const gradeSubmission = async (submissionId, body, userId) => {
    assertValidObjectId(submissionId, "submission ID");
    const initial = await Submission.findById(submissionId).select("_id assignment");
    if (!initial) throw new AppError("Submission not found", 404);

    const canonicalAssignmentId = String(initial.assignment).toLowerCase();
    return withGovernanceLock(`assignment:${canonicalAssignmentId}`, async () => {
        const actor = await resolveManagerActor(userId);
        const sub = await Submission.findById(submissionId);
        if (!sub) throw new AppError("Submission not found", 404);

        const { assignment, course } = await loadAssignmentAndCourse(sub.assignment);
        if (!isCourseManager(course, actor)) {
            throw new AppError("Not authorized to grade submissions for this assignment", 403);
        }

        const updated = await applyConditionalGradeUpdate({
            submissionId: sub._id,
            body,
            assignment,
            actorId: actor._id,
        });
        return populateGradedSubmission(updated);
    });
};

module.exports = {
    upsertStudentSubmission,
    listAssignmentSubmissions,
    gradeSubmission,
};
