const mongoose = require("mongoose");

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

pendingDeletionSchema.index({ status: 1, nextRetryAt: 1 });

const PendingDeletion = mongoose.model("PendingDeletion", pendingDeletionSchema);

module.exports = PendingDeletion;
