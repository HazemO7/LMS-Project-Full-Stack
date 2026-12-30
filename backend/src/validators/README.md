# Validators

## Overview
Defines Joi request-body schemas, the Express body validation middleware used by authentication, admin governance, and assessment routes, and Express 5-safe pure query-parameter parsers for instructor dashboard, pending-submissions, and course gradebook routes.

## Interface
- `[adminValidator.js:createStaffUserSchema]` — Joi schema for staff creation (`name`, `email`, `role`, `temporaryPassword`, `specialty`, `bio`, `sendEmail`).
- `[adminValidator.js:updateUserRoleSchema]` — Joi schema for updating user role (`role`).
- `[adminValidator.js:updateUserStatusSchema]` — Joi schema for updating user status (`isActive`, `unlock`).
- `[adminValidator.js:transferCourseSchema]` — Joi schema for course ownership transfer (`newInstructorId`).
- `[adminValidator.js:manualEnrollSchema]` — Joi schema for manual enrollment (`email`, `userId`).
- `[adminValidator.js:updatePlatformSettingsSchema]` — Joi schema for platform settings updates (`allowPublicRegistration`, `maxVideoSizeMB`, `maxDocumentSizeMB`, `maxImageSizeMB`).
- `[assessmentValidator.js:createQuizSchema]` — Joi schema for quiz creation (`course`, nullable `module`, `order`, `title`, `description`, `questions`, `timeLimitMinutes`, `passingScore`, `maxAttempts`, `shuffleQuestions`, `isPublished`).
- `[assessmentValidator.js:updateQuizSchema]` — Joi schema for quiz updates (forbids `course` via `Joi.any().forbidden()`; makes `questions`, `passingScore`, and metadata fields optional with `.min(1)`).
- `[assessmentValidator.js:submitQuizAttemptSchema]` — Joi schema for quiz attempt submissions (`answers[].questionId` and `answers[].selectedOptionIds[]` as 24-hex ObjectIds with `.unique("questionId")`).
- `[assessmentValidator.js:createAssignmentSchema]` — Joi schema for assignment creation (`course`, nullable `module`, `order`, `title`, `instructions`, `attachments`, `maxPoints`, `dueDate`, `allowLateSubmission`, `isPublished`).
- `[assessmentValidator.js:updateAssignmentSchema]` — Joi schema for assignment updates (forbids `course` via `Joi.any().forbidden()`; makes all mutable fields optional with `.min(1)`).
- `[assessmentValidator.js:upsertSubmissionSchema]` — Joi schema for student assignment submissions (`text`, `http:`/`https:` `externalUrl`, `files` 24-hex ObjectId array without pre-dedup `.max(5)`).
- `[assessmentValidator.js:gradeSubmissionSchema]` — Joi schema for instructor grading/resubmission requests (`status` in `["graded", "resubmit_requested"]`, conditional `score`/`feedback`, optional `expectedSubmissionCount`).
- `[authValidator.js:registerSchema]` — Joi schema for user registration (`name`, `email`, `password`).
- `[authValidator.js:loginSchema]` — Joi schema for login (`email`, `password`).
- `[authValidator.js:forgotPasswordSchema]` — Joi schema for forgot-password requests (`email`).
- `[authValidator.js:resetPasswordSchema]` — Joi schema for password reset (`password`).
- `[authValidator.js:changePasswordSchema]` — Joi schema for password change (`currentPassword`, `newPassword`).
- `[authValidator.js:googleAuthSchema]` — Joi schema for `POST /api/auth/google` and `POST /api/auth/google/link` (`credential`, trimmed string `10..4096`).
- `[authValidator.js:validateRequest]` — Express middleware factory `(schema) => (req, res, next)` validating `req.body`.
- `[fileUploadValidator.js:presignUploadSchema]` — Joi schema for direct S3 `presign` requests (`courseId`, `originalName`, integer `size >= 1`, optional `mimeType`).
- `[fileUploadValidator.js:completeUploadSchema]` — Joi schema for direct S3 `complete` requests (`uploadTicket`).
- `[fileUploadValidator.js:validateUploadBody]` — Express middleware validating `req.body` and responding with `400 { status: "fail", message }` on failure.
- `[gradebookValidator.js:ALLOWED_GRADEBOOK_SORTS]` — Frozen array of allowed sort keys (`["enrolled_desc", "enrolled_asc", "name_asc", "name_desc"]`).
- `[gradebookValidator.js:gradebookQuerySchema]` — Joi query schema for course gradebook reads (`page` integer `>= 1` default `1`, `limit` integer `1..100` default `25`, `search` trimmed string `max(100)` allowing `""` default `""`, `sort` valid `ALLOWED_GRADEBOOK_SORTS` default `"enrolled_desc"`).
- `[gradebookValidator.js:parseGradebookQuery]` — Pure Express 5-safe query parser `(rawQuery) => parsedQuery` validating against `gradebookQuerySchema`.
- `[instructorValidator.js:dashboardQuerySchema]` — Joi query schema for instructor dashboard (`scope` in `["mine", "all"]` default `"mine"`, `status` in `["all", "published", "draft", "archived"]` default `"all"`, `page` integer `>= 1` default `1`, `limit` integer `1..100` default `25`).
- `[instructorValidator.js:pendingSubmissionsQuerySchema]` — Joi query schema for instructor pending submissions (`scope` in `["mine", "all"]` default `"mine"`, optional `courseId` trimmed `.empty("")` 24-hex lowercase ObjectId, `page` integer `>= 1` default `1`, `limit` integer `1..100` default `25`).
- `[instructorValidator.js:parseDashboardQuery]` & `[instructorValidator.js:parsePendingSubmissionsQuery]` — Pure Express 5-safe query parsers `(rawQuery) => parsedQuery` backed by `parseQueryWithSchema`.
- `[userValidator.js:requestEmailChangeSchema]`, `[userValidator.js:avatarPresignSchema]`, `[userValidator.js:validateProfileFields]`, `[userValidator.js:EMAIL_REGEX]` — Joi schemas and field validator for verified email changes, S3 avatar presign requests, and editable profile fields (`name` `2..100`, `specialty` `<= 100`, `bio` `<= 500`, `location` `<= 100`, `http:`/`https:` `socialLinks.{website,github,linkedin}` `<= 300`).

## Invariants
- `[adminValidator.js:optionalPasswordMethod]` — When non-empty, `temporaryPassword` must not exceed `72` UTF-8 bytes (`Buffer.byteLength(value, "utf8") > 72` fails) and must pass `validatePasswordPolicy(value)`.
- `[adminValidator.js:createStaffUserSchema]` — Requires trimmed `name` (`2..80`), trimmed `email`; restricts `role` to `"student"`, `"instructor"`, `"admin"`, `"super_admin"` (default `"instructor"`); caps `specialty` (`120`) and `bio` (`1000`); defaults `sendEmail` to `true`.
- `[adminValidator.js:updateUserRoleSchema]` — Requires `role` in `["student", "instructor", "admin", "super_admin"]`.
- `[adminValidator.js:updateUserStatusSchema]` — Requires at least one of `isActive` or `unlock` (`.or("isActive", "unlock")`).
- `[adminValidator.js:transferCourseSchema]` — Requires `newInstructorId` as a 24-character hex string.
- `[adminValidator.js:manualEnrollSchema]` — Requires at least one of `email` (trimmed email) or `userId` (24-character hex string).
- `[adminValidator.js:updatePlatformSettingsSchema]` — Requires at least one field (`.min(1)`) and enforces integer bounds: `maxVideoSizeMB` (`10..2048`), `maxDocumentSizeMB` (`1..250`), `maxImageSizeMB` (`1..50`).
- `[assessmentValidator.js:createQuizSchema]` & `[assessmentValidator.js:updateQuizSchema]` — Require a JSON body (`.required()`), enforce 24-hex ObjectIds, question counts (`1..100`), option counts (`2..6`), integer points (`1..100`), `timeLimitMinutes` (`1..300` or `null`), `passingScore` (`0..100`), `maxAttempts` (`0..100`), strip client-supplied question/option `_id`s via `stripUnknown: true`, and `updateQuizSchema` explicitly forbids `course` (`400`).
- `[assessmentValidator.js:submitQuizAttemptSchema]` — Requires a JSON body (`.required()`, accepting `{}` with default `answers: []`), validates `answers` (`.max(100)`), `questionId`, and `selectedOptionIds[]` (`.max(20)`) as 24-hex lowercase ObjectIds, and rejects duplicate `questionId` entries via `.unique("questionId")`.
- `[assessmentValidator.js:createAssignmentSchema]`, `[assessmentValidator.js:updateAssignmentSchema]`, `[assessmentValidator.js:upsertSubmissionSchema]`, `[assessmentValidator.js:gradeSubmissionSchema]` — Enforce 24-hex ObjectIds, `maxPoints` (`1..1000`), `course: Joi.any().forbidden()` on updates, `isHttpOrHttpsUrl` on non-empty `externalUrl`, pre-dedup `files` ObjectId items (deduped & capped at 5 in `submissionMediaService`), required numeric `score` (`0..1000`) when `status === "graded"` (with `feedback` optional so score-only updates preserve existing feedback), and non-empty trimmed `feedback` when `status === "resubmit_requested"`.
- `[authValidator.js:passwordMethod]` — Enforces `!isPasswordOverByteLimit(value)` (<= 72 bytes) and `validatePasswordPolicy(value)` on `registerSchema.password`, `resetPasswordSchema.password`, and `changePasswordSchema.newPassword`.
- `[authValidator.js:validateRequest]` — Validates `req.body` with `{ abortEarly: false, stripUnknown: true }`; invalid payloads never reach `next()`.
- `[instructorValidator.js:parseDashboardQuery]` & `[instructorValidator.js:parsePendingSubmissionsQuery]` — Validate `rawQuery || {}` with `{ abortEarly: false, stripUnknown: true }`, normalize empty `courseId: ""` to `undefined` on pending submissions, throw `AppError(message, 400)` joining Joi error details on failure, and return a new validated object without mutating `req.query` (Express 5-safe).
- `[gradebookValidator.js:parseGradebookQuery]` — Validates `rawQuery || {}` with `{ abortEarly: false, stripUnknown: true }`, throws `AppError(message, 400)` joining Joi error details on failure, and returns a new validated object without mutating `req.query` (Express 5-safe).

## Side Effects
- `[authValidator.js:validateRequest]` — Responds with HTTP `400` JSON `{ msg: ... }` on validation failure; mutates `req.body = value` (applying Joi defaults/coercions and stripping unknown keys) on success before calling `next()`.
- `[instructorValidator.js:parseDashboardQuery]`, `[instructorValidator.js:parsePendingSubmissionsQuery]`, & `[gradebookValidator.js:parseGradebookQuery]` — None (pure parsers; never mutate `req.query`).

## Verification
- Run: `npm test` (from `backend/`)
