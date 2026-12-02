# Models

## Overview
Defines all Mongoose schemas, validation rules, indexes, and model methods backing MongoDB persistence for users, courses, curriculum modules/lessons, enrollments, progress tracking, governance locks, audit logs, and platform settings.

## Interface
- `[AuditLog.js:AuditLog]` — Model `'AuditLog'` (`timestamps: true`): `actor` (ObjectId, ref `'User'`, required), `action` (String, required, enum: `['USER_CREATED', 'ROLE_UPDATED', 'USER_STATUS_CHANGED', 'USER_UNLOCKED', 'USER_DELETED', 'COURSE_TRANSFERRED', 'ENROLLMENT_ADDED', 'ENROLLMENT_REMOVED', 'SETTINGS_UPDATED']`), `targetType` (String, required, enum: `['User', 'Course', 'Enrollment', 'PlatformSettings']`), `targetId` (ObjectId, default `null`), `metadata` (Mixed, default `{}`), `ip` (String, default `''`).
- `[Course.js:Course]` — Model `'Course'` (`timestamps: true`): `modules` (`[ObjectId]`, ref `'Module'`), `title` (String, required), `description` (String, required), `instructor` (ObjectId, ref `'User'`).
- `[Enrollment.js:enrollmentSchema]` — Model `'Enrollment'` (`timestamps: true`): `user` (ObjectId, ref `'User'`, required), `course` (ObjectId, ref `'Course'`, required), `enrolledAt` (Date, default `Date.now`).
- `[GovernanceLock.js:GovernanceLock]` — Model `'GovernanceLock'` (`timestamps: true`): `_id` (String, required), `ownerToken` (String, default `null`), `expiresAt` (Date, default `() => new Date(0)`).
- `[Lesson.js:Lesson]` — Model `'Lesson'` (`timestamps: true`): `module` (ObjectId, ref `'Module'`, default `null`), `order` (Number, default `0`), `title` (String, required), `description` (String, required), `content` (String, required), `videoUrl` (String, optional).
- `[Module.js:Module]` — Model `'Module'` (`timestamps: true`): `course` (ObjectId, ref `'Course'`, default `null`), `order` (Number, default `0`), `lesson` (`[ObjectId]`, ref `'Lesson'`), `title` (String, required), `description` (String, required), `content` (String, required).
- `[PlatformSettings.js:PlatformSettings]` — Model `'PlatformSettings'` (`timestamps: true`): `singletonKey` (String, default `'default'`, unique), `allowPublicRegistration` (Boolean, default `true`), `maxVideoSizeMB` (Number, default `250`, min `10`, max `2048`), `maxDocumentSizeMB` (Number, default `25`, min `1`, max `250`), `maxImageSizeMB` (Number, default `10`, min `1`, max `50`), `updatedBy` (ObjectId, ref `'User'`, default `null`).
- `[PlatformSettings.js:getSingleton]` — Static method `PlatformSettings.getSingleton()` returning the singleton settings document.
- `[Progress.js:progressSchema]` — Model `'Progress'` (`timestamps: true`): `user` (ObjectId, ref `'User'`, required), `course` (ObjectId, ref `'Course'`, required), `lesson` (ObjectId, ref `'Lesson'`, required), `completed` (Boolean, default `false`).
- `[User.js:User]` — Model `'User'` (`timestamps: true`): `name` (String, required), `email` (String, required, unique), `password` (String, required), `role` (String, enum: `['super_admin', 'admin', 'instructor', 'student']`, default `'student'`), `isActive` (Boolean, default `true`), `mustChangePassword` (Boolean, default `false`), `specialty` (String, trim, default `''`), `bio` (String, trim, default `''`), `createdBy` (ObjectId, ref `'User'`, default `null`), `resetPasswordToken` (String), `resetPasswordExpire` (Date), `resetPasswordTokenCreatedAt` (Date), `passwordChangedAt` (Date), `tokenVersion` (Number, default `0`), `loginAttempts` (Number, default `0`), `lockUntil` (Date, default `null`).
- `[User.js:isLocked]` — Instance method `userSchema.methods.isLocked()` returning boolean `!!(this.lockUntil && this.lockUntil > Date.now())`.
- `[User.js:resetLoginAttempts]` — Instance method `userSchema.methods.resetLoginAttempts()`.

## Invariants
- `[AuditLog.js:auditLogSchema]` — Defines indexes on `{ createdAt: -1 }` and `{ action: 1, createdAt: -1 }`; no TTL or unique indexes. `[AuditLog.js:action]` and `[AuditLog.js:targetType]` are required and enum-constrained.
- `[Course.js:courseSchema]`, `[Lesson.js:lessonSchema]`, `[Module.js:moduleSchema]` — Define required curriculum fields (`title`, `description`, plus `content` on `Lesson`/`Module`); no explicit custom indexes, unique constraints, or TTL indexes.
- `[Enrollment.js:enrollmentSchema]` — Enforces compound unique index `{ user: 1, course: 1 }` (`{ unique: true }`) preventing duplicate enrollments per user/course; `user` and `course` are required; no TTL index.
- `[GovernanceLock.js:governanceLockSchema]` — Requires string `_id` as the explicit lock key; no additional indexes or TTL indexes.
- `[PlatformSettings.js:singletonKey]` — Enforces `unique: true` on `singletonKey` (`default: 'default'`); size bounds are enforced (`maxVideoSizeMB` 10..2048, `maxDocumentSizeMB` 1..250, `maxImageSizeMB` 1..50).
- `[Progress.js:progressSchema]` — Enforces compound unique index `{ user: 1, lesson: 1 }` (`{ unique: true }`) limiting progress to one document per user/lesson; `user`, `course`, and `lesson` are required; no TTL index.
- `[User.js:email]` & `[User.js:role]` & `[User.js:isLocked]` — `email` has a unique index (`unique: true, required: true`, no TTL index); `role` is restricted to `['super_admin', 'admin', 'instructor', 'student']`; `isLocked()` evaluates `true` iff `lockUntil` is truthy and greater than `Date.now()`.

## Side Effects
- `[AuditLog.js:AuditLog]`, `[Course.js:Course]`, `[Enrollment.js:enrollmentSchema]`, `[GovernanceLock.js:GovernanceLock]`, `[Lesson.js:Lesson]`, `[Module.js:Module]`, `[PlatformSettings.js:PlatformSettings]`, `[Progress.js:progressSchema]`, `[User.js:User]` — Register Mongoose models via `mongoose.model(...)` on module import.
- `[PlatformSettings.js:getSingleton]` — Upserts `{ singletonKey: 'default' }` in MongoDB via `findOneAndUpdate(..., { $setOnInsert: { singletonKey: 'default' } }, { returnDocument: 'after', upsert: true })`, falling back to `findOne` on duplicate-key error code `11000`.
- `[User.js:resetLoginAttempts]` — Mutates in-memory document fields `this.loginAttempts = 0` and `this.lockUntil = null`.

## Verification
- Run: `npm test` (from `backend/`)
