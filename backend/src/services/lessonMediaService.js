const mongoose = require("mongoose");
const FileAsset = require("../models/FileAsset");
const AppError = require("../utils/AppError");
const { stageAssetsForDeletion, assertActorOwnsPendingAsset } = require("./mediaCleanupService");

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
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

const resolveCandidateAttachments = (parsedAttachments, existingLesson) => {
    if (parsedAttachments !== null) return parsedAttachments;
    return (existingLesson?.attachments || []).map((id) => id.toString());
};

const resolveLessonMediaIds = ({ body, existingLesson }) => {
    const parsedVideo = parseVideoFileId(body.videoFile);
    const parsedAttachments = parseAttachmentIdList(body.attachments);
    return {
        candidateVideoId: resolveCandidateVideoId(parsedVideo, existingLesson),
        candidateAttachments: resolveCandidateAttachments(parsedAttachments, existingLesson),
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

const isOwnedBySameLesson = (asset, existingLessonId) => {
    if (!existingLessonId || !asset.lesson) return false;
    return asset.lesson.toString() === existingLessonId;
};

const assertPendingOrSameLessonAsset = (asset, ctx) => {
    if (asset.status === "pending") {
        assertActorOwnsPendingAsset(asset, ctx.actor, ctx.isAdmin);
        return;
    }
    if (!isOwnedBySameLesson(asset, ctx.existingLessonId)) {
        throw new AppError("File is already attached to another resource", 409);
    }
};

const assertAssetKindAndCourse = (asset, ctx) => {
    if (asset.course.toString() !== ctx.courseIdStr) {
        throw new AppError("Referenced media file belongs to another course", 403);
    }
    if (ctx.videoFileId !== asset._id.toString()) return;
    if (asset.kind !== "video") {
        throw new AppError("Lesson videoFile must reference a video asset", 400);
    }
};

const assertAssetAttachableToLesson = ({ asset, ctx }) => {
    if (!asset || asset.status === "deleting") {
        throw new AppError("Referenced media file was not found", 404);
    }
    assertAssetKindAndCourse(asset, ctx);
    assertPendingOrSameLessonAsset(asset, ctx);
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

const markLessonAssetsAttached = async (targetIds, lessonId) => {
    if (targetIds.length === 0) return;
    const updateRes = await FileAsset.updateMany(
        {
            _id: { $in: targetIds },
            $or: [{ status: "pending" }, { status: "attached", lesson: lessonId }],
        },
        { $set: { status: "attached", visibility: "enrolled", lesson: lessonId } }
    );
    if (updateRes.matchedCount !== targetIds.length) {
        throw new AppError("Referenced media file is no longer available", 409);
    }
};

/**
 * Transitions attached Lesson FileAssets and stages removed/replaced Lesson assets for post-commit unlink.
 */
const applyLessonMediaChanges = async ({ lessonId, previousVideoFileId, previousAttachmentIds, validated }) => {
    await markLessonAssetsAttached(validated.targetIds, lessonId);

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
    validateLessonMediaInput,
    applyLessonMediaChanges,
};
