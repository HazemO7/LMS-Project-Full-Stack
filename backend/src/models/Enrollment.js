/**
 * @file Mongoose model linking enrolled student users to courses.
 */
const mongoose = require('mongoose');

/**
 * Schema representing a student's enrollment in a course.
 */
const enrollmentSchema = new mongoose.Schema({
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
    enrolledAt: {
        type: Date,
        default: Date.now
    }
}, { timestamps: true });

// Prevent generic student duplicates across the same course
enrollmentSchema.index({ user: 1, course: 1 }, { unique: true });
// Supports deterministic newest-first roster and gradebook pagination (tie-breaking on _id).
enrollmentSchema.index({ course: 1, createdAt: -1, _id: -1 });

/**
 * Mongoose model for `Enrollment` documents.
 */
module.exports = mongoose.model('Enrollment', enrollmentSchema);
