/**
 * @file Mongoose model for leased distributed lock documents used by governance mutations and the media reaper.
 */
const mongoose = require("mongoose");

/**
 * Schema keyed by a string lock name (`_id`), storing the current lease `ownerToken` and expiration timestamp.
 */
const governanceLockSchema = new mongoose.Schema(
    {
        _id: {
            type: String,
            required: true,
        },
        ownerToken: {
            type: String,
            default: null,
        },
        expiresAt: {
            type: Date,
            default: () => new Date(0),
        },
    },
    { timestamps: true }
);

// TTL index reaps stale lock docs 1 hour after `expiresAt`; active lease checks still compare `expiresAt` against `now`.
governanceLockSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 3600 });

/**
 * Mongoose model for `GovernanceLock` documents.
 */
const GovernanceLock = mongoose.model("GovernanceLock", governanceLockSchema);

module.exports = GovernanceLock;
