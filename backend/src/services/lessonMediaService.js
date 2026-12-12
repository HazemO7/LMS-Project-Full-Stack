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

const revertNewlyAttachedEnrolledAssets = async ({ ownerField, ownerId, newlyAttachedIds = [] }) => {
    if (newlyAttachedIds.length === 0) return;
    await FileAsset.updateMany(
        { _id: { $in: newlyAttachedIds }, status: "attached", [ownerField]: ownerId },
        { $set: { status: "pending", lesson: null, assignment: null, submission: null } }
    ).catch(() => {});
};

const markEnrolledAssetsAttached = async ({ targetIds, ownerField, ownerId, previousAttachmentIds = [] }) => {
    if (targetIds.length === 0) return [];
    const previousSet = new Set(previousAttachmentIds.map((id) => id.toString()));
    const newlyAttachedIds = targetIds.filter((id) => !previousSet.has(id));
    let updateRes;
    try {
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
        clauses.push({
            [ownerScope.ownerField]: ownerScope.ownerId,
            _id: { $nin: retainedIds },
        });
    }
    if (clauses.length === 0) return null;
    return clauses.length === 1 ? clauses[0] : { $or: clauses };
};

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
 */
const attachEnrolledAssets = ({ ownerField, ownerId, previousAttachmentIds = [], targetIds = [] }) =>
    markEnrolledAssetsAttached({ targetIds, ownerField, ownerId, previousAttachmentIds });

/**
 * Atomically attaches enrolled assets for an owner (lesson or assignment) and stages removed assets.
 */
const applyEnrolledAttachments = async ({ ownerField, ownerId, previousAttachmentIds = [], targetIds = [] }) => {
    await attachEnrolledAssets({ ownerField, ownerId, previousAttachmentIds, targetIds });
    await stageRemovedEnrolledAssets(previousAttachmentIds, targetIds, { ownerField, ownerId });
};

/**
 * Transitions attached Lesson FileAssets and stages removed/replaced Lesson assets for post-commit unlink.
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
