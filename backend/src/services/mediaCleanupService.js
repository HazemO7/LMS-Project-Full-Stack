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

const computeNextRetryDate = (attempts) =>
    new Date(Date.now() + Math.min(BASE_RETRY_DELAY_MS * (2 ** attempts), MAX_RETRY_DELAY_MS));

const recordUnlinkFailure = async (pendingRecord, err) => {
    const nextAttempts = (pendingRecord.attempts || 0) + 1;
    const nextStatus = nextAttempts >= MAX_DELETION_ATTEMPTS ? "failed" : "pending";
    const lastError = String(err?.message || "Unlink failed").slice(0, 500);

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
 */
const unlinkAndClearPending = async (pendingRecord) => {
    try {
        const safePath = storageService.resolveSafeFilePath(pendingRecord.storageKey);
        await storageService.safeUnlink(safePath);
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
 */
const stageAssetsForDeletion = async (fileAssets) => {
    const uniqueAssets = dedupeAssets(fileAssets);
    if (uniqueAssets.length === 0) return [];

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

    const records = await PendingDeletion.insertMany(buildPendingDeletionDocs(unstagedAssets));
    await FileAsset.updateMany(
        { _id: { $in: unstagedIds } },
        { $set: { lesson: null, assignment: null, submission: null } }
    );

    afterTransactionCommit(async () => {
        await Promise.all(records.map(unlinkAndClearPending));
    });

    return records;
};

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
