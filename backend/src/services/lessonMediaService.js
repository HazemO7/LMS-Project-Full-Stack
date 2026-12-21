/**
 * @file Validation, attachment linking, and cleanup orchestration for enrolled lesson/assignment media.
 */

const mongoose = require("mongoose");
const FileAsset = require("../models/FileAsset");
const AppError = require("../utils/AppError");
const { stageAssetsForDeletion, assertActorOwnsPendingAsset } = require("./mediaCleanupService");

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const DEFAULT_MAX_ATTACHMENTS = 10;

const isValidObjectId = (id) => typeof id === "string" && OBJECT_ID_REGEX.test(id);

const normalizeAttachmentId = (rawId) => {
    if (!isValidObjectId(rawId)) {
        throw new AppError("Invalid attachment file ID", 400);
    }
    return new mongoose.Types.ObjectId(rawId).toString();
};

const parseAttachmentIdList = (rawList) => {
    if (rawList === undefined) return null;
    if (!Array.isArray(rawList)) {
        throw new AppError("Attachments must be an array of file IDs", 400);
    }
    return [...new Set(rawList.map(normalizeAttachmentId))];
};

const parseVideoFileId = (rawVideoFile) => {
    if (rawVideoFile === undefined) return undefined;
    if (rawVideoFile === null || rawVideoFile === "") return null;
    if (!isValidObjectId(rawVideoFile)) {
        throw new AppError("Invalid video file ID", 400);
    }
    return new mongoose.Types.ObjectId(rawVideoFile).toString();
};

const resolveCandidateVideoId = (parsedVideo, existingLesson) => {
    if (parsedVideo !== undefined) return parsedVideo;
    if (!existingLesson?.videoFile) return null;
    return existingLesson.videoFile.toString();
};

const resolveCandidateAttachments = (parsedAttachments, existingIds) => {
    if (parsedAttachments !== null) return parsedAttachments;
    return (existingIds || []).map((id) => id.toString());
};

const resolveLessonMediaIds = ({ body, existingLesson }) => {
    const parsedVideo = parseVideoFileId(body.videoFile);
    const parsedAttachments = parseAttachmentIdList(body.attachments);
    return {
        candidateVideoId: resolveCandidateVideoId(parsedVideo, existingLesson),
        candidateAttachments: resolveCandidateAttachments(parsedAttachments, existingLesson?.attachments),
    };
};

const hasNonEmptyString = (value) => typeof value === "string" && value.trim().length > 0;

const inferExplicitVideoSourceType = (body, candidateVideoId) => {
    if (body.videoFile !== undefined && candidateVideoId) return "uploaded_video";
    if (body.videoUrl !== undefined) {
        return hasNonEmptyString(body.videoUrl) ? "external_url" : "none";
    }
    if (body.videoFile !== undefined) return "none";
    return null;
};

/**
 * Determines the effective `videoSourceType` from explicit request fields or existing lesson state.
 *
 * @param {{ body: object, existingLesson?: object|null, candidateVideoId: string|null }} params
 * @returns {string} Effective video source type.
 */
const inferVideoSourceType = ({ body, existingLesson, candidateVideoId }) => {
    if (body.videoSourceType !== undefined) return body.videoSourceType;
    const explicit = inferExplicitVideoSourceType(body, candidateVideoId);
    if (explicit) return explicit;
    if (existingLesson) return existingLesson.videoSourceType || "external_url";
    return "none";
};

const isOwnedBySameOwner = (asset, ownerField, existingOwnerId) => {
    if (!existingOwnerId || !asset[ownerField]) return false;
    return asset[ownerField].toString() === existingOwnerId;
};

const assertPendingOrSameOwnerAsset = (asset, ctx) => {
    if (asset.status === "pending") {
        assertActorOwnsPendingAsset(asset, ctx.actor, ctx.isAdmin);
        return;
    }
    if (!isOwnedBySameOwner(asset, ctx.ownerField, ctx.existingOwnerId)) {
        throw new AppError("File is already attached to another resource", 409);
    }
};

const assertEnrolledAssetEligibility = (asset, ctx) => {
    // Isolate private student submissions from course-wide enrolled materials.
    if (asset.visibility === "submission") {
        throw new AppError("Submission files cannot be attached to course materials", 403);
    }
    if (asset.course.toString() !== ctx.courseIdStr) {
        throw new AppError("Referenced media file belongs to another course", 403);
    }
    if (ctx.videoFileId === asset._id.toString() && asset.kind !== "video") {
        throw new AppError("Lesson videoFile must reference a video asset", 400);
    }
};

const assertAssetAttachable = ({ asset, ctx }) => {
    if (!asset || asset.status === "deleting") {
        throw new AppError("Referenced media file was not found", 404);
    }
    assertEnrolledAssetEligibility(asset, ctx);
    assertPendingOrSameOwnerAsset(asset, ctx);
};

const requiresAttachedCourse = ({ videoSourceType, effectiveVideoId, candidateAttachments }) => {
    if (effectiveVideoId || candidateAttachments.length > 0) return true;
    return videoSourceType === "uploaded_video";
};

const assertDetachedLessonHasNoMedia = ({ courseId, videoSourceType, effectiveVideoId, candidateAttachments }) => {
    if (courseId) return;
    if (requiresAttachedCourse({ videoSourceType, effectiveVideoId, candidateAttachments })) {
        throw new AppError("Media files cannot be attached to a detached lesson", 400);
    }
};

const assertLessonVideoRules = ({ videoSourceType, effectiveVideoId, candidateAttachments }) => {
    if (videoSourceType === "uploaded_video" && !effectiveVideoId) {
        throw new AppError("A video file is required when videoSourceType is uploaded_video", 400);
    }
    if (!effectiveVideoId) return;
    // Prevent tracking one FileAsset in two slots, which would conflict during replacement/deletion.
    if (candidateAttachments.includes(effectiveVideoId)) {
        throw new AppError("A file cannot be attached as both videoFile and an attachment", 400);
    }
};

const assertLessonMediaPreconditions = (params) => {
    assertDetachedLessonHasNoMedia(params);
    assertLessonVideoRules(params);
};

const validateTargetAssets = async ({ targetIds, ctx }) => {
    if (targetIds.length === 0) return;
    const assets = await FileAsset.find({ _id: { $in: targetIds } });
    if (assets.length !== targetIds.length) {
        throw new AppError("Referenced media file was not found", 404);
    }
    assets.forEach((asset) => assertAssetAttachable({ asset, ctx }));
};

/**
 * Validates Lesson media references, source type rules, and detached-lesson constraints before DB mutation.
 *
 * @param {{ body: object, existingLesson?: object|null, courseId: import("mongoose").Types.ObjectId|null, actor: object, isAdmin: boolean }} params
 * @returns {Promise<{ videoSourceType: string, videoFileId: string|null, attachmentIds: string[], targetIds: string[] }>}
 * @throws {AppError} 400/403/404/409 when IDs, ownership, course scope, or source rules are violated.
 */
const validateLessonMediaInput = async ({ body, existingLesson, courseId, actor, isAdmin }) => {
    const { candidateVideoId, candidateAttachments } = resolveLessonMediaIds({ body, existingLesson });
    const videoSourceType = inferVideoSourceType({ body, existingLesson, candidateVideoId });
    const effectiveVideoId = videoSourceType === "uploaded_video" ? candidateVideoId : null;

    assertLessonMediaPreconditions({ courseId, videoSourceType, effectiveVideoId, candidateAttachments });

    const targetIds = effectiveVideoId ? [effectiveVideoId, ...candidateAttachments] : [...candidateAttachments];
    if (targetIds.length > 0) {
        await validateTargetAssets({
            targetIds,
            ctx: {
                ownerField: "lesson",
                courseIdStr: courseId.toString(),
                existingOwnerId: existingLesson ? existingLesson._id.toString() : null,
                videoFileId: effectiveVideoId,
                actor,
                isAdmin,
            },
        });
    }

    return {
        videoSourceType,
        videoFileId: effectiveVideoId,
        attachmentIds: candidateAttachments,
        targetIds,
    };
};

/**
 * Reusable enrolled attachment validator for lessons or assignment prompts (rejecting visibility: "submission").
 *
 * @param {object} params - Attachment IDs, owner context, course scope, actor, and max file limit.
 * @returns {Promise<string[]>} Deduplicated validated FileAsset ID strings.
 * @throws {AppError} 400/403/404/409 when count limit, visibility, scope, or ownership checks fail.
 */
const validateEnrolledAttachments = async ({
    rawAttachments,
    existingAttachmentIds = [],
    existingOwnerId = null,
    ownerField = "assignment",
    courseId,
    actor,
    isAdmin,
    maxCount = DEFAULT_MAX_ATTACHMENTS,
}) => {
    const parsed = parseAttachmentIdList(rawAttachments);
    const attachmentIds = resolveCandidateAttachments(parsed, existingAttachmentIds);
    if (attachmentIds.length > maxCount) {
        throw new AppError(`Cannot attach more than ${maxCount} files`, 400);
    }
    await validateTargetAssets({
        targetIds: attachmentIds,
        ctx: {
            ownerField,
            courseIdStr: courseId.toString(),
            existingOwnerId: existingOwnerId ? existingOwnerId.toString() : null,
            videoFileId: null,
            actor,
            isAdmin,
        },
    });
    return attachmentIds;
};

const buildOwnerAttachSet = (ownerField, ownerId) => ({
    status: "attached",
    visibility: "enrolled",
    lesson: ownerField === "lesson" ? ownerId : null,
    assignment: ownerField === "assignment" ? ownerId : null,
    submission: null,
});

/**
 * Best-effort compensating revert returning only assets newly attached by the caller back to pending.
 *
 * @param {{ ownerField: string, ownerId: string|import("mongoose").Types.ObjectId, newlyAttachedIds?: string[] }} params
 * @returns {Promise<void>}
 */
const revertNewlyAttachedEnrolledAssets = async ({ ownerField, ownerId, newlyAttachedIds = [] }) => {
    if (newlyAttachedIds.length === 0) return;
    // Swallow rollback errors so the caller's original failure is preserved.
    await FileAsset.updateMany(
        { _id: { $in: newlyAttachedIds }, status: "attached", [ownerField]: ownerId },
        { $set: { status: "pending", lesson: null, assignment: null, submission: null } }
    ).catch(() => {});
};

/**
 * Conditionally transitions pending or already-owned enrolled assets to attached status.
 *
 * @param {{ targetIds: string[], ownerField: string, ownerId: string|import("mongoose").Types.ObjectId, previousAttachmentIds?: Array }} params
 * @returns {Promise<string[]>} IDs newly attached by this call (for compensating rollback).
 * @throws {AppError} 409 if any target asset became unavailable or changed state concurrently.
 */
const markEnrolledAssetsAttached = async ({ targetIds, ownerField, ownerId, previousAttachmentIds = [] }) => {
    if (targetIds.length === 0) return [];
    const previousSet = new Set(previousAttachmentIds.map((id) => id.toString()));
    const newlyAttachedIds = targetIds.filter((id) => !previousSet.has(id));
    let updateRes;
    try {
        // Re-check visibility and ownership atomically to block concurrent deletion or cross-domain reuse.
        updateRes = await FileAsset.updateMany(
            {
                _id: { $in: targetIds },
                visibility: { $ne: "submission" },
                $or: [{ status: "pending" }, { status: "attached", [ownerField]: ownerId }],
            },
            { $set: buildOwnerAttachSet(ownerField, ownerId) }
        );
    } catch (error) {
        await revertNewlyAttachedEnrolledAssets({ ownerField, ownerId, newlyAttachedIds });
        throw error;
    }
    if (updateRes.matchedCount !== targetIds.length) {
        await revertNewlyAttachedEnrolledAssets({ ownerField, ownerId, newlyAttachedIds });
        throw new AppError("Referenced media file is no longer available", 409);
    }
    return newlyAttachedIds;
};

const VALID_OWNER_FIELDS = new Set(["lesson", "assignment", "submission"]);

const hasValidOwnerScope = (ownerScope) => {
    if (!ownerScope || !ownerScope.ownerId) return false;
    return VALID_OWNER_FIELDS.has(ownerScope.ownerField);
};

const buildRemovedEnrolledAssetFilter = (removedIds, retainedIds, ownerScope) => {
    const clauses = [];
    if (removedIds.length > 0) {
        clauses.push({ _id: { $in: removedIds } });
    }
    if (hasValidOwnerScope(ownerScope)) {
        // Also sweep any stale FileAsset still pointing at this owner outside retainedIds.
        clauses.push({
            [ownerScope.ownerField]: ownerScope.ownerId,
            _id: { $nin: retainedIds },
        });
    }
    if (clauses.length === 0) return null;
    return clauses.length === 1 ? clauses[0] : { $or: clauses };
};

/**
 * Stages enrolled FileAssets removed from an owner (or still orphaned on that owner) for deletion.
 *
 * @param {Array} [previousIds=[]] - Previously referenced FileAsset IDs.
 * @param {Array} [targetIds=[]] - Retained FileAsset IDs.
 * @param {{ ownerField: string, ownerId: string|import("mongoose").Types.ObjectId }|null} [ownerScope=null] - Optional owner filter.
 * @returns {Promise<void>}
 */
const stageRemovedEnrolledAssets = async (previousIds = [], targetIds = [], ownerScope = null) => {
    const retainedIds = (targetIds || []).map((id) => id.toString());
    const retainedSet = new Set(retainedIds);
    const removedIds = (previousIds || [])
        .map((id) => id.toString())
        .filter((id) => !retainedSet.has(id));

    const filter = buildRemovedEnrolledAssetFilter(removedIds, retainedIds, ownerScope);
    if (!filter) return;

    const removedAssets = await FileAsset.find(filter).select("_id storageKey");
    await stageAssetsForDeletion(removedAssets);
};

/**
 * Attaches enrolled assets for an owner (reverting newly attached IDs on partial match failure).
 *
 * @param {{ ownerField: string, ownerId: string|import("mongoose").Types.ObjectId, previousAttachmentIds?: Array, targetIds?: string[] }} params
 * @returns {Promise<string[]>} Newly attached FileAsset IDs.
 * @throws {AppError} 409 when any target asset cannot be attached.
 */
const attachEnrolledAssets = ({ ownerField, ownerId, previousAttachmentIds = [], targetIds = [] }) =>
    markEnrolledAssetsAttached({ targetIds, ownerField, ownerId, previousAttachmentIds });

/**
 * Atomically attaches enrolled assets for an owner (lesson or assignment) and stages removed assets.
 *
 * @param {{ ownerField: string, ownerId: string|import("mongoose").Types.ObjectId, previousAttachmentIds?: Array, targetIds?: string[] }} params
 * @returns {Promise<void>}
 * @throws {AppError} 409 when attachment linking fails.
 */
const applyEnrolledAttachments = async ({ ownerField, ownerId, previousAttachmentIds = [], targetIds = [] }) => {
    await attachEnrolledAssets({ ownerField, ownerId, previousAttachmentIds, targetIds });
    await stageRemovedEnrolledAssets(previousAttachmentIds, targetIds, { ownerField, ownerId });
};

/**
 * Transitions attached Lesson FileAssets and stages removed/replaced Lesson assets for post-commit unlink.
 *
 * @param {{ lessonId: string|import("mongoose").Types.ObjectId, previousVideoFileId?: string|import("mongoose").Types.ObjectId|null, previousAttachmentIds?: Array, validated: { targetIds: string[] } }} params
 * @returns {Promise<void>}
 * @throws {AppError} 409 when attachment linking fails.
 */
const applyLessonMediaChanges = async ({ lessonId, previousVideoFileId, previousAttachmentIds, validated }) => {
    const previousIds = [
        ...(previousVideoFileId ? [previousVideoFileId.toString()] : []),
        ...(previousAttachmentIds || []).map((id) => id.toString()),
    ];
    await attachEnrolledAssets({
        ownerField: "lesson",
        ownerId: lessonId,
        previousAttachmentIds: previousIds,
        targetIds: validated.targetIds,
    });
    await stageRemovedEnrolledAssets(previousIds, validated.targetIds, {
        ownerField: "lesson",
        ownerId: lessonId,
    });
};

module.exports = {
    validateLessonMediaInput,
    applyLessonMediaChanges,
    validateEnrolledAttachments,
    attachEnrolledAssets,
    revertNewlyAttachedEnrolledAssets,
    stageRemovedEnrolledAssets,
    applyEnrolledAttachments,
};
