/**
 * @file Mongoose model tracking per-student lesson completion records.
 */
const mongoose = require('mongoose');

/**
 * Schema recording whether a user has completed a lesson within a course.
 */
const progressSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    course: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Course',
        required: true
    },
    lesson: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Lesson',
        required: true
    },
    completed: {
        type: Boolean,
        default: false
    }
}, { timestamps: true });

// Ensure one progress tracker per lesson per user
progressSchema.index({ user: 1, lesson: 1 }, { unique: true });
// Supports per-course completion count aggregations grouped by user.
progressSchema.index({ course: 1, completed: 1, user: 1 });

/**
 * Mongoose model for `Progress` documents.
 */
module.exports = mongoose.model('Progress', progressSchema);
