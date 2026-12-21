/**
 * @file Joi schemas and Express 5-safe query parsers for Instructor Studio endpoints (`/api/instructor/*`).
 * Returns validated copies instead of mutating Express 5's read-only `req.query` getter.
 */
const Joi = require("joi");
const AppError = require("../utils/AppError");

const scopeSchema = Joi.string().valid("mine", "all").default("mine");
const pageSchema = Joi.number().integer().min(1).default(1);
const limitSchema = Joi.number().integer().min(1).max(100).default(25);

/**
 * Joi schema for `GET /api/instructor/dashboard` query parameters.
 */
const dashboardQuerySchema = Joi.object({
    scope: scopeSchema,
    status: Joi.string().valid("all", "published", "draft", "archived").default("all"),
    page: pageSchema,
    limit: limitSchema,
});

/**
 * Joi schema for `GET /api/instructor/pending-submissions` query parameters.
 */
const pendingSubmissionsQuerySchema = Joi.object({
    scope: scopeSchema,
    courseId: Joi.string().trim().empty("").hex().length(24).lowercase().optional(),
    page: pageSchema,
    limit: limitSchema,
});

/**
 * Validates and strips unknown keys from a raw query object without mutating Express 5 `req.query`.
 *
 * @param {import("joi").ObjectSchema} schema - Joi query schema.
 * @param {object|undefined} rawQuery - Raw `req.query` object.
 * @returns {object} Validated and defaulted query values.
 * @throws {AppError} HTTP `400` when validation fails.
 */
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

/**
 * Parses query parameters for `GET /api/instructor/dashboard`.
 *
 * @param {object|undefined} rawQuery - Raw `req.query` object.
 * @returns {{ scope: "mine" | "all", status: "all" | "published" | "draft" | "archived", page: number, limit: number }}
 * @throws {AppError} HTTP `400` when validation fails.
 */
const parseDashboardQuery = (rawQuery) =>
    parseQueryWithSchema(dashboardQuerySchema, rawQuery);

/**
 * Parses query parameters for `GET /api/instructor/pending-submissions`.
 *
 * @param {object|undefined} rawQuery - Raw `req.query` object.
 * @returns {{ scope: "mine" | "all", courseId?: string, page: number, limit: number }}
 * @throws {AppError} HTTP `400` when validation fails.
 */
const parsePendingSubmissionsQuery = (rawQuery) =>
    parseQueryWithSchema(pendingSubmissionsQuerySchema, rawQuery);

module.exports = {
    dashboardQuerySchema,
    pendingSubmissionsQuerySchema,
    parseDashboardQuery,
    parsePendingSubmissionsQuery,
};
