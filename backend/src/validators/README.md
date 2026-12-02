# Validators

## Overview
Defines Joi request-body schemas and the Express validation middleware used by authentication and admin governance routes.

## Interface
- `[adminValidator.js:createStaffUserSchema]` — Joi schema for staff creation (`name`, `email`, `role`, `temporaryPassword`, `specialty`, `bio`, `sendEmail`).
- `[adminValidator.js:updateUserRoleSchema]` — Joi schema for updating user role (`role`).
- `[adminValidator.js:updateUserStatusSchema]` — Joi schema for updating user status (`isActive`, `unlock`).
- `[adminValidator.js:transferCourseSchema]` — Joi schema for course ownership transfer (`newInstructorId`).
- `[adminValidator.js:manualEnrollSchema]` — Joi schema for manual enrollment (`email`, `userId`).
- `[adminValidator.js:updatePlatformSettingsSchema]` — Joi schema for platform settings updates (`allowPublicRegistration`, `maxVideoSizeMB`, `maxDocumentSizeMB`, `maxImageSizeMB`).
- `[authValidator.js:registerSchema]` — Joi schema for user registration (`name`, `email`, `password`).
- `[authValidator.js:loginSchema]` — Joi schema for login (`email`, `password`).
- `[authValidator.js:forgotPasswordSchema]` — Joi schema for forgot-password requests (`email`).
- `[authValidator.js:resetPasswordSchema]` — Joi schema for password reset (`password`).
- `[authValidator.js:changePasswordSchema]` — Joi schema for password change (`currentPassword`, `newPassword`).
- `[authValidator.js:validateRequest]` — Express middleware factory `(schema) => (req, res, next)` validating `req.body`.

## Invariants
- `[adminValidator.js:optionalPasswordMethod]` — When non-empty, `temporaryPassword` must not exceed `72` UTF-8 bytes (`Buffer.byteLength(value, "utf8") > 72` fails) and must pass `validatePasswordPolicy(value)`.
- `[adminValidator.js:createStaffUserSchema]` — Requires trimmed `name` (`2..80`), trimmed `email`; restricts `role` to `"student"`, `"instructor"`, `"admin"`, `"super_admin"` (default `"instructor"`); caps `specialty` (`120`) and `bio` (`1000`); defaults `sendEmail` to `true`.
- `[adminValidator.js:updateUserRoleSchema]` — Requires `role` in `["student", "instructor", "admin", "super_admin"]`.
- `[adminValidator.js:updateUserStatusSchema]` — Requires at least one of `isActive` or `unlock` (`.or("isActive", "unlock")`).
- `[adminValidator.js:transferCourseSchema]` — Requires `newInstructorId` as a 24-character hex string.
- `[adminValidator.js:manualEnrollSchema]` — Requires at least one of `email` (trimmed email) or `userId` (24-character hex string).
- `[adminValidator.js:updatePlatformSettingsSchema]` — Requires at least one field (`.min(1)`) and enforces integer bounds: `maxVideoSizeMB` (`10..2048`), `maxDocumentSizeMB` (`1..250`), `maxImageSizeMB` (`1..50`).
- `[authValidator.js:passwordMethod]` — Enforces `!isPasswordOverByteLimit(value)` (<= 72 bytes) and `validatePasswordPolicy(value)` on `registerSchema.password`, `resetPasswordSchema.password`, and `changePasswordSchema.newPassword`.
- `[authValidator.js:validateRequest]` — Validates `req.body` with `{ abortEarly: false, stripUnknown: true }`; invalid payloads never reach `next()`.

## Side Effects
- `[authValidator.js:validateRequest]` — Responds with HTTP `400` JSON `{ msg: ... }` on validation failure; mutates `req.body = value` (applying Joi defaults/coercions and stripping unknown keys) on success before calling `next()`.

## Verification
- Run: `npm test` (from `backend/`)
