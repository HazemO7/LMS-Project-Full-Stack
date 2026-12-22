/**
 * @file TTL-backed marker recording consumed S3 direct-upload ticket UUIDs until ticket expiry.
 */
const mongoose = require("mongoose");

const consumedUploadTicketSchema = new mongoose.Schema(
    {
        _id: {
            type: String,
            required: true,
        },
        expiresAt: {
            type: Date,
            required: true,
            expires: 0,
        },
    },
    { versionKey: false, timestamps: { createdAt: true, updatedAt: false } }
);

const ConsumedUploadTicket = mongoose.model("ConsumedUploadTicket", consumedUploadTicketSchema);

module.exports = ConsumedUploadTicket;
