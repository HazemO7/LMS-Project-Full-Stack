const mongoose = require("mongoose");

const PUBLIC_FILE_ASSET_FIELDS = "_id kind visibility originalName mimeType size";

const fileAssetSchema = new mongoose.Schema(
    {
        course: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Course",
            required: true,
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
            enum: ["public", "enrolled", "submission"],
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

fileAssetSchema.index({ course: 1, status: 1 });
fileAssetSchema.index({ status: 1, createdAt: 1 });

const FileAsset = mongoose.model("FileAsset", fileAssetSchema);
FileAsset.PUBLIC_FILE_ASSET_FIELDS = PUBLIC_FILE_ASSET_FIELDS;

module.exports = FileAsset;
