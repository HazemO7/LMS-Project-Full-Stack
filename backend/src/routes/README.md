# Routes

## Overview
Defines all Express routers mapping HTTP endpoints to validation middleware, rate limiters, authentication/authorization guards, and controller handlers across admin, assignment, auth, course (including gradebook), file (media), instructor, lesson, module, progress, quiz, and user domains.

## Interface
- `[adminRoutes.js:module.exports]` — Express router mounted with router-level `[adminRoutes.js:router.use]` (`protect`, `authorize("super_admin", "admin")`):
  - `GET /stats` -> `adminController.getStats` (`[adminRoutes.js:router.get("/stats")]`)
  - `GET /users` -> `adminController.getUsers` (`[adminRoutes.js:router.get("/users")]`)
  - `POST /users` -> `[validateRequest(createStaffUserSchema)]` -> `adminController.createStaffUser` (`[adminRoutes.js:router.post("/users")]`)
  - `PATCH /users/:id/role` -> `[validateRequest(updateUserRoleSchema)]` -> `adminController.updateUserRole` (`[adminRoutes.js:router.patch("/users/:id/role")]`)
  - `PATCH /users/:id/status` -> `[validateRequest(updateUserStatusSchema)]` -> `adminController.updateUserStatus` (`[adminRoutes.js:router.patch("/users/:id/status")]`)
  - `GET /courses` -> `adminController.getAdminCourses` (`[adminRoutes.js:router.get("/courses")]`)
  - `GET /courses/:id/enrollments` -> `adminController.getCourseEnrollments` (`[adminRoutes.js:router.get("/courses/:id/enrollments")]`)
  - `POST /courses/:id/enrollments` -> `[validateRequest(manualEnrollSchema)]` -> `adminController.manualEnrollUser` (`[adminRoutes.js:router.post("/courses/:id/enrollments")]`)
  - `DELETE /courses/:id/enrollments/:userId` -> `adminController.manualUnenrollUser` (`[adminRoutes.js:router.delete("/courses/:id/enrollments/:userId")]`)
  - `DELETE /users/:id` -> `[authorize("super_admin")]` -> `adminController.deleteUser` (`[adminRoutes.js:router.delete("/users/:id")]`)
  - `PATCH /courses/:id/transfer` -> `[authorize("super_admin"), validateRequest(transferCourseSchema)]` -> `adminController.transferCourseOwnership` (`[adminRoutes.js:router.patch("/courses/:id/transfer")]`)
  - `GET /settings` -> `[authorize("super_admin")]` -> `adminController.getPlatformSettings` (`[adminRoutes.js:router.get("/settings")]`)
  - `PUT /settings` -> `[authorize("super_admin"), validateRequest(updatePlatformSettingsSchema)]` -> `adminController.updatePlatformSettings` (`[adminRoutes.js:router.put("/settings")]`)
  - `GET /audit-logs` -> `[authorize("super_admin")]` -> `adminController.getAuditLogs` (`[adminRoutes.js:router.get("/audit-logs")]`)
- `[assignmentRoutes.js:module.exports]` — Express router exposing assignment & submission endpoints:
  - `PATCH /submissions/:submissionId/grade` -> `[protect, authorize("super_admin", "admin", "instructor"), validateRequest(gradeSubmissionSchema)]` -> `assignmentController.gradeSubmission`
  - `POST /` -> `[protect, authorize("super_admin", "admin", "instructor"), validateRequest(createAssignmentSchema)]` -> `assignmentController.createAssignment`
  - `GET /:id` -> `[protect]` -> `assignmentController.getAssignmentById`
  - `PUT /:id` -> `[protect, authorize("super_admin", "admin", "instructor"), validateRequest(updateAssignmentSchema)]` -> `assignmentController.updateAssignment`
  - `DELETE /:id` -> `[protect, authorize("super_admin", "admin", "instructor")]` -> `assignmentController.deleteAssignment`
  - `PUT /:id/submission` -> `[protect, authorize("student"), validateRequest(upsertSubmissionSchema)]` -> `assignmentController.upsertSubmission`
  - `GET /:id/submissions` -> `[protect, authorize("super_admin", "admin", "instructor")]` -> `assignmentController.listSubmissions`
- `[authRouters.js:module.exports]` — Express router exposing authentication and Google OAuth endpoints:
  - `GET /providers` -> `getAuthProviders` (`[authRouters.js:router.get("/providers")]`)
  - `POST /register` -> `[validateRequest(registerSchema)]` -> `register` (`[authRouters.js:router.post("/register")]`)
  - `POST /login` -> `[loginLimiter, validateRequest(loginSchema)]` -> `login` (`[authRouters.js:router.post("/login")]`)
  - `POST /google` -> `[loginLimiter, validateRequest(googleAuthSchema)]` -> `googleAuth` (`[authRouters.js:router.post("/google")]`)
  - `POST /google/link` -> `[protect, changePasswordLimiter, validateRequest(googleAuthSchema)]` -> `linkGoogleAccount` (`[authRouters.js:router.post("/google/link")]`)
  - `DELETE /google/link` -> `[protect, changePasswordLimiter]` -> `unlinkGoogleAccount` (`[authRouters.js:router.delete("/google/link")]`)
  - `POST /logout` -> `logout` (`[authRouters.js:router.post("/logout")]`)
  - `POST /forgot-password` -> `[forgotPasswordLimiter, validateRequest(forgotPasswordSchema)]` -> `forgotPassword` (`[authRouters.js:router.post("/forgot-password")]`)
  - `PUT /reset-password/:token` -> `[resetPasswordLimiter, validateRequest(resetPasswordSchema)]` -> `resetPassword` (`[authRouters.js:router.put("/reset-password/:token")]`)
  - `PUT /change-password` -> `[protect, changePasswordLimiter, validateRequest(changePasswordSchema)]` -> `changePassword` (`[authRouters.js:router.put("/change-password")]`)
- `[courseRoutes.js:module.exports]` — Express router exposing course & student enrollment endpoints:
  - `POST /` -> `[protect, authorize("super_admin", "admin", "instructor")]` -> `courseController.createCourse` (`[courseRoutes.js:router.post("/")]`)
  - `GET /` -> `[optionalProtect]` -> `courseController.getCourses` (`[courseRoutes.js:router.get("/")]`)
  - `GET /:id/full` -> `[protect, enrollmentGuard]` -> `courseController.getCourseByIdFull` (`[courseRoutes.js:router.get("/:id/full")]`)
  - `GET /:id/quizzes` -> `[protect, enrollmentGuard]` -> `quizController.listCourseQuizzes` (`[courseRoutes.js:router.get("/:id/quizzes")]`)
  - `GET /:id/assignments` -> `[protect, enrollmentGuard]` -> `assignmentController.listCourseAssignments` (`[courseRoutes.js:router.get("/:id/assignments")]`)
  - `GET /:id/gradebook/export` -> `[protect, authorize("super_admin", "admin", "instructor"), gradebookExportLimiter]` -> `gradebookController.exportCourseGradebookCsv` (`[courseRoutes.js:router.get("/:id/gradebook/export")]`)
  - `GET /:id/gradebook` -> `[protect, authorize("super_admin", "admin", "instructor")]` -> `gradebookController.getCourseGradebook` (`[courseRoutes.js:router.get("/:id/gradebook")]`)
  - `GET /:id` -> `[protect]` -> `courseController.getCourseById` (`[courseRoutes.js:router.get("/:id")]`)
  - `PUT /:id` -> `[protect, authorize("super_admin", "admin", "instructor"), courseOwnershipGuard("course")]` -> `courseController.updateCourse` (`[courseRoutes.js:router.put("/:id")]`)
  - `DELETE /:id` -> `[protect, authorize("super_admin", "admin", "instructor"), courseOwnershipGuard("course")]` -> `courseController.deleteCourse` (`[courseRoutes.js:router.delete("/:id")]`)
  - `POST /:id/enroll` -> `[protect, authorize("student")]` -> `enrollmentController.enrollCourse` (`[courseRoutes.js:router.post("/:id/enroll")]`)
- `[fileRoutes.js:module.exports]` — Express router exposing protected media, direct-to-S3 upload, private submission uploads, & public thumbnail endpoints:
  - `GET /config` -> `[protect]` -> `fileController.getUploadConfig` (`[fileRoutes.js:router.get("/config")]`)
  - `POST /presign` -> `[protect, authorize("super_admin", "admin", "instructor"), uploadLimiter, validateUploadBody(presignUploadSchema)]` -> `fileController.presignUpload` (`[fileRoutes.js:router.post("/presign")]`)
  - `POST /complete` -> `[protect, authorize("super_admin", "admin", "instructor"), uploadCompleteLimiter, validateUploadBody(completeUploadSchema)]` -> `fileController.completeUpload` (`[fileRoutes.js:router.post("/complete")]`)
  - `POST /submission-presign` -> `[protect, authorize("student"), submissionUploadLimiter, validateUploadBody(presignUploadSchema)]` -> `fileController.presignSubmissionUpload` (`[fileRoutes.js:router.post("/submission-presign")]`)
  - `POST /submission-complete` -> `[protect, authorize("student"), submissionCompleteLimiter, validateUploadBody(completeUploadSchema)]` -> `fileController.completeSubmissionUpload` (`[fileRoutes.js:router.post("/submission-complete")]`)
  - `POST /upload` -> `[protect, authorize("super_admin", "admin", "instructor"), uploadLimiter, uploadPrecheckMiddleware]` -> `fileController.uploadFile` (`[fileRoutes.js:router.post("/upload")]`)
  - `POST /submission-upload` -> `[protect, authorize("student"), submissionUploadLimiter, uploadPrecheckMiddleware.createUploadPrecheck({ mode: "submission" })]` -> `fileController.uploadSubmissionFile` (`[fileRoutes.js:router.post("/submission-upload")]`)
  - `POST /session` -> `[protect, mediaSessionLimiter]` -> `fileController.createMediaSession` (`[fileRoutes.js:router.post("/session")]`)
  - `GET /:id` -> `fileController.getFile` (`[fileRoutes.js:router.get("/:id")]`)
  - `DELETE /:id` -> `[protect, authorize("super_admin", "admin", "instructor", "student")]` -> `fileController.deleteFile` (`[fileRoutes.js:router.delete("/:id")]`)
- `[instructorRoutes.js:module.exports]` — Express router mounted at `/api/instructor` with router-level `[instructorRoutes.js:router.use]` (`protect`, `authorize("super_admin", "admin", "instructor")`):
  - `GET /dashboard` -> `instructorController.getDashboard` (`[instructorRoutes.js:router.get("/dashboard")]`)
  - `GET /pending-submissions` -> `instructorController.getPendingSubmissions` (`[instructorRoutes.js:router.get("/pending-submissions")]`)
- `[lessonRoutes.js:module.exports]` — Express router exposing lesson endpoints:
  - `POST /` -> `[protect, authorize("super_admin", "admin", "instructor"), courseOwnershipGuard("lesson")]` -> `lessonController.createLesson` (`[lessonRoutes.js:router.post("/")]`)
  - `GET /` -> `[protect, authorize("super_admin", "admin")]` -> `lessonController.getLessons` (`[lessonRoutes.js:router.get("/")]`)
  - `GET /:id` -> `[protect, curriculumReadGuard("lesson")]` -> `lessonController.getLessonById` (`[lessonRoutes.js:router.get("/:id")]`)
  - `PUT /:id` -> `[protect, authorize("super_admin", "admin", "instructor"), courseOwnershipGuard("lesson")]` -> `lessonController.updateLesson` (`[lessonRoutes.js:router.put("/:id")]`)
  - `DELETE /:id` -> `[protect, authorize("super_admin", "admin", "instructor"), courseOwnershipGuard("lesson")]` -> `lessonController.deleteLesson` (`[lessonRoutes.js:router.delete("/:id")]`)
- `[moudleRoutes.js:module.exports]` — Express router exposing module endpoints (filename `moudleRoutes.js`):
  - `POST /` -> `[protect, authorize("super_admin", "admin", "instructor"), courseOwnershipGuard("module")]` -> `moduleController.createModule` (`[moudleRoutes.js:router.post("/")]`)
  - `GET /` -> `[protect, authorize("super_admin", "admin")]` -> `moduleController.getModules` (`[moudleRoutes.js:router.get("/")]`)
  - `GET /:id` -> `[protect, curriculumReadGuard("module")]` -> `moduleController.getModuleById` (`[moudleRoutes.js:router.get("/:id")]`)
  - `PUT /:id` -> `[protect, authorize("super_admin", "admin", "instructor"), courseOwnershipGuard("module")]` -> `moduleController.updateModule` (`[moudleRoutes.js:router.put("/:id")]`)
  - `DELETE /:id` -> `[protect, authorize("super_admin", "admin", "instructor"), courseOwnershipGuard("module")]` -> `moduleController.deleteModule` (`[moudleRoutes.js:router.delete("/:id")]`)
- `[progressRoutes.js:module.exports]` — Legacy Express router (required in `app.js` without `app.use` mounting; active progress endpoints are mounted directly in `app.js` at `POST /api/lessons/:id/complete` and `GET /api/courses/:id/progress` with `[protect, authorize("student")]` -> `progressController.completeLesson` / `progressController.getCourseProgress`):
  - `POST /:id/complete` -> `[protect]` -> `progressController.completeLesson` (`[progressRoutes.js:router.post("/:id/complete")]`)
  - `GET /:id` -> `[protect]` -> `progressController.getCourseProgress` (`[progressRoutes.js:router.get("/:id")]`)
- `[quizRoutes.js:module.exports]` — Express router exposing quiz and attempt endpoints:
  - `POST /attempts/:attemptId/submit` -> `[protect, authorize("student"), validateRequest(submitQuizAttemptSchema)]` -> `quizController.submitAttempt` (`[quizRoutes.js:router.post("/attempts/:attemptId/submit")]`)
  - `GET /attempts/:attemptId` -> `[protect]` -> `quizController.getAttempt` (`[quizRoutes.js:router.get("/attempts/:attemptId")]`)
  - `POST /` -> `[protect, authorize("super_admin", "admin", "instructor"), validateRequest(createQuizSchema)]` -> `quizController.createQuiz` (`[quizRoutes.js:router.post("/")]`)
  - `POST /:id/attempts` -> `[protect, authorize("student")]` -> `quizController.startAttempt` (`[quizRoutes.js:router.post("/:id/attempts")]`)
  - `GET /:id` -> `[protect]` -> `quizController.getQuizById` (`[quizRoutes.js:router.get("/:id")]`)
  - `PUT /:id` -> `[protect, authorize("super_admin", "admin", "instructor"), validateRequest(updateQuizSchema)]` -> `quizController.updateQuiz` (`[quizRoutes.js:router.put("/:id")]`)
  - `DELETE /:id` -> `[protect, authorize("super_admin", "admin", "instructor")]` -> `quizController.deleteQuiz` (`[quizRoutes.js:router.delete("/:id")]`)
- `[userRoutes.js:module.exports]` — Express router exposing user profile, verified email-change, avatar upload, and role endpoints:
  - `GET /me` -> `[protect]` -> `userController.getMe` (`[userRoutes.js:router.get("/me")]`)
  - `PATCH /me` -> `[protect]` -> `userController.updateMe` (`[userRoutes.js:router.patch("/me")]`)
  - `POST /me/email-change` -> `[protect, emailChangeLimiter, validateRequest(requestEmailChangeSchema)]` -> `userController.requestEmailChange`
  - `POST /me/email-change/resend` -> `[protect, emailChangeLimiter]` -> `userController.resendEmailChange`
  - `DELETE /me/email-change` -> `[protect]` -> `userController.cancelEmailChange`
  - `PUT /verify-email/:token` -> `[resetPasswordLimiter]` -> `userController.verifyEmailChange`
  - `POST /me/avatar` -> `[protect, uploadLimiter, userAvatarService.createAvatarUploadPrecheck()]` -> `userController.uploadAvatar`
  - `POST /me/avatar/presign` -> `[protect, uploadLimiter, validateUploadBody(avatarPresignSchema)]` -> `userController.presignAvatarUpload`
  - `POST /me/avatar/complete` -> `[protect, uploadCompleteLimiter, validateUploadBody(completeUploadSchema)]` -> `userController.completeAvatarUpload`
  - `DELETE /me/avatar` -> `[protect]` -> `userController.deleteAvatar`
  - `PATCH /:id/role` -> `[protect, authorize("super_admin", "admin"), validateRequest(updateUserRoleSchema)]` -> `userController.updateRole` (`[userRoutes.js:router.patch("/:id/role")]`)

## Invariants
- `[adminRoutes.js:router.use]` — Every route in `adminRoutes.js` executes behind `protect` and `authorize("super_admin", "admin")`; super-admin governance routes additionally chain `authorize("super_admin")`.
- `[courseRoutes.js:router.get("/:id/full")]`, `[courseRoutes.js:router.get("/:id/quizzes")]`, `[courseRoutes.js:router.get("/:id/assignments")]`, `[courseRoutes.js:router.get("/:id/gradebook/export")]`, `[courseRoutes.js:router.get("/:id/gradebook")]` — All course sub-routes are registered prior to `[courseRoutes.js:router.get("/:id")]` (with `GET /:id/gradebook/export` before `GET /:id/gradebook`) so Express matches sub-paths before the generic `/:id` route; `/gradebook*` routes enforce staff roles without `enrollmentGuard` or `courseOwnershipGuard` (delegating manager checks to `gradebookService`).
- `[assignmentRoutes.js:router.patch("/submissions/:submissionId/grade")]` — Static `/submissions/*` route is registered prior to `/:id` routes so Express never captures `"submissions"` as `:id`.
- `[quizRoutes.js:router.post("/attempts/:attemptId/submit")]`, `[quizRoutes.js:router.get("/attempts/:attemptId")]` — Static `/attempts/*` routes are registered prior to `/:id` routes so Express never captures `"attempts"` as `:id`.
- `[fileRoutes.js:router.get("/config")]`, `[fileRoutes.js:router.post("/presign")]`, `[fileRoutes.js:router.post("/complete")]`, `[fileRoutes.js:router.post("/submission-presign")]`, `[fileRoutes.js:router.post("/submission-complete")]`, `[fileRoutes.js:router.post("/upload")]`, `[fileRoutes.js:router.post("/submission-upload")]`, `[fileRoutes.js:router.post("/session")]`, `[fileRoutes.js:router.get("/:id")]` — Static routes precede wildcard `/:id`, and `GET /:id` intentionally omits `protect` so public published thumbnails and `lms_media` cookie-authenticated requests execute directly inside `fileController.getFile`.
- `[instructorRoutes.js:router.use]` — Every route in `instructorRoutes.js` executes behind `protect` and `authorize("super_admin", "admin", "instructor")`.
- `[progressRoutes.js:module.exports]` — Legacy/unmounted router; `app.js` directly mounts `POST /api/lessons/:id/complete` and `GET /api/courses/:id/progress` behind `protect` and `authorize("student")`.

## Side Effects
- None

## Verification
- Run: `npm test` (from `backend/`)
