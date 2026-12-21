/**
 * @file Joi request-body validation schemas for quizzes, quiz attempts, assignments, and submissions.
 */
const Joi = require("joi");
const { isHttpOrHttpsUrl } = require("../utils/urlValidator");

// Reusable validator for lowercase 24-character MongoDB ObjectId strings.
const objectId = () => Joi.string().hex().length(24).lowercase();

const httpUrlMethod = (value, helpers) => {
    if (!value) return value;
    if (!isHttpOrHttpsUrl(value)) {
        return helpers.message("externalUrl must use http or https protocol");
    }
    return value;
};

const quizOptionSchema = Joi.object({
    text: Joi.string().trim().min(1).max(500).required(),
    isCorrect: Joi.boolean().default(false),
});

const quizQuestionSchema = Joi.object({
    type: Joi.string().valid("single_choice", "multiple_choice", "true_false").required(),
    prompt: Joi.string().trim().min(1).max(2000).required(),
    options: Joi.array().items(quizOptionSchema).min(2).max(6).required(),
    points: Joi.number().integer().min(1).max(100).default(1),
    explanation: Joi.string().trim().max(2000).allow("").default(""),
});

/**
 * Joi schema for `POST /api/quizzes`.
 */
const createQuizSchema = Joi.object({
    course: objectId().required(),
    module: objectId().allow(null).default(null),
    order: Joi.number().integer().min(0).default(0),
    title: Joi.string().trim().min(1).max(200).required(),
    description: Joi.string().trim().max(2000).allow("").default(""),
    questions: Joi.array().items(quizQuestionSchema).min(1).max(100).required(),
    timeLimitMinutes: Joi.number().integer().min(1).max(300).allow(null).default(null),
    passingScore: Joi.number().min(0).max(100).default(70),
    maxAttempts: Joi.number().integer().min(0).max(100).default(0),
    shuffleQuestions: Joi.boolean().default(false),
    isPublished: Joi.boolean().default(false),
}).required();

/**
 * Joi schema for `PUT /api/quizzes/:id`. Forbids reassigning `course` after creation.
 */
const updateQuizSchema = Joi.object({
    course: Joi.any().forbidden(),
    module: objectId().allow(null).optional(),
    order: Joi.number().integer().min(0).optional(),
    title: Joi.string().trim().min(1).max(200).optional(),
    description: Joi.string().trim().max(2000).allow("").optional(),
    questions: Joi.array().items(quizQuestionSchema).min(1).max(100).optional(),
    timeLimitMinutes: Joi.number().integer().min(1).max(300).allow(null).optional(),
    passingScore: Joi.number().min(0).max(100).optional(),
    maxAttempts: Joi.number().integer().min(0).max(100).optional(),
    shuffleQuestions: Joi.boolean().optional(),
    isPublished: Joi.boolean().optional(),
}).min(1).required();

/**
 * Joi schema for `POST /api/quizzes/attempts/:attemptId/submit` (unique `questionId` per answer entry).
 */
const submitQuizAttemptSchema = Joi.object({
    answers: Joi.array()
        .items(
            Joi.object({
                questionId: objectId().required(),
                selectedOptionIds: Joi.array().items(objectId()).max(20).default([]),
            })
        )
        .max(100)
        .unique("questionId")
        .default([]),
}).required();

/**
 * Joi schema for `POST /api/assignments`.
 */
const createAssignmentSchema = Joi.object({
    course: objectId().required(),
    module: objectId().allow(null).default(null),
    order: Joi.number().integer().min(0).default(0),
    title: Joi.string().trim().min(1).max(200).required(),
    instructions: Joi.string().trim().min(1).max(20000).required(),
    attachments: Joi.array().items(objectId()).default([]),
    maxPoints: Joi.number().min(1).max(1000).default(100),
    dueDate: Joi.date().iso().allow(null).default(null),
    allowLateSubmission: Joi.boolean().default(true),
    isPublished: Joi.boolean().default(false),
}).required();

/**
 * Joi schema for `PUT /api/assignments/:id`. Forbids reassigning `course` after creation.
 */
const updateAssignmentSchema = Joi.object({
    course: Joi.any().forbidden(),
    module: objectId().allow(null).optional(),
    order: Joi.number().integer().min(0).optional(),
    title: Joi.string().trim().min(1).max(200).optional(),
    instructions: Joi.string().trim().min(1).max(20000).optional(),
    attachments: Joi.array().items(objectId()).optional(),
    maxPoints: Joi.number().min(1).max(1000).optional(),
    dueDate: Joi.date().iso().allow(null).optional(),
    allowLateSubmission: Joi.boolean().optional(),
    isPublished: Joi.boolean().optional(),
}).min(1).required();

/**
 * Joi schema for `PUT /api/assignments/:id/submission` (student submission upsert).
 */
const upsertSubmissionSchema = Joi.object({
    text: Joi.string().trim().max(20000).allow("").default(""),
    externalUrl: Joi.string().trim().max(2000).allow("").custom(httpUrlMethod).default(""),
    files: Joi.array().items(objectId()).default([]),
}).required();

/**
 * Joi schema for `PATCH /api/assignments/submissions/:submissionId/grade`.
 * Requires `score` when grading and non-empty `feedback` when requesting resubmission;
 * optional `expectedSubmissionCount` supports optimistic concurrency checks.
 */
const gradeSubmissionSchema = Joi.object({
    status: Joi.string().valid("graded", "resubmit_requested").required(),
    score: Joi.when("status", {
        is: "graded",
        then: Joi.number().min(0).max(1000).required(),
        otherwise: Joi.number().min(0).max(1000).allow(null).optional(),
    }),
    feedback: Joi.when("status", {
        is: "resubmit_requested",
        then: Joi.string().trim().min(1).max(5000).required(),
        otherwise: Joi.string().trim().max(5000).allow("").optional(),
    }),
    expectedSubmissionCount: Joi.number().integer().min(1).optional(),
}).required();

module.exports = {
    createQuizSchema,
    updateQuizSchema,
    submitQuizAttemptSchema,
    createAssignmentSchema,
    updateAssignmentSchema,
    upsertSubmissionSchema,
    gradeSubmissionSchema,
};
