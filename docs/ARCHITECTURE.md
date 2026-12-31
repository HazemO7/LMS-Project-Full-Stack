# System Architecture

This document describes the runtime architecture, authorization boundaries, MongoDB data model, core backend workflows, frontend composition, and bootstrap lifecycle of **Foundry LMS** (`LMS-Project-Full-Stack`). Every detail below is verified against the current repository source code.

For related documentation, see [Documentation Hub](./README.md), [Root README](../README.md), [API Reference](./API.md), [Deployment Guide](./DEPLOYMENT.md), [AWS Infrastructure](./AWS_INFRASTRUCTURE.md), [Troubleshooting](./TROUBLESHOOTING.md), and [Security Policy](../SECURITY.md).

---

## 1. System Topology

The frontend communicates with the backend over a same-origin `/api` path so the browser automatically attaches the scoped `HttpOnly` `lms_media` cookie (`Path=/api/files`) to `<video>`, `<img>`, and inline PDF requests. In [api.js](../frontend/src/services/api.js), `BASE_URL` defaults to `import.meta.env.VITE_API_URL || '/api'`.

```mermaid
flowchart LR
    Browser["Browser SPA (React 19 + Vite)"]
    Proxy["Nginx :80 (prod) / Vite Dev Proxy :5173 (dev)"]
    API["Express 5 API (Node 22, :8000 Docker / :3000 default)"]
    Mongo["MongoDB 6.0 Replica Set (rs0, mongo_data)"]
    Disk["Local Filesystem (UPLOAD_ROOT / media_data)"]

    Browser -- "SPA routes & /api/* (Bearer JWT + lms_media cookie)" --> Proxy
    Proxy -- "proxy_pass /api/ (buffering off, 2055m max body)" --> API
    API -- "Mongoose 9 + ACID transactions" --> Mongo
    API -- "tmp/ promotion, Range 206, unlink" --> Disk
```

### Runtime Layer Summary

| Layer | Implementation | Key Configuration |
| :--- | :--- | :--- |
| **Client SPA** | React 19, Vite 8, Tailwind CSS 4, React Router 7 | `BASE_URL = import.meta.env.VITE_API_URL \|\| '/api'` ([api.js](../frontend/src/services/api.js)); builds static assets into Nginx |
| **Reverse Proxy (Prod)** | Nginx ([nginx.conf](../frontend/nginx.conf)) | Proxies `/api/` to `http://backend:8000` with `client_max_body_size 2055m`, `proxy_request_buffering off`, `proxy_buffering off`, `300s` read/send/body timeouts, and forwarded IP/proto headers |
| **Dev Proxy** | Vite server ([vite.config.js](../frontend/vite.config.js)) | Proxies `/api` to `http://localhost:8000` with `changeOrigin: true` |
| **API Server** | Express 5.3.0 ([app.js](../backend/app.js)) | `trust proxy` parsed from `TRUST_PROXY`, `helmet({ crossOriginResourcePolicy: false })`, `x-powered-by` disabled, environment-aware CORS allowlist (`CLIENT_URL` only in prod; adds localhost when `NODE_ENV !== "production"`) with `credentials: true` and `exposedHeaders: ["Content-Disposition"]`, `cookie-parser`, `express.json()`, `/api/health` & `/api/health/ready` probes |
| **Database** | MongoDB 6.0 (`rs0` in [docker-compose.yml](../docker-compose.yml)) | Connected via `DB_URL \|\| MONGO_URI` (`maxPoolSize` from `MONGO_MAX_POOL_SIZE`, default `20`); replica set enables fenced multi-document ACID transactions via Mongoose 9 (`transactionAsyncLocalStorage: true`) |
| **Media Storage** | Dual-mode via `STORAGE_DRIVER` ([storageService.js](../backend/src/services/storageService.js)) | `local` (default): `UPLOAD_ROOT` (`/usr/src/app/uploads`, volume `media_data`, split into `tmp/` and `files/`). `s3`: private AWS S3 bucket (`staging/` and `files/`, optional `S3_KEY_PREFIX`, `S3_DELIVERY_MODE=hybrid\|redirect\|proxy`) |
| **AWS Production (Optional)** | Terraform ([infra/README.md](../infra/README.md)) · [AWS_INFRASTRUCTURE.md](./AWS_INFRASTRUCTURE.md) | CloudFront (VPC Origin) → Private S3 SPA & Internal ALB → ECS Fargate (ECR image), S3 Media, SES SMTP, and CloudWatch Observability, deployed via keyless GitHub Actions OIDC |
| **Background Jobs** | [mediaReaperService.js](../backend/src/services/mediaReaperService.js) | Started only when `app.js` runs as main (`require.main === module`) and DB connects; stopped cleanly on `SIGTERM`/`SIGINT` |

### Mounted Routers vs. Direct Routes

[app.js](../backend/app.js) mounts 10 Express routers plus 5 direct endpoints (`87` mounted routes total):

- **Mounted routers:** `/api/courses`, `/api/users`, `/api/auth`, `/api/admin`, `/api/files`, `/api/quizzes`, `/api/assignments`, `/api/instructor`, `/api/modules` ([moudleRoutes.js](../backend/src/routes/moudleRoutes.js)), `/api/lessons`.
- **Direct routes:** `GET /api/health`, `GET /api/health/ready` (public probes); `GET /api/my-courses`, `POST /api/lessons/:id/complete`, `GET /api/courses/:id/progress` (all guarded by `protect, authorize("student")`).
- **Legacy unmounted file:** [progressRoutes.js](../backend/src/routes/progressRoutes.js) is imported in `app.js` but never passed to `app.use(...)`.

### Backend Service Layer (30 Modules)

All business logic, transaction fences, media lifecycle, and aggregation pipelines live under `backend/src/services/`:

- **Governance & Audit:** `adminGovernanceHelper.js`, `auditService.js`, `governanceLockService.js`
- **Auth, OAuth, Profile & Comms:** `authService.js`, `emailChangeService.js`, `emailService.js`, `googleAuthService.js`, `googleTokenVerifier.js`, `userAvatarService.js`
- **Curriculum & Assessments:** `curriculumService.js`, `assessmentCleanupService.js`, `quizService.js`, `quizGradingService.js`, `assignmentService.js`, `submissionService.js`
- **Media Storage & Delivery:** `storageService.js`, `localStorageAdapter.js`, `s3StorageAdapter.js`, `directUploadService.js`, `fileValidationService.js`, `mediaTokenService.js`, `fileDeliveryService.js`, `mediaCleanupService.js`, `mediaReaperService.js`, `courseThumbnailService.js`, `lessonMediaService.js`, `submissionMediaService.js`
- **Instructor & Gradebook:** `instructorService.js`, `gradebookCalculationService.js`, `gradebookService.js`

---

## 2. 4-Tier RBAC & Authorization Matrix

The platform enforces four ordered roles stored on `User.role`: `super_admin`, `admin`, `instructor`, and `student`.

### Guard Layers

- **`protect`** ([authmiddleware.js](../backend/src/middleware/authmiddleware.js)): Requires `Authorization: Bearer <jwt>`, rejects media-purpose tokens (`purpose === "media"`), loads `User` without secrets, rejects missing (`401`) or suspended (`isActive === false`, `403`, `ACCOUNT_SUSPENDED`) accounts, rejects stale `tokenVersion` or `passwordChangedAt` (`401`), and enforces the `mustChangePassword` allowlist (`403`, `PASSWORD_CHANGE_REQUIRED`).
- **`optionalProtect`**: Same token verification as `protect`, except missing/invalid tokens fall through anonymously (used on `GET /api/courses`).
- **`authorize(...roles)`**: Checks `roles.includes(req.user.role)` (`403` otherwise). `isAdminRole(role)` returns `true` for both `admin` and `super_admin`.
- **`courseOwnershipGuard(resourceType)`** ([courseOwnershipGuard.js](../backend/src/middleware/courseOwnershipGuard.js)): For `course`, `module`, or `lesson` mutations, allows `admin`/`super_admin` or the owning `instructor` (`course.instructor === user._id`). Detached module/lesson creation (no parent course/module) is restricted to admins only. Fails closed if parent ownership cannot be resolved.
- **`curriculumReadGuard(resourceType)`**: Standalone `GET /api/modules/:id` and `GET /api/lessons/:id` access for admins, owning instructors (resolved across all holder courses), or enrolled students on `published` (or unset-status) courses.
- **`enrollmentGuard`** ([enrollmentGuard.js](../backend/src/middleware/enrollmentGuard.js)): Guards `GET /api/courses/:id/full`, `GET /api/courses/:id/quizzes`, and `GET /api/courses/:id/assignments`. Admins pass immediately; owning instructors pass; students require `status` published/unset AND an `Enrollment` record.
- **Service-level manager checks (`isCourseManager`)**: Used inside `quizService.js`, `assignmentService.js`, `submissionService.js`, `instructorService.js`, and `gradebookService.js`. Re-fetches live `User` (`isActive`, `role`) via `resolveCurriculumActor` inside locks/transactions and authorizes admins or the owning instructor (`course.instructor === actor._id`).

### Authorization Matrix

| Resource / Endpoint Group | Guards | `super_admin` | `admin` | `instructor` | `student` | Unauth |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Public auth (`providers`, `register`, `login`, `google`, `logout`, `forgot-password`, `reset-password/:token`), `PUT /api/users/verify-email/:token`, `/api/health*` | Joi + limiters (see [SECURITY.md](../SECURITY.md)) | Allowed | Allowed | Allowed | Allowed | Allowed |
| `POST`/`DELETE /api/auth/google/link` | `protect`, `changePasswordLimiter` | Own (unlink needs local pw) | Own (unlink needs local pw) | Own (unlink needs local pw) | Own (unlink needs local pw) | `401` |
| `PUT /api/auth/change-password`, `GET /api/users/me` | `protect` (+ `changePasswordLimiter` on change-password) | Own (pw-rotation exempt) | Own (pw-rotation exempt) | Own (pw-rotation exempt) | Own (pw-rotation exempt) | `401` |
| `PATCH /api/users/me`, `/me/email-change*`, `/me/avatar*` | `protect` (+ `emailChangeLimiter` / `uploadLimiter` / `uploadCompleteLimiter`) | Own (rich fields; verified email flow) | Own (rich fields; verified email flow) | Own (rich fields; verified email flow) | Own (rich fields; verified email flow) | `401` |
| `GET /api/courses` | `optionalProtect` | Published (all w/ `includeManageable=true`) | Published (all w/ `includeManageable=true`) | Published (+ own w/ `includeManageable=true`) | Published only | Published only |
| `GET /api/courses/:id` | `protect` + status check | All | All | Published + own drafts/archived | Published only | `401` |
| `GET /api/courses/:id/full` | `protect`, `enrollmentGuard` | All | All | Own courses | Enrolled + published | `401` |
| `POST /api/courses` | `protect`, `authorize(sa,a,i)` | Any eligible instructor | Any eligible instructor | Self as owner | `403` | `401` |
| `PUT/DELETE /api/courses/:id` | `protect`, `authorize(sa,a,i)`, `courseOwnershipGuard("course")` | All | All | Own courses | `403` | `401` |
| `POST /api/courses/:id/enroll`, `GET /api/my-courses`, `POST /api/lessons/:id/complete`, `GET /api/courses/:id/progress` | `protect`, `authorize("student")` (+ live enrollment/status check) | `403` | `403` | `403` | Published + enrolled (enroll requires published) | `401` |
| `GET /api/modules`, `GET /api/lessons` | `protect`, `authorize(sa,a)` | All | All | `403` | `403` | `401` |
| `GET /api/modules/:id`, `GET /api/lessons/:id` | `protect`, `curriculumReadGuard` | All | All | Own holder courses | Enrolled + published | `401` |
| `POST/PUT/DELETE /api/modules`, `/api/lessons` | `protect`, `authorize(sa,a,i)`, `courseOwnershipGuard` | All (incl. detached) | All (incl. detached) | Own courses (no detached create) | `403` | `401` |
| `GET /api/files/config` | `protect` | Allowed | Allowed | Allowed | Allowed | `401` |
| `POST /api/files/upload`, `/presign`, `/complete` | `protect`, `authorize(sa,a,i)`, `uploadLimiter`/`uploadCompleteLimiter` | Any course (all kinds) | Any course (all kinds) | Own courses (all kinds) | `403` | `401` |
| `POST /api/files/submission-upload`, `/submission-presign`, `/submission-complete` | `protect`, `authorize("student")`, `submissionUploadLimiter`/`submissionCompleteLimiter` | `403` | `403` | `403` | Enrolled + published (docs/images only) | `401` |
| `POST /api/files/session` | `protect`, `mediaSessionLimiter` | Any course | Any course | Own courses | Enrolled + published | `401` |
| `GET /api/files/:id` | Public thumbnail/avatar rule OR `lms_media` cookie + live submission check | Public asset or cookie grant | Public asset or cookie grant | Public asset or own-course grant | Public asset or enrolled/own-submission grant | Public thumb/avatar only (`401` else) |
| `DELETE /api/files/:id` | `protect`, `authorize(sa,a,i,s)` + pending-only check | Any pending | Any pending | Own pending (staff) | Own pending submission on published enrolled course | `401` |
| `GET /api/courses/:id/quizzes`, `GET /api/quizzes/:id` | `enrollmentGuard` / service check | All (full answer keys) | All (full answer keys) | Own courses (full answer keys) | Enrolled + published (published only, keys stripped) | `401` |
| `POST/PUT/DELETE /api/quizzes*` | `protect`, `authorize(sa,a,i)` + `isCourseManager` | All | All | Own courses | `403` | `401` |
| `POST /api/quizzes/:id/attempts`, `POST /api/quizzes/attempts/:attemptId/submit` | `protect`, `authorize("student")` + live enrollment | `403` | `403` | `403` | Enrolled + published (own attempt) | `401` |
| `GET /api/quizzes/attempts/:attemptId` | `protect` + service check | All (reveals answers) | All (reveals answers) | Own courses (reveals answers) | Own attempt (reveals iff passed or exhausted) | `401` |
| `GET /api/courses/:id/assignments`, `GET /api/assignments/:id` | `enrollmentGuard` / service check | All (+ counts) | All (+ counts) | Own courses (+ counts) | Enrolled + published (+ own submission) | `401` |
| `POST/PUT/DELETE /api/assignments*`, `GET /api/assignments/:id/submissions`, `PATCH /api/assignments/submissions/:submissionId/grade` | `protect`, `authorize(sa,a,i)` + `isCourseManager` | All | All | Own courses | `403` | `401` |
| `PUT /api/assignments/:id/submission` | `protect`, `authorize("student")` + live enrollment | `403` | `403` | `403` | Enrolled + published (if not `graded`) | `401` |
| `GET /api/instructor/dashboard`, `GET /api/instructor/pending-submissions` | `protect`, `authorize(sa,a,i)` + scope check | `scope=mine` or `all` | `scope=mine` or `all` | `scope=mine` only (`all` -> `403`) | `403` | `401` |
| `GET /api/courses/:id/gradebook`, `GET /api/courses/:id/gradebook/export` | `protect`, `authorize(sa,a,i)` (+ `gradebookExportLimiter`) + `isCourseManager` | All | All | Own courses | `403` | `401` |
| `GET /api/admin/stats`, `users`, `courses`, `courses/:id/enrollments`; `POST /api/admin/users`, `courses/:id/enrollments`; `DELETE /api/admin/courses/:id/enrollments/:userId`; `PATCH /api/admin/users/:id/role`, `/status`, `PATCH /api/users/:id/role` | `protect`, `authorize(sa,a)` + target-role guards | All (protects last active `super_admin`) | Non-admin targets only (cannot create/modify/suspend admins) | `403` | `403` | `401` |
| `DELETE /api/admin/users/:id`, `PATCH /api/admin/courses/:id/transfer`, `GET/PUT /api/admin/settings`, `GET /api/admin/audit-logs` | `protect`, `authorize("super_admin")` | Allowed (cannot self-delete, delete last `super_admin`, or delete course owner) | `403` | `403` | `403` | `401` |

> **Subtle Code Note:** In [instructorService.js](../backend/src/services/instructorService.js#L357-L358), when `GET /api/instructor/pending-submissions` is called with `scope=mine` and an explicit `courseId`, `isAuthorizedForExplicitCourse` checks strict `isCourseOwner` (not `isCourseManager`), so even an admin must pass `scope=all` to query another instructor's explicit course.

---

## 3. Data Model (16 Mongoose Models)

### Entity-Relationship Diagram

```mermaid
erDiagram
    USER ||--o{ COURSE : "instructs (instructor)"
    USER ||--o{ USER : "createdBy"
    USER ||--o{ ENROLLMENT : "enrolls (user)"
    USER ||--o{ PROGRESS : "tracks (user)"
    USER ||--o{ FILE_ASSET : "uploads (uploadedBy)"
    USER ||--o{ QUIZ : "createdBy"
    USER ||--o{ QUIZ_ATTEMPT : "attempts (student)"
    USER ||--o{ ASSIGNMENT : "createdBy"
    USER ||--o{ SUBMISSION : "submits (student)"
    USER ||--o{ SUBMISSION : "grades (gradedBy)"
    USER ||--o{ AUDIT_LOG : "acts (actor)"
    USER ||--o{ PLATFORM_SETTINGS : "updatedBy"

    COURSE ||--o{ MODULE : "contains (modules[])"
    COURSE ||--o{ ENROLLMENT : "has (course)"
    COURSE ||--o{ PROGRESS : "tracks (course)"
    COURSE ||--o| FILE_ASSET : "cover (thumbnail)"
    COURSE ||--o{ FILE_ASSET : "owns (course)"
    COURSE ||--o{ QUIZ : "contains (course)"
    COURSE ||--o{ QUIZ_ATTEMPT : "scopes (course)"
    COURSE ||--o{ ASSIGNMENT : "contains (course)"
    COURSE ||--o{ SUBMISSION : "scopes (course)"

    MODULE ||--o{ LESSON : "contains (lesson[])"
    MODULE ||--o{ QUIZ : "groups (module)"
    MODULE ||--o{ ASSIGNMENT : "groups (module)"

    LESSON ||--o{ PROGRESS : "completed (lesson)"
    LESSON ||--o| FILE_ASSET : "video (videoFile)"
    LESSON ||--o{ FILE_ASSET : "attachments[]"

    ASSIGNMENT ||--o{ FILE_ASSET : "prompt (attachments[])"
    ASSIGNMENT ||--o{ SUBMISSION : "receives (assignment)"
    SUBMISSION ||--o{ FILE_ASSET : "files[]"

    QUIZ ||--o{ QUIZ_ATTEMPT : "instances (quiz)"
    FILE_ASSET ||--o| PENDING_DELETION : "tombstone (fileAssetId)"
```

### Schema, Indexes & Invariants

All 16 schemas under `backend/src/models/` enable `{ timestamps: true }` (except `ConsumedUploadTicket`, which records `createdAt` only with `versionKey: false`).

| Model | File | Key Fields & Defaults | Indexes | Core Invariants |
| :--- | :--- | :--- | :--- | :--- |
| **User** | [User.js](../backend/src/models/User.js) | `name`, `email`, `password` (optional for Google-only users), `googleId`, `authProviders` (`["local"]`), `role` (`student` default; `super_admin`/`admin`/`instructor`/`student`), `isActive` (`true`), `mustChangePassword` (`false`), `specialty`, `bio`, `location`, `socialLinks` (`website`, `github`, `linkedin`), `avatar` (`FileAsset`), `pendingEmail`, `pendingEmailToken`, `pendingEmailExpire`, `pendingEmailRequestedAt`, `createdBy`, `resetPasswordToken`, `resetPasswordExpire`, `resetPasswordTokenCreatedAt`, `passwordChangedAt`, `tokenVersion` (`0`), `loginAttempts` (`0`), `lockUntil` (`null`) | Unique: `{ email: 1 }`; Partial unique: `{ googleId: 1 }` where `googleId` is string | `isLocked()` returns `lockUntil > Date.now()`; `resetLoginAttempts()` clears attempts & lock; `tokenVersion` increments on logout, password change, and password reset |
| **ConsumedUploadTicket** | [ConsumedUploadTicket.js](../backend/src/models/ConsumedUploadTicket.js) | `_id` (`String` ticket UUID), `expiresAt` (`Date`, required) | TTL: `{ expiresAt: 1 }` (`expireAfterSeconds: 0`) | Prevents replay of direct-to-S3 upload completion tickets; auto-expires at JWT expiration |
| **Course** | [Course.js](../backend/src/models/Course.js) | `modules[]`, `title`, `description`, `instructor`, `status` (`draft`/`published`/`archived`, default `published`), `thumbnail` (`FileAsset`) | Single: `{ status: 1 }`; Compound: `{ instructor: 1, status: 1 }` | Missing `status` on legacy docs is treated as `published`; `thumbnail` accepts only `image` assets with `visibility: "public"` once attached |
| **Module** | [Module.js](../backend/src/models/Module.js) | `course`, `order` (`0`), `lesson[]`, `title`, `description`, `content` | Default `_id` only | Cannot be detached or moved across courses if it holds attached lesson media or any `Quiz`/`Assignment` (`409`) |
| **Lesson** | [Lesson.js](../backend/src/models/Lesson.js) | `module`, `order` (`0`), `title`, `description`, `content`, `videoSourceType` (`none`/`external_url`/`uploaded_video`, default `external_url`), `videoUrl`, `videoFile` (`FileAsset`), `attachments[]`, `externalLinks[{ title, url }]` | Default `_id` only | `externalLinks[].url` validated by `isHttpOrHttpsUrl`; detached lessons cannot attach media; same `FileAsset` cannot be both `videoFile` and attachment |
| **Enrollment** | [Enrollment.js](../backend/src/models/Enrollment.js) | `user`, `course`, `enrolledAt` (`Date.now`) | Unique: `{ user: 1, course: 1 }`; Compound: `{ course: 1, createdAt: -1, _id: -1 }` | One enrollment per user per course; `{ course, createdAt, _id }` powers gradebook pagination & 250-row CSV keyset export |
| **Progress** | [Progress.js](../backend/src/models/Progress.js) | `user`, `course`, `lesson`, `completed` (`false`) | Unique: `{ user: 1, lesson: 1 }`; Compound: `{ course: 1, completed: 1, user: 1 }` | One completion record per user per lesson; toggled via `POST /api/lessons/:id/complete` |
| **FileAsset** | [FileAsset.js](../backend/src/models/FileAsset.js) | `course` (optional for `visibility: "avatar"`), `lesson`, `assignment`, `submission`, `uploadedBy`, `status` (`pending`/`attached`/`deleting`, default `pending`), `visibility` (`public`/`enrolled`/`submission`/`avatar`, default `enrolled`), `kind` (`video`/`document`/`image`), `originalName`, `storageKey`, `mimeType`, `size` (`>= 0`) | Unique: `{ storageKey: 1 }`; Single: `course`, `lesson`, `assignment`, `submission`; Compound: `{ course: 1, status: 1 }`, `{ status: 1, createdAt: 1 }` | `PUBLIC_FILE_ASSET_FIELDS` never exposes `storageKey`, `uploadedBy`, or internal status; `submission` assets can never attach to courses/lessons/assignments; `avatar` images are served publicly once `attached` |
| **PendingDeletion** | [PendingDeletion.js](../backend/src/models/PendingDeletion.js) | `fileAssetId`, `storageKey`, `status` (`pending`/`failed`, default `pending`), `attempts` (`0`), `nextRetryAt` (`Date.now`), `lastError` | Single: `fileAssetId`; Compound: `{ status: 1, nextRetryAt: 1 }` | Durable disk-unlink tombstone; retried with exponential backoff up to `10` attempts before marking `failed` |
| **Quiz** | [Quiz.js](../backend/src/models/Quiz.js) | `course`, `module`, `order`, `title`, `description`, `questions[1..100]` (`single_choice`/`multiple_choice`/`true_false`, integer `points 1..100`), `totalPoints`, `timeLimitMinutes` (`1..300` or `null`), `passingScore` (`70`), `maxAttempts` (`0..100`, `0` = unlimited), `shuffleQuestions`, `isPublished` (`false`), `hasAttempts` (`false`), `createdBy` | Single: `course`; Compound: `{ course: 1, module: 1, order: 1 }`, `{ course: 1, isPublished: 1 }` | Once `hasAttempts` is `true`, `questions` and `passingScore` edits are rejected (`409`); `totalPoints` computed server-side |
| **QuizAttempt** | [QuizAttempt.js](../backend/src/models/QuizAttempt.js) | `quiz`, `course`, `student`, `attemptNumber` (`>= 1`), `status` (`in_progress`/`submitted`/`expired`), `questionOrder[]`, `startedAt`, `expiresAt`, `submittedAt`, `earnedPoints`, `totalPoints`, `percentage`, `passed`, `passingScoreSnapshot`, `gradedItems[]` | Partial unique: `{ quiz: 1, student: 1 }` where `{ status: "in_progress" }`; Unique: `{ quiz: 1, student: 1, attemptNumber: 1 }`; Compound: `{ course: 1, student: 1, status: 1 }`, `{ course: 1, student: 1, passed: 1 }` | At most one active `in_progress` attempt per student per quiz; snapshots `passingScoreSnapshot` and `gradedItems` (`prompt`, `options`, `selectedOptionIds`, `correctOptionIds`, `explanation`) |
| **Assignment** | [Assignment.js](../backend/src/models/Assignment.js) | `course`, `module`, `order`, `title` (`<= 200`), `instructions` (`<= 20000`), `attachments[]` (`FileAsset`), `maxPoints` (`1..1000`, default `100`), `dueDate` (`null`), `allowLateSubmission` (`true`), `isPublished` (`false`), `createdBy` | Single: `course`; Compound: `{ course: 1, module: 1, order: 1 }`, `{ course: 1, isPublished: 1 }` | Cannot lower `maxPoints` below an existing `graded` submission score (`409`); max `10` prompt attachments |
| **Submission** | [Submission.js](../backend/src/models/Submission.js) | `assignment`, `course`, `student`, `status` (`submitted`/`resubmit_requested`/`graded`), `text` (`<= 20000`), `externalUrl` (`<= 2000`, `http`/`https`), `files[]` (`FileAsset`, max `5`), `submissionCount` (`>= 1`), `originalSubmittedAt`, `submittedAt`, `isLate`, `score`, `feedback` (`<= 5000`), `gradedBy`, `gradedAt` | Unique: `{ assignment: 1, student: 1 }`; Compound: `{ course: 1, student: 1, status: 1 }`, `{ assignment: 1, status: 1, submittedAt: -1 }`, `{ course: 1, status: 1, submittedAt: 1 }` | One submission per student per assignment; `graded` submissions are immutable; `resubmit_requested` requires non-empty `feedback`; optimistic concurrency via `expectedSubmissionCount` |
| **GovernanceLock** | [GovernanceLock.js](../backend/src/models/GovernanceLock.js) | `_id` (`String` lock key), `ownerToken` (`String \| null`), `expiresAt` (`Date`, default epoch) | TTL: `{ expiresAt: 1 }` (`expireAfterSeconds: 3600`) | Active lock keys: `super_admin_mutation`, `media_reaper`, `assignment:<id>`, `submission:<assignmentId>:<studentId>`, `quiz_attempt:<quizId>:<userId>` |
| **PlatformSettings** | [PlatformSettings.js](../backend/src/models/PlatformSettings.js) | `singletonKey` (`"default"`), `allowPublicRegistration` (`true`), `maxVideoSizeMB` (`250`, `10..2048`), `maxDocumentSizeMB` (`25`, `1..250`), `maxImageSizeMB` (`10`, `1..50`), `updatedBy` | Unique: `{ singletonKey: 1 }` | Accessed via atomic upsert static `PlatformSettings.getSingleton()` (handles duplicate-key race on `code === 11000`) |
| **AuditLog** | [AuditLog.js](../backend/src/models/AuditLog.js) | `actor`, `action` (9-value enum), `targetType` (`User`/`Course`/`Enrollment`/`PlatformSettings`), `targetId`, `metadata` (`Mixed`), `ip` | Compound: `{ createdAt: -1 }`, `{ action: 1, createdAt: -1 }` | Actions: `USER_CREATED`, `ROLE_UPDATED`, `USER_STATUS_CHANGED`, `USER_UNLOCKED`, `USER_DELETED`, `COURSE_TRANSFERRED`, `ENROLLMENT_ADDED`, `ENROLLMENT_REMOVED`, `SETTINGS_UPDATED` |

---

## 4. Core Architectural Flows

### 4.1 Authentication, Lockout, Token Revocation & Forced Password Rotation

- **Lockout constants** ([authController.js](../backend/src/controllers/authController.js)): `MAX_LOGIN_ATTEMPTS = 5`, `LOCK_TIME = 5 * 60 * 1000` (5 minutes). Locked accounts return `423` with `lockedUntil`. Expired locks auto-reset on the next login attempt.
- **Session JWT**: Signed with `process.env.JWT_SECRET` (HS256 default), `expiresIn: "1d"`, payload `{ id, role, tokenVersion }`.
- **Soft logout** (`POST /api/auth/logout`): Always clears the `lms_media` cookie (`Path=/api/files`) and attempts soft Bearer verification (`verifyLogoutToken`); if valid and non-media, increments `User.tokenVersion` atomically so the revoked JWT stops working immediately even before expiry.
- **Password change & reset**: `replaceUserPassword` ([authService.js](../backend/src/services/authService.js)) atomically checks expected `tokenVersion`, hashes with bcrypt cost `10`, sets `passwordChangedAt`, clears `mustChangePassword`, increments `tokenVersion`, and clears `lms_media`. Reset tokens are 32 random bytes stored as SHA-256 hashes expiring after `15` minutes.
- **Forced password rotation**: Staff accounts created via `POST /api/admin/users` have `mustChangePassword: true`. On the backend, `protect` blocks all endpoints except `PASSWORD_ROTATION_ALLOWLIST`: `GET /api/users/me`, `PUT /api/auth/change-password`, and `POST /api/auth/logout`. On the frontend, both `AppShell` ([App.jsx](../frontend/src/App.jsx)) and `ProtectedRoute` redirect users to `/profile` with `state: { forcedPasswordChange: true }` (exempting `/profile`, `/forgot-password`, and `/reset-password/*`).

```mermaid
sequenceDiagram
    participant C as Client SPA
    participant API as Express API
    participant DB as MongoDB (User)

    C->>API: POST /api/auth/login (email, password)
    API->>DB: findOne({ email })
    alt isLocked() (lockUntil > now)
        API-->>C: 423 Locked (lockedUntil)
    else bcrypt.compare fails
        API->>DB: loginAttempts += 1 (lock 5m at 5)
        API-->>C: 401 Invalid email or password (remainingAttempts)
    else valid & isActive !== false
        API->>DB: resetLoginAttempts() if needed
        API-->>C: 200 { token (1d, tokenVersion), role, mustChangePassword }
    end

    Note over C,API: If mustChangePassword === true
    C->>API: GET /api/courses/:id/full (Bearer token)
    API-->>C: 403 PASSWORD_CHANGE_REQUIRED
    C->>C: AppShell redirects to /profile
    C->>API: PUT /api/auth/change-password
    API->>DB: passwordChangedAt=now, mustChangePassword=false, tokenVersion++
    API-->>C: 200 + Clear-Cookie lms_media

    Note over C,API: Soft Logout
    C->>API: POST /api/auth/logout (optional Bearer + credentials)
    API->>DB: tokenVersion++ (if valid non-media Bearer)
    API-->>C: 200 + Clear-Cookie lms_media
```

### 4.2 Governance Locking & Fenced ACID Transactions

[governanceLockService.js](../backend/src/services/governanceLockService.js) enables `mongoose.set("transactionAsyncLocalStorage", true)` so every Mongoose query inside a lock callback participates automatically in the active replica-set transaction, and exposes `afterTransactionCommit(fn)` backed by `AsyncLocalStorage` so non-transactional side effects (audit log Winston mirrors and disk unlinks) execute only after MongoDB commits.

- **Lock defaults:** `leaseMs = 10000`, `timeoutMs = 5000`, random spin-wait `15..39 ms`, throwing `409 Conflict` if acquisition times out.
- **Commit fence:** Before committing, `runFencedTransaction` updates `{ _id: key, ownerToken, expiresAt: { $gt: new Date() } }` to `{ ownerToken: null, expiresAt: new Date(0) }`. If a lease expired or was taken over concurrently, `matchedCount === 0` throws `409` and aborts the entire transaction.
- **Production vs. non-production topology:**
  - When `NODE_ENV === "production"`, standalone fallback is **strictly disabled** — a replica set (`rs0` in Docker Compose) is mandatory.
  - When `NODE_ENV !== "production"` and topology is `Standalone` (or MongoDB returns `"Transaction numbers are only allowed on a replica set member or mongos"`), `canUseStandaloneForTopology()` / `canUseStandaloneForError()` logs a one-time warning and falls back to executing under the leased lock document without an ACID transaction.
- **Lock keys in use:**
  - `super_admin_mutation` (`withSuperAdminLock`): Serializes admin user/role/status/delete/transfer/enrollment mutations, course/module/lesson CRUD, quiz/assignment create/update/delete, enrollment, lesson completion, and staff media upload persistence.
  - `assignment:<id>` + `submission:<assignmentId>:<studentId>`: Serializes assignment edits, student submissions, and instructor grading (`gradeSubmission` acquires assignment governance lock first, then a non-transactional submission lease lock to prevent deadlocks and race conditions).
  - `quiz_attempt:<quizId>:<userId>`: Serializes attempt creation/resume per student and quiz.
  - `media_reaper` (`leaseMs = 60000`, non-transactional lease via `acquireLeaseLock`): Ensures only one instance runs reaper sweeps at a time.

```mermaid
sequenceDiagram
    participant Caller as Controller / Service
    participant Lock as governanceLockService
    participant GL as GovernanceLock Collection
    participant TX as MongoDB Transaction (rs0)
    participant Post as Post-Commit Queue

    Caller->>Lock: withGovernanceLock(key, fn)
    loop until timeoutMs (5000ms)
        Lock->>GL: findOneAndUpdate(null or expired) / insert
    end
    alt NODE_ENV === "production" or Replica Set
        Lock->>TX: start transaction (ALS bound)
        TX->>Caller: await fn() (queues afterTransactionCommit)
        TX->>GL: fence updateOne({ _id, ownerToken, expiresAt > now })
        alt fence.matchedCount === 0
            TX-->>Caller: Abort TX, throw 409 lock expired
        else fenced
            TX-->>Lock: Commit & release lock
            Lock->>Post: await runPostCommitCallbacks()
        end
    else Non-production Standalone fallback
        Lock->>Caller: await fn() (one-time warning logged)
        Lock->>GL: releaseLock() in finally
        Lock->>Post: await runPostCommitCallbacks()
    end
```

### 4.3 Protected Media Lifecycle

Protected media supports `MP4` (`video/mp4`), `PDF` (`application/pdf`), `PNG` (`image/png`), `JPEG` (`image/jpeg`), and `WebP` (`image/webp`). Course uploads accept all 5 types for staff; student submission uploads accept `document` and `image` only.

1. **Precheck** ([uploadPrecheckMiddleware.js](../backend/src/middleware/uploadPrecheckMiddleware.js)): Validates `?courseId=`, caller authorization (owner/admin for course uploads, active enrolled student on published course for submissions), `Content-Length` against `PlatformSettings` ceiling + `1 MiB` overhead (`413`), ensures `UPLOAD_ROOT/tmp` and `UPLOAD_ROOT/files`, and enforces `>= 256 MiB` free disk via `fs.statfs` (`503`).
2. **Budgeted streaming upload** ([fileController.js](../backend/src/controllers/fileController.js)): Multer streams a single `"file"` field (`files: 1, fields: 0, parts: 1`) through a `Transform` byte-budget meter into `UPLOAD_ROOT/tmp/<uuid>.tmp`, cutting off runaway streams early and deleting `.tmp` on abort (`res.on("close")`) or error.
3. **Magic-byte validation & promotion** ([fileValidationService.js](../backend/src/services/fileValidationService.js)): Reads the first `512` bytes; rejects 0-byte files, PK/ZIP headers (blocking `DOCM`/`XLSM`/`DOCX`/`ZIP`), and active text prefixes (`<svg`, `<?xml`, `<!doctype`, `<html` after UTF-8 BOM stripping); matches exact signatures and extensions; enforces per-kind `PlatformSettings` caps; atomically renames to `UPLOAD_ROOT/files/<uuid>.<canonicalExt>`; persists `FileAsset` with `status: "pending"`.
4. **Media session cookie** (`POST /api/files/session`, [mediaTokenService.js](../backend/src/services/mediaTokenService.js)): Mints an HS256 JWT (`purpose: "media"`, `5 min` / `300s` TTL) stored in `HttpOnly`, `SameSite=Lax`, `Path=/api/files` cookie `lms_media` (with `Secure` when `COOKIE_SECURE === "true"` or `NODE_ENV === "production" && req.secure`). Up to `8` concurrent course grants are merged per cookie; oldest-expiring grants are evicted beyond `8`, and account mismatch resets grants.
5. **Streaming delivery** ([fileDeliveryService.js](../backend/src/services/fileDeliveryService.js)): Public current thumbnails on published courses bypass cookies (`Cache-Control: public, max-age=300`). All other assets require a valid `lms_media` cookie grant (`private, no-store`). `visibility: "submission"` assets additionally re-verify live `User` (`isActive`, `role`) and `Enrollment` status in MongoDB. `prevalidateRange` ([rangePrevalidation.js](../backend/src/utils/rangePrevalidation.js)) validates/clamps single byte ranges (`416` on invalid/multi-range/empty files, stripping unknown units) before Express 5 `res.sendFile()` serves `200 OK` or `206 Partial Content`. Inline PDFs emit `Content-Security-Policy: default-src 'none'; frame-ancestors 'self'; object-src 'self'`.
6. **Durable deletion & Reaper** ([mediaCleanupService.js](../backend/src/services/mediaCleanupService.js), [mediaReaperService.js](../backend/src/services/mediaReaperService.js)): Replacing/deleting an asset marks `FileAsset.status = "deleting"`, inserts a `PendingDeletion` tombstone, clears owner references, and schedules post-commit disk unlink (`unlinkAndClearPending`) outside transactions. Failed unlinks back off exponentially (`60s * 2^attempts`, capped at `24h`, max `10` attempts -> `status: "failed"`). Every `15` minutes (under the `media_reaper` 60s lease, batch limit `100`), the reaper sweeps: (a) `tmp/*` older than `2h`, (b) `pending` `FileAsset`s older than `24h`, (c) unqueued `deleting` assets older than `60s`, (d) due `PendingDeletion` retries, and (e) `files/*` disk orphans older than `1h` absent from both `FileAsset` and `PendingDeletion`.

```mermaid
stateDiagram-v2
    [*] --> TempFile: POST /api/files/upload or /submission-upload
    TempFile --> [*]: Abort, magic-byte fail, 413, or ENOSPC (unlink .tmp)
    TempFile --> Pending: Magic bytes valid -> atomic rename + FileAsset create
    Pending --> Attached: Attach to Course thumbnail, Lesson, Assignment, or Submission
    Pending --> Deleting: DELETE /api/files/:id or reaper > 24h
    Attached --> Deleting: Replaced or parent deleted
    Deleting --> Tombstone: Insert PendingDeletion + clear owner refs
    Tombstone --> Deleted: Post-commit unlink succeeds (remove FileAsset + tombstone)
    Tombstone --> Tombstone: Unlink error -> exponential backoff (attempts < 10)
    Tombstone --> Failed: attempts >= 10 (status failed, manual alert)
```

### 4.4 Assessments, Unified Progress, Instructor Studio & Gradebook

- **Quizzes** ([quizService.js](../backend/src/services/quizService.js), [quizGradingService.js](../backend/src/services/quizGradingService.js)):
  - Questions (`single_choice`, `multiple_choice`, `true_false`) are shuffled per attempt with `crypto.randomInt` when `shuffleQuestions` is `true`, and `stripQuestionsForStudent` removes `isCorrect` and `explanation` during active attempts.
  - First attempt sets `Quiz.hasAttempts = true` atomically, permanently locking `questions` and `passingScore` (`409` on edit); failures invoke version-fenced `releaseUnusedAttemptLock`.
  - **Lazy expiry:** No cron sweeps quizzes. Reading quizzes, attempts, unified progress, or gradebook projects overdue attempts (`expiresAt + 30_000 ms < nowMs`) as `expired` (`0` points); mutating/reading student quiz flows persist the expiration via conditional `findOneAndUpdate({ _id, status: "in_progress" })`.
  - **Fixed-point grading:** `hasMetPassingScore` scales values by `PASSING_SCORE_SCALE = 10_000` to avoid IEEE-754 rounding drift. Answer keys (`gradedItems`) reveal to students only if they passed any attempt OR exhausted a positive `maxAttempts` cap.
- **Assignments & Submissions** ([assignmentService.js](../backend/src/services/assignmentService.js), [submissionService.js](../backend/src/services/submissionService.js)):
  - Prompt attachments (`max 10`, `visibility: "enrolled"`) and student submission files (`max 5`, `visibility: "submission"`, docs/images only) are strictly isolated.
  - Students can edit `submitted` or `resubmit_requested` submissions (`submissionCount` increments each revision), while `graded` submissions are locked (`403`). Resubmitting from `resubmit_requested` bypasses `dueDate`/`allowLateSubmission` and preserves the original `isLate` flag and prior feedback until re-graded.
  - Grading accepts optional `expectedSubmissionCount` for optimistic concurrency (`409` if the student submitted a newer revision while the instructor was grading).
- **Unified Course Progress** (`GET /api/courses/:id/progress`, [progressController.js](../backend/src/controllers/progressController.js)):
  - Preserves legacy lesson fields (`percentage`, `completedCount`, `totalLessons`, `completedLessons`) while adding `overall` (`completedLessons + passedQuizzes + completedAssignments` over total published items), `lessons`, `quizzes`, `assignments`, and `gradebook` (`earnedPoints`, `totalPoints`). Runs inside `runOptionalTransaction` after lazy-expiring overdue quiz attempts.
- **Instructor Dashboard & Pending Submissions** ([instructorService.js](../backend/src/services/instructorService.js)):
  - `GET /api/instructor/dashboard` runs bounded `$group` aggregations sequentially inside `runOptionalTransaction` (single snapshot), intersected with active `Enrollment` and existing `User` documents, to avoid hydrating `QuizAttempt.gradedItems` or `Submission.text`.
  - `GET /api/instructor/pending-submissions` returns oldest-first (`submittedAt: 1, _id: 1`) `status: "submitted"` items joined to published assignments, active enrollments, courses, and projected student info.
- **Gradebook & Streaming CSV Export** ([gradebookService.js](../backend/src/services/gradebookService.js), [gradebookCalculationService.js](../backend/src/services/gradebookCalculationService.js), [csvExportUtils.js](../backend/src/utils/csvExportUtils.js)):
  - `GET /api/courses/:id/gradebook` restricts `sort` to `{ enrolled_desc, enrolled_asc, name_asc, name_desc }` (using `{ locale: "en", strength: 2 }` collation on name sorts) and paginates `Enrollment.aggregate` (`limit <= 100`) before hydrating `Progress`, `QuizAttempt`, and `Submission` strictly for the current page's student IDs.
  - `GET /api/courses/:id/gradebook/export` is guarded by `gradebookExportLimiter` (`10 / 5 min` per user), rejects courses with `> 5000` enrollments (`413`) before flushing headers, emits a UTF-8 BOM (`\uFEFF`), neutralizes spreadsheet formula triggers (`/^[\s]*[=+\-@\t\r]/` prefixed with `'`), disambiguates duplicate assessment titles with `(#N)`, emits RFC 5987 `Content-Disposition` with ASCII fallback, and streams `250`-student keyset batches with `drain` backpressure and Node 22 `res.on("close")` cancellation.

```mermaid
stateDiagram-v2
    state "QuizAttempt Lifecycle" as QA {
        [*] --> in_progress: POST /quizzes/:id/attempts (lock hasAttempts)
        in_progress --> submitted: POST /attempts/:id/submit (within expiresAt + 30s)
        in_progress --> expired: Lazy expiry (past expiresAt + 30s, 0 pts)
    }

    state "Assignment Submission Lifecycle" as SUB {
        [*] --> sub_submitted: PUT /assignments/:id/submission (count 1)
        sub_submitted --> sub_submitted: Student edit (count increments)
        sub_submitted --> resubmit_requested: PATCH grade (feedback required)
        resubmit_requested --> sub_submitted: Student resubmit (bypass dueDate, keep isLate)
        sub_submitted --> graded: PATCH grade (score 0..maxPoints, locked)
    }
```

---

## 5. Frontend Architecture

### Fixed Provider Hierarchy

[App.jsx](../frontend/src/App.jsx) mounts providers in a strict dependency order:

```text
ThemeProvider
  └─ LanguageProvider
       └─ ToastProvider
            └─ AuthProvider
                 └─ BrowserRouter
                      └─ AppShell (skip link, Navbar, forced pw-rotation redirect, Suspense/Routes, Footer)
```

- **ThemeProvider** ([ThemeProvider.jsx](../frontend/src/context/ThemeProvider.jsx)): Persists `'light' | 'dark'` in `localStorage` under `foundry_theme` (defaults to `'light'`) and toggles the `dark` class on `document.documentElement`.
- **LanguageProvider** ([LanguageProvider.jsx](../frontend/src/context/LanguageProvider.jsx)): Persists `'ar' | 'en'` under `foundry_lang` (defaults to `'ar'` RTL unless explicitly `'en'`), updates `document.documentElement.lang`, `dir`, and `document.title`, and exposes `t()`, `formatCount()`, and `tServer()`.
- **ToastProvider** ([ToastProvider.jsx](../frontend/src/context/ToastProvider.jsx)): Capped at **4** simultaneous toasts (`prev.slice(-3)` + new toast); auto-dismisses `error` after `5500 ms` and `success`/`warning`/`info` after `4000 ms`.
- **AuthProvider** ([AuthProvider.jsx](../frontend/src/context/AuthProvider.jsx)): Stores JWT in `localStorage` (`token`), verifies session via `GET /api/users/me`, guards against stale responses with `authGenRef`, clears `sessionStorage` quiz drafts (`foundry_quiz_draft_*`) on logout/account switch, and listens to cross-tab `storage` events.

### Route Inventory (14 Pages)

| Route | Component | Loading | Access |
| :--- | :--- | :--- | :--- |
| `/` | `Home` | Eager | Public |
| `/courses` | `Courses` | Eager | Public |
| `/about` | `About` | Lazy | Public |
| `/contact` | `Contact` | Lazy | Public |
| `/login` | `Login` | Lazy | Public |
| `/register` | `Register` | Lazy | Public |
| `/forgot-password` | `ForgotPassword` | Lazy | Public (pw-rotation exempt) |
| `/reset-password/:token` | `ResetPassword` | Lazy | Public (pw-rotation exempt) |
| `/verify-email/:token` | `VerifyEmail` | Lazy | Public (pw-rotation exempt) |
| `/instructor` | `InstructorDashboard` | Lazy | `super_admin`, `admin`, `instructor` |
| `/course/new` | `CreateCourse` | Lazy | `super_admin`, `admin`, `instructor` |
| `/admin` | `AdminDashboard` | Lazy | `super_admin`, `admin` |
| `/course/:id` | `CourseDetails` (`key={id}`) | Lazy | Authenticated (`ProtectedRoute`) |
| `/profile` | `Profile` | Lazy | Authenticated (`ProtectedRoute`, pw-rotation exempt) |
| `*` | `NotFound` | Inline | Public |

### Localization, Error Translation & Pluralization

[translations.js](../frontend/src/i18n/translations.js) contains `1,212` English keys and `1,212` Arabic keys (verified parity via `frontend/src/i18n/__tests__/translations.test.js` and CI):
- **`COUNT_FORMS` + `formatPluralCount(count, noun, lang)`**: Supports English (`zero`/`one`/`many`) and full Arabic plural categories (`zero`/`one`/`two`/`few` for `3..10`/`many` for `11+`) across `course`, `module`, `lesson`, `quiz`, `question`, `attempt`, `point`, `minute`, `assignment`, and `student`.
- **`translateServerError(message, lang, fallbackKey)`**: Maps exact backend error strings (`SERVER_MESSAGE_AR`), dynamic regex patterns (e.g., `Cannot lower maxPoints (...)` and `Score must be between 0 and ...`), and `Network error:` prefixes into Arabic when `lang === 'ar'`.

### Serialized Media Session Queue (`useMediaSession`)

Because all protected course media shares a single `lms_media` cookie (`Path=/api/files`), concurrent `POST /api/files/session` calls would race and clobber cookie updates. [mediaSessionQueue.js](../frontend/src/hooks/mediaSessionQueue.js) and [useMediaSession.js](../frontend/src/hooks/useMediaSession.js) prevent this:

- **Global promise chain (`sessionQueueTail`):** Serializes all session cookie minting/refresh calls tab-wide.
- **In-flight deduplication (`inFlightSessions`):** Multiple components requesting the same `userToken:courseId` key share one promise.
- **Reference-counted active keys (`activeSessionKeys`):** Queued calls whose view unmounted abort early with `code: 'SUPERSEDED'`.
- **Proactive refresh & error handling:** Refreshes `60s` before `expiresAt` (`REFRESH_LEAD_MS = 60_000`, fallback TTL `300_000 ms`) and on `document` `visibilitychange` when due. Retries transient failures up to `MAX_TRANSIENT_RETRIES = 6` with exponential backoff (`10s` -> `60s`). `401` triggers `logoutUser()`; `403`/`404` stops permanently until course/token changes.

### Safe Markdown Rendering & API Contract

- **Markdown:** [MarkdownRenderer.jsx](../frontend/src/components/media/MarkdownRenderer.jsx) uses `react-markdown` + `remark-gfm` with **no** raw HTML plugin (`rehype-raw` is absent), custom `sanitizeMarkdownUrl` allowing only `http:`, `https:`, `mailto:`, and `/api/files/<24-hex>[?download=1]`, `rel="noopener noreferrer"` on external links, and lazy placeholder gating on `sessionReady` for protected inline images.
- **Proxy, Dual-Mode Uploads & Google Identity:** `api.js` sends `credentials: 'include'` on auth endpoints (`login`, `googleLogin`, `logout`, `resetPassword`, `changePassword`), `filesAPI.createSession`, `filesAPI.deleteFile`, `getUploadConfig`, and presign/complete calls. `directUploadClient.js` + `uploadTransport.js` select local multipart (`withCredentials = true`, `120s` stall watchdog) or 3-step direct-to-S3 presigned `PUT` (`withCredentials = false`) automatically; `googleScriptLoader.js` + `googleIdentity.js` lazily load Google Identity Services and isolate per-button OAuth flows. `gradebookAPI.exportCourseGradebookCsv` uses `downloadBlob` and parses RFC 5987 `filename*` from the exposed `Content-Disposition` header.

---

## 6. Database Seeding & Bootstrap

Automatic seeding runs inside `DBconnected()` in [app.js](../backend/app.js) after `mongoose.connect(dbUrl)` succeeds (and before `mediaReaperService.startMediaReaper()`):

1. **`seedAll()`** ([index.js](../backend/src/seed/index.js)): Runs `seedAdmin()` followed by `seedCourses()`. Errors are caught and logged without crashing startup.
2. **`seedAdmin()`** ([adminSeeder.js](../backend/src/seed/adminSeeder.js)):
   - Exits immediately if any `role: "super_admin"` user exists.
   - Requires `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`; skips seeding if any are missing.
   - If a user with `ADMIN_EMAIL` already exists with `role: "admin"`, promotes that account to `super_admin` and sets `isActive: true`.
   - Otherwise hashes `ADMIN_PASSWORD` with bcrypt cost `10` and creates a `super_admin` with `isActive: true` and `mustChangePassword: false`.
3. **`seedCourses()`** ([courseSeeder.js](../backend/src/seed/courseSeeder.js)):
   - Runs inside `runOptionalTransaction`.
   - If courses already exist, backfills missing `status` fields to `"published"` and repairs any missing `Module.course` / `Lesson.module` back-references.
   - If the database has `0` courses, assigns the first existing `instructor`, `super_admin`, or `admin` user as instructor and inserts `7` published demo courses, with `2` modules and `3` placeholder lessons attached to `"Complete Web Development Bootcamp"`.
4. **Standalone CLI script** ([createAdmin.js](../backend/scripts/createAdmin.js)): Connects directly via `process.env.DB_URL` to manually create or promote the `super_admin` account from `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`.
