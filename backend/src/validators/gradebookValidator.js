const Joi = require("joi");
const AppError = require("../utils/AppError");

const ALLOWED_GRADEBOOK_SORTS = Object.freeze([
    "enrolled_desc",
    "enrolled_asc",
    "name_asc",
    "name_desc",
]);

const gradebookQuerySchema = Joi.object({
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(25),
    search: Joi.string().trim().max(100).allow("").default(""),
    sort: Joi.string().valid(...ALLOWED_GRADEBOOK_SORTS).default("enrolled_desc"),
});

/**
 * Validates and normalizes Gradebook query parameters without mutating Express 5 req.query.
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
