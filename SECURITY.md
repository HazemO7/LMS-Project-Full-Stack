# Security Policy & Architecture

This document summarizes the implemented security controls, operational production requirements, and responsible vulnerability disclosure process for **Foundry LMS** (`HazemO7/LMS-Project-Full-Stack`).

For system flows, ER diagrams, and authorization matrices, see [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md), [docs/API.md](./docs/API.md), [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md), [docs/README.md](./docs/README.md), and [README.md](./README.md).

---

## 1. Security Architecture & Controls

All controls below are verified directly against source files in `backend/` and `frontend/`.

### 1.1 Access Control & 4-Tier RBAC

- **Ordered roles:** `super_admin`, `admin`, `instructor`, and `student` (`User.role`).
- **Least-privilege middleware:** Routes compose `protect` / `optionalProtect`, `authorize(...roles)` ([authmiddleware.js](./backend/src/middleware/authmiddleware.js)), `enrollmentGuard` ([enrollmentGuard.js](./backend/src/middleware/enrollmentGuard.js)), and `courseOwnershipGuard` / `curriculumReadGuard` ([courseOwnershipGuard.js](./backend/src/middleware/courseOwnershipGuard.js)). All ownership guards fail closed when parent course linkage cannot be resolved.
- **`super_admin`-only governance gates** ([adminRoutes.js](./backend/src/routes/adminRoutes.js)): Permanent user deletion (`DELETE /api/admin/users/:id`), course ownership transfer (`PATCH /api/admin/courses/:id/transfer`), platform settings (`GET/PUT /api/admin/settings`), and audit log access (`GET /api/admin/audit-logs`) strictly require `authorize("super_admin")`.
- **Privilege-escalation protections** ([adminGovernanceHelper.js](./backend/src/services/adminGovernanceHelper.js)): `admin` users cannot create, modify, suspend, or promote `admin`/`super_admin` accounts; the last active `super_admin` cannot be demoted, suspended, or deleted; users cannot suspend or delete themselves; course owners cannot be permanently deleted until courses are transferred or deleted.
- **Serialized governance mutations:** Cross-document governance, ownership, curriculum, and assessment mutations serialize under leased MongoDB locks and fenced replica-set transactions ([governanceLockService.js](./backend/src/services/governanceLockService.js)). Standalone fallback is disabled when `NODE_ENV === "production"`.

### 1.2 Authentication & Session Security

| Control | Exact Implementation | Source |
| :--- | :--- | :--- |
| **Access JWT** | Signed with `JWT_SECRET` (HS256 default), `expiresIn: "1d"` (24 hours), claims `{ id, role, tokenVersion }` | [authController.js](./backend/src/controllers/authController.js#L133-L143) |
| **Media-token isolation** | `protect` and `optionalProtect` reject tokens where `decoded.purpose === "media"` (`401`); `verifyMediaToken` requires HS256 and `purpose === "media"` | [authmiddleware.js](./backend/src/middleware/authmiddleware.js#L79-L89), [mediaTokenService.js](./backend/src/services/mediaTokenService.js#L20-L28) |
| **Session revocation** | `User.tokenVersion` increments atomically on logout (`POST /api/auth/logout`), `PUT /api/auth/change-password`, `PUT /api/auth/reset-password/:token`, and password updates via `PATCH /api/users/me`; `passwordChangedAt` is also checked against `decoded.iat` | [authService.js](./backend/src/services/authService.js#L30-L117), [authmiddleware.js](./backend/src/middleware/authmiddleware.js#L42-L67), [userController.js](./backend/src/controllers/userController.js#L138-L147) |
| **Account lockout** | `MAX_LOGIN_ATTEMPTS = 5`, `LOCK_TIME = 5 * 60 * 1000` (5 minutes); returns HTTP `423` with `lockedUntil` | [authController.js](./backend/src/controllers/authController.js#L19-L20) |
| **Forced password rotation** | Admin-created staff accounts start with `mustChangePassword: true`; `protect` blocks all routes except `GET /api/users/me`, `PUT /api/auth/change-password`, and `POST /api/auth/logout` (`403`, `PASSWORD_CHANGE_REQUIRED`) | [authmiddleware.js](./backend/src/middleware/authmiddleware.js#L14-L33) |
| **Password hashing & ceiling** | `bcrypt` cost factor `10`; `MAX_BCRYPT_BYTES = 72` UTF-8 byte ceiling (prevents bcrypt silent truncation) | [passwordUtils.js](./backend/src/utils/passwordUtils.js#L15-L18), [authController.js](./backend/src/controllers/authController.js#L44) |
| **Password policy** | Minimum 8 chars, <= 72 UTF-8 bytes, >= 1 uppercase, >= 1 lowercase, >= 1 digit, >= 1 special char in `[!@#$%^&*(),.?":{}|<>]` | [passwordUtils.js](./backend/src/utils/passwordUtils.js#L20-L30) |
| **Temporary password generation** | `crypto.randomInt` with Fisher-Yates shuffle (default length `12`, minimum `10`) | [passwordUtils.js](./backend/src/utils/passwordUtils.js#L37-L59) |
| **Password reset tokens** | 32 random bytes (`crypto.randomBytes(32).toString('hex')`), stored strictly as SHA-256 hex hash, expires in `15 * 60 * 1000` (15 minutes), generic `200` response prevents email enumeration, token cleared on SMTP failure | [authService.js](./backend/src/services/authService.js#L8-L22), [authController.js](./backend/src/controllers/authController.js#L157-L192) |
| **Google OAuth 2.0 & account linking** | Google Identity Services ID-token verification (`OAuth2Client.verifyIdToken` validating signature, issuer, audience, and `email_verified === true`); blocks silent merges into existing local accounts (`409 EMAIL_EXISTS_USE_PASSWORD`), requires explicit `/api/auth/google/link` when signed in, and refuses unlink without a local password | [googleTokenVerifier.js](./backend/src/services/googleTokenVerifier.js), [googleAuthService.js](./backend/src/services/googleAuthService.js) |
| **Verified email change** | Direct email swaps disabled on `PATCH /api/users/me`; requires current password, blocks Google-linked accounts, stores SHA-256 15-minute `pendingEmailToken`, enforces 60s resend cooldown, rolls back conditionally on SMTP error, and notifies the old email address | [emailChangeService.js](./backend/src/services/emailChangeService.js) |
| **Safe user projection** | `password`, `googleId`, `tokenVersion`, `resetPasswordToken`, `resetPasswordExpire`, `resetPasswordTokenCreatedAt`, and `pendingEmailToken` stripped from auth/admin responses | [authmiddleware.js](./backend/src/middleware/authmiddleware.js#L12), [adminGovernanceHelper.js](./backend/src/services/adminGovernanceHelper.js) |

### 1.3 Transport & HTTP Security

Configured in [app.js](./backend/app.js):
- **`helmet({ crossOriginResourcePolicy: false })`**: Sets standard HTTP security headers while permitting cross-origin media embedding if `VITE_API_URL` targets a separate origin in local/hybrid development.
- **`app.disable("x-powered-by")`**: Removes Express fingerprinting header.
- **CORS allowlist**: `[process.env.CLIENT_URL]` in production; adds `"http://localhost"` and `"http://localhost:5173"` only when `process.env.NODE_ENV !== "production"`, with `credentials: true` and `exposedHeaders: ["Content-Disposition"]` (needed for RFC 5987 CSV export filenames).
- **Proxy handling (`TRUST_PROXY`)**: `parseTrustProxy` accepts only `false`/`"0"`, `true`, positive integer hop counts (e.g., `TRUST_PROXY=1` in [docker-compose.yml](./docker-compose.yml)), or comma-separated Express presets (`loopback`, `linklocal`, `uniquelocal`). Invalid values safely fall back to `false`.
- **Cookies**: Parsed via `cookie-parser`. The `lms_media` cookie uses `httpOnly: true`, `sameSite: "lax"`, `path: "/api/files"`, `maxAge: 300000` (5 min), and `secure: process.env.COOKIE_SECURE === "true" || (process.env.NODE_ENV === "production" && Boolean(req?.secure))` ([authService.js](./backend/src/services/authService.js#L39-L50)).
- **SMTP TLS & fail-closed delivery** ([emailService.js](./backend/src/services/emailService.js)): Uses implicit TLS on port `465`, enforces `requireTLS: true` (STARTTLS) on non-`465` ports, validates port `1..65535`, HTML-escapes interpolated template fields (`escapeHtml`), restricts mock fallback strictly to `development`/`test` (with redacted logs), and fails closed with HTTP `503` outside `development`/`test`.

### 1.4 Rate Limiters

All limiters are defined in [rateLimiter.js](./backend/src/middleware/rateLimiter.js) using `express-rate-limit` with `standardHeaders: true`, `legacyHeaders: false`, and the default in-memory store (per Node process). `userOrIpKeyGenerator` keys on `req.user._id` when authenticated, falling back to `ipKeyGenerator(req.ip)`.

| Limiter | Route | `windowMs` | `max` | Key Strategy | Response |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `loginLimiter` | `POST /api/auth/login`, `POST /api/auth/google` | `15 * 60 * 1000` (15 min) | `20` | Client IP | `{ message: "Too many login attempts. Please try again later." }` |
| `forgotPasswordLimiter` | `POST /api/auth/forgot-password` | `60 * 60 * 1000` (1 hour) | `5` | Client IP | `{ msg: "Too many password reset requests from this IP, please try again after an hour." }` |
| `resetPasswordLimiter` | `PUT /api/auth/reset-password/:token`, `PUT /api/users/verify-email/:token` | `60 * 60 * 1000` (1 hour) | `10` | Client IP | `{ msg: "Too many password reset attempts from this IP, please try again after an hour." }` |
| `changePasswordLimiter` | `PUT /api/auth/change-password`, `POST /api/auth/google/link`, `DELETE /api/auth/google/link` | `15 * 60 * 1000` (15 min) | `5` | Client IP | `{ msg: "Too many password change attempts from this IP, please try again after 15 minutes." }` |
| `emailChangeLimiter` | `POST /api/users/me/email-change`, `POST /api/users/me/email-change/resend` | `15 * 60 * 1000` (15 min) | `5` | User ID or IP | `{ status: "fail", message: "Too many email change requests. Please try again after 15 minutes." }` |
| `uploadLimiter` | `POST /api/files/upload`, `POST /api/files/presign`, `POST /api/users/me/avatar`, `POST /api/users/me/avatar/presign` | `15 * 60 * 1000` (15 min) | `60` | User ID or IP | `{ status: "fail", message: "Too many upload requests. Please try again later." }` |
| `uploadCompleteLimiter` | `POST /api/files/complete`, `POST /api/users/me/avatar/complete` | `15 * 60 * 1000` (15 min) | `60` | User ID or IP | `{ status: "fail", message: "Too many upload completion requests. Please try again later." }` |
| `submissionUploadLimiter` | `POST /api/files/submission-upload`, `POST /api/files/submission-presign` | `15 * 60 * 1000` (15 min) | `20` | User ID or IP | `{ status: "fail", message: "Too many submission upload requests. Please try again later." }` |
| `submissionCompleteLimiter` | `POST /api/files/submission-complete` | `15 * 60 * 1000` (15 min) | `20` | User ID or IP | `{ status: "fail", message: "Too many submission upload completion requests. Please try again later." }` |
| `mediaSessionLimiter` | `POST /api/files/session` | `5 * 60 * 1000` (5 min) | `120` | User ID or IP | `{ status: "fail", message: "Too many media session requests. Please try again later." }` |
| `gradebookExportLimiter` | `GET /api/courses/:id/gradebook/export` | `5 * 60 * 1000` (5 min) | `10` | User ID or IP | `{ status: "fail", message: "Too many gradebook export requests. Please try again later." }` |

### 1.5 Protected Media & Upload Security

- **Pre-stream checks** ([uploadPrecheckMiddleware.js](./backend/src/middleware/uploadPrecheckMiddleware.js)): Enforces valid `?courseId=`, ownership or published-course enrollment, `Content-Length` ceiling (`PlatformSettings` max + `1 MiB` overhead), and `>= 256 MiB` free disk (`MIN_FREE_DISK_BYTES`) before accepting a multipart stream.
- **Multer & byte-budget defenses** ([fileController.js](./backend/src/controllers/fileController.js)): Single file field `"file"` (`limits: { files: 1, fields: 0, parts: 1 }`), `defParamCharset: "utf8"`, random `<uuid>.tmp` disk filenames, custom `Transform` byte-budget meter with `512 KiB` overflow drain cap (`20 ms` fast cutoff / `100 ms` idle cutoff), and `Connection: close` on early error responses.
- **Magic-byte validation & active-content rejection** ([fileValidationService.js](./backend/src/services/fileValidationService.js)): Inspects first `512` bytes. Rejects 0-byte uploads, PK/ZIP headers (`0x50 0x4B`, blocking `DOCX`/`DOCM`/`XLSM`/`ZIP`), and active text prefixes (`<svg`, `<?xml`, `<!doctype`, `<html`, after stripping UTF-8 BOM + whitespace). Allows only `%PDF-`, PNG, JPEG, `RIFF....WEBP`, and `ftyp` MP4 (`isom`, `iso2`, `mp41`, `mp42`, `avc1`, `M4V `), verifies file extension matches detected type, sanitizes `originalName` (strips paths, control chars, max `180` chars), and enforces per-kind `PlatformSettings` limits (`maxVideoSizeMB` default `250`, `maxDocumentSizeMB` default `25`, `maxImageSizeMB` default `10`).
- **Path-traversal containment & non-exposed `storageKey`** ([storageService.js](./backend/src/services/storageService.js), [FileAsset.js](./backend/src/models/FileAsset.js)): Stored filenames are random UUIDs; `resolveSafeFilePath` and `resolveSafeTmpPath` enforce single-segment checks and prefix containment inside `UPLOAD_ROOT/files` and `UPLOAD_ROOT/tmp`. `PUBLIC_FILE_ASSET_FIELDS` never returns `storageKey`.
- **Delivery hardening** ([fileDeliveryService.js](./backend/src/services/fileDeliveryService.js), [rangePrevalidation.js](./backend/src/utils/rangePrevalidation.js)):
  - Sends `X-Content-Type-Options: nosniff` on all media responses.
  - Sends `Cache-Control: private, no-store` on protected media (`public, max-age=300` only for active public thumbnails on published courses).
  - Sends `Content-Security-Policy: default-src 'none'; frame-ancestors 'self'; object-src 'self'` on inline PDFs.
  - Serves files via root-relative `res.sendFile(basename, { root: filesDir, dotfiles: "deny", index: false })`.
  - Pre-validates and normalizes single byte `Range` headers (`BigInt` arithmetic, rejects multi-range and empty files with `416`) to mitigate Express 5 range edge cases.
  - Uses RFC 5987 `filename*` + sanitized ASCII fallback on `?download=1` `Content-Disposition` headers.
- **Private submission isolation & dual-mode S3/avatar hardening:** `FileAsset.visibility = "submission"` files are rejected from course thumbnails, lessons, and assignment prompts, restricted to documents/images (`video` rejected with `415`), always proxied through Express even in S3 mode, and checked against live `User` (`isActive`, `role`) and `Enrollment` records on every `GET /api/files/:id` request. In `STORAGE_DRIVER=s3` mode, direct uploads require signed `purpose: "upload_ticket"` JWTs, ETag-bound `HeadObject`/copy validation, first-512-byte magic-byte verification, and TTL-backed `ConsumedUploadTicket` replay markers ([directUploadService.js](./backend/src/services/directUploadService.js)). User avatars (`visibility: "avatar"`) accept images only up to `5 MB`, are served publicly once attached, and stage replaced/deleted blobs into `PendingDeletion` ([userAvatarService.js](./backend/src/services/userAvatarService.js)).

### 1.6 Input Validation & Injection Protection

- **Joi body validation:** `validateRequest(schema)` ([authValidator.js](./backend/src/validators/authValidator.js)) runs `{ abortEarly: false, stripUnknown: true }` on auth, admin ([adminValidator.js](./backend/src/validators/adminValidator.js)), and assessment ([assessmentValidator.js](./backend/src/validators/assessmentValidator.js)) payloads, preventing mass assignment of unknown fields (e.g., `role`, `isActive`, `totalPoints`, `hasAttempts`).
- **Express 5-safe query validation:** [instructorValidator.js](./backend/src/validators/instructorValidator.js) and [gradebookValidator.js](./backend/src/validators/gradebookValidator.js) validate and return normalized copies of `req.query` without mutating Express 5's read-only `req.query` getter.
- **Regex injection prevention:** User/course/gradebook searches escape metacharacters via `escapeRegex` before building MongoDB `$regex` filters.
- **URL validation:** [urlValidator.js](./backend/src/utils/urlValidator.js) (`isHttpOrHttpsUrl`) enforces `http:` or `https:` schemes on `Lesson.externalLinks[].url` and `Submission.externalUrl`, blocking `javascript:`, `data:`, and `file:` URIs.
- **CSV formula-injection neutralization:** [csvExportUtils.js](./backend/src/utils/csvExportUtils.js) prefixes any cell or assessment title matching `/^[\s]*[=+\-@\t\r]/` with a leading apostrophe (`'`), applies RFC 4180 quoting, emits `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`, and sanitizes export filenames.
- **XSS-safe Markdown rendering:** [MarkdownRenderer.jsx](./frontend/src/components/media/MarkdownRenderer.jsx) uses `react-markdown` + `remark-gfm` with no `rehype-raw` plugin (raw HTML is escaped), `urlTransform={sanitizeMarkdownUrl}` permitting only `http:`, `https:`, `mailto:`, and `/api/files/<24-hex>[?download=1]` ([mediaFormatters.js](./frontend/src/components/media/mediaFormatters.js)), and `target="_blank" rel="noopener noreferrer"` on links.
- **Quiz answer-key protection:** `stripQuestionsForStudent` omits `isCorrect` and `explanation` during active attempts; `projectAttemptForActor` omits `gradedItems` until the student passes any attempt or exhausts a positive `maxAttempts` cap.
- **Error masking in production:** [errorMiddleware.js](./backend/src/middleware/errorMiddleware.js) suppresses stack traces and unexpected error internals when `NODE_ENV !== "development"`, returning generic `500` messages while logging full context server-side.

### 1.7 Logging, Auditing & Container Hardening

- **URL & header redaction:** [sanitizeUrlForLog.js](./backend/src/utils/sanitizeUrlForLog.js) strips query strings and replaces `/reset-password/<token>` and `/verify-email/<token>` with `[REDACTED]`. [requestLogger.js](./backend/src/middleware/requestLogger.js) assigns a UUID `req.id` and redacts `authorization`/`cookie` token patterns before writing logs.
- **Bounded Winston rotation:** [logger.js](./backend/src/utils/logger.js) writes `logs/error.log` and `logs/combined.log` with `maxsize: 10 MB`, `maxFiles: 5`, `tailable: true` (omitted when `LOG_TO_FILE=false`), plus stdout console logging (`info` level in production, `debug` otherwise; structured JSON when `LOG_FORMAT=json`).
- **Immutable audit trail:** [auditService.js](./backend/src/services/auditService.js) persists `AuditLog` records for 9 governance actions (`USER_CREATED`, `ROLE_UPDATED`, `USER_STATUS_CHANGED`, `USER_UNLOCKED`, `USER_DELETED`, `COURSE_TRANSFERRED`, `ENROLLMENT_ADDED`, `ENROLLMENT_REMOVED`, `SETTINGS_UPDATED`) with actor ID, target metadata, and `req.ip`; no edit/delete endpoints exist for `AuditLog`. Winston audit lines emit inside `afterTransactionCommit`.
- **Hardened non-root container & keyless OIDC CI/CD:** [backend/Dockerfile](./backend/Dockerfile) uses a two-stage `node:22-alpine` build (`npm ci --omit=dev` in `deps`, then `apk upgrade --no-cache` and removing `npm`/`npx`/`corepack`/`yarn` in the runtime stage to pass Trivy `CRITICAL`/`HIGH` gates), pre-creates and chowns `/usr/src/app/logs` and `/usr/src/app/uploads` to `node:node`, and runs as `USER node`. [docker-compose.yml](./docker-compose.yml) binds the backend port to `127.0.0.1:8000:8000` so public traffic enters through Nginx. AWS GitHub Actions pipelines authenticate strictly via short-lived OIDC role assumption bounded by IAM Permissions Boundaries (zero static AWS keys).

---

## 2. Known Operational Security Notes & Production Checklist

Before exposing Foundry LMS to the internet, review these operational items grounded in the current implementation:

### Production Hardening Checklist

- [ ] **Strong `JWT_SECRET`:** Set a cryptographically random secret (e.g., >= 32 bytes / 256 bits) in `backend/.env`. Never reuse example values or commit `.env`.
- [ ] **HTTPS + `COOKIE_SECURE=true`:** Terminate TLS in front of Nginx and set `COOKIE_SECURE=true` so `lms_media` is never sent over plaintext HTTP.
- [ ] **Accurate `TRUST_PROXY`:** Set `TRUST_PROXY` to match your exact reverse-proxy hop count (e.g., `1` when Nginx sits directly in front of Express, `2` if behind a CDN + Nginx) so IP-based rate limiters, lockouts, and `AuditLog.ip` record the real client IP without allowing `X-Forwarded-For` spoofing.
- [ ] **Exact `CLIENT_URL`:** Set `CLIENT_URL` to your canonical production origin (used for CORS allowlist, password-reset links, and onboarding emails).
- [ ] **Rotate seeded `super_admin` password:** [adminSeeder.js](./backend/src/seed/adminSeeder.js) creates the initial `super_admin` with `mustChangePassword: false`; rotate its password immediately after first boot or remove `ADMIN_PASSWORD` from runtime env afterward.
- [ ] **MongoDB replica set & authentication:** Run MongoDB with replica set (`rs0`) enabled (required when `NODE_ENV=production`) and enable MongoDB authentication / network isolation so port `27017` is not publicly exposed.
- [ ] **Configure SMTP credentials:** All four of `SMTP_HOST`/`SMTP_PORT`/`SMTP_USER`/`SMTP_PASS` must be set and valid in production; otherwise [emailService.js](./backend/src/services/emailService.js) fails closed with HTTP `503` (redacted mock logging is permitted strictly in `development`/`test`).
- [ ] **Monitor `PendingDeletion` failed records & disk headroom:** Uploads fail closed (`503`) below `256 MiB` free disk; monitor `media_data` capacity and alert on `PendingDeletion` documents with `status: "failed"`.

### Known Implementation Notes

- **Unthrottled endpoints:** `POST /api/auth/register` and `PATCH /api/users/me` (which accepts optional password updates, though direct email swaps are now rejected in favor of `/api/users/me/email-change`) do not currently attach an `express-rate-limit` middleware; `PATCH /api/users/me` also increments `tokenVersion` on password update without clearing the `lms_media` cookie (`PUT /api/auth/change-password` does clear it and applies `changePasswordLimiter`).
- **In-memory rate limiting:** `express-rate-limit` uses its default per-process memory store. Multi-replica horizontal scaling requires a shared store (e.g., Redis) or edge rate limiting.
- **No antivirus/deep media parsing:** Uploads validate magic bytes (`%PDF-`, PNG, JPEG, WebP, MP4 major brands) and block active signatures (`PK`, `<svg`, `<?xml`, `<!doctype`, `<html`), but do not run AV scanning or deep PDF/MP4 transcoding.
- **Browser JWT storage:** Access tokens are stored in `localStorage` (`token`). Keep dependencies patched, avoid introducing raw HTML sinks (`dangerouslySetInnerHTML`, `rehype-raw`), and enforce strict Content Security Policy headers at your TLS ingress/edge proxy.
- **5-minute window on non-submission media:** Standard `"enrolled"` course media authorization trusts the signed 5-minute `lms_media` cookie grant until expiration, whereas private `"submission"` assets re-check live `User` and `Enrollment` state on every request.
- **Default `forgotPassword` / onboarding fallback URLs:** If `CLIENT_URL` is unset, `forgotPassword` falls back to `http://localhost:3000` and staff onboarding falls back to `http://localhost:5173`. Always set `CLIENT_URL` explicitly.

---

## 3. Reporting a Vulnerability

If you discover a security vulnerability in **Foundry LMS** (`HazemO7/LMS-Project-Full-Stack`), please disclose it responsibly:

- **Do NOT open a public GitHub Issue, Pull Request, or discussion** containing exploit details, proof-of-concept payloads, or live credentials.
- **How to report privately:** Submit a private report using **GitHub Security Advisories** ("Report a vulnerability" on the repository's **Security** tab) if enabled, or contact the repository maintainer (`HazemO7`) privately through their GitHub profile contact channels.
- **What to include:**
  - Vulnerability class and affected endpoint/file path(s)
  - Role/prerequisites required to trigger the issue
  - Minimal step-by-step reproduction instructions (using local/synthetic data only)
  - Observed vs. expected security impact and any suggested remediation
- **Response & disclosure expectations:** This is a portfolio/open-source project maintained on a best-effort basis with **no guaranteed SLA or bug bounty program**. Please allow reasonable time for triage and a fix before any public disclosure.
