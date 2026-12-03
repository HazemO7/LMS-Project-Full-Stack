# Middleware

## Overview
Provides Express request-lifecycle middleware for JWT authentication, role-based authorization, course/curriculum ownership and enrollment guards, rate limiting, structured HTTP request logging, and centralized error handling.

## Interface
- `[authmiddleware.js:protect]` — Async Express middleware `(req, res, next)` validating JWT Bearer authentication, account activity, token version, password-change timestamps, and mandatory password-rotation allowlist.
- `[authmiddleware.js:authorize]` — Middleware factory `(...roles) => (req, res, next)` enforcing `req.user.role` membership.
- `[authmiddleware.js:isAdminRole]` — Helper `(role) => boolean` returning `true` for `'admin'` or `'super_admin'`.
- `[courseOwnershipGuard.js:courseOwnershipGuard]` — Middleware factory `(resourceType) => async (req, res, next)` guarding `'course'`, `'module'`, and `'lesson'` mutations (`[courseOwnershipGuard.js:isCourseOwner]` is local and not exported).
- `[courseOwnershipGuard.js:curriculumReadGuard]` — Middleware factory `(resourceType) => async (req, res, next)` guarding standalone `GET /:id` reads for `'module'` and `'lesson'`.
- `[courseOwnershipGuard.js:resolveCourseFromModule]` — Async helper `(moduleDoc) => Promise<Course|null>`.
- `[courseOwnershipGuard.js:resolveHolderCoursesForModule]` — Async helper `(moduleDoc) => Promise<Course[]>`.
- `[courseOwnershipGuard.js:resolveCourseFromLesson]` — Async helper `(lessonDoc) => Promise<Course|null>`.
- `[enrollmentGuard.js:enrollmentGuard]` — Default export async Express middleware `(req, res, next)` enforcing course access by role and enrollment.
- `[errorMiddleware.js:globalErrorHandler]` — Default export Express error-handling middleware `(err, req, res, next)`.
- `[rateLimiter.js:forgotPasswordLimiter]` — `express-rate-limit` middleware (1h window, max 5 requests per IP).
- `[rateLimiter.js:resetPasswordLimiter]` — `express-rate-limit` middleware (1h window, max 10 requests per IP).
- `[rateLimiter.js:changePasswordLimiter]` — `express-rate-limit` middleware (15m window, max 5 requests per IP).
- `[rateLimiter.js:loginLimiter]` — `express-rate-limit` middleware (15m window, max 20 requests per IP).
- `[requestLogger.js:assignId]` — Express middleware `(req, res, next)` assigning a UUID to `req.id`.
- `[requestLogger.js:requestLogger]` — Configured `morgan` HTTP request logging middleware using `:cleanUrl` and sensitive header redaction.

## Invariants
- `[authmiddleware.js:isAdminRole]` — Returns `true` only when `role === 'admin'` or `role === 'super_admin'`.
- `[authmiddleware.js:extractBearerToken]` — Requires the `Authorization` header to start with `'Bearer'` and have a second space-delimited token segment; otherwise returns `null`.
- `[authmiddleware.js:authenticateToken]`, `[authmiddleware.js:protect]` — Rejects JWTs where `decoded.purpose === "media"` (`401`), returns HTTP `401` on missing/malformed Bearer token or `jwt.verify` failure, and HTTP `500` if `process.env.JWT_SECRET` is unset.
- `[authmiddleware.js:USER_SAFE_PROJECTION]` — Excludes `password`, `resetPasswordToken`, `resetPasswordExpire`, and `resetPasswordTokenCreatedAt` during user lookup.
- `[authmiddleware.js:validateAuthenticatedUser]` — Fails with `401` if user is missing, `403` (`code: 'ACCOUNT_SUSPENDED'`) if `user.isActive === false`, `401` if `[authmiddleware.js:isTokenVersionStale]` is true (defaulting `undefined` to `0`) or `verifyPasswordChanged(user.passwordChangedAt, decoded.iat)` is true, and `403` (`code: 'PASSWORD_CHANGE_REQUIRED'`) when `user.mustChangePassword === true` for any route outside `[authmiddleware.js:PASSWORD_ROTATION_ALLOWLIST]` (`'GET /api/users/me'`, `'PUT /api/auth/change-password'`, `'POST /api/auth/logout'`, checked via `[authmiddleware.js:isBlockedByPasswordRotation]` after stripping query strings).
- `[authmiddleware.js:authorize]` — Requires `req.user` to be populated, denies with HTTP `403` unless `roles.includes(req.user.role)`, and logs the URL sanitized via `sanitizeUrlForLog` (query strings stripped and `/reset-password/:token` redacted).
- `[courseOwnershipGuard.js:isValidObjectId]` — Validates resource IDs against `[courseOwnershipGuard.js:OBJECT_ID_REGEX]` (`/^[0-9a-fA-F]{24}$/`); invalid IDs return HTTP `400`.
- `[courseOwnershipGuard.js:isCourseOwner]` & `[courseOwnershipGuard.js:assertCanMutateCourse]` — Permits admins (`[authmiddleware.js:isAdminRole]`) unconditionally and instructors only when `course.instructor.toString() === user._id.toString()`; fails closed (`false`) if `course` is null/undefined for non-admins.
- `[courseOwnershipGuard.js:courseOwnershipGuard]` — Dispatches via `[courseOwnershipGuard.js:MUTATION_GUARDS]` for `'course'`, `'module'` (`[courseOwnershipGuard.js:MODULE_MODIFY_CONFIG]`, `req.body.course`, or admin-only `[courseOwnershipGuard.js:guardDetachedCreate]`), and `'lesson'` (`[courseOwnershipGuard.js:LESSON_MODIFY_CONFIG]`, `[courseOwnershipGuard.js:LESSON_CREATE_CONFIG]`, or admin-only `[courseOwnershipGuard.js:guardDetachedCreate]`); unknown `resourceType` passes through via `next()`, and unexpected exceptions return HTTP `500`.
- `[courseOwnershipGuard.js:curriculumReadGuard]` — Validates `req.params.id` (`400`), allows admins immediately, returns `404` when Module/Lesson does not exist, and via `[courseOwnershipGuard.js:checkReadAccess]` / `[courseOwnershipGuard.js:checkStudentReadAccess]` returns `403` if no holder courses resolve, role is neither `'instructor'` nor `'student'`, instructor owns none of the holder courses, or student lacks an `Enrollment` in `{ user: userId, course: { $in: courseIds } }`; unexpected errors return HTTP `500`.
- `[enrollmentGuard.js:enrollmentGuard]` — Validates `req.params.id` against `[enrollmentGuard.js:OBJECT_ID_REGEX]` (`400`), allows admins without DB lookup, returns `404` if Course is missing, allows `'instructor'` only if `course.instructor` matches `req.user._id`, allows `'student'` only if `Enrollment.findOne({ user: req.user._id, course: courseId })` exists (`403` otherwise), denies all other roles with `403`, and returns `500` on unexpected errors.
- `[errorMiddleware.js:globalErrorHandler]` — Guards `if (res.headersSent) return next(err);`, normalizes duck-typed `err?.name === "MulterError"` (`LIMIT_FILE_SIZE` -> operational `413`; `LIMIT_UNEXPECTED_FILE` / `LIMIT_FILE_COUNT` / `LIMIT_FIELD_*` -> operational `400`) without importing `multer`, and defaults `statusCode` to `500` and `status` to `'error'`. In `NODE_ENV === 'development'`, returns full error details and stack; otherwise returns `statusCode`/`message` only when `isOperational` is truthy, else logs `url` sanitized via `sanitizeUrlForLog` (without `Cookie`/`Authorization` headers) and returns HTTP `500` `{ status: 'error', message: 'Something went very wrong!' }`.
- `[rateLimiter.js:*]` — All four limiters configure `standardHeaders: true` and `legacyHeaders: false`: `[rateLimiter.js:forgotPasswordLimiter]` (`3600000`ms / max `5`, `{ msg }`), `[rateLimiter.js:resetPasswordLimiter]` (`3600000`ms / max `10`, `{ msg }`), `[rateLimiter.js:changePasswordLimiter]` (`900000`ms / max `5`, `{ msg }`), `[rateLimiter.js:loginLimiter]` (`900000`ms / max `20`, `{ message }`).
- `[requestLogger.js:requestLogger]` — Skips `/favicon.ico` (ignoring query strings) and logs using custom `morgan` tokens `'id'`, `'user-id'` (default `'unauthenticated'`), `'client-ip'`, and `'cleanUrl'` (sanitized via `sanitizeUrlForLog` to strip query strings and redact `/reset-password/:token`), redacting `Authorization` and semicolon-separated `Cookie` pairs before writing to Winston.

## Side Effects
- `[authmiddleware.js:authenticateToken]` & `[authmiddleware.js:protect]` — Reads `User` via `User.findById(decoded.id)`, mutates `req.user` on success, logs failures via `logger.warn`, and writes HTTP `401`/`403`/`500` JSON responses.
- `[authmiddleware.js:authorize]` — Logs denials via `logger.warn` and sends HTTP `403` JSON responses.
- `[courseOwnershipGuard.js:authorizeParentCourse]`, `[courseOwnershipGuard.js:authorizeResourceMutation]`, `[courseOwnershipGuard.js:guardCourseMutation]`, `[courseOwnershipGuard.js:guardModuleCreate]`, `[courseOwnershipGuard.js:courseOwnershipGuard]`, `[courseOwnershipGuard.js:curriculumReadGuard]` — Query MongoDB (`Course`, `Module`, `Lesson`, `Enrollment`), attach `req.course` and `req.moduleDoc`/`req.lessonDoc` on mutation checks, log errors via `logger.error`, and send HTTP `400`/`403`/`404`/`500` JSON responses.
- `[enrollmentGuard.js:enrollmentGuard]` — Queries `Course.findById` and `Enrollment.findOne`, logs errors via `logger.error`, and sends HTTP `400`/`403`/`404`/`500` JSON responses.
- `[errorMiddleware.js:globalErrorHandler]` — Mutates `err.statusCode` and `err.status` if falsy, logs non-operational errors in non-development mode via `logger.error`, and writes the HTTP JSON error response.
- `[rateLimiter.js:*]` — Maintains per-IP request counters in `express-rate-limit` memory store, sets `RateLimit-*` headers, and returns HTTP `429` JSON responses when exceeded.
- `[requestLogger.js:assignId]` & `[requestLogger.js:requestLogger]` — Mutates `req.id = crypto.randomUUID()` and emits `logger.info` entries with `{ type: 'http_request' }`.

## Verification
- Run: `npm test` (from `backend/`)
