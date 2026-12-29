/**
 * @file Joi authentication schemas and shared `validateRequest` Express body-validation middleware.
 */
const Joi = require('joi');
const { validatePasswordPolicy, isPasswordOverByteLimit } = require('../utils/passwordUtils');

// Enforces bcrypt's 72-byte UTF-8 ceiling and character complexity via passwordUtils.
const passwordMethod = (value, helpers) => {
    if (isPasswordOverByteLimit(value)) {
        return helpers.message('Password must not exceed 72 bytes.');
    }
    if (!validatePasswordPolicy(value)) {
        return helpers.message('Password must be at least 8 characters long, include uppercase, lowercase, number, and a special character.');
    }
    return value;
};

/**
 * Joi schema for `POST /api/auth/register`.
 */
const registerSchema = Joi.object({
    name: Joi.string().required(),
    email: Joi.string().email().required(),
    password: Joi.string().custom(passwordMethod).required()
});

/**
 * Joi schema for `POST /api/auth/login`.
 */
const loginSchema = Joi.object({
    email: Joi.string().email().required(),
    password: Joi.string().required()
});

/**
 * Joi schema for `POST /api/auth/forgot-password`.
 */
const forgotPasswordSchema = Joi.object({
    email: Joi.string().email().required()
});

/**
 * Joi schema for `PUT /api/auth/reset-password/:token`.
 */
const resetPasswordSchema = Joi.object({
    password: Joi.string().custom(passwordMethod).required()
});

/**
 * Joi schema for `PUT /api/auth/change-password`.
 */
const changePasswordSchema = Joi.object({
    currentPassword: Joi.string().required(),
    newPassword: Joi.string().custom(passwordMethod).required()
});

/**
 * Joi schema for `POST /api/auth/google` and `POST /api/auth/google/link`.
 */
const googleAuthSchema = Joi.object({
    credential: Joi.string().trim().min(10).max(4096).required()
});

/**
 * Creates Express middleware that validates and strips unknown keys from `req.body` against a Joi schema.
 * Responds with HTTP `400` and `{ msg }` containing joined validation errors on failure.
 *
 * @param {import("joi").ObjectSchema} schema - Joi schema to validate `req.body` with.
 * @returns {import("express").RequestHandler} Express middleware handler.
 */
const validateRequest = (schema) => {
    return (req, res, next) => {
        const { error, value } = schema.validate(req.body, {
            abortEarly: false,
            stripUnknown: true,
        });

        if (error) {
            return res.status(400).json({
                msg: error.details.map((err) => err.message).join(', '),
            });
        }
        
        req.body = value;
        next();
    };
};

module.exports = {
    registerSchema,
    loginSchema,
    forgotPasswordSchema,
    resetPasswordSchema,
    changePasswordSchema,
    googleAuthSchema,
    validateRequest
};
