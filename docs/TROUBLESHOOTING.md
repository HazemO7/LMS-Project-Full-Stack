# Troubleshooting Guide

Symptom → Cause → Fix reference for Docker, MongoDB replica sets, protected media streaming, authentication/RBAC, frontend builds, Windows PowerShell, and backend Jest tests.

> Related docs: [Documentation Hub](./README.md) · [Deployment Guide](./DEPLOYMENT.md) · [API Reference](./API.md) · [Architecture](./ARCHITECTURE.md) · [Contributing](../CONTRIBUTING.md)

---

## 1. Docker & MongoDB Replica Set

### `backend/.env` missing (`docker compose up` fails immediately)
- **Symptom:** `env file .../backend/.env not found` or container exits because `DB_URL` / `JWT_SECRET` are missing.
- **Cause:** `docker-compose.yml` requires `./backend/.env` via `env_file`, and `.env` is gitignored.
- **Fix:** Copy the template and fill in your local/production secrets:
  ```powershell
  # PowerShell 5.1
  Copy-Item backend\.env.example backend\.env
  ```
  ```bash
  # Linux / macOS
  cp backend/.env.example backend/.env
  ```
  Set at least `JWT_SECRET`, `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`.

### `ECONNREFUSED 127.0.0.1:27017` (or `database:27017`)
- **Symptom:** Backend logs `error in connction Data Base: connect ECONNREFUSED ...`.
- **Cause:** MongoDB is not running yet, crashed during startup, or host backend (`node app.js`) is trying to reach the Docker hostname `database` instead of `localhost`.
- **Fix:**
  - Verify container status: `docker compose ps` and `docker compose logs database`.
  - In **Hybrid Mode** (Docker MongoDB + local Node backend), ensure `backend/.env` uses `DB_URL=mongodb://localhost:27017/lms?directConnection=true`.
  - In **Full Docker Mode**, `docker-compose.yml` overrides `DB_URL` to `mongodb://database:27017/lms` and waits for `service_healthy`.

### Host client hangs or fails resolving `database:27017` (missing `?directConnection=true`)
- **Symptom:** Local `node app.js`, `mongosh`, or Compass connects initially, then times out with `getaddrinfo ENOTFOUND database` or `ServerSelectionTimeoutError`.
- **Cause:** The Docker replica set (`rs0`) advertises its single member as `database:27017`, which resolves only inside Docker's bridge network.
- **Fix:** Append `?directConnection=true` to the host connection string:
  ```text
  DB_URL=mongodb://localhost:27017/lms?directConnection=true
  ```

### `rs0` replica set not initialized (`NotYetInitialized` / healthcheck stays `unhealthy`)
- **Symptom:** `mern_mongodb` stays `starting`/`unhealthy`, blocking `mern_backend` from starting.
- **Cause:** Volume permissions, interrupted first boot, or a pre-existing standalone `mongo_data` volume initialized without `rs0`.
- **Fix:** Inspect and initialize manually:
  ```bash
  docker compose logs database
  docker compose exec database mongosh --eval "rs.status()"
  # If uninitialized (code 94):
  docker compose exec database mongosh --eval "rs.initiate({_id:'rs0',members:[{_id:0,host:'database:27017'}]})"
  ```
  Verify `db.hello().isWritablePrimary` returns `true`.

### `Transaction numbers are only allowed on a replica set member or mongos`
- **Symptom:** Governance actions, uploads, course seeding, or grading fail with HTTP `500` referencing transaction numbers.
- **Cause:** `NODE_ENV=production` is set while connected to a standalone MongoDB instance. `backend/src/services/governanceLockService.js` strictly disables standalone fallback when `NODE_ENV === "production"`.
- **Fix:**
  - **Production:** Always run MongoDB as a replica set (`rs0` in Docker Compose or a managed replica set / Atlas cluster).
  - **Local development:** Either use the Docker `database` service (which runs `--replSet rs0`) or unset `NODE_ENV` / set `NODE_ENV=development` so `governanceLockService.js` falls back cleanly with a one-time warning log.

### Port already in use (`EADDRINUSE` on `80`, `8000`, `5173`, or `27017`)
- **Symptom:** `listen EADDRINUSE` in Node/Vite or `Bind for 0.0.0.0:80 failed: port is already allocated` in Docker.
- **Cause:** Another web server (IIS, Apache, local Nginx), a previous `node`/`nodemon` process, or a local MongoDB Windows service holds the port.
- **Fix:** Identify the process using the port and stop it (or change the host port mapping):
  ```powershell
  # PowerShell 5.1 (replace 8000 with 80, 5173, or 27017)
  Get-NetTCPConnection -LocalPort 8000 -ErrorAction SilentlyContinue | Select-Object LocalAddress,LocalPort,OwningProcess
  Get-Process -Id <PID>
  ```
  Note: On Windows, World Wide Web Publishing Service (`W3SVC`) or Hyper-V reservations commonly occupy port `80`. If you do not want to free port `80`, remap `frontend` in a local override (e.g., `"8080:80"`).

---

## 2. Media, Uploads & Streaming

### `413 Payload Too Large` (HTML error page vs JSON error)
- **Symptom:** Uploading a video, PDF, or image fails with HTTP `413`.
- **Cause:** There are two distinct `413` sources:
  1. **JSON body (`"Uploaded file exceeds maximum allowed size."` or `"Uploaded <kind> exceeds the <N> MB platform limit."`)**: Enforced by `uploadPrecheckMiddleware.js` and `fileValidationService.js` using `PlatformSettings` defaults (`250 MB` video, `25 MB` document, `10 MB` image; max configurable video `2048 MB`, plus `1 MB` multipart overhead).
  2. **HTML body from Nginx or outer proxy**: `frontend/nginx.conf` sets `client_max_body_size 2055m`, so an HTML `413` usually comes from an outer TLS proxy/CDN (default Nginx/ALB limits are often `1m`–`100m`).
- **Fix:**
  - Raise limits in `/admin` → **Platform Settings** if hitting the JSON cap.
  - Ensure any outer reverse proxy matches `client_max_body_size 2055m`, `proxy_request_buffering off`, and `300s` timeouts.

### Video/PDF returns `401 Media session required` (`COOKIE_SECURE=true` over plain HTTP)
- **Symptom:** Authenticated user can browse courses, `POST /api/files/session` succeeds (`200`), yet subsequent `<video>`, `<img>`, or `<iframe>` requests to `/api/files/:id` return `401`.
- **Cause:** `COOKIE_SECURE=true` is set while accessing the site over plain `http://` (e.g., `http://localhost` or `http://192.168.x.x`). Browsers refuse to store or send `Secure` cookies over non-HTTPS connections (some browsers also treat non-`localhost` HTTP origins strictly).
- **Fix:**
  - For local HTTP Docker or Vite dev, set `COOKIE_SECURE=false` in `backend/.env` and recreate the backend (`docker compose up -d backend`).
  - Keep `COOKIE_SECURE=true` only when serving the site over HTTPS.

### `TRUST_PROXY` misconfiguration (`express-rate-limit` warnings, wrong client IPs, `Secure` cookie missing)
- **Symptom:** Logs show `ValidationError: The 'X-Forwarded-For' header is set but the Express 'trust proxy' setting is false`, all users share one rate-limit bucket, or `NODE_ENV=production` behind HTTPS fails to treat `req.secure` as `true`.
- **Cause:** `TRUST_PROXY` in `backend/.env` (or Compose) does not match the actual number of reverse proxies in front of Express. Note that `parseTrustProxy` in `app.js` silently falls back to `false` for unrecognized strings.
- **Fix:** Set `TRUST_PROXY` to an accepted value:
  - Direct local Node backend (no proxy): `TRUST_PROXY=false`
  - Single proxy (Docker Compose `mern_frontend` Nginx): `TRUST_PROXY=1`
  - Outer TLS proxy + `mern_frontend` Nginx: `TRUST_PROXY=2` (or `TRUST_PROXY=loopback,uniquelocal` for private proxy subnets)

### Uploads fail with `500`, `EACCES`, `ENOENT`, or `503 Insufficient storage space`
- **Symptom:** Uploading fails before or during streaming; container logs show `EACCES: permission denied` on `/usr/src/app/uploads/tmp` or `files`, or API returns `503`.
- **Cause:**
  - Bind-mounted host directory is owned by `root` instead of `node` (`UID 1000:1000`).
  - Custom `UPLOAD_ROOT` does not exist or is not writable by the current OS user.
  - Less than `256 MB` free disk space remains on the `UPLOAD_ROOT` filesystem (`MIN_FREE_DISK_BYTES` in `uploadPrecheckMiddleware.js`).
- **Fix:**
  - Restore ownership inside the container or on the volume (`chown -R 1000:1000 /uploads`).
  - Confirm `UPLOAD_ROOT` points to a writable directory (`storageService.ensureUploadDirs()` creates `tmp/` and `files/` automatically when the parent is writable).
  - Free disk space on the host/volume so more than `256 MB` is available.

### Cross-origin `VITE_API_URL` breaks media cookies or PDF embeds
- **Symptom:** API JSON calls work with `Authorization: Bearer ...`, but protected videos/PDFs/images fail with `401` or CORS errors.
- **Cause:** `VITE_API_URL` was set to a different origin (e.g., `http://localhost:8000/api` while the app is loaded on `http://localhost:5173`). The HttpOnly `lms_media` cookie (`SameSite=Lax; Path=/api/files`) is not reliably sent across origins on `<video>`/`<iframe>` subrequests.
- **Fix:** Comment out or remove `VITE_API_URL` in `frontend/.env` (or leave it as `/api`). Both Vite dev server (`frontend/vite.config.js`) and Docker Nginx (`frontend/nginx.conf`) proxy `/api` same-origin to `backend:8000` / `localhost:8000`. Rebuild/restart the frontend after changing Vite env vars.

### `416 Range Not Satisfiable` during media playback
- **Symptom:** `GET /api/files/:id` returns HTTP `416` with `Content-Range: bytes */<size>`.
- **Cause:** `backend/src/utils/rangePrevalidation.js` rejected the incoming `Range` header because the file is empty (`size <= 0`), the range is malformed or multi-range (comma-separated), `start >= size`, `end < start`, or the suffix is `<= 0`. Can also occur if the browser caches a stale asset duration after a file replacement.
- **Fix:** Hard-refresh the page (`Ctrl+Shift+R`), test without a malformed `Range` header (`curl -I`), and confirm the file on disk matches `FileAsset.size` in MongoDB.

---

## 3. Auth, Password Rotation & RBAC

### Every API call returns `403` and UI forces redirect to `/profile`
- **Symptom:** Newly onboarded staff (`instructor`/`admin`) or reset accounts are immediately redirected to `/profile` and API calls return `403` with `code: "PASSWORD_CHANGE_REQUIRED"`.
- **Cause:** Intended behavior when `user.mustChangePassword === true`. `authmiddleware.js` only allows `GET /api/users/me`, `PUT /api/auth/change-password`, and `POST /api/auth/logout`, while `ProtectedRoute.jsx` redirects all other routes to `/profile`.
- **Fix:** Complete the password change on `/profile` using the temporary password (new password must differ from current password). Then log back in with the new password because `tokenVersion` increments on password change.

### Login returns `423 Account is temporarily locked`
- **Symptom:** Valid credentials return HTTP `423` with a `lockedUntil` timestamp.
- **Cause:** `authController.js` locks an account for `5 minutes` (`LOCK_TIME = 5 * 60 * 1000`) after `5` consecutive failed login attempts (`MAX_LOGIN_ATTEMPTS = 5`).
- **Fix:** Wait until `lockedUntil` passes and retry with the correct password (which automatically resets `loginAttempts` and `lockUntil`). If locked out in local dev, you can also clear `loginAttempts` and `lockUntil` in MongoDB manually.

### Password reset emails contain `http://localhost:3000/reset-password/...`
- **Symptom:** Reset link opens the wrong port/domain (404 / connection refused) instead of `http://localhost:5173`, `http://localhost`, or your production domain.
- **Cause:** `CLIENT_URL` is unset in `backend/.env`. `authController.js` falls back to `"http://localhost:3000"` for password-reset links (and `adminGovernanceHelper.js` falls back to `"http://localhost:5173"` for staff onboarding emails) when `process.env.CLIENT_URL` is empty.
- **Fix:** Set `CLIENT_URL` explicitly in `backend/.env` (e.g., `CLIENT_URL=http://localhost:5173` for Vite dev, `CLIENT_URL=http://localhost` for Docker Compose, or `CLIENT_URL=https://lms.example.com` in production) and restart the backend.

### Existing JWT returns `401 User recently changed password! Please log in again.`
- **Symptom:** Previously working API token suddenly fails with `401` right after logout, password reset, password change, or another session's action.
- **Cause:** `tokenVersion` mismatch (or `passwordChangedAt` newer than `iat`). Calling `POST /api/auth/logout`, `PUT /api/auth/change-password`, or `PUT /api/auth/reset-password/:token` increments `user.tokenVersion`, revoking all previously issued Bearer tokens.
- **Fix:** Sign in again (`POST /api/auth/login`) to obtain a fresh Bearer token. Also note that `lms_media` cookies expire after `300s` (5 minutes) and are refreshed automatically by the frontend when opening course media.

### No password reset or onboarding email arrives in development
- **Symptom:** `POST /api/auth/forgot-password` returns `200`, or admin creates staff, yet nothing hits your inbox.
- **Cause:** All four SMTP variables (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`) must be configured and valid. When `NODE_ENV` is `development` or `test`, `emailService.js` falls back to redacted mock logging instead of sending mail. Outside `development`/`test` (including `production` or unset `NODE_ENV`), incomplete SMTP configuration **fails closed with HTTP `503`**.
- **Fix:**
  - In `development`/`test`, inspect the backend logs for redacted dispatch confirmations (`emailType: 'password_reset'`, `'staff_onboarding'`, `'email_change'`, or `'email_changed_notice'`):
    ```bash
    docker compose logs backend | grep "MOCK"
    # Or local backend log file:
    Get-Content backend\logs\combined.log -Tail 50 | Select-String "MOCK"
    ```
  - For security, reset links, email-verification links, and temporary passwords are **redacted** from mock logs (the temporary password is shown once in the Admin UI modal). To test real reset/verification links end-to-end, configure a local SMTP catch-all (e.g., Mailpit/MailHog) or real SMTP credentials.

---

## 4. Frontend, Build, i18n & Windows

### `npm ci` fails in Docker or Linux CI after installing packages on Windows
- **Symptom:** GitHub Actions or `backend/Dockerfile` (`RUN npm ci --omit=dev`) fails with missing optional platform packages or lockfile mismatch errors.
- **Cause:** `package-lock.json` was generated on Windows/macOS and is missing Linux-specific resolution metadata or drifts from `package.json`.
- **Fix:** Regenerate `package-lock.json` using a Linux Node 22 container before committing:
  ```powershell
  # From backend/ or frontend/
  docker run --rm -v "${PWD}:/app" -w /app node:22-bookworm-slim npm install --package-lock-only
  ```
  *(See also [CONTRIBUTING.md](../CONTRIBUTING.md#cross-platform-package-lockjson) for dependency hygiene.)*

### Frontend CI fails on EN/AR translation key parity
- **Symptom:** CI job `Check EN/AR translation key parity` exits with code `1`, printing `{ missingInAr: [...], missingInEn: [...] }`.
- **Cause:** A translation key was added to `TRANSLATIONS.en` or `TRANSLATIONS.ar` in `frontend/src/i18n/translations.js` without its matching counterpart.
- **Fix:** Run the exact CI parity script locally from `frontend/` and add every missing key to both locales:
  ```powershell
  node --input-type=module -e "import { TRANSLATIONS } from './src/i18n/translations.js'; const en = Object.keys(TRANSLATIONS.en).sort(); const ar = Object.keys(TRANSLATIONS.ar).sort(); const missingInAr = en.filter((k) => !ar.includes(k)); const missingInEn = ar.filter((k) => !en.includes(k)); if (missingInAr.length || missingInEn.length) { console.error({ missingInAr, missingInEn }); process.exit(1); } console.log('i18n parity OK:', en.length, 'keys');"
  ```

### PowerShell 5.1 syntax error on `&&`
- **Symptom:** `The token '&&' is not a valid statement separator in this version.`
- **Cause:** Windows PowerShell 5.1 does not support bash/PowerShell 7 `&&` or `||` chaining.
- **Fix:** Use `;` and check `$?` or `$LASTEXITCODE`:
  ```powershell
  Set-Location backend; npm test
  ```

---

## 5. Backend Tests (Jest & `mongodb-memory-server`)

### Open handles or parallel worker crashes when running Jest directly
- **Symptom:** Running `npx jest` directly causes port/memory contention, hanging exits, or flaky replica set initialization across test files.
- **Cause:** Tests spin up `MongoMemoryServer` / `MongoMemoryReplSet` instances inside each suite.
- **Fix:** Always run via the npm scripts in `backend/package.json`, which include `--runInBand --forceExit`:
  ```powershell
  Set-Location backend
  npm test
  npm run test:coverage
  ```

### First-run `mongodb-memory-server` download hangs or times out
- **Symptom:** First `npm test` execution hangs on downloading the MongoDB binary or fails with a Jest hook timeout (`Exceeded timeout of 5000 ms for a hook`).
- **Cause:** `mongodb-memory-server` downloads a real MongoDB binary into its cache directory on the first run (requiring internet access and extra time on slower connections or Windows Defender scans).
- **Fix:**
  - Wait for the download to finish once (cached across subsequent runs) or ensure outbound HTTPS access to MongoDB binary mirrors is allowed.
  - On corporate proxies or offline hosts, pre-populate the cache or configure `MONGOMS_DOWNLOAD_URL` / `MONGOMS_SYSTEM_BINARY`.
  - If an individual run needs a longer startup timeout for `MongoMemoryReplSet`, retry once the binary is cached.

### `JWT_SECRET is not configured on the server` in custom test runs
- **Symptom:** Newly added tests or isolated runs return HTTP `500` on login, `protect`, or `/api/files/session`.
- **Cause:** `process.env.JWT_SECRET` was not initialized before importing `app.js` (matching how CI sets `JWT_SECRET=ci-test-jwt-secret`).
- **Fix:** Either set `JWT_SECRET` in the shell before running Jest or assign a fallback at the top of the test helper/file before `require('../../app')`:
  ```powershell
  $env:JWT_SECRET = "local-test-jwt-secret"; $env:NODE_ENV = "test"; npm test
  ```
