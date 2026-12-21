/**
 * @file Mongoose model for persistent disk-deletion tombstones retried by the media reaper.
 */
const mongoose = require("mongoose");

/**
 * Schema queuing `storageKey` unlinks so database deletions stay resilient to transient filesystem errors.
 */
const pendingDeletionSchema = new mongoose.Schema(
    {
        fileAssetId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "FileAsset",
            default: null,
            index: true,
        },
        storageKey: {
            type: String,
            required: true,
        },
        status: {
            type: String,
            enum: ["pending", "failed"],
            default: "pending",
        },
        attempts: {
            type: Number,
            default: 0,
        },
        nextRetryAt: {
            type: Date,
            default: Date.now,
        },
        lastError: {
            type: String,
            default: "",
        },
    },
    { timestamps: true }
);

// Compound index backing `retryPendingDeletions` sweeps for due `pending` records.
pendingDeletionSchema.index({ status: 1, nextRetryAt: 1 });

/**
 * Mongoose model for `PendingDeletion` documents.
 */
const PendingDeletion = mongoose.model("PendingDeletion", pendingDeletionSchema);

module.exports = PendingDeletion;
