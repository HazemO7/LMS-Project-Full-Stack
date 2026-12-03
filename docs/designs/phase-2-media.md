# Phase 2: Protected Media Storage, HTTP 206 MP4 Range Streaming & Rich Lessons

*   **Author:** HazemO7
*   **Status:** Finalized
*   **Date:** 2026-12-03

--------------------------------------------------------------------------------

## Overview

Phase 2 upgrades **Foundry LMS** (`LMS-Project-Full-Stack`) from a YouTube-link and plain-text lesson viewer into a protected, bilingual (**English LTR + Arabic RTL**) media learning platform. It introduces local media storage (`MP4`, `PDF`, `JPEG`, `PNG`, `WebP`), short-lived multi-grant `HttpOnly` cookie authorization for `HTTP 206 Partial Content` video seeking, magic-byte validation with strict browser isolation headers for inline PDF viewing, public published `Course.thumbnail` covers, draft/published/archived course visibility, and XSS-safe Markdown lesson notes.

To keep reviews focused, ship infrastructure safely ahead of UI changes, and keep every PR small, Phase 2 is split into **three sequential pull requests**:

*   **PR #2a (Foundation, Soft Logout & Infrastructure):** Fixes `governanceLockService.js` post-commit callback execution (`postCommitStorage` inside `runOptionalTransaction` and `await` inside `runPostCommitCallbacks`), upgrades `authController.logout` (already unguarded in `authRouters.js`) to perform soft Bearer verification + unconditional `lms_media` cookie clearing alongside `changePassword`/`resetPassword` cookie clearing, adds `cookie-parser` and `trust proxy`, adds `maxsize`/`maxFiles` Winston log rotation + query-string/header redaction, configures non-root Docker directories + the `media_data` volume, configures Nginx `/api/` reverse proxying + `ARG VITE_API_URL=/api`, and adds focused Jest tests for soft logout and post-commit transactions.
*   **PR #2b (Backend Media Engine, Course/Lesson Extensions & Security Tests):** Adds `FileAsset` (with `visibility: "public" | "enrolled"`), `PendingDeletion`, `storageService`, `fileValidationService` (magic bytes + per-kind `PlatformSettings` size check), `mediaTokenService`, `mediaReaperService`, `/api/files/*` endpoints (including the public published-course thumbnail rule and lightweight Range pre-validation), `Course` (`status`, `thumbnail` attach/replace/remove/delete lifecycle), `Lesson` (`videoSourceType`, `videoFile`, `attachments`, `externalLinks`), and `progressController`/`courseController`/`enrollmentGuard`/`courseOwnershipGuard` `draft`/`archived` enforcement while preserving 100% backward compatibility with the existing `main` client, plus high-signal Jest security, Range, and lifecycle tests.
*   **PR #2c (Frontend Media Player, Viewers, Markdown & EN/AR i18n):** Adds the Vite same-origin `/api` proxy, `window` `storage` cross-tab logout sync in `AuthProvider.jsx` and `skipApi: true` in `ProfilePasswordSection.jsx`, the simple `useMediaSession(courseId)` hook (with `sessionReady` initial mount gating), native `<video>` player with silent refresh and `videoEl.load()` single-retry `currentTime` recovery, `PdfViewerCard`, `ImageLightboxGallery`, `FileUploader`, `MarkdownRenderer` (without `rehype-raw`), updated Course/Lesson modals & catalog/progress pages (including 2-step thumbnail creation in `CreateCourse.jsx` and `courseId` prop forwarding to lesson modals), and complete EN/AR `translations.js` parity.

## The Problem

On `main`, Foundry LMS has concrete functional, security, and operational gaps that block instructor-hosted course media:

1.  **No Self-Hosted Media Storage or Video Seeking:** `Lesson.js` only supports an external `videoUrl` string (parsed for YouTube embeds in `youtube.js`), and `Course.js` has no `status` or cover `thumbnail`. Uploading `MP4` videos, `PDF` decks, images, or downloadable resources is impossible, and Express routes provide no `HTTP 206 Partial Content` byte-range streaming.
2.  **Query-Token Leakage & Cookie Clobbering Risk:** Passing media JWTs in query strings (`?token=...`) writes valid credentials directly into `requestLogger.js` (`:url`), unrotated `combined.log` files, proxy logs, browser history, and `Referer` headers. Conversely, naive single-`fileId` `HttpOnly` cookies either clobber concurrent assets (video + PDF + images in one lesson) or block logout clearing across arbitrary per-file cookie paths.
3.  **Spoofed File Extensions & Browser Execution Exposure:** Without server-side magic-byte validation and restrictive PDF/response headers (`X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`, and same-origin `Content-Security-Policy`), uploaded `SVG`, `DOCM`, `XLSM`, or disguised active payloads could execute or spoof content types in the browser.
4.  **Non-Atomic Disk Cleanup & `governanceLockService` Bugs:** `curriculumService.js` (`Lesson.deleteMany`) and `lessonController.js` delete lessons/courses inside `withSuperAdminLock` transactions, while `governanceLockService.js` currently skips initializing `postCommitStorage` inside `runOptionalTransaction` and invokes `afterTransactionCommit` callbacks without `await` or `.catch()`. Unlinking inside a transaction breaks rollback; unlinking only in memory leaks orphaned disk files on crashes.
5.  **Incomplete Logout & Multi-Tab Drift:** While `POST /api/auth/logout` in `authRouters.js` already runs without `protect`, `authController.logout` neither verifies/increments `tokenVersion` nor clears the `lms_media` cookie, `AuthProvider.jsx` lacks a `window` `storage` listener (`localStorage` `'token'` key) and passes no snapshotted token override into `authAPI.logout()`, and `ProfilePasswordSection.jsx` triggers a post-`changePassword` `logout` call with an already-stale token.
6.  **Infrastructure & Logging Blind Spots:** `docker-compose.yml` has no persistent backend upload volume; `backend/Dockerfile` runs as `root` with no log/upload directories; `frontend/nginx.conf` lacks an `/api/` reverse proxy and upload/streaming directives; `frontend/Dockerfile` builds without `VITE_API_URL`; and `logger.js` writes unrotated logs that will grow unboundedly under `HTTP 206` Range traffic.

## Goals

*   **Foundation, Soft Logout & Hardened Infrastructure (PR #2a):** Fix `governanceLockService.js` post-commit callback semantics, update `authController.logout` for unconditional `lms_media` cookie clearing and non-blocking `tokenVersion` increment (only on valid current Bearer tokens, supporting legacy unset `tokenVersion`) plus `lms_media` clearing on `changePassword`/`resetPassword`, configure `maxsize`/`maxFiles` Winston rotation + query redaction, and configure non-root `/usr/src/app/logs` + `/usr/src/app/uploads` (`media_data` volume), Nginx `/api/` proxy, and `VITE_API_URL=/api`.
*   **Simple, Production-Safe Local Media Lifecycle (PR #2b):** Implement `FileAsset` (`visibility: "public" | "enrolled"`), `PendingDeletion`, `storageService`, `fileValidationService`, and `mediaReaperService` (started only when `require.main === module` under non-transactional `"media_reaper"` lock). Ensure `ensureUploadDirs()` runs before `fs.statfs`, validate `?courseId=` ownership, `PlatformSettings` ceiling, and `>= 256 MB` free disk in `uploadPrecheckMiddleware`, stream uploads via standard `multer.diskStorage` (`req.uploadTmpPath`) into `UPLOAD_ROOT/tmp/<uuid>.tmp`, validate magic bytes (`MP4` major video brands, offset-0 `PDF`, `JPEG`, `PNG`, `WebP`; reject `SVG`/`DOCM`/`XLSM`) and per-kind `PlatformSettings` size limits, unlink `.tmp` cleanly on failure/`res.on("close")` abort/`ENOSPC`, promote atomically via `fs.rename` to `files/<uuid>.<ext>`, delete `FileAsset` + `PendingDeletion` records once unlinked, and sweep orphans on schedule (`2h` tmp, `24h` pending, `1h` disk orphans).
*   **Course-Scoped Media Auth, Direct DB Lookup & Public Published Thumbnails (PR #2b):** Issue one shared `HttpOnly` `Path=/api/files` cookie (max `8` `courseId` grants, 5-min TTL, expired-grant pruning + earliest-expiry eviction, `purpose: "media"` isolation, account-switch grant reset) via `POST /api/files/session`. On `GET /api/files/:id`, query MongoDB directly via indexed `.findById(id).populate("course", "status instructor").lean()` for immediate consistency across `Course.status` edits, deletions, and transfers. Enforce strict `pending` isolation, public unauthenticated access **only** for `attached` `public` thumbnails on `published` courses, complete `Course.thumbnail` attach/replace/remove/`PendingDeletion` lifecycle, `draft`/`archived` enforcement across course/module/lesson/progress routes, populated mutation responses, and lightweight Range pre-validation (~30 lines ahead of callback-wrapped Express 5 `res.sendFile()`).
*   **Focused Frontend Player, 2-Step Course Covers, Markdown & EN/AR i18n (PR #2c):** Proxy `/api` in Vite, add `authAPI.logout(tokenOverride)` + `window` `storage` cross-tab logout in `AuthProvider.jsx` and `skipApi: true` in `ProfilePasswordSection.jsx`, implement `useMediaSession(courseId)` (`sessionReady` mount gate, in-tab deduplication, `expiresAt - 60s` timer, `visibilitychange` refresh, single `<video>` `videoEl.load()` + `loadedmetadata` recovery on the same DOM node), update catalog/syllabus/course modals (`courseId` prop forwarding + `SyllabusLessonList.jsx` video badge + draft cover fallback), build `CreateCourse.jsx` 2-step thumbnail creation + partial-failure navigation + viewers (`PdfViewerCard`, `ImageLightboxGallery`, `FileUploader`), render XSS-safe `MarkdownRenderer` (`react-markdown` without `rehype-raw`), and maintain full EN/AR i18n parity.

## Non-Goals

*   Implementing cloud object storage backends (S3, R2, Cloudinary) beyond keeping disk I/O behind `storageService`.
*   Deep PDF content parsing, `/ObjStm` decompression, custom PDF lexers/worker pools, full MP4 atom parsers, or malware/antivirus scanning (Phase 2 validates offset-0 `%PDF-` / major MP4 brands + file size and relies on browser isolation headers: `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`, and restrictive same-origin `Content-Security-Policy`).
*   In-memory or Redis `FileAsset` metadata caching (Phase 2 queries MongoDB directly for immediate consistency; caching may be added later only if measured load justifies it).
*   Custom `304 Not Modified` conditional evaluators, exhaustive `If-Range` validator matrices, custom Multer `StorageEngine`s, `k6` load testing, or TUS resumable chunked uploads.
*   Cross-tab `navigator.locks`/`BroadcastChannel` session orchestration or per-embed `HEAD` probing (`useMediaSession` uses simple per-tab deduplication, `sessionReady` mount gating, and `expiresAt` timers).
*   DRM, video watermarking, or preventing authenticated users from sharing streams within the accepted 5-minute media cookie TTL.
*   Immediate cross-device revocation of already-minted media cookies upon global logout, suspension, unenrollment, or password reset (the 5-minute residual window is accepted).
*   Per-device session tables (`tokenVersion` provides user-global Bearer token invalidation only).
*   Enabling raw HTML tags or `data:` URIs inside Markdown lesson notes, or adding Vitest to the frontend package solely for this phase.
*   Quizzes, Assignments, and Course Gradebooks (deferred to Phases 3 and 4).

## Open Questions

All architectural and delivery decisions for the 3-PR plan are settled. Only one empirical browser verification remains open for PR #2c testing:

*   **Provisional PDF `Content-Security-Policy` Directives:** Inline PDF responses use the provisional header `Content-Security-Policy: default-src 'none'; frame-ancestors 'self'; object-src 'self'` (omitting `sandbox` initially so Chromium PDFium plugin execution is not disabled). Exact rendering and toolbar behavior must be verified empirically in both **Chromium (PDFium)** and **Firefox (PDF.js)** on same-origin `/api/files/:id` before finalizing the header string.

## Critical User Journeys (CUJs)

### CUJ 1: Instructor Course Cover Upload (2-Step Flow), Lesson Media Upload & Attachment

*   **Given:** An authenticated `instructor` (or `admin`/`super_admin`), with `media_data` mounted at `UPLOAD_ROOT` (`/usr/src/app/uploads`) and `PlatformSettings` limits configured.
*   **When:** In `CreateCourse.jsx`, the instructor fills in course details, chooses `status` (`draft`/`published`), and selects a cover image (`PNG`/`JPEG`/`WebP`), submits (`POST /api/courses` -> creates Course C, then uploads thumbnail `POST /api/files/upload?courseId=C` and attaches it via `PUT /api/courses/C`; or sees a non-blocking warning and navigates to Course C if upload fails); later, the instructor uploads an `MP4` video, a `PDF` slide deck, and gallery images inside `CreateLessonModal`/`EditLessonModal` (`POST /api/files/upload?courseId=C`), previews `pending` files (`POST /api/files/session`), and saves Lesson L (`POST /api/lessons` or `PUT /api/lessons/:id`) with Markdown notes and external links.
*   **Then:** `uploadPrecheckMiddleware` ensures upload dirs exist and validates `courseId` ownership + `>= 256 MB` free disk before `multer.diskStorage` writes `tmp/<uuid>.tmp`; `fileValidationService` validates magic bytes and per-kind `PlatformSettings` size limits; valid files promote atomically to `files/<uuid>.<ext>` (`status: "pending"`); only the uploader/admins can preview `pending` files; attaching `Course.thumbnail` transitions that image to `status: "attached", visibility: "public"` (sparing it from the `24h` reaper) and returns populated `thumbnail` metadata; and attaching lesson media transitions those assets to `status: "attached", visibility: "enrolled", lesson: L` inside `withSuperAdminLock`, returning populated `videoFile` and `attachments` while rejecting duplicate/cross-instructor attachment (`403`/`409`).

### CUJ 2: Public Catalog Covers & Enrolled Student Video Seeking, PDF/Images & Markdown

*   **Given:** A guest or non-enrolled student browsing `/courses` containing published Course C with an attached public cover thumbnail, and an enrolled student viewing Lesson L inside published Course C (with an `MP4` video, inline `PDF`, gallery images, `?download=1` attachment with English or Arabic filename, and bilingual EN/AR Markdown notes).
*   **When:** The guest loads `/courses` (`GET /api/files/:thumbId`), and the enrolled student opens Course C (`CourseDetails.jsx` waits for `useMediaSession(course._id)` `sessionReady === true` before mounting `<video>`/`<iframe>`/`<img>`), seeks through the video past 5 minutes (including switching browser tabs and returning), opens the PDF viewer and image lightbox, downloads the Arabic-named attachment (`?download=1`), and clicks an external link.
*   **Then:** `GET /api/files/:thumbId` serves the published course cover (`200`) with zero authentication because `status === "attached" && visibility === "public"` and the course is `published`; for Lesson L, the shared `Path=/api/files` `HttpOnly` cookie stores up to 8 `courseId` grants (~825 B), `GET /api/files/:id` streams `HTTP 206` ranges via `res.sendFile()`, `useMediaSession` silently refreshes the cookie before expiry (`expiresAt - 60s` and `visibilitychange`) without swapping `<video>.src`, PDFs render inline with `nosniff` + `private, no-store` + same-origin CSP, `?download=1` emits RFC 5987 `filename*=UTF-8''...` with an ASCII fallback (avoiding `ERR_INVALID_CHAR`), and `react-markdown` (without `rehype-raw`) escapes raw HTML, enforces `http:`/`https:`/`mailto:`/`/api/files/<24hex>(?download=1)`, sets `rel="noopener noreferrer"`, and preserves `dir="auto"`.

### CUJ 3: Authorization Boundaries, Pending Isolation & Immediate Course Status Blocking

*   **Given:** Student S1 enrolled in Course A (`published`), Student S2 not enrolled in Course A, Instructor I2 owning Course B (not A), and pending `FileAsset` P1 uploaded by I1 to Course A.
*   **When:** S1 requests `GET /api/files/:fileB` using their Course A cookie, S2 calls `POST /api/files/session` `{ courseId: A }`, S1/I2 requests `GET /api/files/:P1`, or I1 switches Course A `status` to `"draft"` (immediately followed by S1 requesting a video Range chunk, progress endpoints, `GET /api/courses/:A`, or an unauthenticated guest requesting Course A's thumbnail — or admin transferring Course A from I1 to I2 while I1 holds an old cookie).
*   **Then:** `POST /api/files/session` rejects S2 (`403`); `GET /api/files/:fileB` rejects S1 (`403`) because `asset.course` is not in cookie grants; `GET /api/files/:P1` rejects S1 and I2 (`403`) because `pending` assets are restricted to `uploadedBy` and admins; switching Course A to `"draft"` immediately blocks (`403`) S1's next `Range` request, `GET /api/courses/:A`, `progressController` routes, I2's non-owner access, and unauthenticated thumbnail requests because queries read MongoDB directly; and transferring Course A to I2 immediately rejects former owner I1 on `GET /api/files/:id` (`403`).

### CUJ 4: Upload Validation, Practical Range Edge Cases & Single-Retry Video Recovery

*   **Given:** Authenticated uploaders/viewers hitting file-validation, disk-error, Range, or session-expiry boundaries.
*   **When:** An uploader sends a file exceeding its kind's `PlatformSettings` cap (`maxVideoSizeMB` / `maxDocumentSizeMB` / `maxImageSizeMB`), a spoofed `.mp4` containing `SVG`/`DOCM`/`XLSM` bytes or `heic`/`m4a`, or disconnects mid-upload (`res` `"close"`, or triggers `ENOSPC`); or a player sends `bytes=-500` on a `100`-byte file, `Range: BYTES=0-10`, `bytes=0-1, 20-30`, `bytes=abc`, `Range: `, `Range: items=0-5`, `Range` on a `0`-byte file, or closes a TCP socket mid-stream; or a student resumes `<video>` after a >5-minute sleep causes `onError`.
*   **Then:** Oversized uploads fail `413` and unlink `req.uploadTmpPath`; spoofed/disallowed magic bytes fail `415` and unlink `req.uploadTmpPath`; aborts and `ENOSPC` unlink `req.uploadTmpPath` (`503` on disk shortage); Range pre-validation returns `206` for `Range: BYTES=0-10` and clamped `0-99/100` for `bytes=-500` on `100` B, `200 OK` for unknown range units, and `416` (`Content-Range: bytes */<size>`) for empty/multi-range/malformed/`bytes=-0`/unsatisfiable/`0`-byte requests while ignoring `ECONNABORTED`/`EPIPE`/`ECONNRESET`; and `VideoPlayer` retries once (`await refreshNow()`, `videoEl.load()`, restoring `{ currentTime, playbackRate, wasPaused }` on `loadedmetadata`) on the same `<video>` DOM node.

### CUJ 5: Soft Global Logout, Password Rotation & Multi-Tab Sync

*   **Given:** A user signed in across Tab 1 and Tab 2 (`localStorage` `'token'`) with a 24h Bearer JWT and an active `Path=/api/files` `lms_media` cookie.
*   **When:** The user clicks Logout in Tab 1 (with a valid, expired, stale, or suspended Bearer token), rotates/resets their password in `ProfilePasswordSection.jsx`, or logs into Account B in the same browser.
*   **Then:** `AuthProvider.jsx` snapshots the Bearer token and passes it to `authAPI.logout(tokenOverride)` while clearing `'token'` and React state inside `try/finally`; `POST /api/auth/logout` clears `lms_media` unconditionally (`Path=/api/files`), increments `user.tokenVersion` globally ONLY when a valid non-expired/non-stale active Bearer token (not `purpose: "media"`) is supplied (handling unset legacy `tokenVersion`); `changePassword`/`resetPassword` clear `lms_media` directly while `ProfilePasswordSection.jsx` uses `logoutUser({ skipApi: true })`; Tab 2's `window` `"storage"` listener (`e.key === 'token' || e.key === null`) logs Tab 2 out and stops active media/timers; and `POST /api/files/session` resets prior grants on account switch (`incoming.userId !== req.user._id`).

### CUJ 6: Post-Commit File Deletion, Thumbnail Replacement & Orphan Reconciliation

*   **Given:** Curriculum deletions or replacements (`Lesson`, `Module`, `Course`, or `Course.thumbnail` replacement/removal), cross-course module/lesson moves, and `"media_reaper"` scheduled sweeps.
*   **When:** An instructor deletes or replaces a lesson video/attachment, replaces or clears (`thumbnail: null`) a course's `thumbnail`, deletes a module/course, calls `DELETE /api/files/:id` on a `pending` file, or `"media_reaper"` runs under `require.main === module`.
*   **Then:** Deleted/replaced `FileAsset`s transition to `status: "deleting"` and insert `PendingDeletion` records (`nextRetryAt: Date.now() + 60_000`) inside `withSuperAdminLock` DB transactions, unlinking on disk only after commit via fixed `afterTransactionCommit` and then deleting both `PendingDeletion` and `FileAsset` from MongoDB; failed unlinks retry outside transactions with exponential backoff (`attempts >= 10` -> `"failed"`); `"media_reaper"` (every `15m`, batch max `100`, non-transactional lock) sweeps `tmp/` (`> 2h`), atomically claims unattached `pending` `FileAsset`s (`> 24h`, sparing `attached` covers), and unlinks `files/` orphans (`> 1h` not in `FileAsset`/`PendingDeletion`); admin cross-course moves update `FileAsset.course` atomically; and existing `main` course listing, YouTube `videoUrl` lessons, and raw `Lesson.content` remain 100% compatible across PR #2a and PR #2b.

## Technical Plan (Architecture)

### 1. System Topology & Component Responsibilities

Phase 2 recommends **same-origin `/api` proxying** in local Vite dev (`frontend/vite.config.js`) and Docker/Nginx (`frontend/nginx.conf` + `ARG VITE_API_URL=/api` in `frontend/Dockerfile`) so `SameSite=Lax` cookies and inline same-origin PDF `<iframe>` embeds work without cross-origin framing blocks.

*Existing Baseline Symbols Used Across PRs:* `PlatformSettings.getSingleton()` already provides configurable caps (`maxVideoSizeMB` 10..2048 default `250`, `maxDocumentSizeMB` 1..250 default `25`, `maxImageSizeMB` 1..50 default `10`); `AppError(message, statusCode)` sets `isOperational = true`; `isAdminRole(role)` returns `true` for `"admin"` / `"super_admin"`; `governanceLockService.js` exports `afterTransactionCommit`, `runOptionalTransaction`, `withGovernanceLock`, and `withSuperAdminLock`. Zero-drift directory `README.md` registration follows the repository's Engineering Governance Methodology (`EGM`), and new functions follow CodeScene quality caps (`<= 4` params, cyclomatic complexity `<= 6`).

```mermaid
flowchart LR
    B["Browser SPA + Media Elements"] --> P["Vite /api Proxy (Dev) or Nginx /api/ Proxy (Prod)"]
    P -->|Bearer Auth| UC["POST /api/files/upload?courseId=... (uploadPrecheck -> multer.diskStorage tmp)"]
    P -->|Bearer Auth| SC["POST /api/files/session (Course/Enrollment Auth -> Set-Cookie)"]
    P -->|Public Thumbnail or HttpOnly Cookie| DC["GET /api/files/:id (MongoDB Lookup -> Range Pre-Check -> res.sendFile)"]
    UC --> VS["fileValidationService (Magic Bytes + Kind Size Cap)"]
    VS --> SS["storageService (UPLOAD_ROOT/tmp -> files on media_data volume)"]
    DC --> DB[("MongoDB: FileAsset / Course / Lesson / PendingDeletion")]
    DC --> SS
    CR["mediaReaperService (require.main === module, non-tx lock: media_reaper)"] --> DB
    CR --> SS
```

#### PR #2a: Foundation, Soft Logout & Infrastructure
*   **`governanceLockService.js`:** Initialize `postCommitStorage.run([], ...)` inside `runOptionalTransaction` and `await` each callback inside `try/catch` in `runPostCommitCallbacks`. Export `acquireLeaseLock` / `releaseLeaseLock` (non-transactional lock helpers) for PR #2b's reaper.
*   **`authController.js` / `authService.js`:** Update `logout` (`authRouters.js` already mounts `POST /logout` without `protect`) to unconditionally clear `lms_media` (`Path=/api/files`, exact attributes) and increment `tokenVersion` only on valid non-`"media"` current Bearer tokens (`decoded.id`, supporting `(decoded.tokenVersion ?? 0) === 0` on active users); clear `lms_media` inside `changePassword` and `resetPassword`.
*   **`app.js` / `logger.js` / `requestLogger.js` / `errorMiddleware.js` / Docker / Nginx:** Add `cookie-parser`, parse `TRUST_PROXY` explicitly (avoiding `NaN` when `"false"`), preserve `cors` `origin` array (`CLIENT_URL`, `http://localhost`, `http://localhost:5173`), add `maxsize`/`maxFiles` Winston rotation, strip query strings (`req.originalUrl.split("?")[0]`) and redact `Cookie`/`Authorization` headers, add `res.headersSent` + duck-typed `err?.name === "MulterError"` handling (`413`/`400`, zero `multer` import in PR #2a), create non-root `/usr/src/app/logs` + `/usr/src/app/uploads` dirs in `backend/Dockerfile`, mount `media_data:/usr/src/app/uploads` in `docker-compose.yml`, configure `/api/` proxy in `frontend/nginx.conf` (`proxy_pass http://backend:8000;`, `client_max_body_size 2055m;`, `proxy_request_buffering off;`, `proxy_buffering off;`, `300s` timeouts), and set `ARG VITE_API_URL=/api` in `frontend/Dockerfile`.

#### PR #2b: Backend Media Engine, Course/Lesson Extensions & Security Tests
*   **`storageService`:** Pure disk adapter reading `UPLOAD_ROOT` (default `/usr/src/app/uploads`), managing `tmp/` and `files/` on `media_data`, `ensureUploadDirs()`, atomic `fs.rename`, `fs.statfs` headroom check (`>= 256 MB`), path-containment validation, and `ENOENT`-tolerant `fs.unlink`. Imports no Mongoose models or Express objects.
*   **`fileValidationService`:** Validates non-empty uploads, BOM/whitespace-trimmed SVG/XML/OOXML rejection (`415`), magic bytes (`MP4` `>= 12` bytes `ftyp` + video major brands `isom`/`iso2`/`mp41`/`mp42`/`avc1`/`M4V `, offset-0 `PDF` `%PDF-`, `JPEG`, `PNG`, `WebP`), extension matching, `originalName` sanitization, and per-kind `PlatformSettings` size caps (`maxVideoSizeMB`, `maxDocumentSizeMB`, `maxImageSizeMB` -> `413`).
*   **`mediaTokenService`:** Signs and verifies HS256 JWTs (`{ userId, role, purpose: "media", grants: [{ courseId, exp }] }`, max `8` unexpired grants with earliest-expiry eviction, ~825 B, 5-min TTL, account-switch grant reset) in one `HttpOnly` `Path=/api/files` cookie (`SameSite=Lax`, `Secure` gated on HTTPS/env).
*   **`fileController` & `rangePrevalidation`:** Exposes `POST /api/files/upload`, `POST /api/files/session`, `GET /api/files/:id`, and `DELETE /api/files/:id`; validates ObjectId params (`400`), performs direct indexed MongoDB lookup (`FileAsset.findById(id).populate("course", "status instructor").lean()`), handles public published thumbnails + strict role-branched protected media auth, and runs ~30-line Range pre-validation ahead of callback-wrapped Express 5 `res.sendFile()`.
*   **`mediaCleanupService`, `mediaReaperService`, `Course`, `Lesson` & `Progress` Extensions:** Wires `PendingDeletion` (`FileAsset.deleteOne` after unlink, backoff + max attempts) and post-commit unlink hooks across `lessonController.js`, `courseController.js`, and `curriculumService.js`; enforces `draft`/`archived` blocking across `courseController`, `enrollmentGuard`, `enrollmentController`, `courseOwnershipGuard`, and `progressController`; updates `FileAsset.course` on admin cross-course moves; runs non-transactional `"media_reaper"` scheduled cleanup (`require.main === module`).

#### PR #2c: Frontend Media Player, Viewers, Markdown & EN/AR i18n
*   **`vite.config.js`, `api.js`, `AuthProvider.jsx` & `ProfilePasswordSection.jsx`:** Proxies `/api` -> `http://localhost:8000`, sets `credentials: "include"` across auth/session fetches, updates `authAPI.logout(tokenOverride)` + adds `filesAPI` (`XMLHttpRequest` progress + `?courseId=`), snapshots Bearer token in `try/finally` logout, adds `window` `"storage"` cross-tab logout listener (`e.key === 'token' || e.key === null`), and uses `logoutUser({ skipApi: true })` after password change.
*   **`useMediaSession(courseId)` & UI Components:** Exports `{ sessionReady, mediaError, refreshNow }` (in-tab promise deduplication, `expiresAt - 60s` timer, `visibilitychange` refresh), gates `<video>`/`<iframe>`/`<img>` `src` on `sessionReady`, implements single-retry `<video>` recovery via `videoEl.load()` + `loadedmetadata` state restoration on the same DOM node, `PdfViewerCard`, `ImageLightboxGallery`, `FileUploader` (with `useMediaSession` pending preview support), `MarkdownRenderer` (`react-markdown` without `rehype-raw`), 2-step `CreateCourse.jsx` thumbnail upload + partial-failure navigation, `Courses.jsx` / `useCoursesCatalog.js` / `CoursesCatalogGrid.jsx` / `EditCourseModal.jsx` / `SyllabusLessonList.jsx` / `CreateLessonModal.jsx` / `EditLessonModal.jsx` / `CourseDetails.jsx` (`courseId` prop forwarding), and EN/AR `translations.js` parity.

---

### 2. Authorization & Upload Flow

| Plane / Flow | Endpoint | Credential | Pre-Condition & Authorization Rule |
| --- | --- | --- | --- |
| **Upload Authorization (Pre-Stream)** | `POST /api/files/upload?courseId=<id>` | `Authorization: Bearer <token>` only | `protect` -> `authorize("super_admin", "admin", "instructor")` -> `uploadLimiter` (`429`) -> `uploadPrecheckMiddleware` validates `req.query.courseId` (`400`), loads `Course` (`404`), verifies `isAdminRole \|\| course.instructor.equals(req.user._id)` (`403`), calls `ensureUploadDirs()`, checks `PlatformSettings` ceiling (`globalCeilingBytes + MULTIPART_OVERHEAD_BYTES`, `1 MB`) and `fs.statfs` (`freeBytes >= 256 MB`, `503`) **before** `multer` writes to `tmp/`. |
| **Media Session / Grant Issuance** | `POST /api/files/session` (`{ courseId }`) | `Authorization: Bearer <token>` + incoming `/api/files` cookie | `protect` -> `mediaSessionLimiter` (`429`) -> validates `courseId` (`400`), loads `Course` (`404`). Authorizes `super_admin`/`admin` (any status), `instructor` (owner only), or `student` (`course.status === "published"` or legacy unset AND `Enrollment` exists; `403` otherwise). Prunes expired grants, merges up to 8 `courseId` grants (evicting earliest-expiring grant on 9th) if incoming cookie `userId === req.user._id`; resets grants on account switch. |
| **Public Published Course Thumbnail** | `GET /api/files/:id` | None required when public & published | Validates ObjectId (`400`). Looks up `FileAsset` + `course` (`status`, `instructor`) in MongoDB (`404` if `!asset \|\| asset.status === "deleting" \|\| !asset.course`). If `asset.status === "attached" && asset.visibility === "public" && (!asset.course.status \|\| asset.course.status === "published")`, serve `200` immediately with `Cache-Control: public, max-age=300` so `/courses` renders covers for guests and students. (If `pending` or course is `draft`/`archived`, fall through to cookie auth -> `401`/`403`.) |
| **Protected Delivery & Pending Preview** | `GET /api/files/:id` | `HttpOnly` cookie (`purpose: "media"`) on `Path=/api/files` | Verifies cookie JWT and `decoded.purpose === "media"` (`401`), sets `req.user = { id: decoded.userId }`. Verifies `asset.course._id` is unexpired in `grants` (`403`). If `asset.status === "pending"`, allow ONLY `decoded.userId === asset.uploadedBy \|\| isAdminRole(decoded.role)` (`403` otherwise). If `asset.status === "attached"`, branch strictly by `decoded.role`: allow `admin`/`super_admin` (any `course.status`), allow `instructor` ONLY if `asset.course.instructor?.toString() === decoded.userId` (`403` after course transfer or for non-owners), and allow `student` ONLY when `!asset.course.status \|\| asset.course.status === "published"` (`403` otherwise). |

#### Simple Upload Pipeline (`multer.diskStorage` + Post-Upload Validation)
1. **`uploadPrecheckMiddleware`:** Runs strictly before `multer` (since `courseId` arrives in `?courseId=<24hex>` ahead of form fields): verifies `courseId` ownership, loads `PlatformSettings`, computes `globalCeilingBytes = Math.max(maxVideoSizeMB, maxDocumentSizeMB, maxImageSizeMB) * 1024 * 1024`, rejects `Content-Length > globalCeilingBytes + MULTIPART_OVERHEAD_BYTES` (`1 MB`, `413`), ensures upload directories exist (`await storageService.ensureUploadDirs()`), and checks `fs.statfs(UPLOAD_ROOT)` has `>= 256 MB` free disk space (`503`).
2. **`multer.diskStorage` (`limits: { fileSize: globalCeilingBytes, files: 1 }`):** Streams the uploaded `file` field to `UPLOAD_ROOT/tmp/<uuid>.tmp`, immediately recording `req.uploadTmpPath = tmpPath` inside `diskStorage`'s `filename` callback. Attach `res.on("close", ...)` (checking `!promoted && !res.writableFinished`) so Node 22 client disconnects always unlink `req.uploadTmpPath` even when `req.file` is `undefined`, and map `MulterError` `LIMIT_FILE_SIZE` (`413`) and `ENOSPC` (`503`) with `.tmp` cleanup.
3. **Post-Upload `fileValidationService`:** Validates `size > 0`, scans the first `512` bytes (rejecting BOM/whitespace-trimmed `<svg`, `<?xml`, `<!doctype`, `<html`, and `PK` ZIPs with `415`), verifies magic bytes (`MP4` `>= 12` bytes + `ftyp` at offset 4 + major brand in `{"isom", "iso2", "mp41", "mp42", "avc1", "M4V "}`, `PDF` `%PDF-` at offset 0, `JPEG`, `PNG`, `WebP` `RIFF....WEBP`) plus matching extension and sanitized `originalName`, checks `file.size` against the detected kind's `PlatformSettings` limit (`maxVideoSizeMB` / `maxDocumentSizeMB` / `maxImageSizeMB` -> `413`), unlinks `req.uploadTmpPath` immediately on any validation failure, promotes valid files via atomic `fs.rename` to `files/<uuid>.<ext>` (tracking `promotedPath` so a `FileAsset.create` error also unlinks the promoted file), and leaves `mediaReaperService`'s `2h` `tmp/` sweep as the safety net.

---

### 3. API Request / Response Contracts & Backward Compatibility

#### New Media Endpoints (`POST/GET/DELETE /api/files/*`)
*   **`POST /api/files/upload?courseId=<24hex>`**
    *   Request: `multipart/form-data` (`file`: binary, `maxCount: 1`).
    *   Success: `201 Created` `{ status: "success", data: { _id, course, kind, visibility, originalName, mimeType, size, status: "pending" } }`.
    *   Errors: `400` (invalid `courseId` / missing file / unexpected field), `401`, `403` (role/non-owner), `404` (course missing), `413` (`PlatformSettings` per-kind limit / `MulterError`), `415` (0-byte/disallowed extension/MIME/magic bytes), `429` (`keyGenerator: req.user._id`, JSON `{ status: "fail", message }`), `503` (free disk `< 256 MB` or `ENOSPC`).
*   **`POST /api/files/session`**
    *   Request: `{ courseId: "<24hex>" }`.
    *   Success: `200 OK` `{ status: "success", data: { courseId, expiresAt } }` + `Set-Cookie: lms_media=<jwt>; Path=/api/files; HttpOnly; SameSite=Lax; Max-Age=300` (plus `Secure` when HTTPS).
    *   Errors: `400`, `401`, `403` (not enrolled / draft course for student / non-owner), `404`, `429`.
*   **`GET /api/files/:id` (optional `?download=1`)**
    *   Lookup: Validate `isValidObjectId(id)` (`400`), then direct indexed `FileAsset.findById(id).populate("course", "status instructor").lean()` (`404` if `!asset || asset.status === "deleting" || !asset.course`).
    *   Success: `200 OK` or `206 Partial Content` with `Content-Type`, `Content-Disposition` (`inline`, or for `?download=1`: `attachment; filename="<asciiFallback>"; filename*=UTF-8''<rfc5987Encoded>` with non-empty ASCII fallback `download.<ext>` and full RFC 5987 encoding of `'`, `(`, `)`, `*`, `!` so Arabic/Unicode filenames never throw `ERR_INVALID_CHAR`), `Cache-Control: public, max-age=300` (only when `status === "attached" && visibility === "public"` on a `published`/unset course) or `Cache-Control: private, no-store` (all protected/pending assets), `Accept-Ranges: bytes`, `X-Content-Type-Options: nosniff`, and provisional PDF CSP (`Content-Security-Policy: default-src 'none'; frame-ancestors 'self'; object-src 'self'` on `application/pdf`). *(No custom `304` conditional evaluation.)*
    *   Errors: `400`, `401` (missing/expired/invalid/wrong-purpose media cookie on non-public asset), `403` (missing grant, `pending` viewed by non-uploader/student, transferred/non-owner instructor, or `draft`/`archived` course viewed by student), `404`, `416` (`Content-Range: bytes */<size>`, preserving `Cache-Control`), `500` (unexpected FS failure without leaking path).
*   **`DELETE /api/files/:id`**
    *   Auth: `protect`, `authorize("super_admin", "admin", "instructor")`.
    *   Behavior: Validate ObjectId (`400`). Inside `withSuperAdminLock`, verifies asset exists (`404` if missing or `deleting`), checks ownership (`403`), rejects `409` if `asset.status === "attached"`, transitions `status: "pending" -> "deleting"`, inserts `PendingDeletion`, and unlinks post-commit via `afterTransactionCommit` (deleting both `PendingDeletion` and `FileAsset`).
    *   Success: `200 OK { status: "success", message: "File deleted successfully" }`.

#### Soft Logout & Password Rotation Contracts (PR #2a)
*   **`POST /api/auth/logout` (Already unguarded in `authRouters.js`, no `protect`):**
    *   Unconditionally clears the `lms_media` cookie (`res.clearCookie("lms_media", { path: "/api/files", httpOnly: true, sameSite: "lax", secure })`).
    *   If `Authorization: Bearer <token>` is valid, unexpired, and `decoded.purpose !== "media"`, reads `decoded.id` and executes atomic `User.findOneAndUpdate({ ...buildTokenVersionFilter(decoded.id, decoded.tokenVersion ?? 0), isActive: { $ne: false } }, { $inc: { tokenVersion: 1 } })` (handling legacy `User` docs with unset `tokenVersion`) and sets `req.user = { id: decoded.id }`. Otherwise leaves DB untouched and still returns `200 OK { msg: "Success Logout" }` with cleared `lms_media` cookie.
*   **`PUT /api/auth/change-password` & `PUT /api/auth/reset-password/:token`:** Continue incrementing `tokenVersion` and also call `clearMediaCookie(res, req)`. (Note: `protect` also rejects tokens where `decoded.purpose === "media"`.)

#### Additive Backward-Compatible Extensions to Existing Endpoints (PR #2b)
*   **`Course`, `GET /api/courses`, `GET /api/courses/:id`, `GET /api/courses/:id/full`, `GET /api/my-courses` & `Course.thumbnail` Lifecycle:**
    *   `Course.status` defaults to `"published"`; `courseSeeder.js` inserts/backfills `"published"`.
    *   `GET /api/courses` filters public/student/non-owner results to `{ $or: [{ status: "published" }, { status: { $exists: false } }] }`. Only when `?includeManageable=true` and `req.user` is `admin`/`super_admin` (all statuses) or `instructor` (`{ $or: [{ status: "published" }, { status: { $exists: false } }, { instructor: req.user._id }] }`) are `draft`/`archived` courses returned.
    *   `GET /api/courses/:id` (`protect`) and `GET /api/courses/:id/full` (`enrollmentGuard`), plus `progressController` (`getCourseProgress`, `completeLesson`), `enrollmentController` (`enrollCourse`, `getMyCourses`), and `courseOwnershipGuard` (`checkStudentReadAccess`), restrict `draft`/`archived` courses to admins and the owning instructor (`403` for students and non-owning instructors on `:id`, and filtering `draft`/`archived` courses out of student `getMyCourses`).
    *   `createCourse` accepts optional validated `status` (`["draft", "published", "archived"]`) and ignores/rejects `thumbnail` on `POST` (using the 2-step `PUT /api/courses/:id` attach flow). `executeCourseUpdate` (`runValidators: true`, `ValidationError -> 400` in `handleCourseMutationError`) validates target `FileAsset`s *before* writing `Course`, transitions attached covers to `status: "attached", visibility: "public"`, supports `thumbnail: null` removal (`stageAssetsForDeletion`), and populates `thumbnail` safely (`_id, kind, visibility, originalName, mimeType, size`) on responses (`executeCourseUpdate`, `GET /api/courses`, `GET /api/courses/:id`, `GET /api/courses/:id/full`, `getMyCourses`).
    *   `executeCourseDelete` stages `course.thumbnail`, all lesson media, and any remaining `{ course: course._id, status: { $ne: "deleting" } }` `pending` assets via `stageAssetsForDeletion`. Admin cross-course module/lesson moves (`syncCourseModules` / `syncModuleLessons`) update `FileAsset.course` atomically for moved lessons (rejecting `409` if moving attached lessons into a course-less module).
*   **`Lesson` Endpoints:** Keep `videoUrl` optional and `content` raw/unescaped; use `{ returnDocument: "after", runValidators: true }`; infer `videoSourceType` (`videoFile` -> `"uploaded_video"`, non-empty `videoUrl` -> `"external_url"`, else `"none"`) when omitted by legacy clients; require valid `videoFile` (`kind === "video"`, `400` if absent) when `videoSourceType === "uploaded_video"`; auto-clear/stage `videoFile` when switching to `"external_url"`/`"none"`; reject media on detached lessons (`module: null`, `400`); validate all target assets *before* mutating `Lesson` (`status === "pending"` or already owned by this lesson, disjoint `videoFile`/`attachments`); and populate `videoFile` + `attachments` safely on `createLesson`, `updateLesson`, `getLessonById`, and `getLessons`.

---

### 4. Data Models, Indexes & Lifecycle State Transitions

*   **`FileAsset` (`backend/src/models/FileAsset.js`, `timestamps: true`):**
    *   `course`: `{ type: ObjectId, ref: "Course", required: true, index: true }`
    *   `lesson`: `{ type: ObjectId, ref: "Lesson", default: null, index: true }`
    *   `uploadedBy`: `{ type: ObjectId, ref: "User", required: true }`
    *   `status`: `{ type: String, enum: ["pending", "attached", "deleting"], default: "pending" }`
    *   `visibility`: `{ type: String, enum: ["public", "enrolled"], default: "enrolled" }`
    *   `kind`: `{ type: String, enum: ["video", "document", "image"], required: true }`
    *   `originalName`: `{ type: String, required: true, trim: true }`
    *   `storageKey`: `{ type: String, required: true, unique: true }` (e.g., `<uuid>.mp4`)
    *   `mimeType`: `{ type: String, required: true }`
    *   `size`: `{ type: Number, required: true, min: 0 }`
    *   Indexes: `{ storageKey: 1 }` (unique), `{ course: 1, status: 1 }`, `{ lesson: 1 }`, `{ status: 1, createdAt: 1 }`.
*   **`PendingDeletion` (`backend/src/models/PendingDeletion.js`, `timestamps: true`):**
    *   `fileAssetId` (`ObjectId`, indexed), `storageKey` (`String`, required), `status` (`["pending", "failed"]`), `attempts`, `nextRetryAt` (staged with `Date.now() + 60_000` so reaper never races commit), `lastError`. Index: `{ status: 1, nextRetryAt: 1 }`.
*   **`Course` & `Lesson` Additions:**
    *   `Course.js`: `status` (`["draft", "published", "archived"]`, default `"published"`, indexed), `thumbnail` (`ObjectId`, ref `"FileAsset"`, default `null`).
    *   `Lesson.js`: `videoSourceType` (`["none", "external_url", "uploaded_video"]`, default `"external_url"`), `videoFile` (`ObjectId`, ref `"FileAsset"`, default `null`), `attachments` (`[{ type: ObjectId, ref: "FileAsset" }]`), `externalLinks` (`[{ title, url }]`, validated `http:`/`https:`).

```mermaid
stateDiagram-v2
    [*] --> TmpFile: "multer.diskStorage writes tmp/uuid.tmp"
    TmpFile --> PendingAsset: "Magic bytes & kind size pass -> fs.rename + FileAsset(pending)"
    TmpFile --> Unlinked: "Validation fails / res close / ENOSPC (immediate unlink or 2h tmp reaper)"
    PendingAsset --> AttachedPublic: "Course thumbnail attach (visibility: public)"
    PendingAsset --> AttachedEnrolled: "Lesson create/update (visibility: enrolled, 1:1 lock)"
    PendingAsset --> DeletingState: "DELETE /api/files/:id or 24h pending reaper"
    AttachedPublic --> DeletingState: "Course thumbnail replace/null or Course delete"
    AttachedEnrolled --> DeletingState: "Lesson/Module/Course delete or asset replacement"
    DeletingState --> DeletedDoc: "DB commit -> afterTransactionCommit safeUnlink -> delete PendingDeletion & FileAsset"
```

---

### 5. Lightweight Range Pre-Validation & PDF Delivery Isolation

#### Lightweight Range Pre-Validation (~30 Lines Ahead of `res.sendFile()`)
For `GET /api/files/:id` against `asset.size`:
1.  **Absent `Range` header:** Serve full representation (`200 OK`) via `res.sendFile()`.
2.  **Empty or Malformed Header Start:** If `typeof req.headers.range === "string"` and `req.headers.range.trim() === ""`, respond `416` with `Content-Range: bytes */${asset.size}` (preserving `Cache-Control`).
3.  **Unit Check (Case-Insensitive) & Unknown Range Unit:** Match `/^\s*([a-zA-Z0-9_-]+)\s*=/`. If matched and `unit.toLowerCase() !== "bytes"`, strip `delete req.headers.range` and serve `200 OK`; if no `=` match (e.g., `Range: bytes` or invalid syntax), reject `416`.
4.  **Normalize Case:** Rewrite leading `/^\s*bytes=/i` -> `bytes=` so `send` matches cleanly.
5.  **Reject Multi-Range, Malformed & Unsatisfiable (`416`):** Reject if `Range` contains `,`, fails `bytes=<start>-<end>` / `bytes=<start>-` / `bytes=-<suffix>` (`suffix >= 1`, `start <= end`), `asset.size === 0`, or `start >= asset.size`, returning `416 Range Not Satisfiable` with `Content-Range: bytes */${asset.size}` (preserving `Cache-Control`).
6.  **Clamp Oversized Suffix (`206`):** If `bytes=-n` has `n > asset.size`, rewrite `req.headers.range = "bytes=0-" + (asset.size - 1)` before invoking `res.sendFile()` so `send` emits `206 Partial Content` (`Content-Range: bytes 0-${asset.size - 1}/${asset.size}`).
7.  **Callback-Wrapped `res.sendFile()`:** Call `res.sendFile(asset.storageKey, { root: FILES_ROOT, dotfiles: "deny", index: false, cacheControl: false, headers: safeHeaders }, cb)`:
    *   Inside `cb(err)`: if `!err` return; if `res.headersSent` or `err.code` in `{"ECONNABORTED", "EPIPE", "ECONNRESET"}`, return cleanly without logging an application error; otherwise strip `Content-Type`, `Content-Disposition`, `Accept-Ranges`, `ETag`, `Last-Modified`, `Content-Security-Policy` (and `Content-Range` unless `416`), map `416` (preserving `Content-Range: bytes */${asset.size}`), `404`/`ENOENT` -> `404`, `403` -> `403`, and unexpected FS errors -> `500` generic JSON, never leaking disk paths or `err.path`.

#### Provisional PDF Browser Isolation Policy
*   Inline PDF responses include `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`, and provisional `Content-Security-Policy: default-src 'none'; frame-ancestors 'self'; object-src 'self'` (omitting `sandbox` initially so Chromium PDFium works), to be verified empirically in **Chromium PDFium** and **Firefox PDF.js** during PR #2c.

---

### 6. Simple Frontend Media Session, 2-Step Course Thumbnail & Viewers (PR #2c)

*   **`useMediaSession(courseId)` Hook:**
    *   Maintains per-tab in-flight promise deduplication for `POST /api/files/session` and exposes `{ sessionReady, mediaError, refreshNow }` (`sessionReady` flips `true` after initial session establishment, resets only on `courseId` change, and never flips back to `false` during background refreshes).
    *   `CourseDetails.jsx` calls `useMediaSession(data.accessDenied ? null : (data.course?._id || data.course?.id))`, and protected embeds (`VideoPlayer`, `PdfViewerCard`, `ImageLightboxGallery`) wait for `sessionReady === true` before mounting their `/api/files/:id` `src` URLs. `FileUploader.jsx` also initializes `useMediaSession(courseId)` when rendering `pending` upload previews inside modals.
    *   Schedules proactive cookie refresh at `expiresAt - 60_000` via `setTimeout` and refreshes on `visibilitychange` when `document.visibilityState === "visible"` and the grant is expired or within 60s of expiry.
    *   On `<video>` `onError` in `VideoPlayer.jsx`, triggers at most one reactive session refresh per `{ file._id, courseId }` epoch (`const snap = { currentTime, playbackRate, wasPaused }; await refreshNow(); videoEl.load();` restoring state in a one-time `loadedmetadata` listener on the **same `<video>` DOM node**). `401` on `/api/files/session` triggers `AuthProvider` logout; `403`/`404` stops retries and shows an inline error.
*   **Cross-Tab Logout & Password Rotation:** `api.js` (`BASE_URL`) accepts `tokenOverride` in `authAPI.logout(tokenOverride)` (with `credentials: "include"` across auth/session fetches); `AuthProvider.jsx` snapshots the Bearer token from `localStorage.getItem('token')`, clears `'token'` and React state inside `try/finally`, and listens to `window` `"storage"` (`e.key === 'token' || e.key === null`) so logout/account-switch in Tab 1 clears Tab 2 immediately. `ProfilePasswordSection.jsx` calls `logoutUser({ skipApi: true })` after `changePassword`.
*   **2-Step `CreateCourse.jsx` Thumbnail Creation & Catalog Handling:**
    *   `CreateCourse.jsx` submits step 1 (`POST /api/courses` with `title`, `description`, `status` — never `thumbnail`), then if a cover file was selected, uploads it (`POST /api/files/upload?courseId=${newCourse._id}`) and attaches it (`PUT /api/courses/${newCourse._id}` with `{ thumbnail: uploadedAsset._id }`). **Partial-Failure UX:** If `POST /api/courses` succeeds (`201`) but the cover upload/attach step fails, show a non-blocking warning toast and navigate directly to the created course (or edit screen) so the instructor cannot resubmit and create duplicate courses.
    *   `Courses.jsx` passes `currentUser` role / `userLoading` to `useCoursesCatalog.js` so `?includeManageable=true` only fires once auth settles; `CoursesCatalogGrid.jsx` renders an `onError` placeholder fallback on cover thumbnails (e.g., instructor draft courses without a media cookie); `SyllabusLessonList.jsx` renders the video badge when `videoFile` or `videoUrl` is present; and `CourseDetails.jsx` passes `courseId={course._id || course.id}` to `CreateLessonModal` and `EditLessonModal`.
*   **XSS-Safe Markdown & Viewers:** `MarkdownRenderer` renders `react-markdown` with `remark-gfm` (without `rehype-raw`), trims control/whitespace characters before checking `urlTransform` against `http:`, `https:`, `mailto:`, and `^/api/files/[0-9a-fA-F]{24}(\?download=1)?$`, renders rejected URLs as plain text (never `<a href="">`), sets `target="_blank" rel="noopener noreferrer"` and `dir="auto"`; paired with `PdfViewerCard`, `ImageLightboxGallery`, and `FileUploader`.

---

### 7. Transaction Boundaries, Reaper, Logging & Docker Infrastructure

*   **`governanceLockService.js` (PR #2a):** Initialize `postCommitStorage.run([], ...)` inside `runOptionalTransaction` and `await` post-commit callbacks inside `try/catch` in `runPostCommitCallbacks`.
*   **Lock Separation & Transaction-Free Reaper (PR #2b):** Keep disk unlinks out of `withSuperAdminLock`'s 10s lease by writing `PendingDeletion` (`nextRetryAt: Date.now() + 60_000`) inside DB transactions and deleting both `PendingDeletion` and `FileAsset` post-commit after `safeUnlink` succeeds. `mediaReaperService` uses its own non-transactional lock (`_id: "media_reaper"`, `leaseMs: 60_000`, acquired via `GovernanceLock` without wrapping FS I/O inside a MongoDB transaction), runs every `15m` (`.unref()`, batch max `100`, only under `require.main === module`), atomically claims `24h` `pending` `FileAsset`s via `findOneAndUpdate({ _id, status: "pending" }, { $set: { status: "deleting" } })`, checks `!FileAsset.exists({ storageKey }) && !PendingDeletion.exists({ storageKey })` before unlinking `1h` `files/` orphans, unlinks `tmp/` (`> 2h`), and retries `PendingDeletion` outside transactions (`Math.min(60_000 * 2 ** attempts, 24h)` backoff; `attempts >= 10` -> `status: "failed"`).
*   **Logging & Docker (PR #2a):** Add `maxsize` (`10 MB`), `maxFiles` (`5`), and `tailable: true` to `logger.js`; strip query strings and redact `Cookie`/`Authorization` headers in `requestLogger.js`, `errorMiddleware.js` (plus `if (res.headersSent) return next(err);`), and `authmiddleware.js:115`; create non-root `/usr/src/app/logs`, `/usr/src/app/uploads/tmp`, `/usr/src/app/uploads/files` in `backend/Dockerfile` (`chown -R node:node` before `USER node`); mount `media_data:/usr/src/app/uploads` in `docker-compose.yml`; configure `location /api/` in `frontend/nginx.conf` with `proxy_pass http://backend:8000;` (no trailing slash), `client_max_body_size 2055m;`, `proxy_request_buffering off;`, `proxy_buffering off;`, `proxy_read_timeout 300s;`, `proxy_send_timeout 300s;`, and `client_body_timeout 300s;`; set `ARG VITE_API_URL=/api` in `frontend/Dockerfile`.

---

### 8. Focused Security & Functional Test Strategy (High-Signal Only)

*   **PR #2a Automated Verification (Jest + Supertest + `mongodb-memory-server`):**
    *   `MongoMemoryReplSet` suite proving transaction rollback suppression and `await`ed `afterTransactionCommit` execution inside `withSuperAdminLock` and `runOptionalTransaction`.
    *   Soft `POST /api/auth/logout` suite (valid Bearer increments `tokenVersion`, legacy unset `tokenVersion` handled cleanly, `"media"`-purpose JWT rejected, expired/stale/suspended/missing tokens leave DB untouched while always returning `200` with cleared `lms_media` cookie) + `changePassword`/`resetPassword` cookie clearing + `errorMiddleware` duck-typed `MulterError` + `TRUST_PROXY=false` check + runtime Docker container verification (non-root write permissions + `curl -i http://localhost/api/courses` -> `200`).
*   **PR #2b Automated Verification (Jest + Supertest + `mongodb-memory-server`):**
    *   Authorization & visibility: cross-course `fileId` (`403`), pending isolation (`403`), `draft`/`archived` blocking across `GET /api/courses/:id` (student + non-owner instructor `403`), `progressController` (`403`), enrollment (`403`), and `GET /api/files/:id` (`403`), transferred former-instructor `403`, public unauthenticated `published` `Course.thumbnail` (`200`) + `draft` thumbnail (`403`), `ValidationError` -> `400` on invalid `status`/`externalLinks`, and account-switch + 9th-course grant eviction.
    *   Upload validation & cleanup: `ensureUploadDirs` clean-dir `statfs`, `PlatformSettings` per-kind size caps (`413`), 0-byte / spoofed MIME / BOM-prefixed `SVG` / `m4a` / `DOCM` / `XLSM` magic-byte rejection (`415`), `req.uploadTmpPath` cleanup on validation failure + `res` `"close"` abort, and `promotedPath` unlink on post-rename DB error.
    *   Practical Range & headers: `200`, `206`, `Range: BYTES=0-10` -> `206`, clamped suffix `> size`, `416` (empty/multi-range/malformed/`bytes=-0`/unsatisfiable/`0`-byte + `Cache-Control`), unknown unit `200`, `?download=1` RFC 5987 `Content-Disposition` with pure Arabic filename (zero `ERR_INVALID_CHAR`), `ECONNABORTED` socket destroy, and `500` FS error without path leaks.
    *   Lifecycle, reaper & compatibility: `PendingDeletion` + `FileAsset` deletion post-commit across lesson/module/course deletes + `Course.thumbnail` replacement/`thumbnail: null` removal, cross-course module/lesson move `FileAsset.course` updates, `mediaReaperService` (`>2h` tmp, `>24h` pending atomic claim sparing covers, `>1h` orphan, backoff + `attempts >= 10` `"failed"`), and `main` backward compatibility (including populated mutation responses).
*   **PR #2c Verification:** `npm run lint`, `npm run build`, Node EN/AR `translations.js` key parity check, Docker image builds, 2-step `CreateCourse` thumbnail flow (including partial-failure warning + navigation without duplicates), `/courses` `?includeManageable=true` & draft cover fallback, `sessionReady` mount gating + `<video>` seek/`videoEl.load()` recovery, Markdown XSS payloads (including `?download=1` and empty-rejected links), cross-tab `storage` logout, and Chromium PDFium / Firefox PDF.js inline PDF CSP verification (render + viewer toolbar + zero CSP blocks).

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Query-String Media JWTs (`?token=`) vs. Shared `HttpOnly` Multi-Grant Cookie (`Path=/api/files`)
*   **Pros**: Simple URL construction for `<video>`/`<img>`/`<iframe>` without `Set-Cookie` handling.
*   **Cons**: Leaks valid Bearer-equivalent tokens into `requestLogger.js` (`:url`), rotated logs, Nginx access logs, browser history, and `Referer` headers; single-file cookie paths (`Path=/api/files/:id`) would cause multi-asset cookie bloat or incomplete clearing on logout.
*   **Reason for Rejection**: Rejected by author: a single shared `HttpOnly` cookie scoped to `Path=/api/files` carrying up to 8 `courseId` grants keeps credentials out of URLs/logs, supports multi-asset lessons inside one ~825 B cookie, and clears deterministically on `POST /api/auth/logout`.

### Alternative B: Returning Early Errors on `POST /api/auth/logout` vs. Unconditional Soft Token Verification
*   **Pros**: Minimal changes to `authController.js` if expired/stale/missing tokens never touch `tokenVersion` or cookies.
*   **Cons**: Leaves active `lms_media` cookies behind when a client logs out with an expired/stale Bearer token, suspended account, or post-`changePassword` call, and fails to invalidate other active Bearer sessions on valid logout.
*   **Reason for Rejection**: Rejected by author: `authRouters.js` already mounts `/logout` without `protect`, so updating `authController.logout` to clear `lms_media` unconditionally and atomically bump `tokenVersion` on valid current Bearer tokens ensures clean logout under every failure state while letting `ProfilePasswordSection.jsx` pass `skipApi: true`.

### Alternative C: Custom `worker_threads` PDF `/ObjStm` Decompressor/Lexer (or `pdf-lib`) vs. Magic-Byte Validation + Browser Isolation Headers
*   **Pros**: Attempts server-side detection of active PDF dictionaries (`/JS`, `/OpenAction`, `/AA`) before disk promotion.
*   **Cons**: `pdf-lib` expands heap 3–6x and risks OOM on `250 MB` PDFs; a custom byte-stream lexer + `/FlateDecode` `/ObjStm` worker pool adds substantial complexity, still cannot guarantee zero-day malware safety in image/font decoders, and introduces false-positive rejection risk on legitimate Word/PowerPoint/Canva exports.
*   **Reason for Rejection**: Rejected by author: validating offset-0 `%PDF-` magic bytes and size caps combined with strict browser isolation (`X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`, and same-origin `Content-Security-Policy`) delivers predictable reliability without maintaining a fragile custom parser.

### Alternative D: Custom `multer.StorageEngine` + `diskMutex` / Chunked Leases vs. Standard `multer.diskStorage` + Post-Upload Validation
*   **Pros**: Could abort mid-stream slightly earlier when `Content-Length` is omitted and kind limit is smaller than `globalCeilingBytes`.
*   **Cons**: Adds custom Node stream state machines, callback settlement edge cases, and manual chunk-lease accounting that are disproportionate for a single-container LMS.
*   **Reason for Rejection**: Rejected by author: standard `multer.diskStorage` with `globalCeilingBytes`, `uploadPrecheckMiddleware` (`>= 256 MB` free disk + ownership), post-upload magic-byte/kind-size checks, `res.on("close")` `.tmp` cleanup, and the `2h` reaper is idiomatic, simple, and safe.

### Alternative E: In-Memory `FileAsset` LRU Metadata Cache (`mediaMetadataCache`) vs. Direct Indexed MongoDB Lookup
*   **Pros**: Avoids indexed `.findById().lean()` queries on sequential `HTTP 206` Range chunks.
*   **Cons**: Introduces dual-index consistency hazards, transaction post-commit invalidation wiring across every `Course`/`Module`/`Lesson` mutation path, and multi-instance staleness risk.
*   **Reason for Rejection**: Rejected by author: querying MongoDB directly via indexed `.findById(id).populate("course", "status instructor").lean()` guarantees immediate consistency on `Course.status`, deletions, and ownership transfers while removing an entire caching subsystem.

### Alternative F: Custom `304` Conditional Evaluator / Exhaustive `If-Range` Matrix vs. Lightweight Range Pre-Validation
*   **Pros**: Enables client ETag/date revalidation on conditional requests.
*   **Cons**: Duplicates `send` internals unnecessarily when protected assets already emit `Cache-Control: private, no-store` and immutable UUID filenames never mutate in place.
*   **Reason for Rejection**: Rejected by author: a lightweight ~30-line pre-validator (normalizing `BYTES=`, clamping oversized suffixes to `206`, returning `200` on unknown units, and returning `416` on empty/multi-range/malformed/unsatisfiable byte ranges) ahead of callback-wrapped `res.sendFile()` covers real browser seeking without dead validator code.

### Alternative G: Cross-Tab `navigator.locks` / `BroadcastChannel` Session Sync vs. Simple `useMediaSession` Hook + `storage` Logout Sync
*   **Pros**: Serializes multi-tab `/api/files/session` writes and adds per-embed `HEAD` probes.
*   **Cons**: Adds multi-tab generation counters, lock timeouts, and extra `HEAD` round-trips per image/iframe across tabs.
*   **Reason for Rejection**: Rejected by author: a focused `useMediaSession(courseId)` hook with per-tab promise deduplication, `sessionReady` mount gating, `expiresAt - 60s` + `visibilitychange` refresh, single-retry `videoEl.load()` recovery, and `window` `storage` cross-tab logout covers practical playback and security behavior cleanly.

### Alternative H: `marked` + `DOMPurify` (or `rehype-raw`) vs. `react-markdown` Without `rehype-raw`
*   **Pros**: Allows arbitrary inline HTML tags inside lesson notes after DOM sanitization.
*   **Cons**: Widens XSS attack surface through sanitizer bypass edge cases and SVG/style attributes when lessons only require Markdown formatting.
*   **Reason for Rejection**: Rejected by author: `react-markdown` without `rehype-raw` renders raw HTML literally as escaped text, while a strict `urlTransform` allowlist blocks `javascript:` and `data:` links by construction.

### Alternative I: Immediate Cross-Device Media Revocation vs. Accepted 5-Minute Residual Window
*   **Pros**: Cuts off already-minted `/api/files` cookies within seconds across other devices upon unenrollment or global logout.
*   **Cons**: Requires per-Range User DB queries (`tokenVersion` / `Enrollment` lookups on every video chunk) or a distributed revocation cache.
*   **Reason for Rejection**: Rejected by author: Bearer API tokens revoke globally and immediately via `tokenVersion`, `Course.status` and ownership changes block `GET /api/files/:id` immediately via direct DB lookup, and a maximum 5-minute TTL ceiling on previously minted course media cookies is explicitly accepted for Phase 2.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Security & Privacy:** Pre-stream upload ownership checks, allowlisted magic bytes + browser isolation headers (`nosniff`, `private, no-store`, restrictive PDF CSP), `HttpOnly; SameSite=Lax; Path=/api/files` (`purpose: "media"`) cookies, query-string/header redaction in Morgan/Winston/`authmiddleware` logs, and Markdown XSS prevention (`react-markdown` without `rehype-raw`). Public unauthenticated access applies exclusively to `attached`, `visibility: "public"` `Course.thumbnail` images on `published` courses.
*   **Performance & Storage Operations:** Single-volume `media_data` storage enabling atomic metadata-only `fs.rename`, `256 MB` minimum free-disk precheck, `Proxy` unbuffered streaming (`proxy_request_buffering off`, `proxy_buffering off`, `client_max_body_size 2055m`), bounded Winston log rotation (`10 MB` x `5`), and non-transactional `"media_reaper"` lock cleanup avoiding contention with user transactions (`withSuperAdminLock`).
*   **Rollout & Backward Compatibility:** Delivered incrementally across PR #2a (foundation + infra), PR #2b (backend media engine + additive `Course`/`Lesson` fields with `Course.status` defaulting `"published"` and optional `Lesson.videoUrl`), and PR #2c (frontend player/viewers/i18n) so `main` stays deployable at every merge boundary.

### Future Improvements

*   **Object Storage Adapter:** Swap local disk operations inside `storageService` for S3 / Cloudflare R2 / MinIO pre-signed URLs without rewriting upload validation or controller workflows.
*   **Measured Metadata Caching:** Add bounded caching on `FileAsset` metadata only if production Range traffic demonstrates MongoDB `.findById().lean()` read pressure.
*   **Async AV / Deep Document Scanning Sidecar:** Integrate ClamAV or an isolated sandbox scanning sidecar asynchronously post-upload if institutional compliance later requires malware scanning beyond `%PDF-` + browser CSP isolation.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

Phase 2 is delivered sequentially across three self-contained PRs (`PR #2a -> PR #2b -> PR #2c`). Every step below preserves `main` backward compatibility at each merge boundary and follows CodeScene limits (`<= 4` parameters per function, cyclomatic complexity `<= 6`) plus zero-drift Engineering Governance Methodology (`EGM`) `README.md` registration.

### PR #2a — Foundation, Soft Logout & Infrastructure (Zero Breaking Changes)

*Dependency order: Merges first on `main`; touches no course/lesson schemas, does not install `multer`, and leaves existing frontend behavior untouched.*

#### 1. `./backend/package.json` & `./backend/package-lock.json` *(Modify)*
*   **Type / Scope**: Package Dependencies.
*   **Proposed Changes**: Install `cookie-parser` and lock it cleanly for parsing `HttpOnly` cookies on `/api/files` and `/api/auth` routes.

#### 2. `./backend/.env.example` *(Modify)*
*   **Type / Scope**: Environment Configuration.
*   **Proposed Changes**: Document `UPLOAD_ROOT=/usr/src/app/uploads`, `TRUST_PROXY=1`, and `COOKIE_SECURE=false` alongside existing environment keys.

#### 3. `./backend/src/services/governanceLockService.js` *(Modify)*
*   **Type / Scope**: Transaction & Concurrency Service.
*   **Proposed Changes**:
    *   Wrap `mongoose.connection.transaction(fn)` inside `runOptionalTransaction(fn)` with `postCommitStorage.run(postCommitCallbacks, ...)` (resetting `postCommitCallbacks.length = 0` before each retry attempt, matching `runFencedTransaction`), and `await runPostCommitCallbacks(postCommitCallbacks)` on commit.
    *   Update `runPostCommitCallbacks` to `async` so every registered callback is `await`ed inside `try/catch` without leaking unhandled rejections or breaking rollback.
    *   Export non-transactional lock helpers `acquireLeaseLock(key, ownerToken, leaseMs)` and `releaseLeaseLock(key, ownerToken)` reusing `tryAcquireLock`/`releaseLock` so PR #2b's `mediaReaperService` can coordinate `"media_reaper"` without wrapping filesystem operations in a MongoDB transaction.

#### 4. `./backend/src/utils/logger.js` *(Modify)*
*   **Type / Scope**: Logging Utility.
*   **Proposed Changes**: Configure `maxsize: 10 * 1024 * 1024` (`10 MB`), `maxFiles: 5`, and `tailable: true` on both `error.log` and `combined.log` `winston.transports.File` transports so `HTTP 206` traffic cannot exhaust container storage.

#### 5. `./backend/src/middleware/requestLogger.js` & `./backend/src/middleware/authmiddleware.js` *(Modify)*
*   **Type / Scope**: Request Logging & Auth Redaction.
*   **Proposed Changes**:
    *   `requestLogger.js`: Register a custom Morgan token (`:cleanUrl`) stripping query strings via `(req.originalUrl || req.url).split("?")[0]` (replacing raw `:url`) and redact `Cookie`/`Authorization` headers while preserving `req.user.id` audit attribution.
    *   `authmiddleware.js`: Strip query strings from `url` logged on `403` (`authorize`, line 115), and reject JWTs where `decoded.purpose === "media"` inside `authenticateToken` so media cookie tokens can never masquerade as Bearer API tokens.

#### 6. `./backend/src/middleware/errorMiddleware.js` *(Modify)*
*   **Type / Scope**: Global Express Error Middleware.
*   **Proposed Changes**: Guard `if (res.headersSent) return next(err);` at entry, strip query strings from `req.originalUrl` in Winston error logs, exclude `Cookie`/`Authorization` headers, and normalize Multer errors via duck-typing `err?.name === "MulterError"` (never `require("multer")` in PR #2a): `LIMIT_FILE_SIZE` -> operational `413`; `LIMIT_UNEXPECTED_FILE` / `LIMIT_FILE_COUNT` / `LIMIT_FIELD_*` -> operational `400`.

#### 7. `./backend/src/services/authService.js` *(Modify)*
*   **Type / Scope**: Authentication Service.
*   **Proposed Changes**: Export `buildMediaCookieOptions(req)` returning `{ httpOnly: true, sameSite: "lax", path: "/api/files", secure: process.env.COOKIE_SECURE === "true" || (process.env.NODE_ENV === "production" && Boolean(req.secure)) }`, `clearMediaCookie(res, req)` (calling `res.clearCookie("lms_media", buildMediaCookieOptions(req))`), and `buildTokenVersionFilter(userId, decodedVersion)` matching `{ _id: userId, tokenVersion: decodedVersion }` when `decodedVersion > 0` or `{ _id: userId, $or: [{ tokenVersion: 0 }, { tokenVersion: { $exists: false } }] }` when `(decodedVersion ?? 0) === 0` to support legacy `User` documents.

#### 8. `./backend/src/routes/authRouters.js` & `./backend/src/controllers/authController.js` *(Modify)*
*   **Type / Scope**: Auth Route & Controller (`authRouters.js` already mounts `router.post("/logout", logout)` without `protect`).
*   **Proposed Changes**:
    *   Keep `router.post("/logout", logout)` unguarded in `authRouters.js`.
    *   `authController.logout`: Unconditionally invoke `clearMediaCookie(res, req)`. Extract any `Authorization: Bearer <token>` header; if present, run `jwt.verify(token, process.env.JWT_SECRET)` inside `try/catch`; when valid, unexpired, and `decoded.purpose !== "media"`, execute `User.findOneAndUpdate({ ...buildTokenVersionFilter(decoded.id, decoded.tokenVersion ?? 0), isActive: { $ne: false } }, { $inc: { tokenVersion: 1 } })` and assign `req.user = { id: decoded.id }` if updated. Ignore missing/expired/stale/suspended failures and always return `200 OK { msg: "Success Logout" }`.
    *   `authController.changePassword` & `resetPassword`: Call `clearMediaCookie(res, req)` upon successful password rotation before sending `200 OK`.

#### 9. `./backend/app.js` *(Modify)*
*   **Type / Scope**: Express App Bootstrap.
*   **Proposed Changes**: Mount `cookieParser()`, parse `TRUST_PROXY` explicitly (`"false"`/`"0"` -> `false`, `"true"` -> `true`, positive integer string -> `Number`, Express proxy presets `loopback`/`linklocal`/`uniquelocal`, unset -> `false` so direct non-proxy deployments fail closed while `docker-compose.yml` explicitly sets `TRUST_PROXY=1` and non-Compose HTTPS proxy deployments set `TRUST_PROXY=1` / `COOKIE_SECURE=true`) instead of `Number(...)`, and preserve the existing `cors` `origin` array (`[process.env.CLIENT_URL, "http://localhost", "http://localhost:5173"].filter(Boolean)`) with `credentials: true` so Docker Nginx (`http://localhost`), Vite, and configured client hosts all function.

#### 10. `./backend/Dockerfile` & `./docker-compose.yml` *(Modify)*
*   **Type / Scope**: Container & Volume Infrastructure.
*   **Proposed Changes**:
    *   `backend/Dockerfile`: Before switching to `USER node`, execute `mkdir -p /usr/src/app/logs /usr/src/app/uploads/tmp /usr/src/app/uploads/files && chown -R node:node /usr/src/app/logs /usr/src/app/uploads` and set `ENV UPLOAD_ROOT=/usr/src/app/uploads`.
    *   `docker-compose.yml`: Declare top-level named volume `media_data:` and mount `media_data:/usr/src/app/uploads` on `backend` with `UPLOAD_ROOT=/usr/src/app/uploads` and `TRUST_PROXY=1`.

#### 11. `./frontend/nginx.conf` & `./frontend/Dockerfile` *(Modify)*
*   **Type / Scope**: Proxy & Production Image Configuration.
*   **Proposed Changes**:
    *   `frontend/nginx.conf`: Add `location /api/` inside `server {}` (ahead of SPA fallback) with `proxy_pass http://backend:8000;` (no trailing slash), `client_max_body_size 2055m;` (accommodating `2048 MB` `maxVideoSizeMB` plus multipart boundaries), `proxy_request_buffering off;`, `proxy_buffering off;`, `proxy_http_version 1.1;`, `proxy_set_header Host $host;`, `proxy_set_header X-Real-IP $remote_addr;`, `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`, `proxy_set_header X-Forwarded-Proto $scheme;`, `proxy_read_timeout 300s;`, `proxy_send_timeout 300s;`, and `client_body_timeout 300s;`.
    *   `frontend/Dockerfile`: Add `ARG VITE_API_URL=/api` and `ENV VITE_API_URL=$VITE_API_URL` prior to `RUN npm run build`.

#### 12. `./backend/src/tests/phase2a-foundation.test.js` *(Create)*
*   **Type / Scope**: Integration Tests (Jest + Supertest + `MongoMemoryReplSet`).
*   **Proposed Changes**: Verify `governanceLockService.js` (`afterTransactionCommit` awaits async callbacks and skips on rollback inside `withSuperAdminLock` and `runOptionalTransaction`), soft `POST /api/auth/logout` (valid token increments `tokenVersion`; legacy unset `tokenVersion` handled; `"media"`-purpose JWT ignored; expired/stale/suspended/missing token clears `lms_media` cookie without DB mutation), `changePassword`/`resetPassword` clearing `lms_media`, `errorMiddleware` duck-typed `MulterError` + `headersSent` safety, and `TRUST_PROXY=false` parsing.

#### 13. PR #2a Backend EGM Directory Contracts *(Modify)*
*   **Type / Scope**: Documentation Contracts.
*   **Proposed Changes**: Update `./backend/README.md`, `./backend/src/services/README.md`, `./backend/src/controllers/README.md`, `./backend/src/middleware/README.md`, and `./backend/src/utils/README.md` for all files touched in PR #2a.

---

### PR #2b — Backend Media Engine, Course/Lesson Extensions & Security Tests

*Dependency order: Depends on PR #2a (`cookie-parser`, `governanceLockService`, `authService.buildMediaCookieOptions`, Docker `media_data`). Preserves full backward compatibility with the unmodified `main` frontend.*

#### 1. `./backend/package.json` & `./backend/package-lock.json` *(Modify)*
*   **Type / Scope**: Package Dependencies.
*   **Proposed Changes**: Install `multer` for multipart uploads to `UPLOAD_ROOT/tmp`.

#### 2. `./backend/src/models/FileAsset.js` *(Create)*
*   **Type / Scope**: Mongoose Schema.
*   **Proposed Changes**: Define schema `{ course (ObjectId ref Course, required, index), lesson (ObjectId ref Lesson, default null, index), uploadedBy (ObjectId ref User, required), status (enum ["pending", "attached", "deleting"], default "pending"), visibility (enum ["public", "enrolled"], default "enrolled"), kind (enum ["video", "document", "image"], required), originalName (String, required, trim), storageKey (String, required, unique), mimeType (String, required), size (Number, required, min 0) }` with `{ timestamps: true }` and indexes `{ storageKey: 1 }` (unique), `{ course: 1, status: 1 }`, `{ lesson: 1 }`, `{ status: 1, createdAt: 1 }`.

#### 3. `./backend/src/models/PendingDeletion.js` *(Create)*
*   **Type / Scope**: Mongoose Schema.
*   **Proposed Changes**: Define schema `{ fileAssetId (ObjectId ref FileAsset, default null, index), storageKey (String, required), status (enum ["pending", "failed"], default "pending"), attempts (Number, default 0), nextRetryAt (Date, default Date.now), lastError (String, default "") }` with `{ timestamps: true }` and index `{ status: 1, nextRetryAt: 1 }`.

#### 4. `./backend/src/models/Course.js`, `./backend/src/models/Lesson.js` & `./backend/src/seed/courseSeeder.js` *(Modify)*
*   **Type / Scope**: Schemas & Seeder.
*   **Proposed Changes**:
    *   `Course.js`: Add `status` (`["draft", "published", "archived"]`, default `"published"`, indexed) and `thumbnail` (`ObjectId` ref `"FileAsset"`, default `null`).
    *   `Lesson.js`: Add `videoSourceType` (`["none", "external_url", "uploaded_video"]`, default `"external_url"`), `videoFile` (`ObjectId` ref `"FileAsset"`, default `null`), `attachments` (`[{ type: ObjectId, ref: "FileAsset" }]`), and `externalLinks` (`[{ title: String, url: String }]` trimmed + schema-validated for `http:`/`https:` URLs only).
    *   `courseSeeder.js`: Set `status: "published"` on inserted demo courses and backfill `{ status: { $exists: false } } -> "published"` on startup.

#### 5. `./backend/src/services/storageService.js` *(Create)*
*   **Type / Scope**: Pure Disk I/O Service (No Mongoose / Express imports).
*   **Proposed Changes**: Resolve `UPLOAD_ROOT`, `TMP_DIR`, and `FILES_DIR`; implement `ensureUploadDirs()`, `getFreeBytes()` (`fs.promises.statfs`), `resolveSafeFilePath(storageKey)` (`FILES_DIR` path-containment check), `promoteTempFile(tmpPath, storageKey)` (atomic `fs.rename`), `safeUnlink(filePath)` (`ENOENT`-tolerant), and `listDirEntries(dir)` for reaper reconciliation.

#### 6. `./backend/src/services/fileValidationService.js` *(Create)*
*   **Type / Scope**: File Security & Limit Validator.
*   **Proposed Changes**: Reject `size <= 0` (`415`); read first `512` bytes of `.tmp`, strip UTF-8 BOM + leading whitespace and reject `<svg`, `<?xml`, `<!doctype`, `<html`, and `PK` ZIP/OOXML prefixes (`415`); anchor `%PDF-` at offset `0`; require `>= 12` bytes + `ftyp` at offset `4` + major brand in `{"isom", "iso2", "mp41", "mp42", "avc1", "M4V "}` for MP4 (no full atom walk); match `JPEG` (`FF D8 FF`), `PNG` (`89 50 4E 47 0D 0A 1A 0A`), and `WebP` (`RIFF` at `0` + `WEBP` at `8`); enforce exact allowed extension map (`.mp4`, `.pdf`, `.jpg`/`.jpeg`, `.png`, `.webp`); sanitize `originalName` (`path.basename` + control-char strip + `<= 180`-char cap); and check `size` against `PlatformSettings` (`maxVideoSizeMB` / `maxDocumentSizeMB` / `maxImageSizeMB` -> `413`).

#### 7. `./backend/src/services/mediaTokenService.js` *(Create)*
*   **Type / Scope**: Media Cookie JWT Service.
*   **Proposed Changes**: Sign and verify HS256 JWTs (`{ userId, role, purpose: "media", grants: [{ courseId, exp }] }`, 5-min TTL, max 8 grants) enforcing `decoded.purpose === "media"` on verification, implement `mergeCourseGrant(incomingCookieToken, user, courseId)` (discarding prior grants on invalid token or account mismatch, pruning `g.exp <= nowSec`, replacing matching `courseId`, keeping top 8 by latest `exp`), and reuse `buildMediaCookieOptions(req)`.

#### 8. `./backend/src/services/mediaCleanupService.js` *(Create)*
*   **Type / Scope**: Transactional Asset Lifecycle & Deletion Helper.
*   **Proposed Changes**: Export helpers called inside `withSuperAdminLock`:
    *   `unlinkAndClearPending(pendingRecord)`: Unlinks `resolveSafeFilePath(storageKey)`, deletes both `PendingDeletion` and `FileAsset` (`FileAsset.deleteOne({ _id: pending.fileAssetId })`) upon unlink success, or increments `attempts` (`>= 10` -> `status: "failed"`) and schedules `nextRetryAt = Date.now() + Math.min(60_000 * 2 ** attempts, 24 * 3600_000)`.
    *   `stageAssetsForDeletion(fileAssets)`: Marks `FileAsset.updateMany(..., { $set: { status: "deleting" } })`, inserts `PendingDeletion` records with `nextRetryAt: Date.now() + 60_000` inside the active transaction, and registers `afterTransactionCommit(() => Promise.all(records.map(unlinkAndClearPending)))`.
    *   `attachCourseThumbnail({ course, thumbnailId, actor, isAdmin })`: Supports `thumbnail: null` removal (`stageAssetsForDeletion` on previous cover, setting `course.thumbnail = null`); validates target `FileAsset` (`course` match, `kind === "image"`, `status === "pending"` or already `course.thumbnail`, uploader/admin ownership) **before** modifying `Course`; transitions to `status: "attached", visibility: "public"`.
    *   `syncLessonAssets({ lesson, courseId, nextVideoFileId, nextAttachmentIds, actor, isAdmin })`: Validates all referenced `FileAsset`s (`status === "pending"` or owned by `lesson._id`, `course` match, uploader/admin, `kind === "video"` for `videoFile`, disjoint IDs) **before** updating `Lesson`; rejects media on detached lessons (`module: null`, `400`); transitions retained/new refs (`status: "attached", visibility: "enrolled", lesson: lesson._id`); and stages removed/replaced `videoFile` (including when switching `videoSourceType` away from `"uploaded_video"`) and `attachments` via `stageAssetsForDeletion`.

#### 9. `./backend/src/services/mediaReaperService.js` *(Create)*
*   **Type / Scope**: Scheduled Transaction-Free Background Cleanup Service.
*   **Proposed Changes**: Runs every `15 * 60 * 1000` (`setInterval(...).unref()`, bounded batch max `100`) acquiring non-transactional `"media_reaper"` lock (`leaseMs: 60_000`): (1) unlinks `UPLOAD_ROOT/tmp/*` older than `2h`; (2) claims `> 24h` `status: "pending"` `FileAsset`s individually via `FileAsset.findOneAndUpdate({ _id, status: "pending" }, { $set: { status: "deleting" } })` (sparing `attached` covers/files), inserts `PendingDeletion`, and runs `unlinkAndClearPending` **outside** any MongoDB transaction; (3) runs `PendingDeletion` retries (`status: "pending", nextRetryAt <= now`) outside transactions; and (4) checks `!FileAsset.exists({ storageKey }) && !PendingDeletion.exists({ storageKey })` before unlinking `1h` `files/*` disk orphans. Releases lock in `finally`.

#### 10. `./backend/src/utils/rangePrevalidation.js` *(Create)*
*   **Type / Scope**: HTTP Streaming & Header Utility.
*   **Proposed Changes**: Export lightweight ~30-line `prevalidateRange(req, size)` (`200` on absent header or `unit.toLowerCase() !== "bytes"` after stripping `req.headers.range`, normalizes leading `/^\s*bytes=/i` -> `bytes=`, returns `416` with `Content-Range: bytes */${size}` on empty string, multi-range `,`, malformed syntax, `bytes=-0`, `size === 0`, or `start >= size`, clamps oversized suffix `bytes=-n` -> `bytes=0-${size - 1}`), plus `buildContentDisposition(originalName, isDownload)` emitting `inline` or `attachment; filename="<asciiFallback>"; filename*=UTF-8''<rfc5987Encoded>` (fallback `"download.<ext>"` if all-Unicode, encoding `'()*!`, stripping CR/LF/NUL).

#### 11. `./backend/src/middleware/rateLimiter.js`, `./backend/src/middleware/authmiddleware.js`, `./backend/src/middleware/uploadPrecheckMiddleware.js` *(Modify / Create)*
*   **Type / Scope**: Middleware Guards.
*   **Proposed Changes**:
    *   `rateLimiter.js`: Add `uploadLimiter` and `mediaSessionLimiter` keyed via `keyGenerator: (req) => req.user?._id?.toString() || ipKeyGenerator(req.ip)` (importing `ipKeyGenerator` from `express-rate-limit` v8) with `429` JSON `{ status: "fail", message }`.
    *   `authmiddleware.js`: Export `optionalProtect` reusing `extractBearerToken` + `authenticateToken` non-blockingly so `GET /api/courses` stays public for guests while recognizing instructors/admins for `?includeManageable=true`.
    *   `uploadPrecheckMiddleware.js`: Validates `req.query.courseId` (`400`), loads `Course` (`404`), checks ownership (`403`), calls `await storageService.ensureUploadDirs()`, loads `PlatformSettings`, checks `Content-Length <= globalCeilingBytes + MULTIPART_OVERHEAD_BYTES` (`1 MB`, `413`), and verifies `storageService.getFreeBytes() >= 256 * 1024 * 1024` (`503`) before `multer`.

#### 12. `./backend/src/controllers/fileController.js`, `./backend/src/routes/fileRoutes.js` & `./backend/app.js` *(Create / Modify)*
*   **Type / Scope**: Media Controller, Router & Startup Wiring.
*   **Proposed Changes**:
    *   `fileController.js`: `uploadFile` streams `multer.diskStorage` recording `req.uploadTmpPath`, hooks `res.on("close")` (unlink `req.uploadTmpPath` when `!promoted && !res.writableFinished`), runs `fileValidationService`, promotes file (tracking `promotedPath` to unlink in `catch` if `FileAsset.create` fails), returns `201`; `createMediaSession` returns `{ courseId, expiresAt }` + cookie; `getFile` validates ObjectId (`400`), loads `FileAsset.findById(id).populate("course", "status instructor").lean()` (`404` if missing/`deleting`/`!asset.course`), serves public published thumbnails (`200`), or enforces `purpose === "media"` + role/ownership/`course.status` checks, runs `prevalidateRange`, sets headers + provisional PDF CSP, and streams via callback-wrapped `res.sendFile()` (`cb(err)` ignores `ECONNABORTED`/`EPIPE`/`ECONNRESET`/`res.headersSent`, strips conflicting headers, maps `416`/`404`/`403`/`500` cleanly); `deleteFile` validates ObjectId (`400`) and runs inside `withSuperAdminLock` (`409` if attached).
    *   `fileRoutes.js` & `app.js`: Mount `/api/files` and start/stop `mediaReaperService` inside `if (require.main === module)` in `app.js`.

#### 13. Curriculum Authorization & Progress Enforcement *(Modify)*
*   `./backend/src/routes/courseRoutes.js`: Attach `optionalProtect` to `GET /api/courses`.
*   `./backend/src/controllers/courseController.js` & `./backend/src/services/curriculumService.js`:
    *   Filter public/student `GET /api/courses` to `published`/unset; scope `?includeManageable=true` by role (`admin` all; `instructor` own + published).
    *   Enforce `403` on `GET /api/courses/:id` when `status !== "published"` unless admin or owning `instructor`; filter `draft`/`archived` in `checkStudentReadAccess` (`courseOwnershipGuard.js`), `enrollmentGuard`, `enrollmentController` (`enrollCourse` `403`; omit `draft`/`archived` in student `getMyCourses`), and `progressController` (`getCourseProgress` checks `Enrollment` + `published`; `completeLesson` checks `published`).
    *   Accept optional validated `status` in `createCourse` (ignoring/rejecting `thumbnail` on `POST`); add `{ returnDocument: "after", runValidators: true }` and `ValidationError -> 400` in `handleCourseMutationError`; populate `thumbnail` safely across `createCourse`/`executeCourseUpdate`/`getCourses`/`getCourseById`/`getCourseByIdFull`/`getMyCourses`; stage all `{ course: course._id, status: { $ne: "deleting" } }` on `executeCourseDelete` (and lesson assets on `executeModuleDelete`); update `FileAsset.course` atomically on cross-course module/lesson moves in `syncCourseModules`/`syncModuleLessons` (rejecting `409` if moving attached lessons into a course-less module).
*   `./backend/src/controllers/lessonController.js`: Add `runValidators: true` on `executeLessonUpdate`; infer `videoSourceType`, auto-clear/stage `videoFile` on source switch, validate before mutating inside `withSuperAdminLock`, reject media on detached lessons, safely populate `videoFile` + `attachments` on `createLesson`, `updateLesson`, `getLessonById`, and `getLessons`, and preserve bare-document envelopes.

#### 14. `./backend/src/tests/phase2b-media.test.js` & PR #2b Backend EGM `README.md` Updates *(Create / Modify)*
*   **Type / Scope**: Integration Tests & Documentation Contracts.
*   **Proposed Changes**: High-signal Jest + Supertest suite covering all security, visibility, upload validation (`ensureUploadDirs` clean `statfs`, 0-byte/`SVG`/`m4a`/`DOCM`/`XLSM`, `res` close + DB-error cleanup), `Course`/`Lesson` `ValidationError` + populated mutation responses, `progressController`/non-owner `draft` `403`s, transferred-owner `403`, cross-course move `FileAsset.course` updates, Range (`200`/`206`/`BYTES=`/clamped/`416`/empty/unknown/`ECONNABORTED`/`500`), Arabic `?download=1` RFC 5987 header, `PendingDeletion` + `FileAsset` deletion, `thumbnail: null` removal, `mediaReaperService` sweeps/backoff/`"failed"`, and `main` backward compatibility. Register changes in `./backend/README.md`, `./backend/src/README.md`, `./backend/src/models/README.md`, `./backend/src/services/README.md`, `./backend/src/controllers/README.md`, `./backend/src/routes/README.md`, `./backend/src/middleware/README.md`, `./backend/src/seed/README.md`, and `./backend/src/utils/README.md`.

---

### PR #2c — Frontend Media Player, Viewers, Markdown & EN/AR i18n

*Dependency order: Depends on PR #2a + PR #2b deployed on backend API.*

#### 1. `./frontend/package.json`, `./frontend/package-lock.json` & `./frontend/vite.config.js` *(Modify)*
*   **Type / Scope**: Packages & Dev Proxy.
*   **Proposed Changes**: Install `react-markdown` and `remark-gfm` (strictly omitting `rehype-raw`), and configure `server.proxy["/api"] -> "http://localhost:8000"` (`changeOrigin: true`) in `vite.config.js`.

#### 2. `./frontend/src/services/api.js`, `./frontend/src/context/AuthProvider.jsx` & `./frontend/src/components/profile/ProfilePasswordSection.jsx` *(Modify)*
*   **Type / Scope**: API Client, Auth & Cross-Tab Logout.
*   **Proposed Changes**:
    *   `api.js`: Default `BASE_URL` to `import.meta.env.VITE_API_URL || "/api"`, include `credentials: "include"` on auth/session fetches (`login`, `logout`, `changePassword`, `resetPassword`, `filesAPI.createSession`), update `authAPI.logout(tokenOverride)` to accept the snapshotted token, add `filesAPI` (`upload(file, courseId, onProgress)` via `XMLHttpRequest`, `createSession(courseId)`, `deleteFile(fileId)`, `getFileUrl(fileId, { download })`), and update `coursesAPI.getAll` with `includeManageable`.
    *   `AuthProvider.jsx`: Snapshot `localStorage.getItem('token')`, clear `'token'` and state inside `try/finally`, call `authAPI.logout(snapshot)` unless `skipApi`, and listen to `window` `"storage"` (`e.key === 'token' || e.key === null`) to log out other tabs and stop media immediately.
    *   `ProfilePasswordSection.jsx`: Pass `{ skipApi: true }` to `logoutUser` after `changePassword` succeeds.

#### 3. `./frontend/src/hooks/useMediaSession.js` & `./frontend/src/components/media/*` *(Create)*
*   **Type / Scope**: Media Session Hook & Viewers.
*   **Proposed Changes**:
    *   `useMediaSession.js`: Per-tab `inFlightPromises` deduplication, exposes `{ sessionReady, mediaError, refreshNow }` (`sessionReady` flips `true` after initial session resolves, resets only on `courseId` change), proactive `expiresAt - 60_000` timer + `visibilitychange` refresh, and clean `401` logout / `403`/`404` teardown.
    *   `VideoPlayer.jsx`: Gates `<video src>` on `sessionReady`; avoids swapping `.src` on proactive refresh; on `onError` (once per `{ file._id, courseId }`) snapshots `{ currentTime, playbackRate, wasPaused }`, awaits `refreshNow()`, calls `videoEl.load()`, and restores playback state inside a once `loadedmetadata` listener on the same `<video>` node.
    *   `PdfViewerCard.jsx` & `ImageLightboxGallery.jsx`: Gate `<iframe src>` / gallery `<img src>` on `sessionReady === true`, with `?download=1` links.
    *   `FileUploader.jsx`: Progress-tracked uploader accepting `courseId`, using `useMediaSession(courseId)` for pending preview rendering and `deleteFile`.
    *   `MarkdownRenderer.jsx`: Renders `react-markdown` + `remark-gfm` (without `rehype-raw`), trims whitespace/control chars in `urlTransform` allowing `http:`, `https:`, `mailto:`, and `^/api/files/[0-9a-fA-F]{24}(\?download=1)?$`, renders rejected URLs as plain text (no `<a href="">`), adds `target="_blank" rel="noopener noreferrer"`, and `dir="auto"`.

#### 4. Catalog, Course & Lesson Pages/Modals *(Modify)*
*   `./frontend/src/pages/CreateCourse.jsx`: Status selector (`draft`/`published`) + optional cover image picker; 2-step submit (`POST /api/courses` -> `POST /api/files/upload?courseId=<newId>` -> `PUT /api/courses/<newId>`), displaying a non-blocking warning toast and navigating directly to the created course/edit screen if the cover step fails.
*   `./frontend/src/components/EditCourseModal.jsx`: Course `status` selector + cover upload/replace/remove (`thumbnail: null`) UI.
*   `./frontend/src/pages/Courses.jsx`, `./frontend/src/components/course/useCoursesCatalog.js`, `./frontend/src/components/course/CoursesCatalogGrid.jsx`, `./frontend/src/components/course/CourseHeader.jsx`: Wait for `!userLoading` before fetching `?includeManageable=true`, render cover thumbnails via `/api/files/:thumbId` with an `onError` placeholder fallback (for draft covers without media cookies), and display status pills for owners/admins.
*   `./frontend/src/components/course/SyllabusLessonList.jsx`: Update video indicator check to `lessonObj.videoSourceType === "uploaded_video" ? Boolean(lessonObj.videoFile) : Boolean(lessonObj.videoUrl)`.
*   `./frontend/src/components/CreateLessonModal.jsx`, `./frontend/src/components/EditLessonModal.jsx` & `./frontend/src/pages/CourseDetails.jsx`: Pass `courseId={course._id || course.id}` from `CourseDetails.jsx` to both lesson modals; add `videoSourceType`, `FileUploader`, external link editor, Markdown notes, and call `useMediaSession(data.accessDenied ? null : (data.course?._id || data.course?.id))` cleanly.

#### 5. `./frontend/src/i18n/translations.js` & PR #2c Frontend EGM `README.md` Contracts *(Modify / Create)*
*   **Type / Scope**: EN/AR Translations & Documentation Contracts.
*   **Proposed Changes**: Complete EN/AR keys with 100% parity; update `./frontend/README.md`, `./frontend/src/README.md`, `./frontend/src/components/README.md`, `./frontend/src/components/course/README.md`, `./frontend/src/components/profile/README.md`, `./frontend/src/pages/README.md`, `./frontend/src/services/README.md`, `./frontend/src/context/README.md`, and `./frontend/src/i18n/README.md`, plus create `./frontend/src/hooks/README.md` and `./frontend/src/components/media/README.md`.

### Verification Plan

*   **PR #2a Verification:**
    *   Backend tests: `cd backend; npm test -- phase2a-foundation.test.js` and full `npm test` regression suite.
    *   Docker runtime smoke check: `docker compose up --build -d`, verify non-root `node` write access in `/usr/src/app/logs` & `/usr/src/app/uploads/tmp` via `docker compose exec backend touch ...`, and verify Nginx proxy (`curl -i http://localhost/api/courses` -> `200`).
*   **PR #2b Verification:**
    *   Backend tests: `cd backend; npm test` (`phase2a-foundation.test.js`, `phase2b-media.test.js`, `auth.test.js`, `rbac-admin.test.js` — 100% pass).
    *   Verify zero application regressions against unmodified `main` frontend (`Course.status` default `"published"`, optional `Lesson.videoUrl`, raw `Lesson.content`).
*   **PR #2c Verification:**
    *   Frontend build & key parity: `cd frontend; npm run lint; npm run build`, run Node script asserting identical nested key sets between `translations.en` and `translations.ar`.
    *   Browser matrix (`docker compose up --build`): 2-step `CreateCourse` cover upload + partial-failure warning flow without duplicate courses, `/courses` reload with `draft` course + placeholder fallback, `sessionReady` initial lesson load + `<video>` seek & `videoEl.load()` recovery, Markdown XSS payloads (including `?download=1` and empty rejected links), cross-tab `storage` logout, EN/AR `dir="auto"`, and Chromium PDFium + Firefox PDF.js inline PDF CSP check (renders cleanly, toolbar works, zero CSP errors).

--------------------------------------------------------------------------------

*Drafted with EGM*
