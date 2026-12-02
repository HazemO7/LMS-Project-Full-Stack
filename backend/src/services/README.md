# Services

## Overview
Implements core domain services for admin governance operations, curriculum synchronization, authentication token/password rotation, audit logging, SMTP/mocked email delivery, and distributed MongoDB governance locking with optional transaction fencing.

## Interface
- `[adminGovernanceHelper.js:USER_SAFE_PROJECTION]` — Projection string excluding `password`, `tokenVersion`, `resetPasswordToken`, `resetPasswordExpire`, and `resetPasswordTokenCreatedAt`.
- `[adminGovernanceHelper.js:isValidObjectId]`, `[adminGovernanceHelper.js:escapeRegex]`, `[adminGovernanceHelper.js:parsePagination]`, `[adminGovernanceHelper.js:sanitizeUser]`, `[adminGovernanceHelper.js:isPrivilegedRole]`, `[adminGovernanceHelper.js:buildUserFilterQuery]`, `[adminGovernanceHelper.js:fetchUsersByCursor]` — Query, pagination, sanitization, and filter helpers.
- `[adminGovernanceHelper.js:resolveActiveActor]`, `[adminGovernanceHelper.js:executeUserRoleUpdate]`, `[adminGovernanceHelper.js:executeUserStatusUpdate]`, `[adminGovernanceHelper.js:executeUserDeletion]`, `[adminGovernanceHelper.js:executeCourseTransfer]`, `[adminGovernanceHelper.js:dispatchOnboardingEmail]`, `[adminGovernanceHelper.js:createStaffAccountRecord]`, `[adminGovernanceHelper.js:buildSettingsUpdatePayload]` — Admin governance execution helpers.
- `[auditService.js:recordAudit]` — Async `({ req, action, targetType, targetId = null, metadata = {} }) => Promise<AuditLog | null>`.
- `[authService.js:generateResetToken]`, `[authService.js:hashToken]`, `[authService.js:verifyPasswordChanged]`, `[authService.js:buildTokenVersionFilter]`, `[authService.js:replaceUserPassword]` — Password reset token and optimistic-concurrency password replacement helpers.
- `[curriculumService.js:PUBLIC_INSTRUCTOR_FIELDS]` — Constant `"name specialty bio"`.
- `[curriculumService.js:isValidObjectId]`, `[curriculumService.js:parseIdList]`, `[curriculumService.js:resolveCurriculumActor]` — Curriculum ID validation, deduplication, and actor resolution helpers.
- `[curriculumService.js:executeCourseUpdate]`, `[curriculumService.js:executeCourseDelete]`, `[curriculumService.js:executeModuleCreate]`, `[curriculumService.js:executeModuleUpdate]`, `[curriculumService.js:executeModuleDelete]` — Transactional curriculum mutation and cleanup executors.
- `[emailService.js:escapeHtml]`, `[emailService.js:sendPasswordResetEmail]`, `[emailService.js:sendStaffOnboardingEmail]` — HTML escaping and SMTP/mocked email delivery functions.
- `[governanceLockService.js:afterTransactionCommit]`, `[governanceLockService.js:runOptionalTransaction]`, `[governanceLockService.js:withGovernanceLock]`, `[governanceLockService.js:withSuperAdminLock]` — Lease-based MongoDB lock, fenced transaction, and post-commit callback helpers.

## Invariants
- `[adminGovernanceHelper.js:resolveActiveActor]` — Requires existing (`401`), active (`isActive !== false`, `403` `ACCOUNT_SUSPENDED`) actor holding `'super_admin'` when `requireSuperAdmin` is true or in `PRIVILEGED_ROLES` (`'admin'`, `'super_admin'`) otherwise (`403`).
- `[adminGovernanceHelper.js:executeUserRoleUpdate]` & `[adminGovernanceHelper.js:executeUserStatusUpdate]` — `'admin'` actors cannot modify or assign privileged roles (enforced via pre-check and atomic filter `role: { $nin: ['admin', 'super_admin'] }`); self-suspension and demoting/suspending the last active `'super_admin'` are forbidden (`400`).
- `[adminGovernanceHelper.js:executeUserDeletion]` & `[adminGovernanceHelper.js:executeCourseTransfer]` — Require `'super_admin'` actor; forbid self-deletion, deleting the last or last active `'super_admin'`, deleting users who own courses, or transferring a course to an inactive/ineligible or unchanged instructor.
- `[adminGovernanceHelper.js:createStaffAccountRecord]` — Rejects `temporaryPassword` over `72` UTF-8 bytes, normalizes email, and sets `isActive: true` and `mustChangePassword: true`.
- `[auditService.js:recordAudit]` — No-ops returning `null` if `req?.user?._id` is absent and swallows errors returning `null`.
- `[authService.js:generateResetToken]`, `[authService.js:verifyPasswordChanged]`, `[authService.js:buildTokenVersionFilter]`, `[authService.js:replaceUserPassword]` — Uses 32-byte hex tokens with SHA-256 hashing; compares `jwtTimestamp < parseInt(passwordChangedAt.getTime() / 1000, 10)`; enforces optimistic concurrency on `user._id` and `user.tokenVersion ?? 0` before incrementing `tokenVersion`.
- `[curriculumService.js:resolveCurriculumActor]` — Requires active user in `CURRICULUM_ROLES` (`"instructor"`, `"admin"`, `"super_admin"`).
- `[curriculumService.js:assertCallerCanAttachModules]`, `[curriculumService.js:authorizeModuleCourseOnCreate]`, `[curriculumService.js:canActorMutateModule]`, `[curriculumService.js:assertCallerCanAttachLessons]` — Enforce non-admin course ownership across attached/unlinked modules and lessons (`403`), rejecting missing references (`404`) or invalid ObjectIds (`400`).
- `[curriculumService.js:deleteCourseModulesAndLessons]` & `[curriculumService.js:executeModuleDelete]` — Reject deletion with `409` conflict when target modules or lessons are shared by other courses or modules.
- `[emailService.js:createTransporter]`, `[emailService.js:sendPasswordResetEmail]`, `[emailService.js:sendStaffOnboardingEmail]` — Enables SMTP only when `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, and `SMTP_PASS` are all set (`secure: portNum === 465`, `requireTLS: portNum !== 465`), escapes HTML via `[emailService.js:escapeHtml]`, and throws `503` `AppError` if `transporter.sendMail` fails.
- `[governanceLockService.js:resolveLockOptions]`, `[governanceLockService.js:runFencedTransaction]`, `[governanceLockService.js:canUseStandaloneForTopology]`, `[governanceLockService.js:afterTransactionCommit]`, `[governanceLockService.js:withSuperAdminLock]` — Defaults to `leaseMs: 10000` and `timeoutMs: 5000` (throws `409` `AppError` on timeout/fencing failure), prohibits standalone non-transactional fallback in `NODE_ENV === 'production'`, clears queued post-commit callbacks on transaction retry, and serializes under lock key `'super_admin_mutation'`.

## Side Effects
- `[adminGovernanceHelper.js:*]` — Reads/updates/deletes `User`, `Course`, `Enrollment`, and `Progress` in MongoDB, hashes passwords with `bcrypt` (cost `10`), emits `AuditLog` entries via `recordAudit`, dispatches onboarding emails via `sendStaffOnboardingEmail`, and logs onboarding email delivery failures via `[adminGovernanceHelper.js:dispatchOnboardingEmail]` (`logger.warn`).
- `[auditService.js:recordAudit]` — Inserts an `AuditLog` document in MongoDB and schedules `logger.info` via `afterTransactionCommit` (or logs errors via `logger.error`).
- `[authService.js:replaceUserPassword]` — Updates `User` (`$set` password, `passwordChangedAt`, `mustChangePassword: false`; `$inc` `tokenVersion: 1`; optional `$unset` reset token fields).
- `[curriculumService.js:*]` — Mutates/deletes `Course`, `Module`, `Lesson`, `Enrollment`, and `Progress` documents in MongoDB to preserve parent-child links and clean up orphaned progress.
- `[emailService.js:sendPasswordResetEmail]` & `[emailService.js:sendStaffOnboardingEmail]` — Logs email metadata when SMTP is unconfigured (returning `{ mocked: true }` for onboarding) or transmits via `nodemailer` `transporter.sendMail` and logs via `logger.info`/`logger.error`.
- `[governanceLockService.js:mongoose.set]` & `[governanceLockService.js:withGovernanceLock]` — Mutates global Mongoose `transactionAsyncLocalStorage = true` on import, manages `GovernanceLock` documents, executes `mongoose.connection.transaction`, and logs warnings/errors via `logger.warn`/`logger.error`.

## Verification
- Run: `npm test` (from `backend/`)
