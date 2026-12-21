/**
 * @file Private student submission file validation, linking, and revision-fenced deletion staging.
 */

const mongoose = require("mongoose");
const FileAsset = require("../models/FileAsset");
const Submission = require("../models/Submission");
const AppError = require("../utils/AppError");
const { stageAssetsForDeletion } = require("./mediaCleanupService");

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const MAX_SUBMISSION_FILES = 5;

const isValidObjectId = (id) => typeof id === "string" && OBJECT_ID_REGEX.test(id);

const normalizeFileId = (rawId) => {
    if (!isValidObjectId(rawId)) {
        throw new AppError("Invalid submission file ID", 400);
    }
    return new mongoose.Types.ObjectId(rawId).toString();
};

/**
 * Deduplicates incoming submission file IDs before enforcing the 5-file cap.
 *
 * @param {Array<string>} [rawFiles=[]] - Raw file ID strings submitted by the student.
 * @returns {string[]} Deduplicated canonical ObjectId strings.
 * @throws {AppError} 400 when input is not an array, contains invalid IDs, or exceeds MAX_SUBMISSION_FILES.
 */
const dedupeSubmissionFileIds = (rawFiles = []) => {
    if (!Array.isArray(rawFiles)) {
        throw new AppError("Submission files must be an array of file IDs", 400);
    }
    // Deduplicate before checking the cap so repeated IDs do not falsely fail validation.
    const uniqueIds = [...new Set(rawFiles.map(normalizeFileId))];
    if (uniqueIds.length > MAX_SUBMISSION_FILES) {
        throw new AppError(`Cannot attach more than ${MAX_SUBMISSION_FILES} files to a submission`, 400);
    }
    return uniqueIds;
};

const assertAssetTypeAndVisibility = (asset) => {
    // Enforce private submission isolation so enrolled course assets cannot be attached here.
    if (asset.visibility !== "submission") {
        throw new AppError("File is not a student submission asset", 403);
    }
    if (asset.kind === "video") {
        throw new AppError("Video files are not allowed in student submissions", 415);
    }
};

const assertAssetOwnerAndCourse = (asset, courseIdStr, studentIdStr) => {
    // Bind private uploads strictly to the submitting student and course.
    if (!asset.uploadedBy || asset.uploadedBy.toString() !== studentIdStr) {
        throw new AppError("Not authorized to attach another user's file", 403);
    }
    if (!asset.course || asset.course.toString() !== courseIdStr) {
        throw new AppError("Referenced submission file belongs to another course", 403);
    }
};

const assertAssetScope = (asset, courseIdStr, studentIdStr) => {
    assertAssetTypeAndVisibility(asset);
    assertAssetOwnerAndCourse(asset, courseIdStr, studentIdStr);
};

const isAttachedToSameSubmission = (asset, existingSubIdStr) => {
    if (asset.status !== "attached") return false;
    if (!existingSubIdStr) return false;
    if (!asset.submission) return false;
    return asset.submission.toString() === existingSubIdStr;
};

const assertAssetAttachState = (asset, existingSubIdStr) => {
    if (asset.status === "pending") return;
    if (!isAttachedToSameSubmission(asset, existingSubIdStr)) {
        throw new AppError("Submission file is already attached to another resource", 409);
    }
};

const assertSingleSubmissionAsset = (asset, ctx) => {
    if (!asset || asset.status === "deleting") {
        throw new AppError("Referenced submission file was not found", 404);
    }
    assertAssetScope(asset, ctx.courseIdStr, ctx.studentIdStr);
    assertAssetAttachState(asset, ctx.existingSubIdStr);
};

/**
 * Deduplicates and validates student submission files before mutating Submission.
 *
 * @param {{ rawFiles?: Array<string>, courseId: import("mongoose").Types.ObjectId|string, studentId: import("mongoose").Types.ObjectId|string, existingSubmissionId?: import("mongoose").Types.ObjectId|string|null }} params
 * @returns {Promise<string[]>} Validated unique FileAsset ID strings.
 * @throws {AppError} 400/403/404/409/415 on invalid IDs, isolation violations, missing assets, or conflicts.
 */
const validateSubmissionFiles = async ({ rawFiles = [], courseId, studentId, existingSubmissionId = null }) => {
    const uniqueIds = dedupeSubmissionFileIds(rawFiles);
    if (uniqueIds.length === 0) return [];

    const assets = await FileAsset.find({ _id: { $in: uniqueIds } });
    if (assets.length !== uniqueIds.length) {
        throw new AppError("Referenced submission file was not found", 404);
    }

    const ctx = {
        courseIdStr: courseId.toString(),
        studentIdStr: studentId.toString(),
        existingSubIdStr: existingSubmissionId ? existingSubmissionId.toString() : null,
    };
    assets.forEach((asset) => assertSingleSubmissionAsset(asset, ctx));
    return uniqueIds;
};

/**
 * Best-effort compensating rollback releasing only files newly attached by this call.
 *
 * @param {{ submissionId: import("mongoose").Types.ObjectId|string, newlyAttachedIds?: string[] }} params
 * @returns {Promise<void>}
 */
const revertNewlyAttachedSubmissionFiles = async ({ submissionId, newlyAttachedIds = [] }) => {
    if (newlyAttachedIds.length === 0) return;
    await FileAsset.updateMany(
        { _id: { $in: newlyAttachedIds }, status: "attached", submission: submissionId },
        { $set: { status: "pending", submission: null, lesson: null, assignment: null } }
    ).catch(() => {});
};

/**
 * Atomically links validated private submission files to a submission, reverting partial failures.
 *
 * @param {{ submissionId: import("mongoose").Types.ObjectId|string, studentId: import("mongoose").Types.ObjectId|string, courseId: import("mongoose").Types.ObjectId|string, previousFileIds?: Array, targetIds?: string[] }} params
 * @returns {Promise<string[]>} IDs newly attached by this call.
 * @throws {AppError} 409 if any file changed state or became unavailable concurrently.
 */
const attachSubmissionFiles = async ({ submissionId, studentId, courseId, previousFileIds = [], targetIds = [] }) => {
    if (targetIds.length === 0) return [];
    const previousSet = new Set(previousFileIds.map((id) => id.toString()));
    const newlyAttachedIds = targetIds.filter((id) => !previousSet.has(id));
    let updateRes;
    try {
        updateRes = await FileAsset.updateMany(
            {
                _id: { $in: targetIds },
                visibility: "submission",
                kind: { $ne: "video" },
                uploadedBy: studentId,
                course: courseId,
                $or: [{ status: "pending" }, { status: "attached", submission: submissionId }],
            },
            {
                $set: {
                    status: "attached",
                    visibility: "submission",
                    submission: submissionId,
                    lesson: null,
                    assignment: null,
                },
            }
        );
    } catch (error) {
        await revertNewlyAttachedSubmissionFiles({ submissionId, newlyAttachedIds });
        throw error;
    }
    if (updateRes.matchedCount !== targetIds.length) {
        await revertNewlyAttachedSubmissionFiles({ submissionId, newlyAttachedIds });
        throw new AppError("Referenced submission file is no longer available", 409);
    }
    return newlyAttachedIds;
};

const isPlainRemovalOptions = (value) => {
    if (!value) return false;
    if (Array.isArray(value)) return false;
    return typeof value === "object";
};

const extractRemovalOptions = ({
    previousFileIds = [],
    targetIds = [],
    submissionId = null,
    expectedSubmissionCount,
}) => ({
    previousFileIds,
    targetIds,
    submissionId,
    expectedSubmissionCount,
});

const normalizeRemovalArgs = (firstArg = [], targetIds = [], revisionContext = null) => {
    if (isPlainRemovalOptions(firstArg)) {
        return extractRemovalOptions(firstArg);
    }
    return extractRemovalOptions({
        previousFileIds: firstArg,
        targetIds,
        submissionId: revisionContext ? revisionContext.submissionId : null,
        expectedSubmissionCount: revisionContext ? revisionContext.expectedSubmissionCount : undefined,
    });
};

const computeRemovedFileIds = (previousFileIds, targetIds) => {
    const retained = new Set(targetIds.map((id) => id.toString()));
    return previousFileIds
        .map((id) => id.toString())
        .filter((id) => !retained.has(id));
};

const hasMatchingSubmissionRevision = async (submissionId, expectedSubmissionCount) => {
    if (expectedSubmissionCount === undefined) return true;
    // Skip deletion staging if a newer student revision already superseded this call.
    const exists = await Submission.exists({
        _id: submissionId,
        submissionCount: expectedSubmissionCount,
    });
    return Boolean(exists);
};

const findScopedRemovalCandidates = ({ submissionId, removedIds, targetIds }) => {
    const normalizedTargets = targetIds.map((id) => id.toString());
    const orClauses = [{ submission: submissionId }];
    // Include previously detached deleting rows so interrupted PendingDeletion staging finishes cleanly.
    if (removedIds.length > 0) {
        orClauses.push({ _id: { $in: removedIds }, submission: null, status: "deleting" });
    }
    return FileAsset.find({
        _id: { $nin: normalizedTargets },
        $or: orClauses,
    }).select("_id storageKey status");
};

const claimSingleCandidateForDeletion = async (asset, submissionId) => {
    if (asset.status !== "attached") {
        return { asset, claimedByCall: false };
    }
    const claimed = await FileAsset.findOneAndUpdate(
        { _id: asset._id, status: "attached", submission: submissionId },
        { $set: { status: "deleting" } },
        { returnDocument: "after" }
    );
    if (!claimed) return null;
    return { asset: claimed, claimedByCall: true };
};

const claimCandidatesForDeletion = async (candidates, submissionId) => {
    const entries = [];
    for (const candidate of candidates) {
        const entry = await claimSingleCandidateForDeletion(candidate, submissionId);
        if (entry) entries.push(entry);
    }
    return entries;
};

const partitionEntriesByLiveFiles = (entries, liveFiles = []) => {
    const liveFileSet = new Set(liveFiles.map((id) => id.toString()));
    const restoreIds = [];
    const stageableAssets = [];
    for (const entry of entries) {
        if (liveFileSet.has(entry.asset._id.toString())) {
            if (entry.claimedByCall) restoreIds.push(entry.asset._id);
        } else {
            stageableAssets.push(entry.asset);
        }
    }
    return { restoreIds, stageableAssets };
};

const resolveFencedStageableAssets = async (entries, submissionId) => {
    if (entries.length === 0) return [];
    const liveSub = await Submission.findById(submissionId).select("files");
    if (!liveSub) return entries.map((entry) => entry.asset);

    // Re-check live Submission.files so files kept by a concurrent edit are restored, not deleted.
    const { restoreIds, stageableAssets } = partitionEntriesByLiveFiles(entries, liveSub.files);
    if (restoreIds.length > 0) {
        await FileAsset.updateMany(
            { _id: { $in: restoreIds }, status: "deleting", submission: submissionId },
            { $set: { status: "attached" } }
        );
    }
    return stageableAssets;
};

const stageScopedRemovedFiles = async ({ submissionId, expectedSubmissionCount, removedIds, targetIds }) => {
    if (!(await hasMatchingSubmissionRevision(submissionId, expectedSubmissionCount))) return;
    const candidates = await findScopedRemovalCandidates({ submissionId, removedIds, targetIds });
    if (candidates.length === 0) return;

    const claimedEntries = await claimCandidatesForDeletion(candidates, submissionId);
    const stageableAssets = await resolveFencedStageableAssets(claimedEntries, submissionId);
    if (stageableAssets.length === 0) return;
    await stageAssetsForDeletion(stageableAssets);
};

/**
 * Stages submission files no longer referenced after an edit, fenced by `submissionCount` when provided.
 * Accepts either an options object or positional `(previousFileIds, targetIds, revisionContext)`.
 *
 * @param {object|Array} [firstArg=[]] - Options object or previous FileAsset ID list.
 * @param {Array} [targetIdsArg=[]] - Retained FileAsset IDs (positional form).
 * @param {{ submissionId?: import("mongoose").Types.ObjectId|string, expectedSubmissionCount?: number }|null} [revisionContext=null]
 * @returns {Promise<void>}
 */
const stageRemovedSubmissionFiles = async (firstArg = [], targetIdsArg = [], revisionContext = null) => {
    const { previousFileIds, targetIds, submissionId, expectedSubmissionCount } =
        normalizeRemovalArgs(firstArg, targetIdsArg, revisionContext);
    const removedIds = computeRemovedFileIds(previousFileIds, targetIds);

    if (submissionId) {
        await stageScopedRemovedFiles({ submissionId, expectedSubmissionCount, removedIds, targetIds });
        return;
    }
    if (removedIds.length === 0) return;
    const removedAssets = await FileAsset.find({ _id: { $in: removedIds } }).select("_id storageKey");
    await stageAssetsForDeletion(removedAssets);
};

/**
 * Commits submission FileAsset links and stages removed submission files into PendingDeletion.
 *
 * @param {{ submissionId: import("mongoose").Types.ObjectId|string, studentId: import("mongoose").Types.ObjectId|string, courseId: import("mongoose").Types.ObjectId|string, previousFileIds?: Array, targetIds?: string[], expectedSubmissionCount?: number }} params
 * @returns {Promise<void>}
 * @throws {AppError} 409 if attaching any target file fails.
 */
const applySubmissionFileChanges = async ({
    submissionId,
    studentId,
    courseId,
    previousFileIds = [],
    targetIds = [],
    expectedSubmissionCount,
}) => {
    await attachSubmissionFiles({ submissionId, studentId, courseId, previousFileIds, targetIds });
    await stageRemovedSubmissionFiles(previousFileIds, targetIds, { submissionId, expectedSubmissionCount });
};

module.exports = {
    MAX_SUBMISSION_FILES,
    dedupeSubmissionFileIds,
    validateSubmissionFiles,
    attachSubmissionFiles,
    revertNewlyAttachedSubmissionFiles,
    stageRemovedSubmissionFiles,
    applySubmissionFileChanges,
};
