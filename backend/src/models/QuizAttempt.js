const mongoose = require("mongoose");

const { ObjectId } = mongoose.Schema.Types;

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

quizAttemptSchema.index(
    { quiz: 1, student: 1 },
    { unique: true, partialFilterExpression: { status: "in_progress" } }
);
quizAttemptSchema.index({ quiz: 1, student: 1, attemptNumber: 1 }, { unique: true });
quizAttemptSchema.index({ course: 1, student: 1, status: 1 });
quizAttemptSchema.index({ course: 1, student: 1, passed: 1 });

const QuizAttempt = mongoose.model("QuizAttempt", quizAttemptSchema);

module.exports = QuizAttempt;
