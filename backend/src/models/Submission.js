const mongoose = require("mongoose");
const { isHttpOrHttpsUrl } = require("../utils/urlValidator");

const submissionSchema = new mongoose.Schema(
    {
        assignment: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Assignment",
            required: true,
        },
        course: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Course",
            required: true,
        },
        student: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        status: {
            type: String,
            enum: ["submitted", "resubmit_requested", "graded"],
            default: "submitted",
        },
        text: {
            type: String,
            trim: true,
            default: "",
            maxlength: 20000,
        },
        externalUrl: {
            type: String,
            trim: true,
            default: "",
            maxlength: 2000,
            validate: {
                validator: (value) => !value || isHttpOrHttpsUrl(value),
                message: "External URL must use http or https protocol",
            },
        },
        files: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: "FileAsset",
            },
        ],
        submissionCount: {
            type: Number,
            default: 1,
            min: 1,
        },
        originalSubmittedAt: {
            type: Date,
            required: true,
        },
        submittedAt: {
            type: Date,
            required: true,
        },
        isLate: {
            type: Boolean,
            default: false,
        },
        score: {
            type: Number,
            default: null,
            min: 0,
        },
        feedback: {
            type: String,
            trim: true,
            default: "",
            maxlength: 5000,
        },
        gradedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null,
        },
        gradedAt: {
            type: Date,
            default: null,
        },
    },
    { timestamps: true }
);

submissionSchema.index({ assignment: 1, student: 1 }, { unique: true });
submissionSchema.index({ course: 1, student: 1, status: 1 });
submissionSchema.index({ assignment: 1, status: 1, submittedAt: -1 });
submissionSchema.index({ course: 1, status: 1, submittedAt: 1 });

const Submission = mongoose.model("Submission", submissionSchema);

module.exports = Submission;
