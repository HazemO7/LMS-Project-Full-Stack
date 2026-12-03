const mongoose = require("mongoose");
const FileAsset = require("../models/FileAsset");
const AppError = require("../utils/AppError");
const { stageAssetsForDeletion } = require("./mediaCleanupService");

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const isValidObjectId = (id) => typeof id === "string" && OBJECT_ID_REGEX.test(id);

const assertActorOwnsPendingAsset = (asset, actor, isAdmin) => {
    if (isAdmin) return;
    if (asset.uploadedBy.toString() !== actor._id.toString()) {
        throw new AppError("Not authorized to attach this file", 403);
    }
};

const assertThumbnailAssetEligible = (asset, course) => {
    if (asset.course.toString() !== course._id.toString()) {
        throw new AppError("Thumbnail file belongs to another course", 403);
    }
    if (asset.kind !== "image") {
        throw new AppError("Course thumbnail must be an image file", 400);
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
    assertThumbnailAssetEligible(asset, course);
    return asset;
};

const isSameCourseThumbnail = (course, asset) => {
    if (!course.thumbnail) return false;
    return course.thumbnail.toString() === asset._id.toString();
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
    if (isSameCourseThumbnail(course, asset)) {
        return { changed: true, targetAsset: asset };
    }
    if (asset.status !== "pending") {
        throw new AppError("File is already attached to another resource", 409);
    }
    assertActorOwnsPendingAsset(asset, actor, isAdmin);
    return { changed: true, targetAsset: asset };
};

const stagePreviousThumbnailIfReplaced = async (previousThumbnailId, targetId) => {
    if (!previousThumbnailId) return;
    if (previousThumbnailId.toString() === targetId) return;
    const previousAsset = await FileAsset.findById(previousThumbnailId).select("_id status storageKey");
    if (!previousAsset || previousAsset.status === "deleting") return;
    await stageAssetsForDeletion([previousAsset]);
};

/**
 * Commits thumbnail FileAsset status/visibility transitions and stages any replaced cover.
 */
const applyCourseThumbnailChange = async ({ previousThumbnailId, validation }) => {
    if (!validation?.changed) return;
    const targetAsset = validation.targetAsset;
    const targetId = targetAsset ? targetAsset._id.toString() : null;

    if (targetAsset) {
        await FileAsset.updateOne(
            { _id: targetAsset._id },
            { $set: { status: "attached", visibility: "public", lesson: null } }
        );
    }
    await stagePreviousThumbnailIfReplaced(previousThumbnailId, targetId);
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

const resolvePreservedVideoSourceType = (body, existingLesson) => {
    if (!existingLesson) return null;
    if (body.videoFile !== undefined || body.videoUrl !== undefined) return null;
    return existingLesson.videoSourceType || "external_url";
};

const hasEffectiveVideoUrl = (body, existingLesson) => {
    const effectiveUrl = body.videoUrl !== undefined ? body.videoUrl : existingLesson?.videoUrl;
    if (typeof effectiveUrl !== "string") return false;
    return effectiveUrl.trim().length > 0;
};

const inferVideoSourceType = ({ body, existingLesson, candidateVideoId }) => {
    if (body.videoSourceType !== undefined) return body.videoSourceType;
    const preserved = resolvePreservedVideoSourceType(body, existingLesson);
    if (preserved) return preserved;
    if (candidateVideoId) return "uploaded_video";
    return hasEffectiveVideoUrl(body, existingLesson) ? "external_url" : "none";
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
    validateCourseThumbnailInput,
    applyCourseThumbnailChange,
    validateLessonMediaInput,
    applyLessonMediaChanges,
};
