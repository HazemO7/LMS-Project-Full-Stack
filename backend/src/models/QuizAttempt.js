/**
 * @file Mongoose model for student quiz attempts and immutable graded question snapshots.
 */
const mongoose = require("mongoose");

const { ObjectId } = mongoose.Schema.Types;

// Frozen option snapshot stored inside graded items so historical reviews stay accurate.
const gradedOptionSchema = new mongoose.Schema(
    {
        _id: {
            type: ObjectId,
            required: true,
        },
        text: {
            type: String,
            required: true,
        },
    },
    { _id: false }
);

// Per-question grading breakdown captured at submission/expiry time.
const gradedItemSchema = new mongoose.Schema(
    {
        questionId: {
            type: ObjectId,
            required: true,
        },
        prompt: {
            type: String,
            required: true,
        },
        type: {
            type: String,
            enum: ["single_choice", "multiple_choice", "true_false"],
            required: true,
        },
        points: {
            type: Number,
            required: true,
            min: 1,
        },
        earnedPoints: {
            type: Number,
            required: true,
            min: 0,
        },
        isCorrect: {
            type: Boolean,
            required: true,
        },
        selectedOptionIds: [{ type: ObjectId }],
        correctOptionIds: [{ type: ObjectId }],
        options: [gradedOptionSchema],
        explanation: {
            type: String,
            default: "",
        },
    },
    { _id: false }
);

/**
 * Schema representing a student quiz attempt, snapshotting `passingScoreSnapshot` and `gradedItems`.
 */
const quizAttemptSchema = new mongoose.Schema(
    {
        quiz: {
            type: ObjectId,
            ref: "Quiz",
            required: true,
        },
        course: {
            type: ObjectId,
            ref: "Course",
            required: true,
        },
        student: {
            type: ObjectId,
            ref: "User",
            required: true,
        },
        attemptNumber: {
            type: Number,
            required: true,
            min: 1,
        },
        status: {
            type: String,
            enum: ["in_progress", "submitted", "expired"],
            default: "in_progress",
        },
        questionOrder: [{ type: ObjectId }],
        startedAt: {
            type: Date,
            required: true,
        },
        expiresAt: {
            type: Date,
            default: null,
        },
        submittedAt: {
            type: Date,
            default: null,
        },
        earnedPoints: {
            type: Number,
            default: 0,
            min: 0,
        },
        totalPoints: {
            type: Number,
            required: true,
            min: 1,
        },
        percentage: {
            type: Number,
            default: 0,
            min: 0,
            max: 100,
        },
        passed: {
            type: Boolean,
            default: false,
        },
        passingScoreSnapshot: {
            type: Number,
            required: true,
            min: 0,
            max: 100,
        },
        gradedItems: {
            type: [gradedItemSchema],
            default: [],
        },
    },
    { timestamps: true }
);

// Partial unique index guarantees at most one active `in_progress` attempt per student per quiz.
quizAttemptSchema.index(
    { quiz: 1, student: 1 },
    { unique: true, partialFilterExpression: { status: "in_progress" } }
);
// Unique compound index prevents concurrent duplicate attempt numbers.
quizAttemptSchema.index({ quiz: 1, student: 1, attemptNumber: 1 }, { unique: true });
// Compound indexes accelerate course progress and passed-quiz lookups.
quizAttemptSchema.index({ course: 1, student: 1, status: 1 });
quizAttemptSchema.index({ course: 1, student: 1, passed: 1 });

/**
 * Mongoose model for `QuizAttempt` documents.
 */
const QuizAttempt = mongoose.model("QuizAttempt", quizAttemptSchema);

module.exports = QuizAttempt;
