/**
 * @file Validation and FileAsset lifecycle transitions for public course thumbnail images.
 */

const FileAsset = require("../models/FileAsset");
const AppError = require("../utils/AppError");
const { stageAssetsForDeletion, assertActorOwnsPendingAsset } = require("./mediaCleanupService");

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const isValidObjectId = (id) => typeof id === "string" && OBJECT_ID_REGEX.test(id);
const isDeletableAsset = (asset) => Boolean(asset && asset.status !== "deleting");
const isThumbnailClearInput = (rawThumbnail) => rawThumbnail === null || rawThumbnail === "";
const getAssetIdString = (asset) => (asset ? asset._id.toString() : null);
const hasThumbnailChange = (validation) => Boolean(validation && validation.changed);

/**
 * Ensures the referenced FileAsset is a non-submission image belonging to the target course.
 * @param {Object} asset - Loaded FileAsset document.
 * @param {Object} course - Target Course document.
 * @returns {void}
 * @throws {AppError} 403 for submission or cross-course assets, 400 for non-image assets.
 */
const assertThumbnailAssetEligible = (asset, course) => {
    if (asset.visibility === "submission") {
        throw new AppError("Submission files cannot be attached as course thumbnails", 403);
    }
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
    if (!isDeletableAsset(asset)) {
        throw new AppError("Thumbnail file not found", 404);
    }
    assertThumbnailAssetEligible(asset, course);
    return asset;
};

const isSameCourseThumbnail = (course, asset) => {
    if (!course.thumbnail) return false;
    return course.thumbnail.toString() === asset._id.toString();
};

const assertAttachablePendingThumbnail = (asset, actor, isAdmin) => {
    if (asset.status !== "pending") {
        throw new AppError("File is already attached to another resource", 409);
    }
    assertActorOwnsPendingAsset(asset, actor, isAdmin);
};

const validateNewThumbnailAsset = async ({ course, rawThumbnail, actor, isAdmin }) => {
    const asset = await loadAndCheckThumbnailAsset(rawThumbnail, course);
    // Allow idempotent re-saves of the active cover without requiring `status === "pending"`.
    const isCurrentCover = isSameCourseThumbnail(course, asset);
    if (!isCurrentCover) {
        assertAttachablePendingThumbnail(asset, actor, isAdmin);
    }
    return { changed: true, targetAsset: asset, isCurrentCover };
};

/**
 * Validates a Course.thumbnail change before mutating the Course document.
 * @param {Object} params - Validation context.
 * @param {Object} params.course - Target Course document.
 * @param {string|null|undefined} params.rawThumbnail - Incoming thumbnail ID, `null`/`""` to clear, or `undefined` to leave unchanged.
 * @param {Object} params.actor - Authenticated user performing the update.
 * @param {boolean} params.isAdmin - Whether the actor holds admin privileges.
 * @returns {Promise<{ changed: false } | { changed: true, targetAsset: Object|null, isCurrentCover: boolean }>} Validation outcome.
 * @throws {AppError} 400/403/404/409 when the referenced asset is invalid, inaccessible, missing, or already attached.
 */
const validateCourseThumbnailInput = async ({ course, rawThumbnail, actor, isAdmin }) => {
    if (rawThumbnail === undefined) return { changed: false };
    if (isThumbnailClearInput(rawThumbnail)) {
        return { changed: true, targetAsset: null, isCurrentCover: false };
    }
    return validateNewThumbnailAsset({ course, rawThumbnail, actor, isAdmin });
};

const shouldKeepPreviousThumbnail = (previousThumbnailId, targetId) =>
    !previousThumbnailId || previousThumbnailId.toString() === targetId;

const stagePreviousThumbnailIfReplaced = async (previousThumbnailId, targetId) => {
    if (shouldKeepPreviousThumbnail(previousThumbnailId, targetId)) return;
    const previousAsset = await FileAsset.findById(previousThumbnailId).select("_id storageKey");
    if (previousAsset) {
        await stageAssetsForDeletion([previousAsset]);
    }
};

const buildThumbnailAttachFilter = (targetAsset, isCurrentCover) => ({
    _id: targetAsset._id,
    visibility: { $ne: "submission" },
    // Require `pending` for newly assigned covers to block racing attaches/deletes.
    status: isCurrentCover ? { $ne: "deleting" } : "pending",
});

const markThumbnailAssetAttached = async (targetAsset, isCurrentCover) => {
    if (!targetAsset) return;
    const updateRes = await FileAsset.updateOne(
        buildThumbnailAttachFilter(targetAsset, isCurrentCover),
        { $set: { status: "attached", visibility: "public", lesson: null, assignment: null, submission: null } }
    );
    if (updateRes.matchedCount !== 1) {
        throw new AppError("Referenced media file is no longer available", 409);
    }
};

/**
 * Commits thumbnail FileAsset status/visibility transitions and stages any replaced cover.
 * @param {Object} params - Commit context.
 * @param {string|Object|null} params.previousThumbnailId - Prior `Course.thumbnail` ObjectId, if any.
 * @param {Object} params.validation - Result returned by `validateCourseThumbnailInput`.
 * @returns {Promise<void>}
 * @throws {AppError} 409 if the target FileAsset became unavailable before attachment.
 */
const applyCourseThumbnailChange = async ({ previousThumbnailId, validation }) => {
    if (!hasThumbnailChange(validation)) return;
    // Promote the replacement cover before enqueueing PendingDeletion for the old one so failures never orphan both.
    await markThumbnailAssetAttached(validation.targetAsset, Boolean(validation.isCurrentCover));
    await stagePreviousThumbnailIfReplaced(previousThumbnailId, getAssetIdString(validation.targetAsset));
};

module.exports = {
    validateCourseThumbnailInput,
    applyCourseThumbnailChange,
};
