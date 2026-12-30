# Changelog

All notable changes to **Foundry LMS** (`HazemO7/LMS-Project-Full-Stack`) are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-30

Initial stable production release of **Foundry LMS**, a full-stack Learning Management System built on Node.js 22 / Express 5 / MongoDB (Mongoose 9) and React 19 / Vite 8 / Tailwind CSS v4, deployed to AWS via Terraform and keyless GitHub Actions OIDC pipelines.

### Added

- **4-Tier RBAC Governance & Admin Console (`/admin`)**: Role hierarchy (`super_admin`, `admin`, `instructor`, `student`), staff onboarding with forced first-login password rotation (`mustChangePassword`), account suspension/unlocking, manual enrollment management, course ownership transfer, singleton `PlatformSettings`, and immutable `AuditLog` tracking.
- **Lease-Fenced MongoDB Transactions**: Serialized governance, ownership, curriculum, and assessment mutations via `GovernanceLock` and replica-set ACID transactions (`rs0`), with strict production enforcement (`NODE_ENV=production` disables standalone fallback).
- **Curriculum Authoring & Enrollment**: Full CRUD for Courses (`draft` / `published` / `archived`), Modules, and Lessons supporting Markdown notes, YouTube embeds, uploaded videos, attachments, and validated `http:`/`https:` external links.
- **Dual-Mode Protected Media Storage**: Supports both local POSIX disk storage (`STORAGE_DRIVER=local`) and direct-to-S3 presigned uploads (`STORAGE_DRIVER=s3` with `hybrid`/`redirect`/`proxy` delivery modes, `ConsumedUploadTicket` replay markers, and ETag-bound validation). Includes course-scoped HttpOnly `lms_media` cookie sessions (5-min TTL, max 8 grants), public published course thumbnails, private student submission isolation, HTTP `206`/`416` Range streaming, PDF CSP headers, RFC 5987 `?download=1` downloads, and background `mediaReaperService` sweeps.
- **Auto-Graded Quizzes, Assignments & Unified Progress**: Timed/untimed quizzes (`single_choice`, `multiple_choice`, `true_false`) with calibrated countdown, 30s grace window, lazy expiry, `hasAttempts` structural locking, and `canRevealAnswers` gating; assignments with up to 5 deduplicated private submission files, deadline enforcement, and `resubmit_requested` grading loops; and additive unified `/api/courses/:id/progress`.
- **Instructor Studio & Gradebook (`/instructor`)**: Role-scoped KPI dashboard (`scope=mine|all`), paginated managed courses, oldest-first pending grading queue with deep-linking, paginated course gradebook matrix, student "My Grades" summary, and batched streaming UTF-8 BOM CSV export (capped at 5,000 enrollments).
- **Google OAuth 2.0 Sign-In & Account Linking**: Google Identity Services ID-token verification (`GET /api/auth/providers`, `POST /api/auth/google`), explicit link/unlink flows (`POST`/`DELETE /api/auth/google/link`), and protection against silent email merges / pre-account takeover.
- **Refined Tabbed Profile & Account Settings (`/profile`)**: URL-synced Radix tabs (`profile`, `security`, `preferences`, `activity`), verified email change lifecycle (`POST /api/users/me/email-change`, `/resend` with 60s cooldown, `DELETE`, and public `PUT /api/users/verify-email/:token` with 15-min SHA-256 token and old-address notice email), dual-mode public avatar uploads (PNG/JPEG/WebP up to 5 MB), rich profile fields (`specialty`, `bio`, `location`, `socialLinks`) for all roles, and persisted appearance/language preferences.
- **Academic Cobalt & Gold Bilingual UI**: Full English (LTR) and Arabic (RTL, default) localization with 1,212 translation keys at 100% EN/AR parity, Arabic/English pluralization, server error translation, light/dark study mode, Radix UI primitives, command search palette, and route prefetching.
- **Production AWS Infrastructure & DevSecOps CI/CD**: Modular Terraform stack (`infra/bootstrap/`, `infra/environments/prod/`, and 8 modules: `vpc`, `alb`, `ecr`, `ecs`, `frontend_cdn`, `media_s3`, `observability`, `ses`), keyless GitHub Actions OIDC pipelines (`ci.yml`, `docker-image.yml`, `infra-ci.yml`, `infra-apply.yml`, `deploy.yml`, `release.yml`), `/api/health` and `/api/health/ready` probes, graceful `SIGTERM`/`SIGINT` draining, and ECS `rolloutState` verification.
- **Documentation & Testing**: Comprehensive architecture, API, deployment, troubleshooting, security, bilingual copywriting, and contributor guides, 15 backend Jest integration suites (with Codecov reporting), and 41 frontend unit tests.

### Security

- **Fail-Closed SMTP Delivery**: Mock email fallback is restricted strictly to `development`/`test`; production or unset `NODE_ENV` without complete valid SMTP credentials fails closed with HTTP `503`. Mock logs redact reset tokens, URLs, verification links, and temporary passwords.
- **Hardened Backend Container Image**: Two-stage `node:22-alpine` build upgrading OS packages (`apk upgrade --no-cache`) and removing `npm`, `npx`, `corepack`, and `yarn` from the runtime image, running as non-root `USER node` to pass Trivy `CRITICAL`/`HIGH` gates.
- **Log Redaction & Production CORS**: `sanitizeUrlForLog` strips query strings and redacts both `/reset-password/:token` and `/verify-email/:token` path segments; production CORS restricts allowed origins to `CLIENT_URL` (localhost origins permitted only when `NODE_ENV !== "production"`).
- **Upload, Export & Rendering Protections**: Magic-byte verification rejecting `PK`/ZIP/OOXML, SVG, XML, and HTML uploads; CSV formula-injection neutralization; XSS-safe Markdown rendering (no raw HTML plugin, strict URL allowlist); and safe user projections stripping `password`, `googleId`, `tokenVersion`, reset tokens, and `pendingEmailToken`.
- **Rate Limiting & Session Revocation**: IP- and user-keyed rate limiters across auth, password, Google linking, email-change verification, uploads, media sessions, and CSV exports; `tokenVersion` revocation on logout, password change, and password reset; and 5-attempt / 5-minute login lockout.

[1.0.0]: https://github.com/HazemO7/LMS-Project-Full-Stack/releases/tag/v1.0.0
