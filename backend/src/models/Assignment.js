/**
 * @file Mongoose model for course/module-scoped assignments and their grading configuration.
 */
const mongoose = require("mongoose");

/**
 * Schema representing an assignment attached to a course (and optionally a module).
 */
const assignmentSchema = new mongoose.Schema(
    {
        course: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Course",
            required: true,
            index: true,
        },
        module: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Module",
            default: null,
        },
        order: {
            type: Number,
            default: 0,
            min: 0,
        },
        title: {
            type: String,
            required: true,
            trim: true,
            maxlength: 200,
        },
        instructions: {
            type: String,
            required: true,
            maxlength: 20000,
        },
        attachments: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: "FileAsset",
            },
        ],
        maxPoints: {
            type: Number,
            required: true,
            min: 1,
            max: 1000,
            default: 100,
        },
        dueDate: {
            type: Date,
            default: null,
        },
        allowLateSubmission: {
            type: Boolean,
            default: true,
        },
        isPublished: {
            type: Boolean,
            default: false,
        },
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
    },
    { timestamps: true }
);

// Compound indexes for ordered curriculum listing and student-visible published filtering.
assignmentSchema.index({ course: 1, module: 1, order: 1 });
assignmentSchema.index({ course: 1, isPublished: 1 });

/**
 * Mongoose model for `Assignment` documents.
 */
const Assignment = mongoose.model("Assignment", assignmentSchema);

module.exports = Assignment;
