const mongoose = require("mongoose");
const FileAsset = require("../models/FileAsset");
const PendingDeletion = require("../models/PendingDeletion");
const AppError = require("../utils/AppError");
const logger = require("../utils/logger");
const storageService = require("./storageService");
const { afterTransactionCommit } = require("./governanceLockService");

const PUBLIC_FILE_ASSET_FIELDS = FileAsset.PUBLIC_FILE_ASSET_FIELDS;
const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const MAX_DELETION_ATTEMPTS = 10;
const BASE_RETRY_DELAY_MS = 60_000;
const MAX_RETRY_DELAY_MS = 24 * 3600_000;

const isValidObjectId = (id) => typeof id === "string" && OBJECT_ID_REGEX.test(id);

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

const dedupeAssets = (fileAssets) => {
    const byId = new Map();
    for (const asset of fileAssets || []) {
        if (!asset || !asset._id || !asset.storageKey) continue;
        byId.set(String(asset._id), asset);
    }
    return Array.from(byId.values());
};

/**
 * Marks FileAssets as deleting, inserts PendingDeletion rows inside the current transaction,
 * and schedules post-commit disk unlink + tombstone removal.
 */
const stageAssetsForDeletion = async (fileAssets) => {
    const uniqueAssets = dedupeAssets(fileAssets);
    if (uniqueAssets.length === 0) return [];

    const ids = uniqueAssets.map((asset) => asset._id);
    await FileAsset.updateMany(
        { _id: { $in: ids } },
        { $set: { status: "deleting", lesson: null } }
    );

    const nextRetryAt = new Date(Date.now() + BASE_RETRY_DELAY_MS);
    const docs = uniqueAssets.map((asset) => ({
        fileAssetId: asset._id,
        storageKey: asset.storageKey,
        status: "pending",
        attempts: 0,
        nextRetryAt,
    }));
    const records = await PendingDeletion.insertMany(docs);

    afterTransactionCommit(async () => {
        await Promise.all(records.map(unlinkAndClearPending));
    });

    return records;
};

const stageCourseAssetsForDeletion = async (courseId) => {
    const assets = await FileAsset.find({
        course: courseId,
        status: { $ne: "deleting" },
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
        status: { $ne: "deleting" },
    }).select("_id storageKey");

    return stageAssetsForDeletion(assets);
};

const assertActorOwnsPendingAsset = (asset, actor, isAdmin) => {
    if (isAdmin) return;
    if (asset.uploadedBy.toString() !== actor._id.toString()) {
        throw new AppError("Not authorized to attach this file", 403);
    }
};

const loadAndCheckThumbnailAsset = async (rawThumbnail, course) => {
    if (!isValidObjectId(rawThumbnail)) {
        throw new AppError("Invalid thumbnail file ID", 400);
    }
    const asset = await FileAsset.findById(rawThumbnail);
    if (!asset || asset.status === "deleting") {
        throw new AppError("Thumbnail file not found", 404);
    }
    if (asset.course.toString() !== course._id.toString()) {
        throw new AppError("Thumbnail file belongs to another course", 403);
    }
    if (asset.kind !== "image") {
        throw new AppError("Course thumbnail must be an image file", 400);
    }
    return asset;
};

/**
 * Validates a Course.thumbnail change before mutating the Course document.
 */
const validateCourseThumbnailInput = async ({ course, rawThumbnail, actor, isAdmin }) => {
    if (rawThumbnail === undefined) return { changed: false };
    if (rawThumbnail === null || rawThumbnail === "") {
        return { changed: true, targetAsset: null };
    }
    const asset = await loadAndCheckThumbnailAsset(rawThumbnail, course);
    const isCurrentCover = Boolean(course.thumbnail && course.thumbnail.toString() === asset._id.toString());
    if (isCurrentCover) {
        return { changed: true, targetAsset: asset };
    }
    if (asset.status !== "pending") {
        throw new AppError("File is already attached to another resource", 409);
    }
    assertActorOwnsPendingAsset(asset, actor, isAdmin);
    return { changed: true, targetAsset: asset };
};

/**
 * Commits thumbnail FileAsset status/visibility transitions and stages any replaced cover.
 */
const applyCourseThumbnailChange = async ({ previousThumbnailId, validation }) => {
    if (!validation?.changed) return;
    const targetId = validation.targetAsset ? validation.targetAsset._id.toString() : null;

    if (validation.targetAsset) {
        await FileAsset.updateOne(
            { _id: validation.targetAsset._id },
            { $set: { status: "attached", visibility: "public", lesson: null } }
        );
    }

    if (previousThumbnailId && previousThumbnailId.toString() !== targetId) {
        const previousAsset = await FileAsset.findById(previousThumbnailId).select("_id status storageKey");
        if (previousAsset && previousAsset.status !== "deleting") {
            await stageAssetsForDeletion([previousAsset]);
        }
    }
};

const parseAttachmentIdList = (rawList) => {
    if (rawList === undefined) return null;
    if (!Array.isArray(rawList)) {
        throw new AppError("Attachments must be an array of file IDs", 400);
    }
    const seen = new Set();
    const deduped = [];
    for (const rawId of rawList) {
        if (!isValidObjectId(rawId)) {
            throw new AppError("Invalid attachment file ID", 400);
        }
        const canonical = new mongoose.Types.ObjectId(rawId).toString();
        if (!seen.has(canonical)) {
            seen.add(canonical);
            deduped.push(canonical);
        }
    }
    return deduped;
};

const parseVideoFileId = (rawVideoFile) => {
    if (rawVideoFile === undefined) return undefined;
    if (rawVideoFile === null || rawVideoFile === "") return null;
    if (!isValidObjectId(rawVideoFile)) {
        throw new AppError("Invalid video file ID", 400);
    }
    return new mongoose.Types.ObjectId(rawVideoFile).toString();
};

const resolveLessonMediaIds = ({ body, existingLesson }) => {
    const parsedVideo = parseVideoFileId(body.videoFile);
    const parsedAttachments = parseAttachmentIdList(body.attachments);

    const candidateVideoId = parsedVideo !== undefined
        ? parsedVideo
        : (existingLesson?.videoFile ? existingLesson.videoFile.toString() : null);

    const candidateAttachments = parsedAttachments !== null
        ? parsedAttachments
        : (existingLesson?.attachments || []).map((id) => id.toString());

    return { candidateVideoId, candidateAttachments };
};

const inferVideoSourceType = ({ body, existingLesson, candidateVideoId }) => {
    if (body.videoSourceType !== undefined) return body.videoSourceType;
    if (existingLesson && body.videoFile === undefined && body.videoUrl === undefined) {
        return existingLesson.videoSourceType || "external_url";
    }
    if (candidateVideoId) return "uploaded_video";
    const effectiveUrl = body.videoUrl !== undefined ? body.videoUrl : existingLesson?.videoUrl;
    if (typeof effectiveUrl === "string" && effectiveUrl.trim().length > 0) return "external_url";
    return "none";
};

const assertPendingOrSameLessonAsset = (asset, ctx) => {
    if (asset.status === "pending") {
        assertActorOwnsPendingAsset(asset, ctx.actor, ctx.isAdmin);
        return;
    }
    const ownedBySameLesson = Boolean(
        ctx.existingLessonId && asset.lesson && asset.lesson.toString() === ctx.existingLessonId
    );
    if (!ownedBySameLesson) {
        throw new AppError("File is already attached to another resource", 409);
    }
};

const assertAssetAttachableToLesson = ({ asset, ctx }) => {
    if (!asset || asset.status === "deleting") {
        throw new AppError("Referenced media file was not found", 404);
    }
    if (asset.course.toString() !== ctx.courseIdStr) {
        throw new AppError("Referenced media file belongs to another course", 403);
    }
    if (ctx.videoFileId === asset._id.toString() && asset.kind !== "video") {
        throw new AppError("Lesson videoFile must reference a video asset", 400);
    }
    assertPendingOrSameLessonAsset(asset, ctx);
};

const assertLessonMediaPreconditions = ({ courseId, videoSourceType, effectiveVideoId, candidateAttachments }) => {
    const hasMediaRefs = Boolean(effectiveVideoId) || candidateAttachments.length > 0;
    if (!courseId && (hasMediaRefs || videoSourceType === "uploaded_video")) {
        throw new AppError("Media files cannot be attached to a detached lesson", 400);
    }
    if (videoSourceType === "uploaded_video" && !effectiveVideoId) {
        throw new AppError("A video file is required when videoSourceType is uploaded_video", 400);
    }
    if (effectiveVideoId && candidateAttachments.includes(effectiveVideoId)) {
        throw new AppError("A file cannot be attached as both videoFile and an attachment", 400);
    }
};

const validateLessonTargetAssets = async ({ targetIds, ctx }) => {
    if (targetIds.length === 0) return;
    const assets = await FileAsset.find({ _id: { $in: targetIds } });
    if (assets.length !== targetIds.length) {
        throw new AppError("Referenced media file was not found", 404);
    }
    assets.forEach((asset) => assertAssetAttachableToLesson({ asset, ctx }));
};

/**
 * Validates Lesson media references, source type rules, and detached-lesson constraints before DB mutation.
 */
const validateLessonMediaInput = async ({ body, existingLesson, courseId, actor, isAdmin }) => {
    const { candidateVideoId, candidateAttachments } = resolveLessonMediaIds({ body, existingLesson });
    const videoSourceType = inferVideoSourceType({ body, existingLesson, candidateVideoId });
    const effectiveVideoId = videoSourceType === "uploaded_video" ? candidateVideoId : null;

    assertLessonMediaPreconditions({ courseId, videoSourceType, effectiveVideoId, candidateAttachments });

    const targetIds = effectiveVideoId ? [effectiveVideoId, ...candidateAttachments] : [...candidateAttachments];
    if (targetIds.length > 0) {
        const ctx = {
            courseIdStr: courseId.toString(),
            existingLessonId: existingLesson ? existingLesson._id.toString() : null,
            videoFileId: effectiveVideoId,
            actor,
            isAdmin,
        };
        await validateLessonTargetAssets({ targetIds, ctx });
    }

    return {
        videoSourceType,
        videoFileId: effectiveVideoId,
        attachmentIds: candidateAttachments,
        targetIds,
    };
};

/**
 * Transitions attached Lesson FileAssets and stages removed/replaced Lesson assets for post-commit unlink.
 */
const applyLessonMediaChanges = async ({ lessonId, previousVideoFileId, previousAttachmentIds, validated }) => {
    if (validated.targetIds.length > 0) {
        await FileAsset.updateMany(
            { _id: { $in: validated.targetIds } },
            { $set: { status: "attached", visibility: "enrolled", lesson: lessonId } }
        );
    }

    const retainedSet = new Set(validated.targetIds);
    const previousIds = [
        ...(previousVideoFileId ? [previousVideoFileId.toString()] : []),
        ...(previousAttachmentIds || []).map((id) => id.toString()),
    ];
    const removedIds = previousIds.filter((id) => !retainedSet.has(id));
    if (removedIds.length === 0) return;

    const removedAssets = await FileAsset.find({
        _id: { $in: removedIds },
        status: { $ne: "deleting" },
    }).select("_id storageKey");
    await stageAssetsForDeletion(removedAssets);
};

module.exports = {
    PUBLIC_FILE_ASSET_FIELDS,
    unlinkAndClearPending,
    stageAssetsForDeletion,
    stageCourseAssetsForDeletion,
    stageLessonAssetsForDeletion,
    validateCourseThumbnailInput,
    applyCourseThumbnailChange,
    validateLessonMediaInput,
    applyLessonMediaChanges,
};
