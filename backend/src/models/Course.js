/**
 * @file Mongoose model for courses in the LMS catalog.
 */
const mongoose = require("mongoose");


/**
 * Schema representing a course, its ordered module references, owner, publication status, and thumbnail.
 */
const courseSchema = new mongoose.Schema(
    {
        modules: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: "Module"
            }
        ],

        title: {
            type: String,
            required: true,
        },
        description: {
            type: String,
            required: true,
        },
        instructor: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
        },
        status: {
            type: String,
            required: true,
            enum: ["draft", "published", "archived"],
            default: "published",
            index: true,
        },
        thumbnail: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "FileAsset",
            default: null,
        },
    },
    { timestamps: true });

// Compound index backing instructor dashboard course counts and status filtering.
courseSchema.index({ instructor: 1, status: 1 });

/**
 * Mongoose model for `Course` documents.
 */
const Course = mongoose.model("Course", courseSchema);
module.exports = Course;

