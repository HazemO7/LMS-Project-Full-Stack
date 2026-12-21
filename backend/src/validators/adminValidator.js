/**
 * @file Joi request-body validation schemas for admin governance endpoints (`/api/admin/*` and `/api/users/:id/role`).
 */
const Joi = require("joi");
const { validatePasswordPolicy } = require("../utils/passwordUtils");

// Optional password validator enforcing bcrypt's 72-byte UTF-8 ceiling when non-empty.
const optionalPasswordMethod = (value, helpers) => {
    if (!value) return value;
    if (Buffer.byteLength(value, "utf8") > 72) {
        return helpers.message("Password must not exceed 72 bytes.");
    }
    if (!validatePasswordPolicy(value)) {
        return helpers.message(
            "Password must be at least 8 characters long, include uppercase, lowercase, number, and a special character."
        );
    }
    return value;
};

/**
 * Joi schema for `POST /api/admin/users` (admin/super_admin staff or user provisioning).
 */
const createStaffUserSchema = Joi.object({
    name: Joi.string().trim().min(2).max(80).required(),
    email: Joi.string().trim().email().required(),
    role: Joi.string().valid("student", "instructor", "admin", "super_admin").default("instructor"),
    temporaryPassword: Joi.string().allow("").custom(optionalPasswordMethod).optional(),
    specialty: Joi.string().trim().max(120).allow("").optional(),
    bio: Joi.string().trim().max(1000).allow("").optional(),
    sendEmail: Joi.boolean().default(true),
});

/**
 * Joi schema for `PATCH /api/admin/users/:id/role` and `PATCH /api/users/:id/role`.
 */
const updateUserRoleSchema = Joi.object({
    role: Joi.string().valid("student", "instructor", "admin", "super_admin").required(),
});

/**
 * Joi schema for `PATCH /api/admin/users/:id/status` (requires at least `isActive` or `unlock`).
 */
const updateUserStatusSchema = Joi.object({
    isActive: Joi.boolean().optional(),
    unlock: Joi.boolean().optional(),
}).or("isActive", "unlock");

/**
 * Joi schema for `PATCH /api/admin/courses/:id/transfer` (24-char hex ObjectId).
 */
const transferCourseSchema = Joi.object({
    newInstructorId: Joi.string().hex().length(24).required(),
});

/**
 * Joi schema for `POST /api/admin/courses/:id/enrollments` (accepts `email` or `userId`).
 */
const manualEnrollSchema = Joi.object({
    email: Joi.string().trim().email().optional(),
    userId: Joi.string().hex().length(24).optional(),
}).or("email", "userId");

/**
 * Joi schema for `PUT /api/admin/settings` (at least one platform setting field required).
 */
const updatePlatformSettingsSchema = Joi.object({
    allowPublicRegistration: Joi.boolean().optional(),
    maxVideoSizeMB: Joi.number().integer().min(10).max(2048).optional(),
    maxDocumentSizeMB: Joi.number().integer().min(1).max(250).optional(),
    maxImageSizeMB: Joi.number().integer().min(1).max(50).optional(),
}).min(1);

module.exports = {
    createStaffUserSchema,
    updateUserRoleSchema,
    updateUserStatusSchema,
    transferCourseSchema,
    manualEnrollSchema,
    updatePlatformSettingsSchema,
};
