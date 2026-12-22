/**
 * @file Joi request-body schemas and middleware for direct S3 upload `presign` and `complete` endpoints.
 */
const Joi = require("joi");

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

/**
 * Joi schema for `POST /api/files/presign` and `POST /api/files/submission-presign`.
 */
const presignUploadSchema = Joi.object({
    courseId: Joi.string().pattern(OBJECT_ID_REGEX).required().messages({
        "string.pattern.base": "Valid courseId is required",
    }),
    originalName: Joi.string().trim().min(1).max(300).required(),
    size: Joi.number().integer().min(1).required(),
    mimeType: Joi.string().trim().max(150).allow("").optional(),
}).required();

/**
 * Joi schema for `POST /api/files/complete` and `POST /api/files/submission-complete`.
 */
const completeUploadSchema = Joi.object({
    uploadTicket: Joi.string().trim().min(10).max(4096).required(),
}).required();

/**
 * Express middleware validating `req.body` against a Joi schema and returning `{ status: "fail", message }` on 400.
 */
const validateUploadBody = (schema) => (req, res, next) => {
    const { error, value } = schema.validate(req.body, {
        abortEarly: false,
        stripUnknown: true,
    });
    if (error) {
        return res.status(400).json({
            status: "fail",
            message: error.details.map((detail) => detail.message).join(", "),
        });
    }
    req.body = value;
    return next();
};

module.exports = {
    presignUploadSchema,
    completeUploadSchema,
    validateUploadBody,
};
