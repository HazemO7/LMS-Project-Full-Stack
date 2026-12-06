const mongoose = require("mongoose");

const { ObjectId } = mongoose.Schema.Types;

const quizOptionSchema = new mongoose.Schema({
    text: {
        type: String,
        required: true,
        trim: true,
        maxlength: 500,
    },
    isCorrect: {
        type: Boolean,
        default: false,
    },
});

const quizQuestionSchema = new mongoose.Schema({
    type: {
        type: String,
        enum: ["single_choice", "multiple_choice", "true_false"],
        required: true,
    },
    prompt: {
        type: String,
        required: true,
        trim: true,
        maxlength: 2000,
    },
    options: {
        type: [quizOptionSchema],
        required: true,
    },
    points: {
        type: Number,
        default: 1,
        min: 1,
        max: 100,
        validate: {
            validator: Number.isInteger,
            message: "Question points must be an integer",
        },
    },
    explanation: {
        type: String,
        trim: true,
        default: "",
        maxlength: 2000,
    },
});

const quizSchema = new mongoose.Schema(
    {
        course: {
            type: ObjectId,
            ref: "Course",
            required: true,
            index: true,
        },
        module: {
            type: ObjectId,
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
        description: {
            type: String,
            trim: true,
            default: "",
            maxlength: 2000,
        },
        questions: {
            type: [quizQuestionSchema],
            required: true,
            validate: {
                validator: (arr) => Array.isArray(arr) && arr.length >= 1 && arr.length <= 100,
                message: "Quiz must contain between 1 and 100 questions",
            },
        },
        totalPoints: {
            type: Number,
            required: true,
            min: 1,
        },
        timeLimitMinutes: {
            type: Number,
            default: null,
            min: 1,
            max: 300,
        },
        passingScore: {
            type: Number,
            default: 70,
            min: 0,
            max: 100,
        },
        maxAttempts: {
            type: Number,
            default: 0,
            min: 0,
            max: 100,
        },
        shuffleQuestions: {
            type: Boolean,
            default: false,
        },
        isPublished: {
            type: Boolean,
            default: false,
        },
        hasAttempts: {
            type: Boolean,
            default: false,
        },
        createdBy: {
            type: ObjectId,
            ref: "User",
            required: true,
        },
    },
    { timestamps: true }
);

quizSchema.index({ course: 1, module: 1, order: 1 });
quizSchema.index({ course: 1, isPublished: 1 });

const Quiz = mongoose.model("Quiz", quizSchema);

module.exports = Quiz;
