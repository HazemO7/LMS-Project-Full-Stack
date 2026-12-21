/**
 * @file Mongoose model storing singleton platform-wide registration and upload-size settings.
 */
const mongoose = require("mongoose");

/**
 * Singleton settings schema keyed by unique `singletonKey: "default"`.
 */
const platformSettingsSchema = new mongoose.Schema(
    {
        singletonKey: {
            type: String,
            default: "default",
            unique: true,
        },
        allowPublicRegistration: {
            type: Boolean,
            default: true,
        },
        maxVideoSizeMB: {
            type: Number,
            default: 250,
            min: 10,
            max: 2048,
        },
        maxDocumentSizeMB: {
            type: Number,
            default: 25,
            min: 1,
            max: 250,
        },
        maxImageSizeMB: {
            type: Number,
            default: 10,
            min: 1,
            max: 50,
        },
        updatedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null,
        },
    },
    { timestamps: true }
);

/**
 * Returns the singleton platform settings document, creating it atomically on first access.
 * Handles concurrent upsert `E11000` races on unique `singletonKey` by re-reading the winner.
 *
 * @returns {Promise<import("mongoose").Document>} The singleton `PlatformSettings` document.
 */
platformSettingsSchema.statics.getSingleton = async function () {
    try {
        return await this.findOneAndUpdate(
            { singletonKey: "default" },
            { $setOnInsert: { singletonKey: "default" } },
            { returnDocument: "after", upsert: true }
        );
    } catch (err) {
        if (err?.code === 11000) {
            return this.findOne({ singletonKey: "default" });
        }
        throw err;
    }
};

/**
 * Mongoose model for `PlatformSettings` singleton documents.
 */
const PlatformSettings = mongoose.model("PlatformSettings", platformSettingsSchema);

module.exports = PlatformSettings;
