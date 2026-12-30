/**
 * @file Mongoose model tracking uploaded media files, ownership links, visibility, and cleanup lifecycle.
 */
const mongoose = require("mongoose");

// Allowlisted public projection omitting internal `storageKey`, uploader, and lifecycle fields.
const PUBLIC_FILE_ASSET_FIELDS = "_id kind visibility originalName mimeType size";

/**
 * Schema representing a disk-backed file asset transitioning through `pending -> attached -> deleting`.
 */
const fileAssetSchema = new mongoose.Schema(
    {
        course: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Course",
            required: function () {
                return this.visibility !== "avatar";
            },
            default: null,
            index: true,
        },
        lesson: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Lesson",
            default: null,
            index: true,
        },
        assignment: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Assignment",
            default: null,
            index: true,
        },
        submission: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Submission",
            default: null,
            index: true,
        },
        uploadedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        status: {
            type: String,
            enum: ["pending", "attached", "deleting"],
            default: "pending",
        },
        visibility: {
            type: String,
            enum: ["public", "enrolled", "submission", "avatar"],
            default: "enrolled",
        },
        kind: {
            type: String,
            enum: ["video", "document", "image"],
            required: true,
        },
        originalName: {
            type: String,
            required: true,
            trim: true,
        },
// Unique key on disk prevents storage collisions and maps directly to the protected upload directory.
        storageKey: {
            type: String,
            required: true,
            unique: true,
        },
        mimeType: {
            type: String,
            required: true,
        },
        size: {
            type: Number,
            required: true,
            min: 0,
        },
    },
    { timestamps: true }
);

// Compound indexes support course asset lookups and background reaper sweeps for stale pending assets.
fileAssetSchema.index({ course: 1, status: 1 });
fileAssetSchema.index({ status: 1, createdAt: 1 });

/**
 * Mongoose model for `FileAsset` documents, with static `PUBLIC_FILE_ASSET_FIELDS` projection.
 */
const FileAsset = mongoose.model("FileAsset", fileAssetSchema);
FileAsset.PUBLIC_FILE_ASSET_FIELDS = PUBLIC_FILE_ASSET_FIELDS;

module.exports = FileAsset;
