/**
 * @file Student assignment submission upsert, instructor queue listing, and lease-locked grading service.
 */

const crypto = require("crypto");
const mongoose = require("mongoose");
const Course = require("../models/Course");
const Enrollment = require("../models/Enrollment");
const User = require("../models/User");
const Assignment = require("../models/Assignment");
const Submission = require("../models/Submission");
const FileAsset = require("../models/FileAsset");
const { isAdminRole } = require("../middleware/authmiddleware");
const {
    acquireLeaseLock,
    releaseLeaseLock,
    withGovernanceLock,
} = require("./governanceLockService");
const { isValidObjectId, resolveCurriculumActor } = require("./curriculumService");
const {
    validateSubmissionFiles,
    attachSubmissionFiles,
    revertNewlyAttachedSubmissionFiles,
    stageRemovedSubmissionFiles,
} = require("./submissionMediaService");
const AppError = require("../utils/AppError");
const logger = require("../utils/logger");

const PUBLIC_FILE_ASSET_FIELDS = FileAsset.PUBLIC_FILE_ASSET_FIELDS;
const SUBMISSION_FILTER_STATUSES = new Set(["all", "submitted", "resubmit_requested", "graded", "late"]);
const GRADE_SUBMISSION_LEASE_MS = 10000;
const GRADE_SUBMISSION_TIMEOUT_MS = 5000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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

// No-op timestamp touch verifies the assignment remains published immediately before writing.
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

// No-op timestamp touch verifies enrollment still exists immediately before mutating Submission.
const fenceStudentEnrollment = async (studentId, courseId) => {
    const fenced = await Enrollment.updateOne(
        { user: studentId, course: courseId },
        { $set: { updatedAt: new Date() } }
    );
    if (!fenced.matchedCount) {
        throw new AppError("You must be enrolled to submit this assignment", 403);
    }
};

const hasSubmissionContent = ({ text, externalUrl, fileIds }) => {
    if (text) return true;
    if (externalUrl) return true;
    return fileIds.length > 0;
};

const assertNonEmptySubmissionPayload = (payload) => {
    if (hasSubmissionContent(payload)) return;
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

// Guard rollback on revision, status, and grade fields so it never clobbers a concurrent write.
const restoreDeniedSubmissionEdit = (existing, newSubmissionCount, expectedStatus = "submitted") =>
    Submission.updateOne(
        {
            _id: existing._id,
            submissionCount: newSubmissionCount,
            status: expectedStatus,
            score: existing.score,
            gradedAt: existing.gradedAt,
        },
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
    );

const filterUnreferencedFileIds = (newlyAttachedIds, liveFiles = []) => {
    const liveSet = new Set(liveFiles.map((id) => id.toString()));
    return newlyAttachedIds.filter((id) => !liveSet.has(id.toString()));
};

const resolveRevertibleIdsAfterSkippedRestore = async (submissionId, newlyAttachedIds) => {
    if (newlyAttachedIds.length === 0) return [];
    const liveSub = await Submission.findById(submissionId).select("files");
    if (!liveSub) return newlyAttachedIds;
    // Keep file links if a concurrent revision adopted any of this call's newly attached files.
    const unreferencedIds = filterUnreferencedFileIds(newlyAttachedIds, liveSub.files);
    if (unreferencedIds.length < newlyAttachedIds.length) {
        logger.error("Preserved attached submission files referenced by concurrent revision", {
            submissionId,
        });
    }
    return unreferencedIds;
};

const deleteUnverifiedSubmission = async (submissionId, newlyAttachedIds) => {
    await Submission.deleteOne({ _id: submissionId });
    return newlyAttachedIds;
};

const restoreOrInspectSubmissionEdit = async ({
    submissionId,
    existing,
    newSubmissionCount,
    expectedStatus,
    newlyAttachedIds,
}) => {
    const restoreRes = await restoreDeniedSubmissionEdit(existing, newSubmissionCount, expectedStatus);
    if (restoreRes.matchedCount === 1) return newlyAttachedIds;
    return resolveRevertibleIdsAfterSkippedRestore(submissionId, newlyAttachedIds);
};

const shouldDeleteOnFailedIntegrity = (existing, assignmentExists) => {
    if (!existing) return true;
    return !assignmentExists;
};

const recoverFailedIntegrity = async ({
    submissionId,
    existing,
    newSubmissionCount,
    expectedStatus,
    assignmentExists = true,
    newlyAttachedIds = [],
}) => {
    try {
        const revertibleIds = shouldDeleteOnFailedIntegrity(existing, assignmentExists)
            ? await deleteUnverifiedSubmission(submissionId, newlyAttachedIds)
            : await restoreOrInspectSubmissionEdit({
                submissionId,
                existing,
                newSubmissionCount,
                expectedStatus,
                newlyAttachedIds,
            });
        await revertNewlyAttachedSubmissionFiles({ submissionId, newlyAttachedIds: revertibleIds });
    } catch (rollbackError) {
        logger.error("Failed to roll back unverified submission; preserving attached file links", {
            submissionId,
            error: rollbackError?.message,
        });
    }
};

const throwIntegrityError = ({ assignmentExists, activeUser }) => {
    if (!assignmentExists) throw new AppError("Assignment not found", 404);
    if (!activeUser) throw new AppError("User account is no longer active", 401);
    throw new AppError("You must be enrolled to submit this assignment", 403);
};

const isIntegrityPassing = ({ assignmentExists, activeUser, enrolled }) => {
    if (!assignmentExists) return false;
    if (!activeUser) return false;
    return Boolean(enrolled);
};

const areSubmissionFilesStillAttached = async (submissionId, targetFileIds = []) => {
    if (targetFileIds.length === 0) return true;
    const attachedCount = await FileAsset.countDocuments({
        _id: { $in: targetFileIds },
        status: "attached",
        submission: submissionId,
    });
    return attachedCount === targetFileIds.length;
};

const evaluatePostWriteChecks = async ({ assignmentId, studentId, courseId, submissionId, targetFileIds }) => {
    const conditions = await checkIntegrityConditions({ assignmentId, studentId, courseId });
    if (!isIntegrityPassing(conditions)) {
        return { filesIntact: true, conditions };
    }
    const filesIntact = await areSubmissionFilesStillAttached(submissionId, targetFileIds);
    return { filesIntact, conditions };
};

/**
 * Re-verifies assignment, user status, enrollment, and attached file links after writing.
 * Rolls back the submission mutation before rethrowing if any invariant broke concurrently.
 *
 * @param {object} ctx - Post-write submission context including `existing` and `newlyAttachedIds`.
 * @returns {Promise<void>}
 * @throws {AppError} 401/403/404/409 when an integrity check fails.
 */
const verifyPostWriteIntegrity = async (ctx) => {
    let outcome;
    try {
        outcome = await evaluatePostWriteChecks(ctx);
    } catch (error) {
        await recoverFailedIntegrity({ ...ctx, assignmentExists: true });
        throw error;
    }
    if (outcome.filesIntact && isIntegrityPassing(outcome.conditions)) return;

    await recoverFailedIntegrity({ ...ctx, assignmentExists: outcome.conditions.assignmentExists });
    if (!outcome.filesIntact) {
        throw new AppError("Referenced submission file is no longer available", 409);
    }
    throwIntegrityError(outcome.conditions);
};

const insertFirstSubmissionDoc = ({
    submissionId,
    assignment,
    course,
    studentId,
    body,
    targetFileIds,
    now,
    isLate,
}) =>
    Submission.create({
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
        created = await insertFirstSubmissionDoc({
            submissionId,
            assignment,
            course,
            studentId,
            body,
            targetFileIds,
            now,
            isLate,
        });
    } catch (error) {
        await revertNewlyAttachedSubmissionFiles({ submissionId, newlyAttachedIds });
        throw error;
    }
    await verifyPostWriteIntegrity({
        assignmentId: assignment._id,
        studentId,
        courseId: course._id,
        submissionId: created._id,
        existing: null,
        expectedStatus: created.status,
        newSubmissionCount: 1,
        targetFileIds,
        newlyAttachedIds,
    });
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

const writeExistingSubmissionRevision = async (existing, updateSet) => {
    // Match current status so concurrent grading or resubmit transitions abort with 409.
    const updated = await Submission.findOneAndUpdate(
        { _id: existing._id, status: existing.status },
        { $set: updateSet, $inc: { submissionCount: 1 } },
        { returnDocument: "after", runValidators: true }
    );
    if (!updated) {
        throw new AppError("Submission status changed concurrently; please refresh and retry", 409);
    }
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
        updated = await writeExistingSubmissionRevision(existing, updateSet);
    } catch (error) {
        await revertNewlyAttachedSubmissionFiles({ submissionId: existing._id, newlyAttachedIds });
        throw error;
    }
    await verifyPostWriteIntegrity({
        assignmentId: assignment._id,
        studentId: existing.student,
        courseId: course._id,
        submissionId: updated._id,
        existing,
        expectedStatus: updated.status,
        newSubmissionCount: updated.submissionCount,
        targetFileIds,
        newlyAttachedIds,
    });
    await stageRemovedSubmissionFiles(existing.files, targetFileIds, {
        submissionId: updated._id,
        expectedSubmissionCount: updated.submissionCount,
    });
    return { statusCode: 200, data: await populateSubmissionResponse(updated) };
};

/**
 * Creates (201) or revises (200) a student's submission under a per-(assignment, student) governance lock.
 * Allows revisions while `submitted` or `resubmit_requested`, and blocks edits once `graded`.
 *
 * @param {string|import("mongoose").Types.ObjectId} assignmentId - Target assignment identifier.
 * @param {{ text?: string, externalUrl?: string, files?: string[] }} body - Submission payload.
 * @param {string|import("mongoose").Types.ObjectId} userId - Authenticated student ID.
 * @returns {Promise<{ statusCode: number, data: object }>}
 * @throws {AppError} 400/401/403/404/409/415 on validation, isolation, deadline, or concurrency errors.
 */
const upsertStudentSubmission = (assignmentId, body, userId) => {
    assertValidObjectId(assignmentId, "assignment ID");
    // Canonicalize lock key casing so mixed-case ObjectId strings serialize on the same lock.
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

const loadEnrolledStudentSet = async (courseId, rows) => {
    const uniqueIds = Array.from(
        new Set(rows.map((row) => row.student?._id).filter(Boolean).map(String))
    );
    if (uniqueIds.length === 0) return new Set();
    const enrollments = await Enrollment.find({
        course: courseId,
        user: { $in: uniqueIds },
    })
        .select("user")
        .lean();
    return new Set(enrollments.map((enr) => String(enr.user)));
};

const formatManagerSubmissionRow = (sub, enrolledSet) => ({
    ...sub,
    gradedBy: sub.gradedBy ? { _id: sub.gradedBy._id, name: sub.gradedBy.name } : null,
    isEnrolled: Boolean(sub.student?._id && enrolledSet.has(String(sub.student._id))),
});

/**
 * Lists submissions for an assignment with status filtering and enrollment badges for course managers.
 *
 * @param {string|import("mongoose").Types.ObjectId} assignmentId - Assignment identifier.
 * @param {{ status?: string }} query - Filter options (`all`, `submitted`, `resubmit_requested`, `graded`, `late`).
 * @param {string|import("mongoose").Types.ObjectId} userId - Requesting manager user ID.
 * @returns {Promise<Array<object>>} Populated submission rows annotated with `isEnrolled`.
 * @throws {AppError} 400/401/403/404 on invalid filter/ID, missing resource, or unauthorized actor.
 */
const listAssignmentSubmissions = async (assignmentId, query, userId) => {
    assertValidObjectId(assignmentId, "assignment ID");
    const actor = await resolveManagerActor(userId);
    const { assignment, course } = await loadAssignmentAndCourse(assignmentId);
    if (!isCourseManager(course, actor)) {
        throw new AppError("Not authorized to view submissions for this assignment", 403);
    }

    const filter = buildSubmissionListFilter(assignment._id, query?.status || "all");
    const rows = await Submission.find(filter)
        .populate("student", "_id name email isActive")
        .populate("files", PUBLIC_FILE_ASSET_FIELDS)
        .populate("gradedBy", "_id name")
        .sort({ submittedAt: -1 })
        .lean();

    const enrolledSet = await loadEnrolledStudentSet(course._id, rows);
    return rows.map((sub) => formatManagerSubmissionRow(sub, enrolledSet));
};

const isScoreWithinBounds = (score, maxPoints) => {
    if (typeof score !== "number") return false;
    if (Number.isNaN(score)) return false;
    if (score < 0) return false;
    return score <= maxPoints;
};

const buildGradedUpdateSet = (body, maxPoints, graderId) => {
    if (!isScoreWithinBounds(body.score, maxPoints)) {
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
    // Clear prior grade metadata so the student re-enters the resubmit_requested -> submitted loop.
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

const acquireSubmissionGradeLease = async (lockKey, ownerToken) => {
    const deadline = Date.now() + GRADE_SUBMISSION_TIMEOUT_MS;
    while (Date.now() < deadline) {
        const acquired = await acquireLeaseLock(lockKey, ownerToken, GRADE_SUBMISSION_LEASE_MS);
        if (acquired) return;
        // Jittered polling backoff prevents synchronized retries under concurrent grading.
        await sleep(15 + Math.floor(Math.random() * 25));
    }
    throw new AppError("Another privileged administrative change is in progress. Please retry.", 409);
};

const withSubmissionLeaseLock = async (lockKey, fn) => {
    const ownerToken = crypto.randomUUID();
    await acquireSubmissionGradeLease(lockKey, ownerToken);
    try {
        return await fn();
    } finally {
        await releaseLeaseLock(lockKey, ownerToken);
    }
};

const executeLockedGradeSubmission = async ({ submissionId, body, userId }) => {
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
};

/**
 * Grades a submission or transitions it to `resubmit_requested` under ordered assignment and submission locks.
 *
 * @param {string|import("mongoose").Types.ObjectId} submissionId - Target submission identifier.
 * @param {{ status: string, score?: number, feedback?: string, expectedSubmissionCount?: number }} body - Grading payload.
 * @param {string|import("mongoose").Types.ObjectId} userId - Requesting course manager user ID.
 * @returns {Promise<object>} Populated graded/resubmit_requested submission document.
 * @throws {AppError} 400/401/403/404/409 on validation, authorization, missing doc, or revision conflict.
 */
const gradeSubmission = async (submissionId, body, userId) => {
    assertValidObjectId(submissionId, "submission ID");
    const initial = await Submission.findById(submissionId).select("_id assignment student");
    if (!initial) throw new AppError("Submission not found", 404);

    const canonicalAssignmentId = String(initial.assignment).toLowerCase();
    const canonicalStudentId = String(initial.student).toLowerCase();
    const submissionLockKey = `submission:${canonicalAssignmentId}:${canonicalStudentId}`;

    // Lock assignment before submission lease to keep lock order consistent and block concurrent student edits.
    return withGovernanceLock(`assignment:${canonicalAssignmentId}`, () =>
        withSubmissionLeaseLock(submissionLockKey, () =>
            executeLockedGradeSubmission({ submissionId, body, userId })
        )
    );
};

module.exports = {
    upsertStudentSubmission,
    listAssignmentSubmissions,
    gradeSubmission,
};
