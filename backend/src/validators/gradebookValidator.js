/**
 * @file Joi schema and Express 5-safe query parser for course gradebook endpoints.
 */
const Joi = require("joi");
const AppError = require("../utils/AppError");

// Frozen allowlist of supported sort keys for gradebook listings and exports.
const ALLOWED_GRADEBOOK_SORTS = Object.freeze([
    "enrolled_desc",
    "enrolled_asc",
    "name_asc",
    "name_desc",
]);

/**
 * Joi schema defining pagination, search, and sort defaults for gradebook queries.
 */
const gradebookQuerySchema = Joi.object({
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(25),
    search: Joi.string().trim().max(100).allow("").default(""),
    sort: Joi.string().valid(...ALLOWED_GRADEBOOK_SORTS).default("enrolled_desc"),
});

/**
 * Validates and normalizes Gradebook query parameters without mutating Express 5's read-only `req.query`.
 *
 * @param {object|undefined} rawQuery - Raw `req.query` object from Express.
 * @returns {{ page: number, limit: number, search: string, sort: string }} Normalized query parameters.
 * @throws {AppError} HTTP `400` when any query parameter fails Joi validation.
 */
const parseGradebookQuery = (rawQuery) => {
    const { error, value } = gradebookQuerySchema.validate(rawQuery || {}, {
        abortEarly: false,
        stripUnknown: true,
    });
    if (error) {
        const message = error.details.map((detail) => detail.message).join(", ");
        throw new AppError(message, 400);
    }
    return value;
};

module.exports = {
    ALLOWED_GRADEBOOK_SORTS,
    gradebookQuerySchema,
    parseGradebookQuery,
};
