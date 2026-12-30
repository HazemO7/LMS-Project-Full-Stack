# REST API Reference

Complete, code-verified REST API reference for the **LMS Full-Stack Platform** backend (Express 5 + MongoDB/Mongoose).

**Related docs:** [Documentation Index](./README.md) · [Architecture](./ARCHITECTURE.md) · [Security Policy](../SECURITY.md) · [Project Overview](../README.md)

---

## Table of Contents

- [API Conventions](#api-conventions)
  - [Base URLs](#base-urls)
  - [Authentication & Sessions](#authentication--sessions)
  - [Standard Error Envelopes](#standard-error-envelopes)
  - [Rate Limiters](#rate-limiters)
  - [Pagination Conventions](#pagination-conventions)
  - [Password Policy & ObjectId Format](#password-policy--objectid-format)
  - [Route Ordering, Filenames & Legacy Notes](#route-ordering-filenames--legacy-notes)
- [Endpoint Index (87 Mounted Routes)](#endpoint-index-87-mounted-routes)
- [1. Authentication (`/api/auth`)](#1-authentication-apiauth)
- [2. Users (`/api/users`)](#2-users-apiusers)
- [3. Admin Governance (`/api/admin`)](#3-admin-governance-apiadmin)
- [4. Courses & Gradebook (`/api/courses`)](#4-courses--gradebook-apicourses)
- [5. Modules (`/api/modules`)](#5-modules-apimodules)
- [6. Lessons (`/api/lessons`)](#6-lessons-apilessons)
- [7. Protected Media & Files (`/api/files`)](#7-protected-media--files-apifiles)
- [8. Quizzes & Attempts (`/api/quizzes`)](#8-quizzes--attempts-apiquizzes)
- [9. Assignments & Submissions (`/api/assignments`)](#9-assignments--submissions-apiassignments)
- [10. Instructor Studio (`/api/instructor`)](#10-instructor-studio-apiinstructor)
- [11. Direct Student Progress & Enrollment Endpoints](#11-direct-student-progress--enrollment-endpoints)
- [12. Health & Readiness Probes (`/api/health`)](#12-health--readiness-probes-apihealth)

---

## API Conventions

### Base URLs

| Environment | Base URL | Notes |
| --- | --- | --- |
| Frontend default (`frontend/src/services/api.js`) | `/api` | Same-origin (`import.meta.env.VITE_API_URL \|\| '/api'`). Required for seamless `lms_media` cookie delivery. |
| Docker Compose (Nginx reverse proxy) | `http://localhost/api` | Proxies `/api/` to `http://backend:8000` with buffering disabled and `client_max_body_size 2055m`. |
| Vite dev server proxy | `http://localhost:5173/api` | Proxies `/api` to `http://localhost:8000`. |
| Direct backend API | `http://localhost:8000/api` | Bound to `127.0.0.1:8000:8000` in `docker-compose.yml` (`PORT=8000`). `backend/app.js` falls back to port `3000` if `PORT` is unset outside Docker. |

CORS (`backend/app.js`) allows `[process.env.CLIENT_URL]` in production, adding `"http://localhost"` and `"http://localhost:5173"` only when `NODE_ENV !== "production"`, with `credentials: true` and `exposedHeaders: ["Content-Disposition"]`.

Every HTTP request receives a UUID `req.id` (`assignId` middleware) and is logged with sensitive headers redacted and query strings sanitized (`requestLogger`).

### Authentication & Sessions

1. **Bearer JWT (`Authorization: Bearer <jwt>`)**
   - Issued by `POST /api/auth/login` (`HS256`, `expiresIn: "1d"`).
   - Payload: `{ id, role, tokenVersion }`.
   - Verified by `protect` (`backend/src/middleware/authmiddleware.js`). Tokens with `purpose: "media"` are rejected (`401 { "msg": "Invalid token type" }`).
   - Every authenticated request checks live MongoDB state:
     - User must still exist (`401 { "msg": "User no longer exists" }`).
     - User must not be suspended (`isActive === false` → `403 { "msg": "...", "code": "ACCOUNT_SUSPENDED" }`).
     - `decoded.tokenVersion` must match `user.tokenVersion` and `decoded.iat` must be `>=` `user.passwordChangedAt` (in seconds) (`401 { "msg": "User recently changed password! Please log in again." }`).
   - `optionalProtect` (used only on `GET /api/courses`) attaches `req.user` when a valid Bearer token is present and silently continues anonymously otherwise.

2. **Forced Password Rotation (`mustChangePassword: true`)**
   - Staff accounts created via `POST /api/admin/users` start with `mustChangePassword: true`.
   - While true, `protect` blocks every endpoint with `403 { "msg": "You must change your temporary password before continuing.", "code": "PASSWORD_CHANGE_REQUIRED" }` **except** this exact allowlist:
     - `GET /api/users/me`
     - `PUT /api/auth/change-password`
     - `POST /api/auth/logout`

3. **HttpOnly Media Session Cookie (`lms_media`)**
   - Protected media streams (`GET /api/files/:id`) authenticate using the `lms_media` cookie — **not** the `Authorization: Bearer` header — so native `<video>`, `<img>`, and PDF/download requests work cleanly.
   - Mint or refresh via `POST /api/files/session` with a Bearer token and `{ "courseId": "<id>" }`.
   - Cookie attributes (`backend/src/services/authService.js` & `mediaTokenService.js`):
     - `Name`: `lms_media`
     - `HttpOnly`: `true`
     - `SameSite`: `Lax`
     - `Path`: `/api/files`
     - `Secure`: `true` when `COOKIE_SECURE === "true"` or (`NODE_ENV === "production"` and `req.secure` is true)
     - `Max-Age`: `300` seconds (`5 minutes`, `HS256`, `purpose: "media"`)
   - Holds up to **8** concurrent course grants (`MAX_MEDIA_GRANTS = 8`); adding a 9th evicts the earliest-expiring grant. Switching accounts resets the grant list.
   - Browser callers **must** pass `credentials: 'include'` (`fetch`) or `withCredentials: true` (`XMLHttpRequest`). In `curl`, save and replay cookies with `-c cookies.txt` and `-b cookies.txt`.

### Standard Error Envelopes

The codebase uses three slightly different JSON error shapes depending on which middleware or controller handled the request. Clients should read `data.msg || data.message` (as `frontend/src/services/api.js` does).

| Source | Example JSON Shape | Notes |
| --- | --- | --- |
| `errorMiddleware.js` (`AppError`, Multer, Express 5 query parsers, `NODE_ENV !== "development"`) | `{ "status": "fail", "message": "Course not found" }` | `5xx` non-operational errors return `{ "status": "error", "message": "Something went very wrong!" }`. Multer `LIMIT_FILE_SIZE` maps to `413`; `LIMIT_UNEXPECTED_FILE`, `LIMIT_FILE_COUNT`, `LIMIT_FIELD_*` map to `400`. |
| `errorMiddleware.js` (`NODE_ENV === "development"`) | `{ "status": "fail", "error": { ... }, "message": "...", "stack": "..." }` | Includes raw error object and stack trace. |
| `protect`, `authorize`, `validateRequest` (`authValidator.js`) | `{ "msg": "No token provided, authorization denied" }` | Validation failures join all Joi detail messages with `", "` into `msg`. `protect` adds `"code"` for `ACCOUNT_SUSPENDED` / `PASSWORD_CHANGE_REQUIRED`, and `"error"` (JWT error message) on `401` verification failure. |
| `courseOwnershipGuard("module" \| "lesson")`, `curriculumReadGuard`, `enrollmentGuard`, `moduleController`, `lessonController`, `progressController`, `enrollmentController`, `userController` | `{ "message": "Invalid course ID" }` | Omits the `status` field on errors. (`courseOwnershipGuard("course")` includes `status: "fail"`.) |
| `POST /api/auth/login` special payloads | `{ "message": "Invalid email or password", "remainingAttempts": 4 }` | Lockout (`423`) returns `{ "message": "...", "lockedUntil": "<ISO date>" }`. Suspension (`403`) returns `{ "message": "...", "code": "ACCOUNT_SUSPENDED" }`. |
| `governanceLockService.js` contention | `{ "status": "fail", "message": "Another privileged administrative change is in progress. Please retry." }` | HTTP `409`. Lease expiry before commit returns `"Governance lock expired before commit. Please retry."` (`409`). |

### Rate Limiters

All limiters are defined in `backend/src/middleware/rateLimiter.js` using `express-rate-limit` with `standardHeaders: true` (`RateLimit-*` headers) and `legacyHeaders: false`. Authenticated limiters use `req.user?._id?.toString() || ipKeyGenerator(req.ip)`.

| Limiter | Mounted Route(s) | Window | Max | Key | HTTP `429` JSON Body |
| --- | --- | --- | --- | --- | --- |
| `forgotPasswordLimiter` | `POST /api/auth/forgot-password` | `1 hour` (`3600000 ms`) | `5` | Client IP | `{ "msg": "Too many password reset requests from this IP, please try again after an hour." }` |
| `resetPasswordLimiter` | `PUT /api/auth/reset-password/:token`, `PUT /api/users/verify-email/:token` | `1 hour` (`3600000 ms`) | `10` | Client IP | `{ "msg": "Too many password reset attempts from this IP, please try again after an hour." }` |
| `changePasswordLimiter` | `PUT /api/auth/change-password`, `POST /api/auth/google/link`, `DELETE /api/auth/google/link` | `15 min` (`900000 ms`) | `5` | Client IP | `{ "msg": "Too many password change attempts from this IP, please try again after 15 minutes." }` |
| `loginLimiter` | `POST /api/auth/login`, `POST /api/auth/google` | `15 min` (`900000 ms`) | `20` | Client IP | `{ "message": "Too many login attempts. Please try again later." }` |
| `emailChangeLimiter` | `POST /api/users/me/email-change`, `POST /api/users/me/email-change/resend` | `15 min` (`900000 ms`) | `5` | User ID (fallback IP) | `{ "status": "fail", "message": "Too many email change requests. Please try again after 15 minutes." }` |
| `uploadLimiter` | `POST /api/files/upload`, `POST /api/files/presign`, `POST /api/users/me/avatar`, `POST /api/users/me/avatar/presign` | `15 min` (`900000 ms`) | `60` | User ID (fallback IP) | `{ "status": "fail", "message": "Too many upload requests. Please try again later." }` |
| `uploadCompleteLimiter` | `POST /api/files/complete`, `POST /api/users/me/avatar/complete` | `15 min` (`900000 ms`) | `60` | User ID (fallback IP) | `{ "status": "fail", "message": "Too many upload completion requests. Please try again later." }` |
| `mediaSessionLimiter` | `POST /api/files/session` | `5 min` (`300000 ms`) | `120` | User ID (fallback IP) | `{ "status": "fail", "message": "Too many media session requests. Please try again later." }` |
| `submissionUploadLimiter` | `POST /api/files/submission-upload`, `POST /api/files/submission-presign` | `15 min` (`900000 ms`) | `20` | User ID (fallback IP) | `{ "status": "fail", "message": "Too many submission upload requests. Please try again later." }` |
| `submissionCompleteLimiter` | `POST /api/files/submission-complete` | `15 min` (`900000 ms`) | `20` | User ID (fallback IP) | `{ "status": "fail", "message": "Too many submission upload completion requests. Please try again later." }` |
| `gradebookExportLimiter` | `GET /api/courses/:id/gradebook/export` | `5 min` (`300000 ms`) | `10` | User ID (fallback IP) | `{ "status": "fail", "message": "Too many gradebook export requests. Please try again later." }` |

### Pagination Conventions

| Endpoint | Mode | Defaults & Bounds | Invalid Param Behavior | Response Metadata |
| --- | --- | --- | --- | --- |
| `GET /api/courses` | Offset | `page=1`, `limit=6`, max `100` | Invalid falls back to default; `limit > 100` clamped to `100`. | Top-level `page`, `limit`, `totalCourses`, `totalPages`, `results`, `data`. |
| `GET /api/admin/users` | Offset (default) | `page=1`, `limit=10`, max `100` | Invalid or `limit > 100` falls back to default. | Top-level `page`, `limit`, `totalUsers`, `totalPages`, `data`. |
| `GET /api/admin/users` | Cursor (`cursor` or `cursorMode=true`) | `limit=10`, max `100`, sort `_id: -1` | Invalid `cursor` returns `400 { "status": "fail", "message": "Invalid cursor ID" }`. | Top-level `limit`, `nextCursor` (`string \| null`), `data`. |
| `GET /api/admin/courses` | Offset | `page=1`, `limit=10`, max `100` | Invalid or `limit > 100` falls back to default. | Top-level `page`, `limit`, `totalCourses`, `totalPages`, `data`. |
| `GET /api/admin/audit-logs` | Offset | `page=1`, `limit=15`, max `100` | Invalid or `limit > 100` falls back to default. | Top-level `page`, `limit`, `totalLogs`, `totalPages`, `data`. |
| `GET /api/instructor/dashboard` | Offset | `page=1`, `limit=25`, max `100` | Joi strict validation → `400 { "status": "fail", "message": "..." }`. | `data.pagination: { page, limit, total, totalPages }`. |
| `GET /api/instructor/pending-submissions` | Offset | `page=1`, `limit=25`, max `100` | Joi strict validation → `400 { "status": "fail", "message": "..." }`. | `data.pagination: { page, limit, total, totalPages }`. |
| `GET /api/courses/:id/gradebook` | Offset | `page=1`, `limit=25`, max `100` | Joi strict validation → `400 { "status": "fail", "message": "..." }`. | `data.pagination: { page, limit, total, totalPages }`. |

*(Internally, `GET /api/courses/:id/gradebook/export` streams in 250-student keyset batches with a hard cap of `5,000` enrolled students.)*

### Password Policy & ObjectId Format

- **ObjectId**: 24-character hex string (`/^[0-9a-fA-F]{24}$/`). Assessment Joi schemas lowercase valid IDs automatically.
- **Password Policy** (`backend/src/utils/passwordUtils.js`):
  - Minimum `8` characters
  - Maximum `72` UTF-8 bytes (`bcrypt` ceiling)
  - Must include at least one uppercase letter (`[A-Z]`), one lowercase letter (`[a-z]`), one digit (`\d`), and one special character (`[!@#$%^&*(),.?":{}|<>]`).
- **Safe URL Validation** (`backend/src/utils/urlValidator.js`):
  - `externalUrl` (submissions) and `externalLinks[].url` (lessons) must parse as valid `http:` or `https:` URLs.
- **Roles** (4-tier hierarchy): `super_admin`, `admin`, `instructor`, `student`.
- **Safe FileAsset projection** (`PUBLIC_FILE_ASSET_FIELDS`): `{ _id, kind, visibility, originalName, mimeType, size }`. `storageKey` is never exposed by the API.
- **Safe Public Instructor projection** (`PUBLIC_INSTRUCTOR_FIELDS`): `{ _id, name, specialty, bio }`.

### Route Ordering, Filenames & Legacy Notes

- **Static routes registered before wildcard `/:id` routes**:
  - `courseRoutes.js`: `/:id/full`, `/:id/quizzes`, `/:id/assignments`, `/:id/gradebook/export`, `/:id/gradebook` precede `/:id`.
  - `fileRoutes.js`: `/config`, `/presign`, `/complete`, `/submission-presign`, `/submission-complete`, `/upload`, `/submission-upload`, `/session` precede `/:id`.
  - `quizRoutes.js`: `/attempts/:attemptId/submit`, `/attempts/:attemptId` precede `/:id`.
  - `assignmentRoutes.js`: `/submissions/:submissionId/grade` precedes `/:id`.
  - `userRoutes.js`: `/me`, `/me/email-change*`, `/verify-email/:token`, `/me/avatar*` precede `/:id/role`.
- **Route filenames with legacy spellings**:
  - `backend/src/routes/authRouters.js` (mounted at `/api/auth`)
  - `backend/src/routes/moudleRoutes.js` (mounted at `/api/modules`)
- **Legacy unmounted router**:
  - `backend/src/routes/progressRoutes.js` is imported in `backend/app.js` line 70 (`progressRoutes`) but **never mounted** via `app.use(...)`. It defines `POST /:id/complete` and `GET /:id` with `protect` only (no `authorize("student")`). The active student routes are the 3 direct handlers mounted at `backend/app.js:100-102` (Section 11).
- **Legacy unused validator**:
  - `backend/src/controllers/validation/authvalidation.js` (min 6-char password, name 3–30) is **not imported by any route**. Active auth validation lives in `backend/src/validators/authValidator.js`.
- **Notable implementation quirks**:
  - `PATCH /api/users/me` rejects direct email changes (`400`) in favor of `/api/users/me/email-change`, validates rich profile fields (`name`, `specialty`, `bio`, `location`, `socialLinks`) for all roles, accepts `password` + `currentPassword` (not `newPassword`), has no rate limiter, and does **not** clear `lms_media` (though it increments `tokenVersion` and sets `passwordChangedAt`). Prefer `PUT /api/auth/change-password`.
  - `POST /api/auth/register` validates `email` with Joi without `.trim().lowercase()`, whereas the controller normalizes email to trimmed lowercase before lookup/insert.
  - `CLIENT_URL` fallback differs between `forgotPassword` (`http://localhost:3000`) and staff onboarding email (`http://localhost:5173`).
  - `GET /api/courses/:id` enforces `protect` (no anonymous access), whereas `GET /api/courses` uses `optionalProtect`.
  - `POST /api/files/upload` and `POST /api/files/submission-upload` enforce Multer `limits: { files: 1, fields: 0, parts: 1 }` — `courseId` **must** be sent as a query parameter, never as a form field.
  - Module and lesson endpoints return **raw Mongoose documents** (not wrapped in `{ status: "success", data }`).
  - `POST /api/lessons/:id/complete` **toggles** `completed` (`true` ↔ `false`) rather than idempotently setting `true`.

---

## Endpoint Index (87 Mounted Routes)

| Domain | Method | Path | Access |
| --- | --- | --- | --- |
| Health | `GET` | `/api/health` | Public (liveness probe) |
| Health | `GET` | `/api/health/ready` | Public (DB readiness probe) |
| Auth | `GET` | `/api/auth/providers` | Public (OAuth provider config) |
| Auth | `POST` | `/api/auth/register` | Public (if `allowPublicRegistration`) |
| Auth | `POST` | `/api/auth/login` | Public |
| Auth | `POST` | `/api/auth/google` | Public (Google ID token) |
| Auth | `POST` | `/api/auth/google/link` | Authenticated (explicit link) |
| Auth | `DELETE` | `/api/auth/google/link` | Authenticated (requires local password) |
| Auth | `POST` | `/api/auth/logout` | Public (soft logout) |
| Auth | `POST` | `/api/auth/forgot-password` | Public |
| Auth | `PUT` | `/api/auth/reset-password/:token` | Public (token) |
| Auth | `PUT` | `/api/auth/change-password` | Authenticated (rotation-allowed) |
| Users | `GET` | `/api/users/me` | Authenticated (rotation-allowed) |
| Users | `PATCH` | `/api/users/me` | Authenticated |
| Users | `POST` | `/api/users/me/email-change` | Authenticated (password + non-Google) |
| Users | `POST` | `/api/users/me/email-change/resend` | Authenticated (60s cooldown) |
| Users | `DELETE` | `/api/users/me/email-change` | Authenticated |
| Users | `PUT` | `/api/users/verify-email/:token` | Public (15-min token) |
| Users | `POST` | `/api/users/me/avatar` | Authenticated (`STORAGE_DRIVER=local`) |
| Users | `POST` | `/api/users/me/avatar/presign` | Authenticated (`STORAGE_DRIVER=s3`) |
| Users | `POST` | `/api/users/me/avatar/complete` | Authenticated (`STORAGE_DRIVER=s3`) |
| Users | `DELETE` | `/api/users/me/avatar` | Authenticated |
| Users | `PATCH` | `/api/users/:id/role` | `super_admin`, `admin` |
| Admin | `GET` | `/api/admin/stats` | `super_admin`, `admin` |
| Admin | `GET` | `/api/admin/users` | `super_admin`, `admin` |
| Admin | `POST` | `/api/admin/users` | `super_admin`, `admin` (role-gated) |
| Admin | `PATCH` | `/api/admin/users/:id/role` | `super_admin`, `admin` (tier-gated) |
| Admin | `PATCH` | `/api/admin/users/:id/status` | `super_admin`, `admin` (tier-gated) |
| Admin | `GET` | `/api/admin/courses` | `super_admin`, `admin` |
| Admin | `GET` | `/api/admin/courses/:id/enrollments` | `super_admin`, `admin` |
| Admin | `POST` | `/api/admin/courses/:id/enrollments` | `super_admin`, `admin` |
| Admin | `DELETE` | `/api/admin/courses/:id/enrollments/:userId` | `super_admin`, `admin` |
| Admin | `DELETE` | `/api/admin/users/:id` | `super_admin` |
| Admin | `PATCH` | `/api/admin/courses/:id/transfer` | `super_admin` |
| Admin | `GET` | `/api/admin/settings` | `super_admin` |
| Admin | `PUT` | `/api/admin/settings` | `super_admin` |
| Admin | `GET` | `/api/admin/audit-logs` | `super_admin` |
| Courses | `POST` | `/api/courses` | `super_admin`, `admin`, `instructor` |
| Courses | `GET` | `/api/courses` | Public (`optionalProtect`) |
| Courses | `GET` | `/api/courses/:id/full` | Admin, Owner, or Enrolled Student |
| Courses | `GET` | `/api/courses/:id/quizzes` | Admin, Owner, or Enrolled Student |
| Courses | `GET` | `/api/courses/:id/assignments` | Admin, Owner, or Enrolled Student |
| Courses | `GET` | `/api/courses/:id/gradebook/export` | Admin or Owner Instructor |
| Courses | `GET` | `/api/courses/:id/gradebook` | Admin or Owner Instructor |
| Courses | `GET` | `/api/courses/:id` | Authenticated (status-gated) |
| Courses | `PUT` | `/api/courses/:id` | Admin or Owner Instructor |
| Courses | `DELETE` | `/api/courses/:id` | Admin or Owner Instructor |
| Courses | `POST` | `/api/courses/:id/enroll` | `student` |
| Modules | `POST` | `/api/modules` | Admin or Owner Instructor |
| Modules | `GET` | `/api/modules` | `super_admin`, `admin` |
| Modules | `GET` | `/api/modules/:id` | Admin, Owner, or Enrolled Student |
| Modules | `PUT` | `/api/modules/:id` | Admin or Owner Instructor |
| Modules | `DELETE` | `/api/modules/:id` | Admin or Owner Instructor |
| Lessons | `POST` | `/api/lessons` | Admin or Owner Instructor |
| Lessons | `GET` | `/api/lessons` | `super_admin`, `admin` |
| Lessons | `GET` | `/api/lessons/:id` | Admin, Owner, or Enrolled Student |
| Lessons | `PUT` | `/api/lessons/:id` | Admin or Owner Instructor |
| Lessons | `DELETE` | `/api/lessons/:id` | Admin or Owner Instructor |
| Files | `GET` | `/api/files/config` | Authenticated |
| Files | `POST` | `/api/files/presign` | Admin or Owner Instructor (`STORAGE_DRIVER=s3`) |
| Files | `POST` | `/api/files/complete` | Admin or Owner Instructor (`STORAGE_DRIVER=s3`) |
| Files | `POST` | `/api/files/submission-presign` | Enrolled `student` (`STORAGE_DRIVER=s3`) |
| Files | `POST` | `/api/files/submission-complete` | Enrolled `student` (`STORAGE_DRIVER=s3`) |
| Files | `POST` | `/api/files/upload` | Admin or Owner Instructor (`STORAGE_DRIVER=local`) |
| Files | `POST` | `/api/files/submission-upload` | Enrolled `student` (`STORAGE_DRIVER=local`) |
| Files | `POST` | `/api/files/session` | Authenticated (course-gated) |
| Files | `GET` | `/api/files/:id` | Public thumbnail or `lms_media` cookie |
| Files | `DELETE` | `/api/files/:id` | Uploader or Admin (pending only) |
| Quizzes | `POST` | `/api/quizzes/attempts/:attemptId/submit` | Owning `student` |
| Quizzes | `GET` | `/api/quizzes/attempts/:attemptId` | Manager or Owning `student` |
| Quizzes | `POST` | `/api/quizzes` | Admin or Owner Instructor |
| Quizzes | `POST` | `/api/quizzes/:id/attempts` | Enrolled `student` |
| Quizzes | `GET` | `/api/quizzes/:id` | Manager or Enrolled `student` |
| Quizzes | `PUT` | `/api/quizzes/:id` | Admin or Owner Instructor |
| Quizzes | `DELETE` | `/api/quizzes/:id` | Admin or Owner Instructor |
| Assignments | `PATCH` | `/api/assignments/submissions/:submissionId/grade` | Admin or Owner Instructor |
| Assignments | `POST` | `/api/assignments` | Admin or Owner Instructor |
| Assignments | `GET` | `/api/assignments/:id` | Manager or Enrolled `student` |
| Assignments | `PUT` | `/api/assignments/:id` | Admin or Owner Instructor |
| Assignments | `DELETE` | `/api/assignments/:id` | Admin or Owner Instructor |
| Assignments | `PUT` | `/api/assignments/:id/submission` | Enrolled `student` |
| Assignments | `GET` | `/api/assignments/:id/submissions` | Admin or Owner Instructor |
| Instructor | `GET` | `/api/instructor/dashboard` | `super_admin`, `admin`, `instructor` |
| Instructor | `GET` | `/api/instructor/pending-submissions` | `super_admin`, `admin`, `instructor` |
| Direct | `GET` | `/api/my-courses` | `student` |
| Direct | `POST` | `/api/lessons/:id/complete` | `student` |
| Direct | `GET` | `/api/courses/:id/progress` | `student` |

---

## 1. Authentication (`/api/auth`)

Source: `backend/src/routes/authRouters.js`, `backend/src/controllers/authController.js`, `backend/src/validators/authValidator.js`.

### `POST /api/auth/register`

Register a new `student` account when public registration is enabled in `PlatformSettings`.

- **Middleware:** `validateRequest(registerSchema)`
- **Body (`registerSchema`):**
  - `name` (`string`, required)
  - `email` (`string`, valid email, required)
  - `password` (`string`, required — must satisfy password policy & ≤ 72 UTF-8 bytes)
- **Status codes:** `201`, `400` (Joi error or `"Account Already Exist"`), `403` (`"Public registration is currently closed by the administrator."`), `500`

```bash
curl -X POST http://localhost/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Sara Ali","email":"sara@example.com","password":"Password1!"}'
```

```json
{
  "msg": "Done Created User",
  "data": {
    "_id": "665f1a2b3c4d5e6f7a8b9c01",
    "name": "Sara Ali",
    "email": "sara@example.com",
    "role": "student",
    "isActive": true,
    "mustChangePassword": false,
    "specialty": "",
    "bio": "",
    "createdBy": null,
    "loginAttempts": 0,
    "lockUntil": null,
    "createdAt": "2026-04-01T10:00:00.000Z",
    "updatedAt": "2026-04-01T10:00:00.000Z"
  }
}
```

### `POST /api/auth/login`

Authenticate and receive a 1-day Bearer JWT. Locks the account for `5 minutes` after `5` consecutive failed attempts (`MAX_LOGIN_ATTEMPTS = 5`, `LOCK_TIME = 300000 ms`).

- **Middleware:** `loginLimiter` (20 req / 15 min / IP), `validateRequest(loginSchema)`
- **Body (`loginSchema`):**
  - `email` (`string`, valid email, required)
  - `password` (`string`, required)
- **Status codes:** `200`, `400` (Joi), `401` (invalid credentials; includes `remainingAttempts` when email exists), `403` (`ACCOUNT_SUSPENDED`), `423` (locked; includes `lockedUntil`), `429` (`loginLimiter`), `500` (`JWT_SECRET` missing)

```bash
curl -X POST http://localhost/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"sara@example.com","password":"Password1!"}'
```

```json
{
  "msg": "Success Login",
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "role": "student",
  "mustChangePassword": false
}
```

### `POST /api/auth/logout`

Soft logout: clears the `lms_media` cookie and, if a valid non-media `Authorization: Bearer <token>` header is present on an active account, increments `tokenVersion` to revoke that session server-side. Always returns `200`.

- **Middleware:** None (rotation-allowlisted in `protect` if called with token)
- **Status codes:** `200`

```bash
curl -X POST http://localhost/api/auth/logout \
  -H "Authorization: Bearer $TOKEN" \
  -c cookies.txt -b cookies.txt
```

```json
{
  "msg": "Success Logout"
}
```

### `POST /api/auth/forgot-password`

Issues a SHA-256-hashed 32-byte reset token (expires in `15 minutes`) and emails a reset link (`${CLIENT_URL || "http://localhost:3000"}/reset-password/<plainToken>`). Always returns the same generic `200` message regardless of whether the email exists.

- **Middleware:** `forgotPasswordLimiter` (5 req / 1 hr / IP), `validateRequest(forgotPasswordSchema)`
- **Body (`forgotPasswordSchema`):**
  - `email` (`string`, valid email, required)
- **Status codes:** `200`, `400` (Joi), `429`, `503` (`"Email service temporarily unavailable"`, token rolled back)

```bash
curl -X POST http://localhost/api/auth/forgot-password \
  -H "Content-Type: application/json" \
  -d '{"email":"sara@example.com"}'
```

```json
{
  "message": "If an account exists, a password reset email has been sent."
}
```

### `PUT /api/auth/reset-password/:token`

Resets password using the plain reset token from email, increments `tokenVersion`, clears `mustChangePassword` and reset fields, and clears the `lms_media` cookie.

- **Middleware:** `resetPasswordLimiter` (10 req / 1 hr / IP), `validateRequest(resetPasswordSchema)`
- **Path params:** `token` (`string`, hex reset token)
- **Body (`resetPasswordSchema`):**
  - `password` (`string`, required — password policy & ≤ 72 bytes; must differ from current password)
- **Status codes:** `200`, `400` (Joi, invalid/expired token, or same as current password), `429`

```bash
curl -X PUT http://localhost/api/auth/reset-password/9f8e7d6c... \
  -H "Content-Type: application/json" \
  -c cookies.txt \
  -d '{"password":"NewPassword2!"}'
```

```json
{
  "message": "Password reset successfully."
}
```

### `PUT /api/auth/change-password`

Changes the authenticated user's password (also used to complete forced rotation when `mustChangePassword: true`), increments `tokenVersion` atomically, clears `mustChangePassword`, and clears the `lms_media` cookie. Clients must re-authenticate with the new password.

- **Middleware:** `protect` (rotation-allowlisted), `changePasswordLimiter` (5 req / 15 min / IP), `validateRequest(changePasswordSchema)`
- **Body (`changePasswordSchema`):**
  - `currentPassword` (`string`, required)
  - `newPassword` (`string`, required — password policy & ≤ 72 bytes; must differ from current password)
- **Status codes:** `200`, `400` (Joi or same as current password), `401` (unauthenticated or incorrect current password), `403` (`ACCOUNT_SUSPENDED`), `404` (`"User not found."`), `409` (`"Password was changed concurrently. Please retry."`), `429`

```bash
curl -X PUT http://localhost/api/auth/change-password \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -c cookies.txt \
  -d '{"currentPassword":"Password1!","newPassword":"NewPassword2!"}'
```

```json
{
  "message": "Password changed successfully."
}
```

### `GET /api/auth/providers`

Returns public sign-in provider configuration derived from `GOOGLE_CLIENT_ID`.

- **Middleware:** None
- **Status codes:** `200`

```json
{
  "google": {
    "enabled": true,
    "clientId": "1234567890-abc.apps.googleusercontent.com"
  }
}
```

### `POST /api/auth/google`

Verifies a Google Identity Services ID token signature, issuer, audience, and verified email claim. Issues a 1-day Bearer JWT for previously linked users or newly provisioned `student` accounts (when `allowPublicRegistration` is enabled). Blocks silent merges into unlinked existing local password accounts (`409 EMAIL_EXISTS_USE_PASSWORD`).

- **Middleware:** `loginLimiter` (20 req / 15 min / IP), `validateRequest(googleAuthSchema)`
- **Body (`googleAuthSchema`):** `credential` (`string`, trimmed, 10–4096 chars, required)
- **Status codes:** `200` (`{ msg, token, role, mustChangePassword, isNewUser }`), `400` (Joi), `401` (invalid/expired token or unverified Google email), `403` (`ACCOUNT_SUSPENDED` or public registration closed), `409` (`EMAIL_EXISTS_USE_PASSWORD` or `GOOGLE_ACCOUNT_MISMATCH`), `423` (locked; includes `lockedUntil`), `429` (`loginLimiter`), `500` (`JWT_SECRET` missing), `503` (Google Sign-In not configured)

### `POST /api/auth/google/link`

Explicitly links a verified Google account whose email matches the authenticated user's profile email.

- **Middleware:** `protect`, `changePasswordLimiter` (5 req / 15 min / IP), `validateRequest(googleAuthSchema)`
- **Body (`googleAuthSchema`):** `credential` (`string`, trimmed, 10–4096 chars, required)
- **Status codes:** `200` (`{ status: "success", data: <sanitized user> }`), `400` (email mismatch or Joi), `401`, `403`, `404`, `409` (already linked to different Google account or Google account taken), `429`, `503`

### `DELETE /api/auth/google/link`

Unlinks Google Sign-In from the authenticated user's account. Atomically requires an existing local password so the user cannot lock themselves out.

- **Middleware:** `protect`, `changePasswordLimiter` (5 req / 15 min / IP)
- **Status codes:** `200` (`{ status: "success", data: <sanitized user> }`), `400` (`"Set a local password before unlinking Google Sign-In."`), `401`, `403`, `404`, `429`

---

## 2. Users (`/api/users`)

Source: `backend/src/routes/userRoutes.js`, `backend/src/controllers/userController.js`, `backend/src/services/emailChangeService.js`, `backend/src/services/userAvatarService.js`, `backend/src/validators/userValidator.js`.

### `GET /api/users/me`

Return the current authenticated user's sanitized profile (omits `password`, `googleId`, `tokenVersion`, reset tokens, and `pendingEmailToken`; includes `authProviders`, `hasPassword`, `hasGoogleLinked`, `avatar`, `location`, `socialLinks`, and `pendingEmail`).

- **Middleware:** `protect` (rotation-allowlisted)
- **Status codes:** `200`, `401`, `403` (`ACCOUNT_SUSPENDED`), `500`

```bash
curl http://localhost/api/users/me \
  -H "Authorization: Bearer $TOKEN"
```

```json
{
  "status": "success",
  "data": {
    "_id": "665f1a2b3c4d5e6f7a8b9c01",
    "name": "Sara Ali",
    "email": "sara@example.com",
    "role": "student",
    "isActive": true,
    "mustChangePassword": false,
    "authProviders": ["local"],
    "hasPassword": true,
    "hasGoogleLinked": false,
    "specialty": "",
    "bio": "",
    "location": "",
    "socialLinks": { "website": "", "github": "", "linkedin": "" },
    "avatar": null,
    "pendingEmail": null,
    "createdAt": "2026-04-01T10:00:00.000Z",
    "updatedAt": "2026-04-01T10:00:00.000Z"
  }
}
```

### `PATCH /api/users/me`

Update the current user's profile fields (validated via `validateProfileFields` for **all** roles). Direct email changes are **rejected (`400`)** in favor of `POST /api/users/me/email-change`. Optionally accepts `password` + `currentPassword` (see legacy quirk note in [Route Ordering, Filenames & Legacy Notes](#route-ordering-filenames--legacy-notes)).

- **Middleware:** `protect`
- **Body (all optional):**
  - `name` (`string`, trimmed, 2–100 chars, cannot be empty/whitespace if provided)
  - `email` (`string` — supplying a different email returns `400 "Use the verified email change flow to update your email address."`; duplicate returns `400 "Account Already Exist"`)
  - `specialty` (`string`, trimmed, max 100 chars)
  - `bio` (`string`, trimmed, max 500 chars)
  - `location` (`string`, trimmed, max 100 chars)
  - `socialLinks` (`{ website?, github?, linkedin? }` — each `http:`/`https:` URL max 300 chars or `""`)
  - `currentPassword` (`string` — required when `password` is supplied)
  - `password` (`string` — password policy & ≤ 72 bytes, must differ from current password; increments `tokenVersion` and clears `mustChangePassword` without clearing `lms_media`)
- **Status codes:** `200`, `400` (empty/invalid name, invalid text/social URL, direct email change attempt, duplicate email, missing currentPassword, passwordless account, password policy/byte limit, same password), `401` (unauthenticated or incorrect current password), `403` (`ACCOUNT_SUSPENDED` / `PASSWORD_CHANGE_REQUIRED`), `404` (user removed), `409` (concurrent password change), `500`

### `POST /api/users/me/email-change`

Initiates a verified email address change. Validates current password, rejects accounts with linked Google Sign-In (`400`), stores a SHA-256-hashed 15-minute verification token in `pendingEmailToken`, and emails `${CLIENT_URL || "http://localhost:5173"}/verify-email/<plainToken>` (rolls back pending state conditionally if SMTP fails).

- **Middleware:** `protect`, `emailChangeLimiter` (5 req / 15 min / user), `validateRequest(requestEmailChangeSchema)`
- **Body (`requestEmailChangeSchema`):** `newEmail` (`string`, valid email, max 254, required), `currentPassword` (`string`, max 128, required by service)
- **Status codes:** `200` (`{ status: "success", data: <sanitized user>, emailDeliveryMocked: boolean }`), `400` (Google linked, passwordless account, missing password, invalid/same/taken email), `401` (incorrect current password), `403`, `404`, `429`, `503` (SMTP unavailable)

### `POST /api/users/me/email-change/resend`

Rotates and resends the pending verification email after enforcing a `60s` cooldown (`RESEND_COOLDOWN_MS`). Uses conditional atomic updates (`409` on concurrent modification).

- **Middleware:** `protect`, `emailChangeLimiter` (5 req / 15 min / user)
- **Status codes:** `200` (`{ status: "success", data: <sanitized user>, emailDeliveryMocked: boolean }`), `400` (no active pending request, Google linked, email taken), `401`, `403`, `404`, `409` (concurrent modification), `429` (cooldown or limiter), `503`

### `DELETE /api/users/me/email-change`

Cancels any pending email change request and clears `pendingEmail*` fields.

- **Middleware:** `protect`
- **Status codes:** `200` (`{ status: "success", data: <sanitized user> }`), `401`, `403`, `404`

### `PUT /api/users/verify-email/:token`

Public endpoint confirming a pending email change token. Atomically swaps `User.email` to `pendingEmail`, clears pending fields, and sends a best-effort security alert to the previous email address.

- **Middleware:** `resetPasswordLimiter` (10 req / 1 hr / IP)
- **Path params:** `token` (`string`, plain verification token, 10–256 chars)
- **Status codes:** `200` (`{ status: "success", message: "Email address updated successfully.", email }`), `400` (invalid/expired token), `403` (account suspended), `409` (Google linked or email already taken), `429`

### `POST /api/users/me/avatar`

Uploads a local multipart profile photo (`PNG`, `JPEG`, or `WebP`, max `min(PlatformSettings.maxImageSizeMB, 5 MB)`), creating an attached public `visibility: "avatar"` `FileAsset` and staging any previous avatar for deletion via `PendingDeletion`.

- **Middleware:** `protect`, `uploadLimiter` (60 req / 15 min / user), `userAvatarService.createAvatarUploadPrecheck()`
- **Form Data (`multipart/form-data`):** `file` (single image, no extra fields)
- **Status codes:** `200` (`{ status: "success", data: <sanitized user> }`), `400` (`STORAGE_DRIVER=s3` or malformed multipart), `401`, `403`, `413`, `415`, `429`, `500`, `503`

### `POST /api/users/me/avatar/presign` & `POST /api/users/me/avatar/complete`

Direct-to-S3 avatar upload endpoints (enabled when `STORAGE_DRIVER=s3`; images only, ≤ 5 MB). `/presign` uses `uploadLimiter` + `avatarPresignSchema` (`{ originalName, size, mimeType? }`); `/complete` uses `uploadCompleteLimiter` + `completeUploadSchema` (`{ uploadTicket }`), records `ConsumedUploadTicket`, attaches the new avatar, and stages the previous avatar for deletion.

- **Middleware:** `protect` (+ respective limiters & validators)
- **Status codes:** `200` (`presign`: `{ status: "success", data: presignPayload }`; `complete`: `{ status: "success", data: <sanitized user> }`), `400`, `401`, `403`, `404`, `409`, `413`, `415`, `429`, `500`

### `DELETE /api/users/me/avatar`

Clears `User.avatar` and stages any previously attached avatar `FileAsset` for durable deletion.

- **Middleware:** `protect`
- **Status codes:** `200` (`{ status: "success", data: <sanitized user> }`), `401`, `403`, `500`

```bash
curl -X PATCH http://localhost/api/users/me \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"Sara M. Ali","bio":"Full-stack instructor"}'
```

```json
{
  "status": "success",
  "data": {
    "_id": "665f1a2b3c4d5e6f7a8b9c01",
    "name": "Sara M. Ali",
    "email": "sara@example.com",
    "role": "instructor",
    "isActive": true,
    "mustChangePassword": false,
    "specialty": "",
    "bio": "Full-stack instructor"
  }
}
```

### `PATCH /api/users/:id/role`

Alias delegating directly to `adminController.updateUserRole`. See [`PATCH /api/admin/users/:id/role`](#patch-apiadminusersidrole) for full semantics, body schema, guards, and status codes.

- **Middleware:** `protect`, `authorize("super_admin", "admin")`, `validateRequest(updateUserRoleSchema)`
- **Status codes:** `200`, `400`, `401`, `403`, `404`, `409`, `500`

---

## 3. Admin Governance (`/api/admin`)

Source: `backend/src/routes/adminRoutes.js`, `backend/src/controllers/adminController.js`, `backend/src/services/adminGovernanceHelper.js`, `backend/src/validators/adminValidator.js`.

All routes in this router inherit `router.use(protect, authorize("super_admin", "admin"))`. Mutating governance actions execute under `withSuperAdminLock` (leased MongoDB lock key `super_admin_mutation` + fenced ACID transaction on replica sets) and append immutable `AuditLog` entries.

### `GET /api/admin/stats`

Platform-wide aggregate counts.

- **Middleware:** `protect`, `authorize("super_admin", "admin")`
- **Status codes:** `200`, `401`, `403`, `500`

```bash
curl http://localhost/api/admin/stats \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

```json
{
  "status": "success",
  "data": {
    "users": {
      "total": 142,
      "superAdmins": 1,
      "admins": 2,
      "instructors": 9,
      "students": 130,
      "active": 140,
      "suspended": 2
    },
    "courses": { "total": 18 },
    "enrollments": { "total": 410 },
    "lessons": { "total": 204 }
  }
}
```

### `GET /api/admin/users`

List users with filtering and either offset pagination (default) or cursor pagination (`cursor` or `cursorMode=true`).

- **Middleware:** `protect`, `authorize("super_admin", "admin")`
- **Query params:**
  - `role` (`string`, default `"all"` — e.g. `"student"`, `"instructor"`, `"admin"`, `"super_admin"`, `"all"`)
  - `status` (`string`, default `"all"` — `"all"`, `"active"`, `"suspended"`, `"locked"`)
  - `search` (`string`, default `""` — case-insensitive escaped regex match on `name` or `email`)
  - `page` (`integer >= 1`, default `1`, offset mode only)
  - `limit` (`integer 1..100`, default `10`)
  - `cursor` (`ObjectId`, optional — triggers cursor mode sorted by `_id: -1`)
  - `cursorMode` (`"true"`, optional — triggers cursor mode starting from newest)
- **Status codes:** `200`, `400` (`"Invalid cursor ID"`), `401`, `403`, `500`

```bash
# Offset mode
curl "http://localhost/api/admin/users?role=instructor&status=active&page=1&limit=10" \
  -H "Authorization: Bearer $ADMIN_TOKEN"

# Cursor mode
curl "http://localhost/api/admin/users?cursorMode=true&limit=10" \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

```json
{
  "status": "success",
  "page": 1,
  "limit": 10,
  "totalUsers": 9,
  "totalPages": 1,
  "data": [
    {
      "_id": "665f1a2b3c4d5e6f7a8b9c10",
      "name": "Tariq Nabil",
      "email": "tariq@example.com",
      "role": "instructor",
      "isActive": true,
      "mustChangePassword": false,
      "specialty": "Distributed Systems",
      "bio": "",
      "createdAt": "2026-04-01T10:00:00.000Z"
    }
  ]
}
```

Cursor mode response shape: `{ "status": "success", "limit": 10, "nextCursor": "665f1a2b3c4d5e6f7a8b9c10", "data": [ ... ] }` (`nextCursor` is `null` on the final page).

### `POST /api/admin/users`

Create a user account with `mustChangePassword: true` and optionally send an onboarding email. `admin` callers cannot create `admin` or `super_admin` accounts (`403`). Audits `USER_CREATED`.

- **Middleware:** `protect`, `authorize("super_admin", "admin")`, `validateRequest(createStaffUserSchema)`
- **Body (`createStaffUserSchema`):**
  - `name` (`string`, trimmed, 2–80 chars, required)
  - `email` (`string`, trimmed, valid email, required — normalized to lowercase)
  - `role` (`"student" | "instructor" | "admin" | "super_admin"`, default `"instructor"`)
  - `temporaryPassword` (`string`, optional, allows `""`; auto-generates 12-char policy-compliant password when omitted/empty; otherwise validated against password policy & ≤ 72 bytes)
  - `specialty` (`string`, trimmed, max 120 chars, allows `""`, optional)
  - `bio` (`string`, trimmed, max 1000 chars, allows `""`, optional)
  - `sendEmail` (`boolean`, default `true`)
- **Status codes:** `201`, `400` (Joi or `"Account Already Exist"`), `401`, `403` (non-`super_admin` creating privileged role, or actor suspended), `409` (governance lock contention), `500`

```bash
curl -X POST http://localhost/api/admin/users \
  -H "Authorization: Bearer $SUPER_ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"Lina Haddad","email":"lina@example.com","role":"instructor","specialty":"Node.js","sendEmail":true}'
```

```json
{
  "status": "success",
  "data": {
    "_id": "665f1a2b3c4d5e6f7a8b9c22",
    "name": "Lina Haddad",
    "email": "lina@example.com",
    "role": "instructor",
    "isActive": true,
    "mustChangePassword": true,
    "specialty": "Node.js",
    "bio": "",
    "createdBy": "665f00000000000000000001"
  },
  "temporaryPassword": "K7#mPq2!xR9z",
  "emailSent": false
}
```

*(Note: `emailSent` is `true` only when `sendEmail !== false` and SMTP delivery actually succeeded with `mocked === false`.)*

### `PATCH /api/admin/users/:id/role`

Change a user's role. `admin` callers cannot modify `admin`/`super_admin` users or assign `admin`/`super_admin`. Prevents demoting the last active `super_admin`. Audits `ROLE_UPDATED`.

- **Middleware:** `protect`, `authorize("super_admin", "admin")`, `validateRequest(updateUserRoleSchema)`
- **Path params:** `id` (`ObjectId`)
- **Body (`updateUserRoleSchema`):**
  - `role` (`"student" | "instructor" | "admin" | "super_admin"`, required)
- **Status codes:** `200`, `400` (invalid ID, Joi, or last active `super_admin`), `401`, `403`, `404` (`"User not found"`), `409` (lock contention), `500`

```bash
curl -X PATCH http://localhost/api/admin/users/665f1a2b3c4d5e6f7a8b9c22/role \
  -H "Authorization: Bearer $SUPER_ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"role":"admin"}'
```

```json
{
  "status": "success",
  "data": { "_id": "665f1a2b3c4d5e6f7a8b9c22", "role": "admin", "isActive": true }
}
```

### `PATCH /api/admin/users/:id/status`

Suspend/reactivate an account and/or clear login lockout (`loginAttempts = 0`, `lockUntil = null`). `admin` callers cannot modify `admin`/`super_admin` accounts. Cannot suspend self or the last active `super_admin`. Audits `USER_STATUS_CHANGED` and/or `USER_UNLOCKED`.

- **Middleware:** `protect`, `authorize("super_admin", "admin")`, `validateRequest(updateUserStatusSchema)`
- **Path params:** `id` (`ObjectId`)
- **Body (`updateUserStatusSchema` — at least one field required):**
  - `isActive` (`boolean`, optional)
  - `unlock` (`boolean`, optional)
- **Status codes:** `200`, `400` (invalid ID, Joi, self-suspend, or last active `super_admin`), `401`, `403`, `404`, `409` (lock contention), `500`

```bash
curl -X PATCH http://localhost/api/admin/users/665f1a2b3c4d5e6f7a8b9c01/status \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"isActive":true,"unlock":true}'
```

```json
{
  "status": "success",
  "data": {
    "_id": "665f1a2b3c4d5e6f7a8b9c01",
    "isActive": true,
    "loginAttempts": 0,
    "lockUntil": null
  }
}
```

### `GET /api/admin/courses`

List all courses (including `draft` and `archived`) with populated instructor metadata plus `enrollmentCount` and `moduleCount`.

- **Middleware:** `protect`, `authorize("super_admin", "admin")`
- **Query params:**
  - `page` (`integer >= 1`, default `1`)
  - `limit` (`integer 1..100`, default `10`)
  - `search` (`string`, default `""` — case-insensitive title match)
  - `instructorId` (`ObjectId`, optional — filter by instructor)
- **Status codes:** `200`, `400` (`"Invalid instructor ID"`), `401`, `403`, `500`

```bash
curl "http://localhost/api/admin/courses?page=1&limit=10&search=node" \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

```json
{
  "status": "success",
  "page": 1,
  "limit": 10,
  "totalCourses": 1,
  "totalPages": 1,
  "data": [
    {
      "_id": "665f2a000000000000000001",
      "title": "Node.js Fundamentals",
      "status": "published",
      "instructor": {
        "_id": "665f1a2b3c4d5e6f7a8b9c10",
        "name": "Tariq Nabil",
        "email": "tariq@example.com",
        "role": "instructor",
        "specialty": "Distributed Systems",
        "isActive": true
      },
      "enrollmentCount": 42,
      "moduleCount": 4
    }
  ]
}
```

### `GET /api/admin/courses/:id/enrollments`

List all enrollment records for a course (sorted newest first) with populated user info.

- **Middleware:** `protect`, `authorize("super_admin", "admin")`
- **Path params:** `id` (`ObjectId` — course ID)
- **Status codes:** `200`, `400` (`"Invalid course ID"`), `401`, `403`, `404` (`"Course not found"`), `500`

```bash
curl http://localhost/api/admin/courses/665f2a000000000000000001/enrollments \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

```json
{
  "status": "success",
  "data": [
    {
      "_id": "665f30000000000000000001",
      "course": "665f2a000000000000000001",
      "user": {
        "_id": "665f1a2b3c4d5e6f7a8b9c01",
        "name": "Sara Ali",
        "email": "sara@example.com",
        "role": "student",
        "isActive": true
      },
      "enrolledAt": "2026-04-02T09:00:00.000Z"
    }
  ]
}
```

### `POST /api/admin/courses/:id/enrollments`

Manually enroll a user into any course (regardless of course `status`). Audits `ENROLLMENT_ADDED`.

- **Middleware:** `protect`, `authorize("super_admin", "admin")`, `validateRequest(manualEnrollSchema)`
- **Path params:** `id` (`ObjectId` — course ID)
- **Body (`manualEnrollSchema` — at least one required; `userId` takes precedence if both supplied):**
  - `userId` (`string`, 24-char hex, optional)
  - `email` (`string`, trimmed, valid email, optional — lowercased)
- **Status codes:** `201`, `400` (invalid ID, Joi, or `"User is already enrolled in this course"` including duplicate key `11000`), `401`, `403`, `404` (`"Course not found"` or `"User not found"`), `409` (lock contention), `500`

```bash
curl -X POST http://localhost/api/admin/courses/665f2a000000000000000001/enrollments \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"email":"sara@example.com"}'
```

```json
{
  "status": "success",
  "data": {
    "_id": "665f30000000000000000002",
    "course": "665f2a000000000000000001",
    "user": { "_id": "665f1a2b3c4d5e6f7a8b9c01", "name": "Sara Ali", "email": "sara@example.com", "role": "student", "isActive": true },
    "enrolledAt": "2026-04-02T09:30:00.000Z"
  }
}
```

### `DELETE /api/admin/courses/:id/enrollments/:userId`

Remove a user's enrollment and delete their `Progress` records for the course. If no enrollment doc exists but orphan `Progress` docs exist, cleans those up and still succeeds (`200`). Audits `ENROLLMENT_REMOVED`.

- **Middleware:** `protect`, `authorize("super_admin", "admin")`
- **Path params:** `id` (`ObjectId` — course ID), `userId` (`ObjectId`)
- **Status codes:** `200`, `400` (`"Invalid course or user ID"`), `401`, `403`, `404` (`"Enrollment not found"`), `409` (lock contention), `500`

```bash
curl -X DELETE http://localhost/api/admin/courses/665f2a000000000000000001/enrollments/665f1a2b3c4d5e6f7a8b9c01 \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

```json
{
  "status": "success",
  "message": "Enrollment removed successfully"
}
```

### `DELETE /api/admin/users/:id`

**Super Admin only.** Permanently delete a user and cascade their enrollments, progress, quiz attempts, submissions (nulling `gradedBy` on others' submissions), and private submission/pending `FileAsset` records. Blocked if deleting self, the last (or last active) `super_admin`, or a user who still owns courses. Audits `USER_DELETED`.

- **Middleware:** `protect`, `authorize("super_admin")`
- **Path params:** `id` (`ObjectId`)
- **Status codes:** `200`, `400` (invalid ID, self-delete, last super_admin, or owns active courses), `401`, `403`, `404` (`"User not found"`), `409` (lock contention), `500`

```bash
curl -X DELETE http://localhost/api/admin/users/665f1a2b3c4d5e6f7a8b9c01 \
  -H "Authorization: Bearer $SUPER_ADMIN_TOKEN"
```

```json
{
  "status": "success",
  "message": "User deleted successfully"
}
```

### `PATCH /api/admin/courses/:id/transfer`

**Super Admin only.** Transfer course ownership to another active `instructor`, `admin`, or `super_admin`. Audits `COURSE_TRANSFERRED`.

- **Middleware:** `protect`, `authorize("super_admin")`, `validateRequest(transferCourseSchema)`
- **Path params:** `id` (`ObjectId` — course ID)
- **Body (`transferCourseSchema`):**
  - `newInstructorId` (`string`, 24-char hex, required)
- **Status codes:** `200`, `400` (invalid ID, Joi, ineligible target user, or already owner), `401`, `403`, `404` (`"Course not found"`), `409` (lock contention), `500`

```bash
curl -X PATCH http://localhost/api/admin/courses/665f2a000000000000000001/transfer \
  -H "Authorization: Bearer $SUPER_ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"newInstructorId":"665f1a2b3c4d5e6f7a8b9c22"}'
```

```json
{
  "status": "success",
  "data": {
    "_id": "665f2a000000000000000001",
    "title": "Node.js Fundamentals",
    "instructor": {
      "_id": "665f1a2b3c4d5e6f7a8b9c22",
      "name": "Lina Haddad",
      "email": "lina@example.com",
      "role": "instructor",
      "specialty": "Node.js"
    }
  }
}
```

### `GET /api/admin/settings`

**Super Admin only.** Retrieve the singleton `PlatformSettings` document (auto-created with defaults on first read).

- **Middleware:** `protect`, `authorize("super_admin")`
- **Status codes:** `200`, `401`, `403`, `500`

```bash
curl http://localhost/api/admin/settings \
  -H "Authorization: Bearer $SUPER_ADMIN_TOKEN"
```

```json
{
  "status": "success",
  "data": {
    "_id": "665f40000000000000000001",
    "singletonKey": "default",
    "allowPublicRegistration": true,
    "maxVideoSizeMB": 250,
    "maxDocumentSizeMB": 25,
    "maxImageSizeMB": 10,
    "updatedBy": null,
    "createdAt": "2026-04-01T00:00:00.000Z",
    "updatedAt": "2026-04-01T00:00:00.000Z"
  }
}
```

### `PUT /api/admin/settings`

**Super Admin only.** Update one or more singleton platform settings. Audits `SETTINGS_UPDATED`.

- **Middleware:** `protect`, `authorize("super_admin")`, `validateRequest(updatePlatformSettingsSchema)`
- **Body (`updatePlatformSettingsSchema` — `.min(1)` required):**
  - `allowPublicRegistration` (`boolean`, optional, default `true`)
  - `maxVideoSizeMB` (`integer`, 10–2048, optional, default `250`)
  - `maxDocumentSizeMB` (`integer`, 1–250, optional, default `25`)
  - `maxImageSizeMB` (`integer`, 1–50, optional, default `10`)
- **Status codes:** `200`, `400` (Joi), `401`, `403`, `500`

```bash
curl -X PUT http://localhost/api/admin/settings \
  -H "Authorization: Bearer $SUPER_ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"allowPublicRegistration":false,"maxVideoSizeMB":500}'
```

```json
{
  "status": "success",
  "data": {
    "singletonKey": "default",
    "allowPublicRegistration": false,
    "maxVideoSizeMB": 500,
    "maxDocumentSizeMB": 25,
    "maxImageSizeMB": 10,
    "updatedBy": "665f00000000000000000001"
  }
}
```

### `GET /api/admin/audit-logs`

**Super Admin only.** Retrieve immutable governance audit logs (newest first).

- **Middleware:** `protect`, `authorize("super_admin")`
- **Query params:**
  - `page` (`integer >= 1`, default `1`)
  - `limit` (`integer 1..100`, default `15`)
  - `action` (`string`, default `"all"` — valid enum values in `AuditLog`: `USER_CREATED`, `ROLE_UPDATED`, `USER_STATUS_CHANGED`, `USER_UNLOCKED`, `USER_DELETED`, `COURSE_TRANSFERRED`, `ENROLLMENT_ADDED`, `ENROLLMENT_REMOVED`, `SETTINGS_UPDATED`; unknown values return 0 rows)
- **Status codes:** `200`, `401`, `403`, `500`

```bash
curl "http://localhost/api/admin/audit-logs?action=COURSE_TRANSFERRED&page=1&limit=15" \
  -H "Authorization: Bearer $SUPER_ADMIN_TOKEN"
```

```json
{
  "status": "success",
  "page": 1,
  "limit": 15,
  "totalLogs": 1,
  "totalPages": 1,
  "data": [
    {
      "_id": "665f50000000000000000001",
      "actor": { "_id": "665f00000000000000000001", "name": "Super Admin", "email": "admin@lms.com", "role": "super_admin" },
      "action": "COURSE_TRANSFERRED",
      "targetType": "Course",
      "targetId": "665f2a000000000000000001",
      "metadata": { "courseTitle": "Node.js Fundamentals", "previousInstructorId": "...", "newInstructorId": "...", "newInstructorEmail": "lina@example.com" },
      "ip": "127.0.0.1",
      "createdAt": "2026-04-02T10:15:00.000Z"
    }
  ]
}
```

---

## 4. Courses & Gradebook (`/api/courses`)

Source: `backend/src/routes/courseRoutes.js`, `courseController.js`, `enrollmentController.js`, `quizController.js`, `assignmentController.js`, `gradebookController.js`.

### `POST /api/courses`

Create a course (no Joi middleware; validated via Mongoose and `withSuperAdminLock`). Admins may assign an active `instructor`/`admin`/`super_admin` via `instructor`; instructors always become the owner of courses they create.

- **Middleware:** `protect`, `authorize("super_admin", "admin", "instructor")`
- **Body:**
  - `title` (`string`, required)
  - `description` (`string`, required)
  - `status` (`"draft" | "published" | "archived"`, optional, default `"published"`)
  - `instructor` (`ObjectId`, optional — honored only for `admin`/`super_admin`)
- **Status codes:** `201`, `400` (Mongoose validation or `"Selected instructor is invalid or inactive"`), `401`, `403`, `409` (lock contention), `500`

```bash
curl -X POST http://localhost/api/courses \
  -H "Authorization: Bearer $INSTRUCTOR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title":"Express 5 Deep Dive","description":"Production APIs with Express 5 and MongoDB","status":"draft"}'
```

```json
{
  "status": "success",
  "data": {
    "_id": "665f2a000000000000000009",
    "modules": [],
    "title": "Express 5 Deep Dive",
    "description": "Production APIs with Express 5 and MongoDB",
    "instructor": {
      "_id": "665f1a2b3c4d5e6f7a8b9c10",
      "name": "Tariq Nabil",
      "specialty": "Distributed Systems",
      "bio": ""
    },
    "status": "draft",
    "thumbnail": null,
    "createdAt": "2026-04-02T11:00:00.000Z",
    "updatedAt": "2026-04-02T11:00:00.000Z"
  }
}
```

### `GET /api/courses`

List courses. Anonymous users and students see only `published` courses (or legacy courses with unset `status`). With `includeManageable=true`, admins see all courses and instructors see published courses plus their own drafts/archived courses.

- **Middleware:** `optionalProtect`
- **Query params:**
  - `page` (`integer >= 1`, default `1`)
  - `limit` (`integer 1..100`, default `6`, clamped at `100`)
  - `search` (`string`, default `""` — case-insensitive title match)
  - `includeManageable` (`"true"`, optional)
- **Status codes:** `200`, `500`

```bash
curl "http://localhost/api/courses?page=1&limit=6&search=express&includeManageable=true" \
  -H "Authorization: Bearer $INSTRUCTOR_TOKEN"
```

```json
{
  "status": "success",
  "page": 1,
  "limit": 6,
  "totalCourses": 1,
  "totalPages": 1,
  "results": 1,
  "data": [
    {
      "_id": "665f2a000000000000000009",
      "title": "Express 5 Deep Dive",
      "description": "Production APIs with Express 5 and MongoDB",
      "status": "draft",
      "modules": [],
      "instructor": { "_id": "665f1a2b3c4d5e6f7a8b9c10", "name": "Tariq Nabil", "specialty": "Distributed Systems", "bio": "" },
      "thumbnail": null
    }
  ]
}
```

### `GET /api/courses/:id/full`

Retrieve a course populated with `modules`, nested `lesson` docs, and each lesson's `videoFile` and `attachments` (`PUBLIC_FILE_ASSET_FIELDS`).

- **Middleware:** `protect`, `enrollmentGuard`
- **Path params:** `id` (`ObjectId` — course ID)
- **Status codes:** `200`, `400` (`"Invalid course ID"`), `401`, `403` (not enrolled, draft/archived for student, or unauthorized), `404` (`"Course not found"`), `500`

```bash
curl http://localhost/api/courses/665f2a000000000000000001/full \
  -H "Authorization: Bearer $STUDENT_TOKEN"
```

```json
{
  "status": "success",
  "data": {
    "_id": "665f2a000000000000000001",
    "title": "Node.js Fundamentals",
    "status": "published",
    "thumbnail": { "_id": "665f70000000000000000001", "kind": "image", "visibility": "public", "originalName": "cover.png", "mimeType": "image/png", "size": 98412 },
    "instructor": { "_id": "665f1a2b3c4d5e6f7a8b9c10", "name": "Tariq Nabil", "specialty": "Distributed Systems", "bio": "" },
    "modules": [
      {
        "_id": "665f2b000000000000000001",
        "title": "Week 1: Runtime Basics",
        "lesson": [
          {
            "_id": "665f2c000000000000000001",
            "title": "Event Loop",
            "videoSourceType": "uploaded_video",
            "videoFile": { "_id": "665f70000000000000000002", "kind": "video", "visibility": "enrolled", "originalName": "event-loop.mp4", "mimeType": "video/mp4", "size": 12485760 },
            "attachments": []
          }
        ]
      }
    ]
  }
}
```

### `GET /api/courses/:id/quizzes`

List quizzes in a course (sorted by `module`, `order`, `createdAt`). Managers see published + draft quizzes with `hasAttempts` and `attemptCount`. Enrolled students receive published quizzes only with attempt summary fields (overdue `in_progress` attempts are lazily expired first). Question bodies and answer keys are never returned in this list.

- **Middleware:** `protect`, `enrollmentGuard`
- **Path params:** `id` (`ObjectId` — course ID)
- **Status codes:** `200`, `400`, `401`, `403`, `404`, `500`

```bash
curl http://localhost/api/courses/665f2a000000000000000001/quizzes \
  -H "Authorization: Bearer $STUDENT_TOKEN"
```

```json
{
  "status": "success",
  "data": [
    {
      "_id": "665f80000000000000000001",
      "course": "665f2a000000000000000001",
      "module": "665f2b000000000000000001",
      "order": 0,
      "title": "Event Loop Check",
      "description": "",
      "questionCount": 5,
      "totalPoints": 10,
      "timeLimitMinutes": 15,
      "passingScore": 70,
      "maxAttempts": 2,
      "shuffleQuestions": true,
      "isPublished": true,
      "attemptsUsed": 1,
      "bestPercentage": 80,
      "bestEarnedPoints": 8,
      "passed": true,
      "hasInProgressAttempt": false,
      "inProgressAttemptId": null
    }
  ]
}
```

*(For managers, student fields are replaced by `hasAttempts` and `attemptCount`.)*

### `GET /api/courses/:id/assignments`

List assignments in a course (with `attachments` populated using `PUBLIC_FILE_ASSET_FIELDS`). Managers see all assignments with `submissionCount` and `pendingGradingCount`; enrolled students see published assignments with compact `mySubmission` (`null` if not submitted).

- **Middleware:** `protect`, `enrollmentGuard`
- **Path params:** `id` (`ObjectId` — course ID)
- **Status codes:** `200`, `400`, `401`, `403`, `404`, `500`

```bash
curl http://localhost/api/courses/665f2a000000000000000001/assignments \
  -H "Authorization: Bearer $STUDENT_TOKEN"
```

```json
{
  "status": "success",
  "data": [
    {
      "_id": "665f90000000000000000001",
      "course": "665f2a000000000000000001",
      "module": "665f2b000000000000000001",
      "order": 1,
      "title": "Build a CLI Parser",
      "instructions": "Submit a repository URL or PDF write-up.",
      "attachments": [],
      "maxPoints": 100,
      "dueDate": "2026-05-01T23:59:59.000Z",
      "allowLateSubmission": true,
      "isPublished": true,
      "mySubmission": {
        "_id": "665f91000000000000000001",
        "status": "graded",
        "isLate": false,
        "score": 92,
        "submittedAt": "2026-04-28T15:00:00.000Z",
        "submissionCount": 1
      }
    }
  ]
}
```

### `GET /api/courses/:id/gradebook/export`

Stream a UTF-8 BOM RFC 4180 CSV export of all enrolled students in the course (250-student keyset batches, hard limit of **5,000** enrollments). All text cells and raw assessment titles are neutralized against spreadsheet formula injection (leading `=`, `+`, `-`, `@`, `\t`, `\r`, optionally preceded by whitespace, are prefixed with `'`). Duplicate assessment titles receive `(#2)`, `(#3)`, … suffixes.

- **Middleware:** `protect`, `authorize("super_admin", "admin", "instructor")`, `gradebookExportLimiter` (10 req / 5 min / user); service enforces course ownership for `instructor`.
- **Path params:** `id` (`ObjectId` — course ID)
- **Query params:** None (always exports full enrolled roster up to 5,000 students).
- **Response Headers:**
  - `Content-Type: text/csv; charset=utf-8`
  - `Cache-Control: no-store`
  - `X-Content-Type-Options: nosniff`
  - `Content-Disposition: attachment; filename="<ascii-slug>-gradebook.csv"; filename*=UTF-8''<utf8-encoded>-gradebook.csv` (falls back to `gradebook.csv` when title has no ASCII alphanumerics)
- **Exact CSV Columns (CRLF-terminated, prefixed with `\uFEFF` UTF-8 BOM):**
  1. `Student Name`
  2. `Email`
  3. `Account Status` (`"Active"` or `"Suspended"`)
  4. `Enrolled At` (ISO 8601 UTC timestamp or empty)
  5. `Progress (%)`
  6. One column per published quiz: `Quiz: <title> [ (#N)] (/<totalPoints>)` (best finalized `earnedPoints`, or empty)
  7. One column per published assignment: `Assignment: <title> [ (#N)] (/<maxPoints>)` (graded `score`, or empty)
  8. `Earned Points`
  9. `Total Possible Points`
  10. `Overall Grade (%)` (rounded integer, or empty when `totalPossiblePoints === 0`)
- **Status codes:** `200`, `400` (`"Invalid course ID"`), `401`, `403` (not course manager / suspended), `404` (`"Course not found"`), `413` (`"Course exceeds the 5,000-student CSV export limit"`), `429` (`gradebookExportLimiter`), `500`

```bash
curl -D - -o gradebook.csv \
  http://localhost/api/courses/665f2a000000000000000001/gradebook/export \
  -H "Authorization: Bearer $INSTRUCTOR_TOKEN"
```

```csv
Student Name,Email,Account Status,Enrolled At,Progress (%),Quiz: Event Loop Check (/10),Assignment: Build a CLI Parser (/100),Earned Points,Total Possible Points,Overall Grade (%)
Sara Ali,sara@example.com,Active,2026-04-02T09:00:00.000Z,100,8,92,100,110,91
```

### `GET /api/courses/:id/gradebook`

Paginated, searchable, sortable course gradebook matrix for course managers. Overdue `in_progress` quiz attempts are projected as `expired` (`0` points) purely at read time without mutating DB docs.

- **Middleware:** `protect`, `authorize("super_admin", "admin", "instructor")`; service validates query via `parseGradebookQuery` and checks course ownership.
- **Path params:** `id` (`ObjectId` — course ID)
- **Query params (`gradebookQuerySchema`):**
  - `page` (`integer >= 1`, default `1`)
  - `limit` (`integer 1..100`, default `25`)
  - `search` (`string`, trimmed, max `100` chars, default `""` — matches `user.name` or `user.email`)
  - `sort` (`"enrolled_desc" | "enrolled_asc" | "name_asc" | "name_desc"`, default `"enrolled_desc"`; name sorts use `en` strength-2 collation)
- **Status codes:** `200`, `400` (invalid `courseId` or Joi query error), `401`, `403` (not course manager / suspended), `404` (`"Course not found"`), `500`

```bash
curl "http://localhost/api/courses/665f2a000000000000000001/gradebook?page=1&limit=25&sort=name_asc&search=sara" \
  -H "Authorization: Bearer $INSTRUCTOR_TOKEN"
```

```json
{
  "status": "success",
  "data": {
    "course": { "_id": "665f2a000000000000000001", "title": "Node.js Fundamentals", "status": "published" },
    "assessments": {
      "quizzes": [{ "_id": "665f80000000000000000001", "title": "Event Loop Check", "module": "665f2b000000000000000001", "totalPoints": 10, "passingScore": 70 }],
      "assignments": [{ "_id": "665f90000000000000000001", "title": "Build a CLI Parser", "module": "665f2b000000000000000001", "maxPoints": 100, "dueDate": "2026-05-01T23:59:59.000Z" }],
      "totalLessons": 8,
      "totalPossiblePoints": 110
    },
    "students": [
      {
        "student": { "_id": "665f1a2b3c4d5e6f7a8b9c01", "name": "Sara Ali", "email": "sara@example.com", "isActive": true },
        "enrolledAt": "2026-04-02T09:00:00.000Z",
        "lessonsCompleted": 8,
        "progressPercentage": 100,
        "earnedPoints": 100,
        "totalPossiblePoints": 110,
        "overallGradePercentage": 91,
        "quizzes": {
          "665f80000000000000000001": { "status": "submitted", "earnedPoints": 8, "passed": true, "attemptsUsed": 1 }
        },
        "assignments": {
          "665f90000000000000000001": { "status": "graded", "score": 92, "isLate": false, "submissionId": "665f91000000000000000001" }
        }
      }
    ],
    "pagination": { "page": 1, "limit": 25, "total": 1, "totalPages": 1 },
    "exportLimit": 5000
  }
}
```

### `GET /api/courses/:id`

Retrieve course summary metadata (without populated modules/lessons). Requires authentication; unpublished courses are visible only to admins and the owning instructor.

- **Middleware:** `protect`
- **Path params:** `id` (`ObjectId` — course ID)
- **Status codes:** `200`, `400` (`"Invalid course ID"`), `401`, `403` (`"Course is not currently available"`), `404` (`"Course not found"`), `500`

```bash
curl http://localhost/api/courses/665f2a000000000000000001 \
  -H "Authorization: Bearer $STUDENT_TOKEN"
```

```json
{
  "status": "success",
  "data": {
    "_id": "665f2a000000000000000001",
    "title": "Node.js Fundamentals",
    "description": "Core Node.js runtime and APIs",
    "status": "published",
    "modules": ["665f2b000000000000000001"],
    "instructor": { "_id": "665f1a2b3c4d5e6f7a8b9c10", "name": "Tariq Nabil", "specialty": "Distributed Systems", "bio": "" },
    "thumbnail": null
  }
}
```

### `PUT /api/courses/:id`

Update course fields, reorder/attach/detach `modules`, or set/clear the public `thumbnail` `FileAsset` (`status` transitions to `"attached"`, `visibility` to `"public"`; replaced thumbnail is staged for deletion). Executed under `withSuperAdminLock`.

- **Middleware:** `protect`, `authorize("super_admin", "admin", "instructor")`, `courseOwnershipGuard("course")`
- **Path params:** `id` (`ObjectId` — course ID)
- **Body (all optional):**
  - `title` (`string`)
  - `description` (`string`)
  - `status` (`"draft" | "published" | "archived"`)
  - `modules` (`ObjectId[]` — deduplicated; instructors cannot attach modules from other courses; detaching modules with attached lesson media or quizzes/assignments returns `409`)
  - `thumbnail` (`ObjectId | null | ""` — must be an uploaded `image` asset belonging to this course with `visibility !== "submission"`)
- **Status codes:** `200`, `400` (invalid IDs, non-image thumbnail, validation error), `401`, `403` (not owner, cross-course module/thumbnail, submission asset), `404` (course, module, or thumbnail not found), `409` (lock contention, thumbnail already attached elsewhere, or detached module has media/assessments), `500`

```bash
curl -X PUT http://localhost/api/courses/665f2a000000000000000009 \
  -H "Authorization: Bearer $INSTRUCTOR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"status":"published","thumbnail":"665f70000000000000000001"}'
```

```json
{
  "status": "success",
  "data": {
    "_id": "665f2a000000000000000009",
    "title": "Express 5 Deep Dive",
    "status": "published",
    "thumbnail": { "_id": "665f70000000000000000001", "kind": "image", "visibility": "public", "originalName": "cover.png", "mimeType": "image/png", "size": 98412 }
  }
}
```

### `DELETE /api/courses/:id`

Delete a course and cascade modules, lessons, quizzes, attempts, assignments, submissions, enrollments, progress, and staged `FileAsset` tombstones (post-commit disk unlink). Blocked if a module or lesson is shared with another course/module.

- **Middleware:** `protect`, `authorize("super_admin", "admin", "instructor")`, `courseOwnershipGuard("course")`
- **Path params:** `id` (`ObjectId` — course ID)
- **Status codes:** `200`, `400`, `401`, `403`, `404`, `409` (shared child conflict or governance lock contention), `500`

```bash
curl -X DELETE http://localhost/api/courses/665f2a000000000000000009 \
  -H "Authorization: Bearer $INSTRUCTOR_TOKEN"
```

```json
{
  "status": "success",
  "message": "Course deleted successfully"
}
```

### `POST /api/courses/:id/enroll`

Student self-enrollment into a `published` course (executed under `withSuperAdminLock`).

- **Middleware:** `protect`, `authorize("student")`
- **Path params:** `id` (`ObjectId` — course ID)
- **Status codes:** `201`, `400` (invalid ID or `"You are already enrolled in this course"`), `401`, `403` (non-student, suspended, or unpublished course), `404` (`"Course not found"`), `409` (lock contention), `500`

```bash
curl -X POST http://localhost/api/courses/665f2a000000000000000001/enroll \
  -H "Authorization: Bearer $STUDENT_TOKEN"
```

```json
{
  "status": "success",
  "data": {
    "_id": "665f30000000000000000010",
    "user": "665f1a2b3c4d5e6f7a8b9c01",
    "course": "665f2a000000000000000001",
    "enrolledAt": "2026-04-02T12:00:00.000Z"
  }
}
```

---

## 5. Modules (`/api/modules`)

Source: `backend/src/routes/moudleRoutes.js` (note spelling), `backend/src/controllers/moduleController.js`, `backend/src/services/curriculumService.js`.

All module endpoints return **raw Mongoose documents** (not wrapped in `{ status: "success", data }`). Mutations run under `withSuperAdminLock`.

### `POST /api/modules`

Create a module and attach it to `course.modules` if `course` is provided. Detached modules (`course` omitted/null) may only be created by `admin`/`super_admin`.

- **Middleware:** `protect`, `authorize("super_admin", "admin", "instructor")`, `courseOwnershipGuard("module")`
- **Body:**
  - `title` (`string`, required)
  - `description` (`string`, required)
  - `content` (`string`, required)
  - `course` (`ObjectId`, optional for admins; required for instructors)
  - `order` (`number`, optional, default `0`)
- **Status codes:** `201`, `400`, `401`, `403`, `404`, `409` (lock contention), `500`

```bash
curl -X POST http://localhost/api/modules \
  -H "Authorization: Bearer $INSTRUCTOR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"course":"665f2a000000000000000001","title":"Module 1","description":"Core concepts","content":"Overview","order":0}'
```

```json
{
  "_id": "665f2b000000000000000005",
  "course": "665f2a000000000000000001",
  "order": 0,
  "lesson": [],
  "title": "Module 1",
  "description": "Core concepts",
  "content": "Overview",
  "createdAt": "2026-04-02T12:10:00.000Z",
  "updatedAt": "2026-04-02T12:10:00.000Z"
}
```

### `GET /api/modules`

List all modules across the platform (admin/super_admin only).

- **Middleware:** `protect`, `authorize("super_admin", "admin")`
- **Status codes:** `200`, `401`, `403`, `500`

```bash
curl http://localhost/api/modules \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

```json
[
  { "_id": "665f2b000000000000000005", "course": "665f2a000000000000000001", "order": 0, "lesson": [], "title": "Module 1", "description": "Core concepts", "content": "Overview" }
]
```

### `GET /api/modules/:id`

Retrieve a single module (unpopulated). Accessible to admins, owning instructor, or enrolled student in a published holding course.

- **Middleware:** `protect`, `curriculumReadGuard("module")`
- **Path params:** `id` (`ObjectId` — module ID)
- **Status codes:** `200`, `400` (`"Invalid module ID"`), `401`, `403`, `404` (`"Module not found"`), `500`

```bash
curl http://localhost/api/modules/665f2b000000000000000005 \
  -H "Authorization: Bearer $STUDENT_TOKEN"
```

```json
{
  "_id": "665f2b000000000000000005",
  "course": "665f2a000000000000000001",
  "order": 0,
  "lesson": ["665f2c000000000000000001"],
  "title": "Module 1",
  "description": "Core concepts",
  "content": "Overview"
}
```

### `PUT /api/modules/:id`

Update module fields and/or its `lesson` ID array. Rejects detaching lessons with attached media (`409`) or moving media-bearing lessons into a course-less module (`409`).

- **Middleware:** `protect`, `authorize("super_admin", "admin", "instructor")`, `courseOwnershipGuard("module")`
- **Path params:** `id` (`ObjectId` — module ID)
- **Body (all optional):**
  - `title` (`string`)
  - `description` (`string`)
  - `content` (`string`)
  - `order` (`number`)
  - `lesson` (`ObjectId[]` — note singular field name matching schema)
- **Status codes:** `200`, `400`, `401`, `403`, `404`, `409` (attached media conflict or lock contention), `500`

```bash
curl -X PUT http://localhost/api/modules/665f2b000000000000000005 \
  -H "Authorization: Bearer $INSTRUCTOR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title":"Module 1: Foundations","order":1}'
```

```json
{
  "_id": "665f2b000000000000000005",
  "course": "665f2a000000000000000001",
  "order": 1,
  "lesson": [],
  "title": "Module 1: Foundations",
  "description": "Core concepts",
  "content": "Overview"
}
```

### `DELETE /api/modules/:id`

Delete a module and cascade its lessons, progress, quizzes, attempts, assignments, submissions, and staged `FileAsset` tombstones. Blocked if shared with another course (`409`).

- **Middleware:** `protect`, `authorize("super_admin", "admin", "instructor")`, `courseOwnershipGuard("module")`
- **Path params:** `id` (`ObjectId` — module ID)
- **Status codes:** `200`, `400`, `401`, `403`, `404`, `409` (shared child conflict or lock contention), `500`

```bash
curl -X DELETE http://localhost/api/modules/665f2b000000000000000005 \
  -H "Authorization: Bearer $INSTRUCTOR_TOKEN"
```

```json
{
  "message": "Module deleted successfully"
}
```

---

## 6. Lessons (`/api/lessons`)

Source: `backend/src/routes/lessonRoutes.js`, `backend/src/controllers/lessonController.js`, `backend/src/services/lessonMediaService.js`.

All lesson endpoints return **raw Mongoose documents** with `videoFile` and `attachments` populated using `PUBLIC_FILE_ASSET_FIELDS`. Mutations run under `withSuperAdminLock`.

### `POST /api/lessons`

Create a lesson and attach any uploaded `videoFile` (must be `kind: "video"`) and up to **10** `attachments` (`visibility !== "submission"`, same course). Detached lessons (`module` omitted/null) are admin-only and cannot carry uploaded media.

- **Middleware:** `protect`, `authorize("super_admin", "admin", "instructor")`, `courseOwnershipGuard("lesson")`
- **Body:**
  - `module` (`ObjectId`, optional for admins; required for instructors)
  - `title` (`string`, required)
  - `description` (`string`, required)
  - `content` (`string`, required — Markdown supported in frontend)
  - `order` (`number`, optional, default `0`)
  - `videoSourceType` (`"none" | "external_url" | "uploaded_video"`, optional — inferred from `videoFile`/`videoUrl` if omitted)
  - `videoUrl` (`string`, optional)
  - `videoFile` (`ObjectId | null | ""`, optional — required when `videoSourceType === "uploaded_video"`)
  - `attachments` (`ObjectId[]`, optional — max 10; cannot duplicate `videoFile`)
  - `externalLinks` (`Array<{ title: string (max 200), url: string (http/https) }>`, optional)
- **Status codes:** `201`, `400` (invalid IDs, detached media, missing `videoFile`, wrong kind, duplicate `videoFile` in `attachments`, Mongoose validation), `401`, `403` (ownership, submission file, cross-course asset), `404` (module or asset not found), `409` (asset already attached or lock contention), `500`

```bash
curl -X POST http://localhost/api/lessons \
  -H "Authorization: Bearer $INSTRUCTOR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "module": "665f2b000000000000000005",
    "title": "Streams & Backpressure",
    "description": "Handling large payloads cleanly",
    "content": "## Streams\nUse `pipe()` or `pipeline()`.",
    "videoSourceType": "uploaded_video",
    "videoFile": "665f70000000000000000002",
    "attachments": ["665f70000000000000000003"],
    "externalLinks": [{ "title": "Node.js Streams Docs", "url": "https://nodejs.org/api/stream.html" }],
    "order": 0
  }'
```

```json
{
  "_id": "665f2c000000000000000009",
  "module": "665f2b000000000000000005",
  "order": 0,
  "title": "Streams & Backpressure",
  "description": "Handling large payloads cleanly",
  "content": "## Streams\nUse `pipe()` or `pipeline()`.",
  "videoSourceType": "uploaded_video",
  "videoFile": { "_id": "665f70000000000000000002", "kind": "video", "visibility": "enrolled", "originalName": "streams.mp4", "mimeType": "video/mp4", "size": 12485760 },
  "attachments": [
    { "_id": "665f70000000000000000003", "kind": "document", "visibility": "enrolled", "originalName": "slides.pdf", "mimeType": "application/pdf", "size": 524288 }
  ],
  "externalLinks": [{ "title": "Node.js Streams Docs", "url": "https://nodejs.org/api/stream.html" }]
}
```

### `GET /api/lessons`

List all lessons across the platform (admin/super_admin only).

- **Middleware:** `protect`, `authorize("super_admin", "admin")`
- **Status codes:** `200`, `401`, `403`, `500`

```bash
curl http://localhost/api/lessons \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

```json
[
  { "_id": "665f2c000000000000000009", "module": "665f2b000000000000000005", "title": "Streams & Backpressure", "videoSourceType": "uploaded_video", "videoFile": null, "attachments": [] }
]
```

### `GET /api/lessons/:id`

Retrieve a single lesson with populated media assets. Accessible to admins, owning instructor, or enrolled student in a published holding course.

- **Middleware:** `protect`, `curriculumReadGuard("lesson")`
- **Path params:** `id` (`ObjectId` — lesson ID)
- **Status codes:** `200`, `400` (`"Invalid lesson ID"`), `401`, `403`, `404` (`"Lesson not found"`), `500`

```bash
curl http://localhost/api/lessons/665f2c000000000000000009 \
  -H "Authorization: Bearer $STUDENT_TOKEN"
```

```json
{
  "_id": "665f2c000000000000000009",
  "module": "665f2b000000000000000005",
  "title": "Streams & Backpressure",
  "videoSourceType": "uploaded_video",
  "videoFile": { "_id": "665f70000000000000000002", "kind": "video", "visibility": "enrolled", "originalName": "streams.mp4", "mimeType": "video/mp4", "size": 12485760 },
  "attachments": []
}
```

### `PUT /api/lessons/:id`

Update a lesson and reconcile attached/removed media (removed assets are staged into `PendingDeletion`). Changing `module` (reparenting) is explicitly rejected (`400 "Changing a lesson's parent module is not supported"`).

- **Middleware:** `protect`, `authorize("super_admin", "admin", "instructor")`, `courseOwnershipGuard("lesson")`
- **Path params:** `id` (`ObjectId` — lesson ID)
- **Body (all optional):** `title`, `description`, `content`, `order`, `videoSourceType`, `videoUrl`, `videoFile`, `attachments`, `externalLinks` (`module` must match current parent if included)
- **Status codes:** `200`, `400`, `401`, `403`, `404`, `409`, `500`

```bash
curl -X PUT http://localhost/api/lessons/665f2c000000000000000009 \
  -H "Authorization: Bearer $INSTRUCTOR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title":"Streams & Backpressure (Updated)","videoFile":null,"videoSourceType":"none"}'
```

```json
{
  "_id": "665f2c000000000000000009",
  "title": "Streams & Backpressure (Updated)",
  "videoSourceType": "none",
  "videoFile": null,
  "attachments": []
}
```

### `DELETE /api/lessons/:id`

Delete a lesson, its `Progress` rows, pull it from `Module.lesson`, and stage its `FileAsset`s for post-commit unlink.

- **Middleware:** `protect`, `authorize("super_admin", "admin", "instructor")`, `courseOwnershipGuard("lesson")`
- **Path params:** `id` (`ObjectId` — lesson ID)
- **Status codes:** `200`, `400`, `401`, `403`, `404`, `409` (lock contention), `500`

```bash
curl -X DELETE http://localhost/api/lessons/665f2c000000000000000009 \
  -H "Authorization: Bearer $INSTRUCTOR_TOKEN"
```

```json
{
  "message": "Lesson deleted successfully"
}
```

---

## 7. Protected Media & Files (`/api/files`)

Source: `backend/src/routes/fileRoutes.js`, `fileController.js`, `uploadPrecheckMiddleware.js`, `fileValidationService.js`, `mediaTokenService.js`, `fileDeliveryService.js`, `rangePrevalidation.js`.

**Supported file formats (magic-byte verified against the first 512 bytes; dangerous prefixes `PK`, `<svg`, `<?xml`, `<!doctype`, `<html` are rejected):**

| Kind | Allowed Extensions | MIME Type | Default Platform Cap | Configurable Range |
| --- | --- | --- | --- | --- |
| `video` | `.mp4` (`ftyp`: `isom`/`iso2`/`mp41`/`mp42`/`avc1`/`M4V `) | `video/mp4` | `250 MB` | `10–2048 MB` |
| `document` | `.pdf` (`%PDF-`) | `application/pdf` | `25 MB` | `1–250 MB` |
| `image` | `.png`, `.jpg`, `.jpeg`, `.webp` | `image/png`, `image/jpeg`, `image/webp` | `10 MB` | `1–50 MB` |

Uploads enforce at least `256 MB` free disk headroom on `UPLOAD_ROOT` (`503` otherwise) and Multer limits `{ files: 1, fields: 0, parts: 1 }` with a single file field named `file` and `courseId` in the query string. Uploaded files start with `status: "pending"` and must be attached to a course thumbnail, lesson, assignment prompt, or student submission.

### `GET /api/files/config`

Returns the active backend storage driver so clients can select local multipart uploads or direct-to-S3 presigned uploads automatically.

- **Middleware:** `protect`
- **Status codes:** `200`, `401`

```json
{
  "status": "success",
  "data": {
    "storageDriver": "local",
    "directUpload": false
  }
}
```

### `POST /api/files/presign`

Mints a presigned S3 `PUT` URL targeting the private `staging/` prefix along with a signed HS256 `uploadTicket` (enabled only when `STORAGE_DRIVER=s3`).

- **Middleware:** `protect`, `authorize("super_admin", "admin", "instructor")`, `uploadLimiter`, `validateUploadBody(presignUploadSchema)`
- **Body (JSON):** `{ "courseId": "<ObjectId>", "originalName": "lecture.mp4", "size": 1048576, "mimeType": "video/mp4" }` (`mimeType` optional)
- **Response headers requirement:** `data.headers` includes both `Content-Type` and `x-amz-server-side-encryption: AES256`; clients must send all returned headers on the S3 `PUT` request.
- **Status codes:** `200`, `400` (validation error or `STORAGE_DRIVER !== "s3"`), `401`, `403`, `404`, `413`, `415`, `429`, `500`

### `POST /api/files/complete`

Verifies `uploadTicket`, runs `HeadObject` + first-512-byte `Range: bytes=0-511` magic-byte validation on the staged S3 object, promotes it to `files/` with `AES256` and canonical `ContentType`, deletes the staged copy, and creates a pending `FileAsset`. Invalid or unpersisted objects are cleaned up automatically.

- **Middleware:** `protect`, `authorize("super_admin", "admin", "instructor")`, `uploadCompleteLimiter`, `validateUploadBody(completeUploadSchema)`
- **Body (JSON):** `{ "uploadTicket": "<jwt>" }`
- **Status codes:** `201`, `400` (invalid/expired ticket or `STORAGE_DRIVER !== "s3"`), `401`, `403` (user/mode mismatch or revoked ownership), `404` (staged object missing or course missing), `409` (ticket already finalized), `413`, `415`, `429`, `500`

### `POST /api/files/submission-presign` & `POST /api/files/submission-complete`

Student submission equivalents restricted to active enrolled students on published courses and `document`/`image` kinds only (videos rejected with `415`), creating `visibility: "submission"` assets. Use `submissionUploadLimiter` and `submissionCompleteLimiter`.

### `POST /api/files/upload`

Staff multipart upload (`video`, `document`, or `image`) saved with `visibility: "enrolled"`. Executed under `withSuperAdminLock` for DB persistence after atomic temp-file promotion.

- **Middleware:** `protect`, `authorize("super_admin", "admin", "instructor")`, `uploadLimiter` (60 req / 15 min / user), `uploadPrecheckMiddleware` (`mode: "course"`)
- **Query params:**
  - `courseId` (`ObjectId`, required — **must** be in query string, not form body)
- **Form Data (`multipart/form-data`):**
  - `file` (single file, no extra fields allowed)
- **Status codes:** `201`, `400` (missing/invalid `courseId`, no file, extra fields/files/parts), `401`, `403` (not owner/admin or suspended), `404` (`"Course not found"`), `409` (lock contention), `413` (`content-length` precheck, byte-budget cutoff, `LIMIT_FILE_SIZE`, or per-kind MB limit), `415` (empty file, spoofed/unsupported magic bytes, or extension mismatch), `429` (`uploadLimiter`), `500`, `503` (<256 MB free disk or `ENOSPC`)

```bash
curl -X POST "http://localhost/api/files/upload?courseId=665f2a000000000000000001" \
  -H "Authorization: Bearer $INSTRUCTOR_TOKEN" \
  -F "file=@./slides.pdf"
```

```json
{
  "status": "success",
  "data": {
    "_id": "665f70000000000000000003",
    "course": "665f2a000000000000000001",
    "kind": "document",
    "visibility": "enrolled",
    "originalName": "slides.pdf",
    "mimeType": "application/pdf",
    "size": 524288,
    "status": "pending"
  }
}
```

### `POST /api/files/submission-upload`

Private student multipart upload for assignment submissions (`visibility: "submission"`). Restricted strictly to `document` (PDF) and `image` (PNG/JPEG/WEBP); videos are rejected (`415`). Student ceiling is `max(maxDocumentSizeMB, maxImageSizeMB)`.

- **Middleware:** `protect`, `authorize("student")`, `submissionUploadLimiter` (20 req / 15 min / user), `createUploadPrecheck({ mode: "submission" })`
- **Query params:**
  - `courseId` (`ObjectId`, required)
- **Form Data (`multipart/form-data`):**
  - `file` (single file, no extra fields allowed)
- **Status codes:** `201`, `400`, `401`, `403` (non-student, suspended, unpublished course, or not enrolled), `404`, `413`, `415` (including video uploads), `429` (`submissionUploadLimiter`), `500`, `503`

```bash
curl -X POST "http://localhost/api/files/submission-upload?courseId=665f2a000000000000000001" \
  -H "Authorization: Bearer $STUDENT_TOKEN" \
  -F "file=@./homework.pdf"
```

```json
{
  "status": "success",
  "data": {
    "_id": "665f70000000000000000099",
    "course": "665f2a000000000000000001",
    "kind": "document",
    "visibility": "submission",
    "originalName": "homework.pdf",
    "mimeType": "application/pdf",
    "size": 182340,
    "status": "pending"
  }
}
```

### `POST /api/files/session`

Mint or refresh the shared `lms_media` HttpOnly cookie (`Path=/api/files`, `Max-Age=300`) granting media access to `courseId`. Existing unexpired grants for the same user are preserved (up to 8 courses, oldest-expiring evicted).

- **Middleware:** `protect`, `mediaSessionLimiter` (120 req / 5 min / user)
- **Body:**
  - `courseId` (`ObjectId`, required)
- **Status codes:** `200`, `400` (`"Valid courseId is required"`), `401`, `403` (not admin, owner, or enrolled student in published course), `404` (`"Course not found"`), `429` (`mediaSessionLimiter`), `500`

```bash
curl -X POST http://localhost/api/files/session \
  -H "Authorization: Bearer $STUDENT_TOKEN" \
  -H "Content-Type: application/json" \
  -c cookies.txt -b cookies.txt \
  -d '{"courseId":"665f2a000000000000000001"}'
```

```json
{
  "status": "success",
  "data": {
    "courseId": "665f2a000000000000000001",
    "expiresAt": 1775131500000
  }
}
```

### `GET /api/files/:id`

Stream a `FileAsset` with HTTP `Range` prevalidation (`206 Partial Content` / `416 Range Not Satisfiable`).

- **Middleware:** None (`protect` is intentionally omitted so public published course thumbnails load anonymously). Protected assets validate the **`lms_media` cookie** (never Bearer tokens).
- **Access rules:**
  - Public thumbnail (`status: "attached"`, `visibility: "public"`, `kind: "image"`, matches `course.thumbnail`, published/unset course): open anonymously (`Cache-Control: public, max-age=300`).
  - Public user avatar (`status: "attached"`, `visibility: "avatar"`, `kind: "image"`): open anonymously (`Cache-Control: public, max-age=300`).
  - Enrolled course media (`visibility: "enrolled"`): requires `lms_media` grant for `asset.course` (`Cache-Control: private, no-store`). Pending assets only readable by uploader or admin.
  - Private submission media (`visibility: "submission"`): requires `lms_media` grant + live DB user/role/status verification. Accessible only to admins, owning instructor (once `attached`), or the uploading enrolled student on a published course.
- **Path params:** `id` (`ObjectId` — file ID)
- **Query params:**
  - `download` (`"1"`, optional — sets RFC 5987 `Content-Disposition: attachment; filename="..."; filename*=UTF-8''...`; otherwise `inline`)
- **Headers:**
  - `Range` (optional, e.g. `bytes=0-1023`; multi-range headers and out-of-bounds ranges return `416` with `Content-Range: bytes */<size>`; unknown range units fall back to `200` full response)
  - PDFs also emit `Content-Security-Policy: default-src 'none'; frame-ancestors 'self'; object-src 'self'`.
  - All responses emit `Accept-Ranges: bytes` and `X-Content-Type-Options: nosniff`.
- **S3 Delivery Modes (`STORAGE_DRIVER=s3`):**
  - Assets with `visibility: "submission"` are **always proxied** through Express regardless of `S3_DELIVERY_MODE` to preserve zero-window live DB/enrollment revocation.
  - `S3_DELIVERY_MODE=hybrid` *(default)*: returns `302` redirect to a short-lived presigned S3 `GET` URL for videos and public published thumbnails (public redirect `Cache-Control` is capped at `min(300, max(0, ttlSeconds - 15))`; protected video redirects send `private, no-store`), and proxies PDFs and non-public images through Express with byte-range support and strict PDF CSP (avoiding credentialed `fetch()` CORS failures on S3 for draft/archived course covers).
  - `S3_DELIVERY_MODE=redirect`: returns `302` redirect to a presigned S3 `GET` URL for all non-submission assets. **Note:** inline non-submission PDFs served directly from S3 do not carry Express's restrictive `Content-Security-Policy` header.
  - `S3_DELIVERY_MODE=proxy`: proxies all assets from S3 through Express with `206`/`416`, `nosniff`, and PDF CSP.
- **Status codes:** `200` (full stream), `206` (partial byte range), `302` (S3 presigned redirect), `400` (`"Invalid file ID"`), `401` (`"Media session required"` or deleted submission user), `403` (missing grant / wrong role / unenrolled / pending), `404` (`"File not found"` or `deleting` / `ENOENT`), `416` (`"Range Not Satisfiable"`), `500`

```bash
# Public thumbnail (no cookie required)
curl -o cover.png http://localhost/api/files/665f70000000000000000001

# Protected video byte-range request (cookie jar from POST /api/files/session)
curl -i -b cookies.txt \
  -H "Range: bytes=0-1023" \
  http://localhost/api/files/665f70000000000000000002

# Force attachment download
curl -OJ -b cookies.txt "http://localhost/api/files/665f70000000000000000003?download=1"
```

Example `206 Partial Content` response headers:

```http
HTTP/1.1 206 Partial Content
Content-Type: video/mp4
Content-Disposition: inline
Cache-Control: private, no-store
Accept-Ranges: bytes
Content-Range: bytes 0-1023/12485760
Content-Length: 1024
X-Content-Type-Options: nosniff
```

### `DELETE /api/files/:id`

Delete an **unattached** (`status: "pending"`) `FileAsset` via `PendingDeletion` tombstone + post-commit unlink. Attached files must be removed by updating/deleting the owning course, lesson, assignment, or submission.

- **Middleware:** `protect`, `authorize("super_admin", "admin", "instructor", "student")`
- **Path params:** `id` (`ObjectId` — file ID)
- **Status codes:** `200`, `400` (`"Invalid file ID"`), `401`, `403` (not uploader/admin, or student deleting non-submission / unenrolled course file), `404` (`"File not found"` or already `deleting`), `409` (`"Cannot delete an attached file"`), `500`

```bash
curl -X DELETE http://localhost/api/files/665f70000000000000000003 \
  -H "Authorization: Bearer $INSTRUCTOR_TOKEN"
```

```json
{
  "status": "success",
  "message": "File deleted successfully"
}
```

---

## 8. Quizzes & Attempts (`/api/quizzes`)

Source: `backend/src/routes/quizRoutes.js`, `quizController.js`, `quizService.js`, `quizGradingService.js`, `assessmentValidator.js`.

Question validation rules (`quizGradingService.js`):
- `single_choice`: `2–6` options, exactly `1` correct.
- `multiple_choice`: `2–6` options, `1–6` correct (graded with exact set equality).
- `true_false`: exactly `2` options, exactly `1` correct.

Timer grace window: `30,000 ms` (`30s`). Attempts past `expiresAt + 30s` lazily expire with `0` points (`status: "expired"`).

### `POST /api/quizzes/attempts/:attemptId/submit`

Submit answers for an `in_progress` quiz attempt. Auto-grades immediately using set-normalized option equality and the frozen `passingScoreSnapshot`. `gradedItems` (correct answers & explanations) are revealed **only** if `canRevealAnswers` is `true` (student has passed any attempt OR `maxAttempts > 0` and finalized attempts reached `maxAttempts`).

- **Middleware:** `protect`, `authorize("student")`, `validateRequest(submitQuizAttemptSchema)`
- **Path params:** `attemptId` (`ObjectId`)
- **Body (`submitQuizAttemptSchema`):**
  - `answers` (`Array<{ questionId: ObjectId, selectedOptionIds: ObjectId[] (max 20, default []) }>`, max `100`, unique `questionId`, default `[]`)
- **Status codes:** `200`, `400` (invalid ID, Joi, or duplicate `questionId`), `401`, `403` (not student, wrong owner, suspended, unenrolled, unpublished course/quiz), `404` (`"Quiz attempt not found"`), `409` (`"Quiz attempt has already been finalized"`), `500`

```bash
curl -X POST http://localhost/api/quizzes/attempts/665f81000000000000000001/submit \
  -H "Authorization: Bearer $STUDENT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"answers":[{"questionId":"665f80010000000000000001","selectedOptionIds":["665f80020000000000000002"]}]}'
```

```json
{
  "status": "success",
  "data": {
    "attempt": {
      "_id": "665f81000000000000000001",
      "quiz": "665f80000000000000000001",
      "attemptNumber": 1,
      "status": "submitted",
      "earnedPoints": 2,
      "totalPoints": 2,
      "percentage": 100,
      "passed": true,
      "passingScoreSnapshot": 70,
      "gradedItems": [
        {
          "questionId": "665f80010000000000000001",
          "prompt": "Which phase runs I/O callbacks?",
          "type": "single_choice",
          "points": 2,
          "earnedPoints": 2,
          "isCorrect": true,
          "selectedOptionIds": ["665f80020000000000000002"],
          "correctOptionIds": ["665f80020000000000000002"],
          "options": [{ "_id": "665f80020000000000000001", "text": "Timers" }, { "_id": "665f80020000000000000002", "text": "Poll" }],
          "explanation": "I/O callbacks run in the poll phase."
        }
      ]
    },
    "canRevealAnswers": true
  }
}
```

### `GET /api/quizzes/attempts/:attemptId`

Retrieve a quiz attempt. If `in_progress` (after lazy expiry check), returns `{ attempt, questions, serverNow }` with answers stripped. If finalized, returns `{ attempt, canRevealAnswers }` (managers always get `canRevealAnswers: true`).

- **Middleware:** `protect`
- **Path params:** `attemptId` (`ObjectId`)
- **Status codes:** `200`, `400`, `401`, `403`, `404`, `500`

```bash
curl http://localhost/api/quizzes/attempts/665f81000000000000000001 \
  -H "Authorization: Bearer $STUDENT_TOKEN"
```

```json
{
  "status": "success",
  "data": {
    "attempt": { "_id": "665f81000000000000000001", "status": "in_progress", "attemptNumber": 1, "expiresAt": "2026-04-02T13:15:00.000Z" },
    "questions": [
      {
        "_id": "665f80010000000000000001",
        "type": "single_choice",
        "prompt": "Which phase runs I/O callbacks?",
        "points": 2,
        "options": [{ "_id": "665f80020000000000000001", "text": "Timers" }, { "_id": "665f80020000000000000002", "text": "Poll" }]
      }
    ],
    "serverNow": "2026-04-02T13:01:00.000Z"
  }
}
```

### `POST /api/quizzes`

Create a quiz for a course (and optional module in that course). Computes `totalPoints` server-side. Executed under `withSuperAdminLock`.

- **Middleware:** `protect`, `authorize("super_admin", "admin", "instructor")`, `validateRequest(createQuizSchema)`
- **Body (`createQuizSchema`):**
  - `course` (`ObjectId`, required)
  - `module` (`ObjectId | null`, default `null`)
  - `order` (`integer >= 0`, default `0`)
  - `title` (`string`, trimmed, 1–200 chars, required)
  - `description` (`string`, trimmed, max 2000, default `""`)
  - `questions` (`Array`, 1–100 items, required):
    - `type` (`"single_choice" | "multiple_choice" | "true_false"`, required)
    - `prompt` (`string`, trimmed, 1–2000 chars, required)
    - `options` (`Array<{ text: string (1–500), isCorrect: boolean (default false) }>`, 2–6 items, required)
    - `points` (`integer 1..100`, default `1`)
    - `explanation` (`string`, max 2000, default `""`)
  - `timeLimitMinutes` (`integer 1..300 | null`, default `null`)
  - `passingScore` (`number 0..100`, default `70`)
  - `maxAttempts` (`integer 0..100`, default `0` = unlimited)
  - `shuffleQuestions` (`boolean`, default `false`)
  - `isPublished` (`boolean`, default `false`)
- **Status codes:** `201`, `400` (Joi, question rules, or module not in course), `401`, `403` (not course manager / suspended), `404` (`"Course not found"`), `409` (lock contention), `500`

```bash
curl -X POST http://localhost/api/quizzes \
  -H "Authorization: Bearer $INSTRUCTOR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "course": "665f2a000000000000000001",
    "module": "665f2b000000000000000001",
    "title": "Event Loop Check",
    "timeLimitMinutes": 15,
    "passingScore": 70,
    "maxAttempts": 2,
    "isPublished": true,
    "questions": [{
      "type": "single_choice",
      "prompt": "Which phase runs I/O callbacks?",
      "points": 2,
      "explanation": "I/O callbacks run in the poll phase.",
      "options": [{"text": "Timers", "isCorrect": false}, {"text": "Poll", "isCorrect": true}]
    }]
  }'
```

```json
{
  "status": "success",
  "data": {
    "_id": "665f80000000000000000001",
    "course": "665f2a000000000000000001",
    "module": "665f2b000000000000000001",
    "title": "Event Loop Check",
    "totalPoints": 2,
    "hasAttempts": false,
    "isPublished": true
  }
}
```

### `POST /api/quizzes/:id/attempts`

Start a new attempt (`201`) or resume the student's existing `in_progress` attempt (`200`). Serialized per `quiz_attempt:<quizId>:<userId>` governance lock and guarded by a partial unique index on `{ quiz, student }` where `status: "in_progress"`. Sets `Quiz.hasAttempts = true` on first attempt.

- **Middleware:** `protect`, `authorize("student")`
- **Path params:** `id` (`ObjectId` — quiz ID)
- **Status codes:** `200` (resumed active attempt), `201` (new attempt started), `400` (`"Invalid quiz ID"`), `401`, `403` (not student, suspended, unenrolled, unpublished course/quiz, or `"Maximum quiz attempts reached"`), `404` (`"Quiz not found"` or `"Course not found"`), `409` (lock contention), `500`

```bash
curl -X POST http://localhost/api/quizzes/665f80000000000000000001/attempts \
  -H "Authorization: Bearer $STUDENT_TOKEN"
```

```json
{
  "status": "success",
  "data": {
    "attempt": { "_id": "665f81000000000000000001", "attemptNumber": 1, "status": "in_progress", "totalPoints": 2, "expiresAt": "2026-04-02T13:15:00.000Z" },
    "questions": [
      { "_id": "665f80010000000000000001", "type": "single_choice", "prompt": "Which phase runs I/O callbacks?", "points": 2, "options": [{ "_id": "665f80020000000000000001", "text": "Timers" }, { "_id": "665f80020000000000000002", "text": "Poll" }] }
    ],
    "serverNow": "2026-04-02T13:00:00.000Z"
  }
}
```

### `GET /api/quizzes/:id`

Get quiz details. Managers receive the full quiz including `questions` and answer keys plus `questionCount`. Enrolled students receive metadata + compact finalized `attempts` history, `attemptsUsed`, `canRevealAnswers`, and `inProgressAttemptId` (no questions or answer keys).

- **Middleware:** `protect`
- **Path params:** `id` (`ObjectId` — quiz ID)
- **Status codes:** `200`, `400`, `401`, `403`, `404`, `500`

```bash
curl http://localhost/api/quizzes/665f80000000000000000001 \
  -H "Authorization: Bearer $STUDENT_TOKEN"
```

```json
{
  "status": "success",
  "data": {
    "_id": "665f80000000000000000001",
    "title": "Event Loop Check",
    "questionCount": 1,
    "totalPoints": 2,
    "passingScore": 70,
    "maxAttempts": 2,
    "isPublished": true,
    "attemptsUsed": 1,
    "canRevealAnswers": true,
    "inProgressAttemptId": null,
    "attempts": [
      { "_id": "665f81000000000000000001", "attemptNumber": 1, "status": "submitted", "earnedPoints": 2, "totalPoints": 2, "percentage": 100, "passed": true }
    ]
  }
}
```

### `PUT /api/quizzes/:id`

Update a quiz. Changing `course` is forbidden by Joi. Once `hasAttempts === true`, modifying `questions` or `passingScore` fails with `409`.

- **Middleware:** `protect`, `authorize("super_admin", "admin", "instructor")`, `validateRequest(updateQuizSchema)`
- **Path params:** `id` (`ObjectId` — quiz ID)
- **Body (`updateQuizSchema` — `.min(1)` required):** Same optional fields as `createQuizSchema` except `course` is forbidden.
- **Status codes:** `200`, `400`, `401`, `403`, `404`, `409` (`"Cannot modify quiz questions or passingScore after attempts have started"` or lock contention), `500`

```bash
curl -X PUT http://localhost/api/quizzes/665f80000000000000000001 \
  -H "Authorization: Bearer $INSTRUCTOR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"isPublished":true,"maxAttempts":3}'
```

```json
{
  "status": "success",
  "data": { "_id": "665f80000000000000000001", "isPublished": true, "maxAttempts": 3 }
}
```

### `DELETE /api/quizzes/:id`

Delete a quiz and cascade all its `QuizAttempt` documents.

- **Middleware:** `protect`, `authorize("super_admin", "admin", "instructor")`
- **Path params:** `id` (`ObjectId` — quiz ID)
- **Status codes:** `200`, `400`, `401`, `403`, `404`, `409` (lock contention), `500`

```bash
curl -X DELETE http://localhost/api/quizzes/665f80000000000000000001 \
  -H "Authorization: Bearer $INSTRUCTOR_TOKEN"
```

```json
{
  "status": "success",
  "message": "Quiz deleted successfully"
}
```

---

## 9. Assignments & Submissions (`/api/assignments`)

Source: `backend/src/routes/assignmentRoutes.js`, `assignmentController.js`, `assignmentService.js`, `submissionService.js`, `submissionMediaService.js`, `assessmentValidator.js`.

### `PATCH /api/assignments/submissions/:submissionId/grade`

Grade a student submission or request a resubmission (optimistically fenced via optional `expectedSubmissionCount`). Acquires both `assignment:<assignmentId>` and `submission:<assignmentId>:<studentId>` locks.

- **Middleware:** `protect`, `authorize("super_admin", "admin", "instructor")`, `validateRequest(gradeSubmissionSchema)`
- **Path params:** `submissionId` (`ObjectId`)
- **Body (`gradeSubmissionSchema`):**
  - `status` (`"graded" | "resubmit_requested"`, required)
  - `score` (`number 0..1000` — required when `status === "graded"` and must be `<= assignment.maxPoints`; optional/nullable otherwise)
  - `feedback` (`string`, trimmed, max `5000` — required min 1 char when `status === "resubmit_requested"`; optional/allows `""` otherwise)
  - `expectedSubmissionCount` (`integer >= 1`, optional — prevents grading a stale revision)
- **Status codes:** `200`, `400` (invalid ID, Joi, score `> maxPoints`, blank resubmit feedback), `401`, `403` (not course manager / suspended), `404` (`"Submission not found"`), `409` (`"Student updated this submission concurrently; please review the latest version"` or lock contention), `500`

```bash
curl -X PATCH http://localhost/api/assignments/submissions/665f91000000000000000001/grade \
  -H "Authorization: Bearer $INSTRUCTOR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"status":"graded","score":92,"feedback":"Clean CLI error handling.","expectedSubmissionCount":1}'
```

```json
{
  "status": "success",
  "data": {
    "_id": "665f91000000000000000001",
    "status": "graded",
    "score": 92,
    "feedback": "Clean CLI error handling.",
    "submissionCount": 1,
    "student": { "_id": "665f1a2b3c4d5e6f7a8b9c01", "name": "Sara Ali", "email": "sara@example.com" },
    "files": [],
    "gradedBy": { "_id": "665f1a2b3c4d5e6f7a8b9c10", "name": "Tariq Nabil" },
    "gradedAt": "2026-04-29T10:00:00.000Z"
  }
}
```

### `POST /api/assignments`

Create an assignment with up to **10** enrolled prompt `attachments`. Executed under `withSuperAdminLock`.

- **Middleware:** `protect`, `authorize("super_admin", "admin", "instructor")`, `validateRequest(createAssignmentSchema)`
- **Body (`createAssignmentSchema`):**
  - `course` (`ObjectId`, required)
  - `module` (`ObjectId | null`, default `null`)
  - `order` (`integer >= 0`, default `0`)
  - `title` (`string`, trimmed, 1–200 chars, required)
  - `instructions` (`string`, trimmed, 1–20000 chars, required)
  - `attachments` (`ObjectId[]`, optional, default `[]`, max 10, `visibility !== "submission"`, same course)
  - `maxPoints` (`number 1..1000`, default `100`)
  - `dueDate` (`ISO 8601 date | null`, default `null`)
  - `allowLateSubmission` (`boolean`, default `true`)
  - `isPublished` (`boolean`, default `false`)
- **Status codes:** `201`, `400`, `401`, `403`, `404`, `409`, `500`

```bash
curl -X POST http://localhost/api/assignments \
  -H "Authorization: Bearer $INSTRUCTOR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "course": "665f2a000000000000000001",
    "module": "665f2b000000000000000001",
    "title": "Build a CLI Parser",
    "instructions": "Submit a repo URL or PDF write-up.",
    "maxPoints": 100,
    "dueDate": "2026-05-01T23:59:59.000Z",
    "allowLateSubmission": true,
    "isPublished": true
  }'
```

```json
{
  "status": "success",
  "data": {
    "_id": "665f90000000000000000001",
    "course": "665f2a000000000000000001",
    "title": "Build a CLI Parser",
    "maxPoints": 100,
    "attachments": [],
    "isPublished": true
  }
}
```

### `GET /api/assignments/:id`

Get assignment detail (with populated `attachments`). Managers also receive `submissionCount` and `pendingGradingCount`; enrolled students receive their full `submission` (with populated `files` and `gradedBy`) or `null`.

- **Middleware:** `protect`
- **Path params:** `id` (`ObjectId` — assignment ID)
- **Status codes:** `200`, `400`, `401`, `403`, `404`, `500`

```bash
curl http://localhost/api/assignments/665f90000000000000000001 \
  -H "Authorization: Bearer $STUDENT_TOKEN"
```

```json
{
  "status": "success",
  "data": {
    "_id": "665f90000000000000000001",
    "title": "Build a CLI Parser",
    "instructions": "Submit a repo URL or PDF write-up.",
    "attachments": [],
    "maxPoints": 100,
    "dueDate": "2026-05-01T23:59:59.000Z",
    "submission": {
      "_id": "665f91000000000000000001",
      "status": "graded",
      "text": "Completed all flags.",
      "externalUrl": "https://github.com/example/cli-parser",
      "files": [],
      "score": 92,
      "feedback": "Clean CLI error handling.",
      "gradedBy": { "_id": "665f1a2b3c4d5e6f7a8b9c10", "name": "Tariq Nabil" }
    }
  }
}
```

### `PUT /api/assignments/:id`

Update an assignment (under `assignment:<id>` lock). `course` is forbidden. Rejects lowering `maxPoints` below any existing graded submission's `score` (`409`). Stages removed prompt attachments for post-commit unlink.

- **Middleware:** `protect`, `authorize("super_admin", "admin", "instructor")`, `validateRequest(updateAssignmentSchema)`
- **Path params:** `id` (`ObjectId` — assignment ID)
- **Body (`updateAssignmentSchema` — `.min(1)` required):** Same optional fields as `createAssignmentSchema` except `course` is forbidden.
- **Status codes:** `200`, `400`, `401`, `403`, `404`, `409` (`maxPoints` below graded score, module moved concurrently, or lock contention), `500`

```bash
curl -X PUT http://localhost/api/assignments/665f90000000000000000001 \
  -H "Authorization: Bearer $INSTRUCTOR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"allowLateSubmission":false}'
```

```json
{
  "status": "success",
  "data": { "_id": "665f90000000000000000001", "allowLateSubmission": false }
}
```

### `DELETE /api/assignments/:id`

Delete an assignment, cascade all submissions, and stage prompt + submission `FileAsset` tombstones for unlink.

- **Middleware:** `protect`, `authorize("super_admin", "admin", "instructor")`
- **Path params:** `id` (`ObjectId` — assignment ID)
- **Status codes:** `200`, `400`, `401`, `403`, `404`, `409` (lock contention), `500`

```bash
curl -X DELETE http://localhost/api/assignments/665f90000000000000000001 \
  -H "Authorization: Bearer $INSTRUCTOR_TOKEN"
```

```json
{
  "status": "success",
  "message": "Assignment deleted successfully"
}
```

### `PUT /api/assignments/:id/submission`

Create (`201`) or revise (`200`) the authenticated student's submission. At least one of `text`, `externalUrl`, or `files` is required. Graded submissions cannot be edited (`403`). Resubmissions after `resubmit_requested` bypass `dueDate`/`allowLateSubmission` and preserve original `isLate` and `feedback`. Files must be uploaded first via `POST /api/files/submission-upload` (`max 5` unique PDF/image files owned by the student for the same course).

- **Middleware:** `protect`, `authorize("student")`, `validateRequest(upsertSubmissionSchema)`
- **Path params:** `id` (`ObjectId` — assignment ID)
- **Body (`upsertSubmissionSchema`):**
  - `text` (`string`, trimmed, max `20000`, default `""`)
  - `externalUrl` (`string`, trimmed, max `2000`, valid `http:`/`https:`, default `""`)
  - `files` (`ObjectId[]`, default `[]`, deduplicated, max `5`)
- **Status codes:** `200` (updated existing), `201` (first submission), `400` (invalid ID, Joi, empty submission, >5 files), `401`, `403` (not student, suspended, unenrolled, unpublished, graded, late disallowed, or file not owned/submission asset), `404` (assignment, course, or file not found), `409` (file already attached elsewhere, concurrent status change, or lock contention), `415` (video file referenced), `500`

```bash
curl -X PUT http://localhost/api/assignments/665f90000000000000000001/submission \
  -H "Authorization: Bearer $STUDENT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "text": "Implemented all CLI flags and unit tests.",
    "externalUrl": "https://github.com/example/cli-parser",
    "files": ["665f70000000000000000099"]
  }'
```

```json
{
  "status": "success",
  "data": {
    "_id": "665f91000000000000000001",
    "assignment": "665f90000000000000000001",
    "status": "submitted",
    "text": "Implemented all CLI flags and unit tests.",
    "externalUrl": "https://github.com/example/cli-parser",
    "files": [{ "_id": "665f70000000000000000099", "kind": "document", "visibility": "submission", "originalName": "homework.pdf", "mimeType": "application/pdf", "size": 182340 }],
    "submissionCount": 1,
    "isLate": false,
    "score": null,
    "gradedBy": null
  }
}
```

### `GET /api/assignments/:id/submissions`

List all submissions for an assignment (newest `submittedAt` first) with `isEnrolled` boolean flag per row.

- **Middleware:** `protect`, `authorize("super_admin", "admin", "instructor")`; service enforces course ownership.
- **Path params:** `id` (`ObjectId` — assignment ID)
- **Query params:**
  - `status` (`"all" | "submitted" | "resubmit_requested" | "graded" | "late"`, default `"all"`)
- **Status codes:** `200`, `400` (invalid ID or invalid status filter), `401`, `403`, `404`, `500`

```bash
curl "http://localhost/api/assignments/665f90000000000000000001/submissions?status=submitted" \
  -H "Authorization: Bearer $INSTRUCTOR_TOKEN"
```

```json
{
  "status": "success",
  "data": [
    {
      "_id": "665f91000000000000000001",
      "status": "submitted",
      "isLate": false,
      "isEnrolled": true,
      "submissionCount": 1,
      "student": { "_id": "665f1a2b3c4d5e6f7a8b9c01", "name": "Sara Ali", "email": "sara@example.com", "isActive": true },
      "files": [],
      "gradedBy": null
    }
  ]
}
```

---

## 10. Instructor Studio (`/api/instructor`)

Source: `backend/src/routes/instructorRoutes.js`, `instructorController.js`, `instructorService.js`, `instructorValidator.js`.

Both routes inherit `router.use(protect, authorize("super_admin", "admin", "instructor"))`. `scope=all` is restricted to `admin` and `super_admin` (`403` for `instructor`).

### `GET /api/instructor/dashboard`

Returns scoped KPIs and paginated per-course metrics (enrolled counts, published assessment counts, pending grading counts, average progress percentage).

- **Middleware:** `protect`, `authorize("super_admin", "admin", "instructor")`; query validated via `parseDashboardQuery`.
- **Query params (`dashboardQuerySchema`):**
  - `scope` (`"mine" | "all"`, default `"mine"`)
  - `status` (`"all" | "published" | "draft" | "archived"`, default `"all"` — filters `courses[]`; KPIs reflect all courses in `scope`)
  - `page` (`integer >= 1`, default `1`)
  - `limit` (`integer 1..100`, default `25`)
- **Status codes:** `200`, `400` (Joi query error), `401`, `403` (`scope=all` for instructor, or suspended), `500`

```bash
curl "http://localhost/api/instructor/dashboard?scope=mine&status=all&page=1&limit=25" \
  -H "Authorization: Bearer $INSTRUCTOR_TOKEN"
```

```json
{
  "status": "success",
  "data": {
    "scope": "mine",
    "kpis": {
      "totalCourses": 2,
      "statusCounts": { "published": 1, "draft": 1, "archived": 0 },
      "totalEnrolledStudents": 42,
      "pendingGradingCount": 5,
      "averageProgressPercentage": 64
    },
    "courses": [
      {
        "_id": "665f2a000000000000000001",
        "title": "Node.js Fundamentals",
        "status": "published",
        "thumbnail": null,
        "instructor": { "_id": "665f1a2b3c4d5e6f7a8b9c10", "name": "Tariq Nabil" },
        "enrolledCount": 42,
        "publishedQuizCount": 3,
        "publishedAssignmentCount": 2,
        "pendingGradingCount": 5,
        "averageProgressPercentage": 64,
        "updatedAt": "2026-04-02T12:00:00.000Z"
      }
    ],
    "pagination": { "page": 1, "limit": 25, "total": 2, "totalPages": 1 }
  }
}
```

### `GET /api/instructor/pending-submissions`

Paginated FIFO grading queue (`submittedAt ASC`) across published assignments for currently enrolled students.

- **Middleware:** `protect`, `authorize("super_admin", "admin", "instructor")`; query validated via `parsePendingSubmissionsQuery`.
- **Query params (`pendingSubmissionsQuerySchema`):**
  - `scope` (`"mine" | "all"`, default `"mine"`; with explicit `courseId`, `scope=mine` enforces strict `isCourseOwner`, so even admins must pass `scope=all` to view another instructor's course)
  - `courseId` (`ObjectId`, optional — empty string treated as omitted)
  - `page` (`integer >= 1`, default `1`)
  - `limit` (`integer 1..100`, default `25`)
- **Status codes:** `200`, `400` (Joi query error), `401`, `403` (`scope=all` for instructor, unauthorized `courseId`, or suspended), `404` (explicit `courseId` not found), `500`

```bash
curl "http://localhost/api/instructor/pending-submissions?scope=mine&page=1&limit=25" \
  -H "Authorization: Bearer $INSTRUCTOR_TOKEN"
```

```json
{
  "status": "success",
  "data": {
    "scope": "mine",
    "items": [
      {
        "submissionId": "665f91000000000000000001",
        "course": { "_id": "665f2a000000000000000001", "title": "Node.js Fundamentals", "status": "published" },
        "assignment": { "_id": "665f90000000000000000001", "title": "Build a CLI Parser", "maxPoints": 100 },
        "student": { "_id": "665f1a2b3c4d5e6f7a8b9c01", "name": "Sara Ali", "email": "sara@example.com", "isActive": true },
        "submittedAt": "2026-04-28T15:00:00.000Z",
        "isLate": false,
        "submissionCount": 1
      }
    ],
    "pagination": { "page": 1, "limit": 25, "total": 1, "totalPages": 1 }
  }
}
```

---

## 11. Direct Student Progress & Enrollment Endpoints

Mounted directly in `backend/app.js` lines 100–102 (replacing the unmounted legacy `progressRoutes.js`).

### `GET /api/my-courses`

Return the authenticated student's enrollments for `published` (or unset-status) courses, with populated `instructor` and `thumbnail`.

- **Middleware:** `protect`, `authorize("student")`
- **Status codes:** `200`, `401`, `403`, `500`

```bash
curl http://localhost/api/my-courses \
  -H "Authorization: Bearer $STUDENT_TOKEN"
```

```json
{
  "status": "success",
  "data": [
    {
      "_id": "665f30000000000000000010",
      "user": "665f1a2b3c4d5e6f7a8b9c01",
      "enrolledAt": "2026-04-02T12:00:00.000Z",
      "course": {
        "_id": "665f2a000000000000000001",
        "title": "Node.js Fundamentals",
        "status": "published",
        "instructor": { "_id": "665f1a2b3c4d5e6f7a8b9c10", "name": "Tariq Nabil", "specialty": "Distributed Systems", "bio": "" },
        "thumbnail": { "_id": "665f70000000000000000001", "kind": "image", "visibility": "public", "originalName": "cover.png", "mimeType": "image/png", "size": 98412 }
      }
    }
  ]
}
```

### `POST /api/lessons/:id/complete`

**Toggles** completion state (`completed: true` ↔ `false`) for a lesson in a course. Creates a `Progress` record with `completed: true` on first call. Executed under `withSuperAdminLock`.

- **Middleware:** `protect`, `authorize("student")`
- **Path params:** `id` (`ObjectId` — lesson ID)
- **Body:**
  - `courseId` (`ObjectId`, required — lesson must belong to this course)
- **Status codes:** `200`, `400` (missing `courseId`, invalid IDs, or lesson not in course), `401`, `403` (not student, suspended, unpublished course, or not enrolled), `404` (`"Course not found"` or `"Lesson not found"`), `409` (lock contention), `500`

```bash
curl -X POST http://localhost/api/lessons/665f2c000000000000000009/complete \
  -H "Authorization: Bearer $STUDENT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"courseId":"665f2a000000000000000001"}'
```

```json
{
  "status": "success",
  "data": {
    "_id": "665f60000000000000000001",
    "user": "665f1a2b3c4d5e6f7a8b9c01",
    "course": "665f2a000000000000000001",
    "lesson": "665f2c000000000000000009",
    "completed": true
  }
}
```

### `GET /api/courses/:id/progress`

Unified student progress & points snapshot for a course. Preserves legacy top-level lesson fields (`percentage`, `completedCount`, `totalLessons`, `completedLessons`) alongside additive unified objects (`overall`, `lessons`, `quizzes`, `assignments`, `gradebook`). Lazily expires overdue `in_progress` quiz attempts before computing totals.

- **Middleware:** `protect`, `authorize("student")`
- **Path params:** `id` (`ObjectId` — course ID)
- **Status codes:** `200`, `400` (`"Invalid course ID"`), `401`, `403` (not student, unpublished course, or not enrolled), `404` (`"Course not found"`), `500`

```bash
curl http://localhost/api/courses/665f2a000000000000000001/progress \
  -H "Authorization: Bearer $STUDENT_TOKEN"
```

```json
{
  "status": "success",
  "percentage": 100,
  "completedCount": 8,
  "totalLessons": 8,
  "completedLessons": ["665f2c000000000000000001", "665f2c000000000000000009"],
  "overall": { "completed": 10, "total": 10, "percentage": 100 },
  "lessons": { "completed": 8, "total": 8, "completedIds": ["665f2c000000000000000001", "665f2c000000000000000009"] },
  "quizzes": { "passed": 1, "total": 1, "passedIds": ["665f80000000000000000001"] },
  "assignments": { "completed": 1, "total": 1, "completedIds": ["665f90000000000000000001"], "resubmitRequestedIds": [] },
  "gradebook": { "earnedPoints": 100, "totalPoints": 110 }
}
```

---

## 12. Health & Readiness Probes (`/api/health`)

Source: `backend/app.js`. Exempt from authentication, rate limiting, and Morgan HTTP access logs (`requestLogger.js`).

### `GET /api/health`

Process liveness probe used by load balancers (returns `503` immediately once graceful shutdown starts so in-flight requests drain cleanly).

- **Status codes:** `200` (`{ "status": "ok", "uptime": <seconds> }`), `503` (`{ "status": "shutting_down" }`)

### `GET /api/health/ready`

Database readiness probe reporting live Mongoose connection state (used by CI/CD smoke tests; returns `503` immediately during graceful shutdown even if MongoDB is still connected).

- **Status codes:** `200` (`{ "status": "ready", "db": "connected" }`), `503` (`{ "status": "shutting_down" }` or `{ "status": "not_ready", "db": "disconnected" | "connecting" | "disconnecting" | "unknown" }`)
