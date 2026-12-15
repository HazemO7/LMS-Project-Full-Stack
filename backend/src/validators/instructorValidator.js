const Joi = require("joi");
const AppError = require("../utils/AppError");

const scopeSchema = Joi.string().valid("mine", "all").default("mine");
const pageSchema = Joi.number().integer().min(1).default(1);
const limitSchema = Joi.number().integer().min(1).max(100).default(25);

const dashboardQuerySchema = Joi.object({
    scope: scopeSchema,
    status: Joi.string().valid("all", "published", "draft", "archived").default("all"),
    page: pageSchema,
    limit: limitSchema,
});

const pendingSubmissionsQuerySchema = Joi.object({
    scope: scopeSchema,
    courseId: Joi.string().trim().empty("").hex().length(24).lowercase().optional(),
    page: pageSchema,
    limit: limitSchema,
});

const parseQueryWithSchema = (schema, rawQuery) => {
    const { error, value } = schema.validate(rawQuery || {}, {
        abortEarly: false,
        stripUnknown: true,
    });
    if (error) {
        const message = error.details.map((detail) => detail.message).join(", ");
        throw new AppError(message, 400);
    }
    return value;
};

const parseDashboardQuery = (rawQuery) =>
    parseQueryWithSchema(dashboardQuerySchema, rawQuery);

const parsePendingSubmissionsQuery = (rawQuery) =>
    parseQueryWithSchema(pendingSubmissionsQuerySchema, rawQuery);

module.exports = {
    dashboardQuerySchema,
    pendingSubmissionsQuerySchema,
    parseDashboardQuery,
    parsePendingSubmissionsQuery,
};
