const FileAsset = require("../models/FileAsset");
const AppError = require("../utils/AppError");
const { stageAssetsForDeletion, assertActorOwnsPendingAsset } = require("./mediaCleanupService");

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const isValidObjectId = (id) => typeof id === "string" && OBJECT_ID_REGEX.test(id);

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

const markThumbnailAssetAttached = async (targetAsset) => {
    if (!targetAsset) return;
    const updateRes = await FileAsset.updateOne(
        { _id: targetAsset._id, status: { $ne: "deleting" } },
        { $set: { status: "attached", visibility: "public", lesson: null } }
    );
    if (updateRes.matchedCount !== 1) {
        throw new AppError("Referenced media file is no longer available", 409);
    }
};

/**
 * Commits thumbnail FileAsset status/visibility transitions and stages any replaced cover.
 */
const applyCourseThumbnailChange = async ({ previousThumbnailId, validation }) => {
    if (!validation?.changed) return;
    const targetAsset = validation.targetAsset;
    const targetId = targetAsset ? targetAsset._id.toString() : null;

    await markThumbnailAssetAttached(targetAsset);
    await stagePreviousThumbnailIfReplaced(previousThumbnailId, targetId);
};

module.exports = {
    validateCourseThumbnailInput,
    applyCourseThumbnailChange,
};
