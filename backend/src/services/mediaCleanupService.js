/**
 * @file Durable media deletion staging, post-commit disk unlink, and retry backoff bookkeeping.
 */

const FileAsset = require("../models/FileAsset");
const PendingDeletion = require("../models/PendingDeletion");
const AppError = require("../utils/AppError");
const logger = require("../utils/logger");
const storageService = require("./storageService");
const { afterTransactionCommit } = require("./governanceLockService");

const PUBLIC_FILE_ASSET_FIELDS = FileAsset.PUBLIC_FILE_ASSET_FIELDS;
const MAX_DELETION_ATTEMPTS = 10;
const BASE_RETRY_DELAY_MS = 60_000;
const MAX_RETRY_DELAY_MS = 24 * 3600_000;

// Exponential backoff starting at 60s, capped at 24h to avoid hot-looping failing unlinks.
const computeNextRetryDate = (attempts) =>
    new Date(Date.now() + Math.min(BASE_RETRY_DELAY_MS * (2 ** attempts), MAX_RETRY_DELAY_MS));

/**
 * Persists retry metadata and marks a PendingDeletion as `failed` after MAX_DELETION_ATTEMPTS.
 *
 * @param {object} pendingRecord - PendingDeletion document being retried.
 * @param {Error} err - Unlink or tombstone error encountered.
 * @returns {Promise<void>}
 */
const recordUnlinkFailure = async (pendingRecord, err) => {
    const nextAttempts = (pendingRecord.attempts || 0) + 1;
    const nextStatus = nextAttempts >= MAX_DELETION_ATTEMPTS ? "failed" : "pending";
    const lastError = String(err?.message || "Unlink failed").slice(0, 500);

    // Explicitly bypass active transaction sessions so failure state always persists.
    await PendingDeletion.updateOne(
        { _id: pendingRecord._id },
        {
            $set: {
                attempts: nextAttempts,
                status: nextStatus,
                nextRetryAt: computeNextRetryDate(nextAttempts),
                lastError,
            },
        },
        { session: null }
    ).catch(() => {});

    logger.error("Failed to unlink staged media file", {
        pendingDeletionId: pendingRecord._id,
        storageKey: pendingRecord.storageKey,
        attempts: nextAttempts,
        status: nextStatus,
        error: lastError,
    });
};

/**
 * Unlinks a file outside any MongoDB transaction and removes its PendingDeletion and FileAsset tombstones.
 *
 * @param {object} pendingRecord - Queued PendingDeletion record containing `storageKey`.
 * @returns {Promise<boolean>} True if unlink and DB cleanup succeeded; false if queued for retry.
 */
const unlinkAndClearPending = async (pendingRecord) => {
    try {
        const safePath = storageService.resolveSafeFilePath(pendingRecord.storageKey);
        await storageService.safeUnlink(safePath);
        // Remove DB tombstones only after disk unlink succeeds so failures remain retryable.
        if (pendingRecord.fileAssetId) {
            await FileAsset.deleteOne({ _id: pendingRecord.fileAssetId }, { session: null });
        }
        await PendingDeletion.deleteOne({ _id: pendingRecord._id }, { session: null });
        return true;
    } catch (err) {
        await recordUnlinkFailure(pendingRecord, err);
        return false;
    }
};

const isStageableAsset = (asset) => {
    if (!asset || !asset._id) return false;
    return Boolean(asset.storageKey);
};

const dedupeAssets = (fileAssets) => {
    const byId = new Map();
    for (const asset of fileAssets || []) {
        if (!isStageableAsset(asset)) continue;
        byId.set(String(asset._id), asset);
    }
    return Array.from(byId.values());
};

const buildPendingDeletionDocs = (unstagedAssets) => {
    const nextRetryAt = new Date(Date.now() + BASE_RETRY_DELAY_MS);
    return unstagedAssets.map((asset) => ({
        fileAssetId: asset._id,
        storageKey: asset.storageKey,
        status: "pending",
        attempts: 0,
        nextRetryAt,
    }));
};

/**
 * Marks FileAssets as deleting, durably inserts PendingDeletion rows before clearing owner refs,
 * and schedules post-commit disk unlink + tombstone removal.
 *
 * @param {Array<object>} fileAssets - FileAsset documents containing `_id` and `storageKey`.
 * @returns {Promise<Array<object>>} Newly inserted PendingDeletion documents.
 */
const stageAssetsForDeletion = async (fileAssets) => {
    const uniqueAssets = dedupeAssets(fileAssets);
    if (uniqueAssets.length === 0) return [];

    // Skip already-queued assets so repeated cleanup calls stay idempotent.
    const ids = uniqueAssets.map((asset) => asset._id);
    const existingQueuedIds = await PendingDeletion.distinct("fileAssetId", { fileAssetId: { $in: ids } });
    const queuedSet = new Set(existingQueuedIds.map((id) => String(id)));
    const unstagedAssets = uniqueAssets.filter((asset) => !queuedSet.has(String(asset._id)));
    if (unstagedAssets.length === 0) return [];

    const unstagedIds = unstagedAssets.map((asset) => asset._id);
    await FileAsset.updateMany(
        { _id: { $in: unstagedIds } },
        { $set: { status: "deleting" } }
    );

    // Insert durable queue entries before clearing owner refs so crashes leave recoverable state.
    const records = await PendingDeletion.insertMany(buildPendingDeletionDocs(unstagedAssets));
    await FileAsset.updateMany(
        { _id: { $in: unstagedIds } },
        { $set: { lesson: null, assignment: null, submission: null } }
    );

    // Defer disk unlink until commit so a rolled-back transaction never deletes live files.
    afterTransactionCommit(async () => {
        await Promise.all(records.map(unlinkAndClearPending));
    });

    return records;
};

/**
 * Stages every FileAsset belonging to a course for durable deletion.
 *
 * @param {string|import("mongoose").Types.ObjectId} courseId - Target course identifier.
 * @returns {Promise<Array<object>>} Newly created PendingDeletion records.
 */
const stageCourseAssetsForDeletion = async (courseId) => {
    const assets = await FileAsset.find({
        course: courseId,
    }).select("_id storageKey");
    return stageAssetsForDeletion(assets);
};

const collectReferencedLessonAssetIds = (lessons) => {
    const ids = [];
    for (const lesson of lessons) {
        if (lesson.videoFile) ids.push(lesson.videoFile);
        if (Array.isArray(lesson.attachments)) ids.push(...lesson.attachments);
    }
    return ids;
};

/**
 * Stages all FileAssets owned by or referenced from the specified lessons for deletion.
 *
 * @param {Array<import("mongoose").Types.ObjectId>} lessonIds - Lesson IDs being deleted.
 * @param {Array<object>|null} [lessons=null] - Optional preloaded lesson docs with media refs.
 * @returns {Promise<Array<object>>} Newly created PendingDeletion records.
 */
const stageLessonAssetsForDeletion = async (lessonIds, lessons = null) => {
    if (!lessonIds || lessonIds.length === 0) return [];
    const lessonDocs = lessons || await FileAsset.db.model("Lesson")
        .find({ _id: { $in: lessonIds } })
        .select("_id videoFile attachments");
    const referencedIds = collectReferencedLessonAssetIds(lessonDocs);

    const assets = await FileAsset.find({
        $or: [{ lesson: { $in: lessonIds } }, { _id: { $in: referencedIds } }],
    }).select("_id storageKey");

    return stageAssetsForDeletion(assets);
};

/**
 * Verifies a non-admin actor uploaded the pending asset before allowing attachment.
 *
 * @param {object} asset - Pending FileAsset document.
 * @param {object} actor - Authenticated user document.
 * @param {boolean} isAdmin - Whether the actor has admin privileges.
 * @throws {AppError} 403 when a non-admin tries to attach another user's pending upload.
 */
const assertActorOwnsPendingAsset = (asset, actor, isAdmin) => {
    if (isAdmin) return;
    if (asset.uploadedBy.toString() !== actor._id.toString()) {
        throw new AppError("Not authorized to attach this file", 403);
    }
};

module.exports = {
    PUBLIC_FILE_ASSET_FIELDS,
    assertActorOwnsPendingAsset,
    unlinkAndClearPending,
    stageAssetsForDeletion,
    stageCourseAssetsForDeletion,
    stageLessonAssetsForDeletion,
};
