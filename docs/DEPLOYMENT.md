# Deployment & Operations Guide

Production and staging deployment guide for **Foundry LMS** (`HazemO7/LMS-Project-Full-Stack`), covering Docker Compose topology, environment configuration, MongoDB replica set (`rs0`) requirements, persistent media storage, coordinated backups, Nginx reverse proxying, observability, and CI/CD.

> Related docs: [Documentation Hub](./README.md) · [Architecture](./ARCHITECTURE.md) · [AWS Infrastructure](./AWS_INFRASTRUCTURE.md) · [API Reference](./API.md) · [Troubleshooting](./TROUBLESHOOTING.md) · [Security Policy](../SECURITY.md) · [Contributing](../CONTRIBUTING.md)

---

## 1. Production Docker Compose Topology

`docker-compose.yml` defines a three-service stack with a same-origin Nginx entry point, loopback-bound API port, MongoDB 6.0 single-node replica set (`rs0`), and two named persistent volumes:

```mermaid
flowchart LR
    Client["Browser / API Client"] -->|":80 (HTTP; terminate TLS in front)"| Nginx["mern_frontend (nginx:alpine)"]
    Nginx -->|"SPA static assets (/)"| Dist["/usr/share/nginx/html"]
    Nginx -->|"/api/* proxy_pass (unbuffered, 300s timeout)"| Backend["mern_backend (node:22-alpine, USER node)"]
    Loopback["Host Loopback (127.0.0.1:8000)"] -.->|"direct debug / health"| Backend
    Backend -->|":27017 (rs0 primary)"| Mongo["mern_mongodb (mongo:6.0, --replSet rs0)"]
    Backend --- MediaVol[("media_data (/usr/src/app/uploads)")]
    Mongo --- MongoVol[("mongo_data (/data/db)")]
```

Key container & network bindings from [`docker-compose.yml`](../docker-compose.yml):

| Service | Container | Image / Build | Host Port Binding | Volumes | Notes |
| --- | --- | --- | --- | --- | --- |
| `database` | `mern_mongodb` | `mongo:6.0` | `27017:27017` | `mongo_data:/data/db` | Starts with `--replSet rs0 --bind_ip_all`; healthcheck initiates `rs0` automatically and waits for `isWritablePrimary`. |
| `backend` | `mern_backend` | `./backend` (`node:22-alpine`) | `127.0.0.1:8000:8000` | `media_data:/usr/src/app/uploads` | Runs as non-root `USER node`; loads `./backend/.env`; waits for `database` `service_healthy`. |
| `frontend` | `mern_frontend` | `./frontend` (`nginx:alpine`) | `80:80` | — | Serves built Vite bundle (`dist/`) and reverse-proxies `/api/` to `http://backend:8000`. |

> [!WARNING]
> `docker-compose.yml` publishes MongoDB port `27017:27017` on all host interfaces by default for convenient local/hybrid development. On a public production server, bind it to loopback (`127.0.0.1:27017:27017`), remove the host port mapping altogether, or block TCP `27017` at the host/cloud firewall.

### Compose Startup & Lifecycle Commands

Prepare `backend/.env` first (never commit it):

```powershell
# PowerShell 5.1 (Windows)
Copy-Item backend\.env.example backend\.env
# Edit backend\.env with strong JWT_SECRET, ADMIN_PASSWORD, and production settings
docker compose up --build -d
docker compose ps
```

```bash
# Linux / macOS
cp backend/.env.example backend/.env
docker compose up --build -d
docker compose ps
```

Common lifecycle operations:

```bash
# Tail logs across services
docker compose logs -f backend frontend database

# Rebuild a single service without restarting MongoDB
docker compose up --build -d backend

# Stop containers while preserving mongo_data and media_data volumes
docker compose down
```

Note that `docker-compose.yml` sets explicit `environment:` overrides on `backend` that take precedence over `backend/.env`: `PORT=8000`, `DB_URL=mongodb://database:27017/lms`, `UPLOAD_ROOT=/usr/src/app/uploads`, and `TRUST_PROXY=1`.

---

## 2. Environment Variables Reference

All variables below are verified directly against `process.env.*` references in `backend/app.js`, `backend/src/**`, `backend/scripts/createAdmin.js`, and `import.meta.env.*` in `frontend/src/services/api.js`.

### Backend Variables (30 total)

| Variable | Required | Default in Code | Example / Compose Value | Purpose |
| --- | --- | --- | --- | --- |
| `PORT` | No | `3000` (`app.js`) | `8000` | HTTP listen port for Express (`docker-compose.yml` overrides to `8000`). |
| `DB_URL` | Yes* | None | `mongodb://localhost:27017/lms?directConnection=true` | Primary MongoDB connection URI (`docker-compose.yml` sets `mongodb://database:27017/lms`). |
| `MONGO_URI` | Alias* | None | `mongodb://localhost:27017/lms?directConnection=true` | Fallback alias checked by `app.js` if `DB_URL` is unset. **Note:** `backend/scripts/createAdmin.js` reads only `DB_URL`, not `MONGO_URI`. |
| `JWT_SECRET` | Yes | None | 64+ char random string | HS256 signing secret for Bearer auth JWTs (`1d`), `lms_media` HttpOnly cookie JWTs (`300s`), and S3 upload tickets. Login, `protect`, and media sessions fail with `500` if unset. |
| `NODE_ENV` | Recommended | Unset (non-prod) | `production` | Controls Winston log level (`info` in `production`, `debug` otherwise), CORS localhost allowlist, SMTP mock-fallback gate (allowed strictly in `development`/`test`), disables standalone MongoDB transaction fallback in `production`, and marks `lms_media` cookie `Secure` on HTTPS requests (`req.secure`). |
| `CLIENT_URL` | Production | Reset: `http://localhost:3000`; onboarding & email verify: `http://localhost:5173` | `https://lms.example.com` | Production CORS origin (`http://localhost` and `http://localhost:5173` are added only when `NODE_ENV !== "production"`) and base URL for password reset (`authController.js`), staff onboarding (`adminGovernanceHelper.js`), and email-change verification (`emailChangeService.js`) links. |
| `ADMIN_NAME` | First seed | None | `Admin` | Display name for the auto-seeded `super_admin` user. |
| `ADMIN_EMAIL` | First seed | None | `admin@lms.com` | Email for the auto-seeded (or promoted from `admin`) `super_admin` account. |
| `ADMIN_PASSWORD` | First seed | None | Strong unique password | Password hashed with bcrypt (cost `10`) when seeding `super_admin`. Rotate immediately after first login. |
| `UPLOAD_ROOT` | No | `/usr/src/app/uploads` | `/usr/src/app/uploads` | Root filesystem path for local protected media storage (`tmp/` and `files/` subdirectories) when `STORAGE_DRIVER=local`. |
| `STORAGE_DRIVER` | No | `local` | `local` or `s3` | Selects local POSIX disk storage (`local`) or direct-to-S3 presigned upload storage (`s3`). |
| `AWS_REGION` | When `s3` | None | `eu-central-1` | AWS region for the S3 client (required when `STORAGE_DRIVER=s3`). |
| `AWS_S3_BUCKET` | When `s3` | None | `my-lms-media-bucket` | Private S3 bucket holding `staging/` and `files/` prefixes (required when `STORAGE_DRIVER=s3`). |
| `S3_KEY_PREFIX` | No | `""` | `lms` | Optional prefix prepended before `staging/` and `files/` keys. |
| `S3_DELIVERY_MODE` | No | `hybrid` | `hybrid` / `redirect` / `proxy` | S3 read strategy for `GET /api/files/:id` (`hybrid`: `302` videos & public thumbnails; proxy PDFs, submissions, and non-public images). |
| `S3_PRESIGN_UPLOAD_TTL_SECONDS` | No | `300` | `300` | Presigned PUT URL lifetime in seconds (clamped to `60..3600`). |
| `S3_PRESIGN_READ_TTL_SECONDS` | No | `900` | `900` | Presigned GET URL lifetime in seconds (clamped to `60..3600`). |
| `AWS_S3_ENDPOINT` | No | None | `http://localhost:9000` | Optional S3-compatible endpoint (e.g., MinIO / LocalStack). |
| `AWS_S3_FORCE_PATH_STYLE` | No | `false` | `true` (MinIO) | Forces path-style addressing when `AWS_S3_ENDPOINT` is set. |
| `MONGO_MAX_POOL_SIZE` | No | `20` | `20` | Maximum Mongoose connection pool size per Node process (`backend/app.js`). |
| `LOG_TO_FILE` | No | `true` | `false` (read-only containers) | When `'false'`, omits rotating Winston file transports (`error.log`/`combined.log`) so `readonlyRootFilesystem = true` succeeds without `EROFS`. |
| `LOG_FORMAT` | No | `text` | `json` (CloudWatch Logs) | When `'json'`, emits ISO-8601 structured JSON without ANSI color codes on stdout (preserving `service: "lms-backend"`). |
| `TRUST_PROXY` | Behind proxy | `false` | `1` (Compose) or `loopback,uniquelocal` | Configures Express `trust proxy` via `parseTrustProxy` (`app.js`). Accepts `false`/`0`, `true`, positive integer hop counts (`1`, `2`, ...), or comma-separated Express presets (`loopback`, `linklocal`, `uniquelocal`). |
| `COOKIE_SECURE` | HTTPS | `false` | `true` (behind TLS) | When `'true'`, forces `Secure` attribute on the `lms_media` cookie even if `NODE_ENV !== 'production'`. Must remain `false` on plain HTTP. |
| `SMTP_HOST` | Optional | None | `smtp.example.com` | SMTP server hostname. All four of `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` must be set to enable real email delivery. |
| `SMTP_PORT` | Optional | None | `587` or `465` | SMTP port. Port `465` uses implicit TLS (`secure: true`); any other port requires STARTTLS (`requireTLS: true`). |
| `SMTP_USER` | Optional | None | `apikey` / SMTP username | SMTP authentication username. |
| `SMTP_PASS` | Optional | None | SMTP password / secret | SMTP authentication password. |
| `SMTP_FROM` | Optional | Per-email fallback | `"Foundry LMS" <noreply@example.com>` | Sender header. Defaults to `"LMS Support" <noreply@example.com>` (password reset) or `"Foundry LMS" <noreply@example.com>` (staff onboarding / email change / notice) if unset. |
| `GOOGLE_CLIENT_ID` | Optional | None | `your-client-id.apps.googleusercontent.com` | Google OAuth 2.0 Web Client ID enabling Sign in with Google and Profile linking when set (wired from SSM Parameter Store into ECS in production). |

\* Either `DB_URL` or `MONGO_URI` must be set for `app.js`. Set `DB_URL` explicitly if you also run `backend/scripts/createAdmin.js`.

### Frontend Variables (1 total)

| Variable | Required | Default in Code | Purpose |
| --- | --- | --- | --- |
| `VITE_API_URL` | No | `/api` | Build-time Vite env variable (`import.meta.env.VITE_API_URL || '/api'` in `frontend/src/services/api.js`, baked via `ARG VITE_API_URL=/api` in `frontend/Dockerfile`). Leave unset / `/api` so requests stay same-origin through Vite dev proxy (`5173`) or Nginx (`80`), ensuring HttpOnly `lms_media` cookies (`SameSite=Lax; Path=/api/files`) work seamlessly for `<video>` scrubbing and inline PDFs. |

---

## 3. MongoDB Replica Set (`rs0`) & Transaction Policy

Foundry LMS uses multi-document ACID transactions via `governanceLockService.js` (`withGovernanceLock` / `withSuperAdminLock` / `runOptionalTransaction`) to protect privileged RBAC/ownership mutations, course transfers, enrollment-fenced submission uploads, media attachment/deletion tombstones, and quiz/grading state changes.

- **Production (`NODE_ENV=production`)**: Standalone MongoDB fallback is **strictly disabled** (`canUseStandaloneForTopology()` and `canUseStandaloneForError()` both check `process.env.NODE_ENV !== "production"`). Running against a standalone `mongod` in production fails with:
  `Transaction numbers are only allowed on a replica set member or mongos`.
- **Non-production (`NODE_ENV !== "production"`)**: If a standalone topology or transaction-unsupported error is detected, `governanceLockService.js` logs a single warning and runs operations without an ACID transaction so local Windows `mongod` setups still work.
- **How Compose initializes `rs0`**:
  - `database` starts with `mongod --replSet rs0 --bind_ip_all`.
  - Its Docker healthcheck executes `mongosh` to check `rs.status()`. If error code `94` (`NotYetInitialized`) is returned, it runs:
    ```javascript
    rs.initiate({ _id: 'rs0', members: [{ _id: 0, host: 'database:27017' }] })
    ```
  - The container becomes `healthy` only after `db.hello().isWritablePrimary` is true.
- **Connecting from the host (Hybrid Mode)**: Because the replica set member hostname is `database:27017` inside Docker DNS, host tools (`node app.js`, MongoDB Compass, `mongosh`) should append `?directConnection=true`:
  ```text
  mongodb://localhost:27017/lms?directConnection=true
  ```

For external managed MongoDB (e.g., MongoDB Atlas or a self-managed replica set), supply the full replica set URI (`mongodb+srv://...` or `mongodb://host1,host2/lms?replicaSet=rs0`) in `DB_URL`.

---

## 4. Persistent Volumes & Coordinated Backup / Restore

Two named Docker volumes hold all durable state:

| Volume | Container Mount | Contents |
| --- | --- | --- |
| `mongo_data` | `/data/db` (`mern_mongodb`) | All 16 MongoDB collections, including `FileAsset` metadata (`storageKey`), `ConsumedUploadTicket`, `PendingDeletion` queue, `User`, `Course`, `Quiz`, `Submission`, `AuditLog`, and `PlatformSettings`. |
| `media_data` | `/usr/src/app/uploads` (`mern_backend`) | Local protected media blobs (`tmp/` staging directory and `files/` promoted UUID-keyed assets). |

> [!IMPORTANT]
> **Coordinate DB and disk backups together.** `FileAsset` documents in MongoDB reference files on disk by `storageKey`. If you restore a MongoDB snapshot newer than your `media_data` backup, requests return `404 File not found`. If you restore older MongoDB metadata over newer disk blobs, `mediaReaperService` will eventually delete unreferenced blobs in `files/` older than 1 hour (`ORPHAN_MAX_AGE_MS`). For maximum consistency, briefly stop `backend` during backup/restore (or take atomic filesystem + DB snapshots together).

### Backup Procedure (Linux / macOS / WSL / Docker host)

```bash
BACKUP_DIR="./backups/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR"

# 1. Pause writes so FileAsset metadata and files/ stay consistent
docker compose stop backend

# 2. Dump MongoDB (all collections in the lms database)
docker compose exec -T database mongodump --db lms --archive --gzip > "$BACKUP_DIR/mongo-lms.archive.gz"

# 3. Archive media_data volume
docker run --rm \
  -v "$(docker volume ls -q -f name=media_data | head -n 1):/uploads:ro" \
  -v "$(pwd)/$BACKUP_DIR:/backup" \
  alpine tar -czf /backup/media_data.tar.gz -C /uploads .

# 4. Resume API
docker compose start backend
```

*(Note: verify the exact Compose-prefixed volume name with `docker volume ls` — typically `<project_dir>_media_data`.)*

### Restore Procedure

```bash
BACKUP_DIR="./backups/<timestamp>"
MEDIA_VOL="<project_dir>_media_data"

docker compose stop backend

# 1. Restore MongoDB archive (replaces existing lms collections)
docker compose exec -T database mongorestore --drop --archive --gzip < "$BACKUP_DIR/mongo-lms.archive.gz"

# 2. Restore media_data contents and preserve node:node (1000:1000) ownership
docker run --rm \
  -v "${MEDIA_VOL}:/uploads" \
  -v "$(pwd)/$BACKUP_DIR:/backup:ro" \
  alpine sh -c "rm -rf /uploads/* && tar -xzf /backup/media_data.tar.gz -C /uploads && mkdir -p /uploads/tmp /uploads/files && chown -R 1000:1000 /uploads"

docker compose start backend
```

Verify post-restore health by checking `docker compose logs backend`, listing `/admin/courses`, and playing back an uploaded video/PDF.

### Backup & Restore Procedure (`STORAGE_DRIVER=s3`)

When `STORAGE_DRIVER=s3`, MongoDB backups alone do **not** protect media objects. Enable **S3 Versioning** on the media bucket and perform coordinated backups/restores:

1. **Backup:** Pause API writes, run `mongodump --db lms --archive --gzip > "$BACKUP_DIR/mongo-lms.archive.gz"`, and mirror the active prefix via `aws s3 sync "s3://<bucket>/<prefix>files/" "$BACKUP_DIR/s3-files/"`, then resume the backend.
2. **Restore (keep `backend` stopped until verified):** Restore MongoDB with `mongorestore --drop --archive --gzip`, then restore matching S3 objects via `aws s3 sync "$BACKUP_DIR/s3-files/" "s3://<bucket>/<prefix>files/"` (or recover the matching object versions from S3 Versioning). Confirm every `FileAsset.storageKey` exists under the configured `files/` prefix **before** restarting `backend`, otherwise `mediaReaperService` will sweep aged S3 objects absent from the restored database.

---

## 5. Non-Root Container & `UPLOAD_ROOT` Layout

[`backend/Dockerfile`](../backend/Dockerfile) uses a two-stage `node:22-alpine` build (`deps` runs `npm ci --omit=dev`; the runtime stage runs `apk upgrade --no-cache` and strips `npm`, `npx`, `corepack`, and `yarn` to satisfy Trivy `CRITICAL`/`HIGH` gates) and executes Node 22 as the unprivileged `node` user:

```dockerfile
RUN mkdir -p /usr/src/app/logs /usr/src/app/uploads/tmp /usr/src/app/uploads/files \
    && chown -R node:node /usr/src/app/logs /usr/src/app/uploads

ENV UPLOAD_ROOT=/usr/src/app/uploads
USER node
```

Directory contract inside `UPLOAD_ROOT` (managed by `backend/src/services/storageService.js`):

- `${UPLOAD_ROOT}/tmp/` — Multer streams incoming multipart uploads here (`<uuid>.tmp`). Failed or aborted uploads are cleaned up immediately; orphaned `.tmp` files older than `2 hours` are swept by `mediaReaperService`.
- `${UPLOAD_ROOT}/files/` — After magic-byte validation (`pdf`, `png`, `jpg`/`jpeg`, `webp`, `mp4`) and size checks against `PlatformSettings` (`maxVideoSizeMB` default `250`, max `2048`; `maxDocumentSizeMB` default `25`, max `250`; `maxImageSizeMB` default `10`, max `50`), files are atomically renamed (`fs.rename`) into `files/<uuid>.<ext>`.
- **Disk headroom guard**: `uploadPrecheckMiddleware.js` rejects uploads with HTTP `503` if free space on `UPLOAD_ROOT` drops below `256 MB` (`MIN_FREE_DISK_BYTES`).
- **Logs directory**: `/usr/src/app/logs` holds rotating Winston files (`error.log` and `combined.log`, `10 MB` max size, `5` tailable files each). If you bind-mount a host directory to `/usr/src/app/uploads` or `/usr/src/app/logs`, ensure UID/GID `1000:1000` (`node:node`) owns it and has write permissions.

### Optional AWS S3 Storage (`STORAGE_DRIVER=s3`)

When `STORAGE_DRIVER=s3`, the backend delegates uploads directly to a private S3 bucket and authenticates using the AWS SDK default credential chain (prefer an attached **IAM Role** on EC2/ECS/EKS instead of static access keys):

- **Bucket hardening:** Enable **Block All Public Access** and default **SSE-S3 (`AES256`)** encryption.
- **Key layout:** `staging/<uuid>.<ext>` (short-lived presigned browser `PUT` targets) and `files/<uuid>.<ext>` (promoted validated assets; optionally prefixed by `S3_KEY_PREFIX`).
- **IAM Role policy (least privilege):** Allow `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject` on `arn:aws:s3:::<bucket>/*` (or prefix-scoped: `arn:aws:s3:::<bucket>/staging/*` and `arn:aws:s3:::<bucket>/files/*` when `S3_KEY_PREFIX` is empty, or `arn:aws:s3:::<bucket>/lms/staging/*` and `arn:aws:s3:::<bucket>/lms/files/*` when `S3_KEY_PREFIX=lms`), plus `s3:ListBucket` on `arn:aws:s3:::<bucket>` (for `mediaReaperService` orphan scans).
- **CORS policy:** Allow `PUT`, `GET`, `HEAD` from the frontend origin (`CLIENT_URL`), with `AllowedHeaders: ["Content-Type", "Range", "x-amz-server-side-encryption"]` and `ExposeHeaders: ["ETag", "Content-Range", "Accept-Ranges"]`.
- **Lifecycle rules:** Expire objects under `staging/` (empty `S3_KEY_PREFIX`) or `<S3_KEY_PREFIX>/staging/` (e.g., `lms/staging/` when `S3_KEY_PREFIX=lms`) after `1 day`, and enable `AbortIncompleteMultipartUpload` after `1 day`. When **S3 Versioning** is enabled, also set `NoncurrentVersionExpiration` (`1 day`) and `ExpiredObjectDeleteMarker: true` on the `staging/` prefix rule so promoted or expired staging objects (including student submissions) are permanently purged without shortening retention on the final `files/` prefix.
- **Rollout & migration prerequisite:** Deploy direct-upload-compatible clients (checking `GET /api/files/config`, then using `presign` → S3 `PUT` → `complete`) before switching `STORAGE_DRIVER=s3`; legacy multipart routes intentionally return `400` in S3 mode. On **populated** installations, quiesce writes, drain all local `PendingDeletion` records, copy every file from `${UPLOAD_ROOT}/files/<storageKey>` to `s3://<bucket>/<S3_KEY_PREFIX/>files/<storageKey>` preserving basename and `Content-Type`, and verify counts match `FileAsset` before enabling `STORAGE_DRIVER=s3` (otherwise restrict switching to empty installations).
- **Media reaper behavior:** `mediaReaperService` skips local `tmp/` sweeping in S3 mode and reconciles `files/` orphans via paginated `ListObjectsV2`.

---

## 6. Nginx Reverse Proxy Contract

[`frontend/nginx.conf`](../frontend/nginx.conf) serves the compiled SPA and proxies `/api/` to `backend:8000`:

| Directive | Value | Why It Matters |
| --- | --- | --- |
| `resolver` | `127.0.0.11 valid=30s ipv6=off` + `set $backend_upstream http://backend:8000` | Resolves Docker's internal DNS dynamically so recreating `backend` does not leave Nginx pointing at a stale container IP. |
| `client_max_body_size` | `2055m` | Matches the maximum configurable `PlatformSettings.maxVideoSizeMB` (`2048 MB`) plus `1 MB` multipart overhead and extra headroom. |
| `proxy_request_buffering` | `off` | Streams large uploads directly to Express/Multer instead of buffering 2 GB files in Nginx temp storage. |
| `proxy_buffering` | `off` | Enables immediate low-latency `HTTP 206 Partial Content` video range streaming and streaming UTF-8 BOM CSV exports. |
| `proxy_http_version` | `1.1` | Clean HTTP/1.1 upstream connections for streaming and range requests. |
| `proxy_read_timeout`, `proxy_send_timeout`, `client_body_timeout` | `300s` | Prevents premature `504 Gateway Timeout` during slow multi-hundred-MB uploads or long downloads. |
| `Host`, `X-Real-IP`, `X-Forwarded-For`, `X-Forwarded-Proto` | Standard Nginx vars | Required for Express `trust proxy` (`TRUST_PROXY`), accurate per-IP rate limiting (`express-rate-limit`), and `req.secure` detection behind TLS. |
| `try_files` (`location /`) | `$uri $uri/ /index.html` | Serves client-side React Router paths (`/courses`, `/admin`, `/instructor`, `/reset-password/:token`, etc.) on full page reloads. |

If you place an outer TLS reverse proxy (Caddy, Traefik, Cloudflare, AWS ALB, host Nginx) in front of `mern_frontend`, preserve `X-Forwarded-For` and `X-Forwarded-Proto: https`, increase `TRUST_PROXY` to match the total proxy hop count (e.g., `2` for outer proxy -> `mern_frontend` -> `mern_backend`, or `loopback,uniquelocal`), and match the `2055m` body size and `300s` timeouts on the outer proxy as well.

---

## 7. HTTPS / TLS Production Checklist

Complete every item before exposing Foundry LMS to real users:

- [ ] **Terminate TLS** at an outer reverse proxy or load balancer with valid certificates and HTTP-to-HTTPS redirects.
- [ ] **Set `NODE_ENV=production`** in `backend/.env` (enforces MongoDB replica set transactions, sets Winston level to `info`, enables `req.secure`-aware cookies).
- [ ] **Set `COOKIE_SECURE=true`** when all traffic arrives over HTTPS so `lms_media` cookies carry the `Secure` flag.
- [ ] **Configure `TRUST_PROXY` accurately** (`1` for a single proxy hop, `2` for outer TLS proxy + `mern_frontend`, or `loopback,uniquelocal` for private proxy subnets) so `req.ip` and `req.secure` cannot be spoofed and rate limiting keys by real client IP.
- [ ] **Set `CLIENT_URL`** to the exact public HTTPS origin (e.g., `https://lms.example.com`) with no trailing slash so CORS and password reset links work properly.
- [ ] **Generate a strong `JWT_SECRET`** (at least 64 random hex/base64 characters). Never reuse example values.
- [ ] **Rotate the seeded `ADMIN_PASSWORD`** immediately after first login (and update or remove the default password from `.env` once seeded; `seedAdmin` skips creating a new `super_admin` if one already exists).
- [ ] **Restrict MongoDB port `27017`**: remove public exposure or restrict to loopback/private VPC firewall rules, and enable MongoDB authentication for non-isolated networks.
- [ ] **Verify `UPLOAD_ROOT` disk capacity & backups**: provision headroom above expected media volume (`uploadPrecheckMiddleware` enforces a `256 MB` minimum free space floor) and schedule coordinated `mongo_data` + `media_data` backups.
- [ ] **Configure SMTP** (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`) so password reset and staff onboarding emails are delivered instead of mock-logged.
- [ ] **Adjust `PlatformSettings` in `/admin`**: review `allowPublicRegistration`, `maxVideoSizeMB`, `maxDocumentSizeMB`, and `maxImageSizeMB`.

---

## 8. SMTP Email Configuration & Dev Fallback

Email delivery is handled by [`backend/src/services/emailService.js`](../backend/src/services/emailService.js) using Nodemailer for 4 email types (`sendPasswordResetEmail`, `sendStaffOnboardingEmail`, `sendEmailChangeVerificationEmail`, and `sendEmailChangedNoticeEmail`):

- **Enabled only when all 4 credentials are non-empty and valid**: `SMTP_HOST`, `SMTP_PORT` (integer `1..65535`), `SMTP_USER`, and `SMTP_PASS`.
- **TLS behavior**:
  - `SMTP_PORT=465` → implicit TLS (`secure: true`, `requireTLS: false`).
  - Any other port (e.g., `587`) → STARTTLS required (`secure: false`, `requireTLS: true`).
- **Sender address**: `SMTP_FROM` (falls back to `"LMS Support" <noreply@example.com>` for password resets and `"Foundry LMS" <noreply@example.com>` for staff onboarding, email-change verification, and email-changed notices).
- **Development/test mock fallback (fail-closed elsewhere)**: When SMTP config is missing/invalid, mock fallback is allowed **strictly** when `NODE_ENV` is `development` or `test`, logging redacted metadata via Winston (`emailType: 'password_reset' | 'staff_onboarding' | 'email_change' | 'email_changed_notice'`) without plaintext reset/verification URLs, tokens, or temporary passwords. Outside `development`/`test` (including `production` or unset `NODE_ENV`), `emailService.js` **fails closed with HTTP `503 Email service temporarily unavailable`**.
- **SMTP outage behavior**: Failed `sendMail` calls log the error and return HTTP `503 Email service temporarily unavailable`. Password resets roll back reset token fields, and email-change requests conditionally roll back pending email state on send failure.

---

## 9. Database Seeding & Admin Bootstrap

On every startup, `backend/app.js` connects to MongoDB and runs `seedAll()` (`backend/src/seed/index.js`), which executes sequentially:

1. **`seedAdmin()`** ([`backend/src/seed/adminSeeder.js`](../backend/src/seed/adminSeeder.js)):
   - If any `role: "super_admin"` user exists, exits without changes.
   - Reads `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`. Skips if any are missing.
   - If a user with `ADMIN_EMAIL` already exists with `role: "admin"`, promotes that account to `super_admin` (`isActive: true`).
   - Otherwise creates the `super_admin` user (`mustChangePassword: false`).
2. **`seedCourses()`** ([`backend/src/seed/courseSeeder.js`](../backend/src/seed/courseSeeder.js)):
   - Runs inside `runOptionalTransaction(...)`.
   - If courses already exist, backfills missing `status` fields to `"published"` and repairs any missing `module.course` / `lesson.module` links.
   - On an empty database, inserts 7 published demo courses (the first populated with 2 modules and 3 placeholder YouTube lessons) assigned to the first `instructor`, `super_admin`, or `admin` user found.

### Manual Admin Bootstrap (`scripts/createAdmin.js`)

Use [`backend/scripts/createAdmin.js`](../backend/scripts/createAdmin.js) to manually bootstrap or promote the owner account (e.g., if `ADMIN_*` vars were absent on initial boot):

```bash
# Inside running Docker backend container
docker compose exec backend node scripts/createAdmin.js

# Or locally from backend/ (note: requires DB_URL, not MONGO_URI)
cd backend
node scripts/createAdmin.js
```

Behavior: connects strictly to `process.env.DB_URL`, looks up `ADMIN_EMAIL`, promotes an existing `admin` to `super_admin` (`isActive: true`), exits silently if a `super_admin` with that email already exists, or creates a new `super_admin` using `ADMIN_NAME` and `ADMIN_PASSWORD`.

---

## 10. Observability, Logging & Graceful Shutdown

### Winston Logs (`backend/src/utils/logger.js`)

- **Levels**: `info` when `NODE_ENV=production`, `debug` otherwise.
- **Outputs**:
  - `backend/logs/error.log` (`error` level only, `10 MB` max size, `5` rotated tailable files; omitted when `LOG_TO_FILE=false`).
  - `backend/logs/combined.log` (all logs at current level, `10 MB` max size, `5` rotated tailable files; omitted when `LOG_TO_FILE=false`).
  - Console stdout/stderr (enabled in both dev and prod; emits ISO-8601 JSON with `service: "lms-backend"` and zero ANSI codes when `LOG_FORMAT=json`).
- **Request Correlation** (`backend/src/middleware/requestLogger.js`):
  - Every request receives a UUID (`req.id = crypto.randomUUID()`), logged in Morgan HTTP entries and propagated to auth, RBAC, stream, and upload error logs:
    ```text
    :client-ip - :user-id [:id] ":method :cleanUrl HTTP/:http-version" :status :res[content-length] - :response-time ms
    ```
  - Static `/favicon.ico` and health probes (`/api/health`, `/api/health/ready`, including query strings) are skipped.
- **Sensitive Data Redaction**:
  - [`sanitizeUrlForLog.js`](../backend/src/utils/sanitizeUrlForLog.js) strips query strings (`?...`) and replaces `/reset-password/<token>` and `/verify-email/<token>` with `[REDACTED]` in HTTP logs, auth error logs, and `mustChangePassword` checks.
  - `requestLogger.js` additionally scrubs `authorization` and `cookie` header patterns (`authorization=[REDACTED]`, `cookie=[REDACTED]`).

### Log Inspection Commands

```bash
# Follow backend container logs (last 100 lines)
docker compose logs -f --tail=100 backend

# Filter by request UUID
docker compose logs backend | grep "<request-id>"

# Inspect log files inside the backend container
docker compose exec backend ls -lh /usr/src/app/logs
docker compose exec backend tail -n 50 /usr/src/app/logs/error.log
```

```powershell
# PowerShell 5.1 filtering
docker compose logs --tail=200 backend | Select-String "error|MOCK|Media reaper"
```

### Graceful Shutdown & Media Reaper

- When MongoDB connects cleanly, `backend/app.js` starts `mediaReaperService.startMediaReaper()`, which runs every `15 minutes` under the `media_reaper` lease lock (`60s` TTL) to:
  1. Sweep expired `tmp/` files (`> 2 hours`),
  2. Claim and delete stale unattached `pending` `FileAsset` records (`> 24 hours`),
  3. Recover unqueued `deleting` assets (`> 60 seconds`),
  4. Retry due `PendingDeletion` tombstones,
  5. Remove orphaned files in `files/` not referenced in `FileAsset` or `PendingDeletion` (`> 1 hour`).
- On startup, `backend/app.js` sets `keepAliveTimeout = 70000` and `headersTimeout = 71000` (`> 65s` ALB idle timeout) and exits with code `1` if the initial `DBconnected()` call fails (enabling container orchestrator rollback).
- On `SIGTERM` or `SIGINT`, `app.js` runs a re-entrancy-guarded async shutdown (`40s` unref'd force-exit timer, matched by `stop_grace_period: 45s` in `docker-compose.yml`): flips `/api/health` and `/api/health/ready` to `503 shutting_down`, calls `mediaReaperService.stopMediaReaper()`, waits `5s` for load-balancer deregistration propagation, awaits `server.close()` (calling `closeIdleConnections()`), closes Mongoose, and exits cleanly.

---

## 11. CI/CD Pipeline Overview

> For the full AWS `eu-central-1` architecture, animated data-flow diagram, Terraform module reference, IAM/OIDC boundary details, and step-by-step AWS bootstrap/deployment/teardown runbook, see [`docs/AWS_INFRASTRUCTURE.md`](./AWS_INFRASTRUCTURE.md) and [`infra/README.md`](../infra/README.md).

Automated application checks, infrastructure security gates, and keyless AWS deployments run through GitHub Actions (using OIDC role assumption — zero static AWS keys):

| Workflow / Config | Trigger | Jobs & Checks |
| --- | --- | --- |
| [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) | Push / PR to `main` | **Backend Tests** (`node 22`, `npm ci`, `JWT_SECRET=ci-test-jwt-secret`, `NODE_ENV=test`, `npm run test:coverage` -> Codecov upload flag `backend`). **Frontend Lint, Build & i18n Parity** (`node 22`, `npm ci`, `npm run lint`, `npm test`, `npm run build`, EN/AR key parity script against `frontend/src/i18n/translations.js`). |
| [`.github/workflows/docker-image.yml`](../.github/workflows/docker-image.yml) | Push / PR to `main` | Builds both `./backend/Dockerfile` (`lms-backend:<timestamp>`) and `./frontend/Dockerfile` (`lms-frontend:<timestamp>`) to verify container builds remain green. |
| [`.github/workflows/infra-ci.yml`](../.github/workflows/infra-ci.yml) | PR to `main` touching `infra/**`, `.tflint.hcl`, `.checkov.yaml`, or itself | **Static Analysis & Security Scan** (`terraform fmt -check`, `validate`, `tflint`, Checkov against `.checkov.yaml`). **Read-Only Plan** (same-repo PR guard, OIDC `foundry-lms-github-plan-role`, `terraform plan -lock=false` with raw stdout hidden from public logs and redacted add/change/replace/destroy counts posted as a sticky PR comment). |
| [`.github/workflows/infra-apply.yml`](../.github/workflows/infra-apply.yml) | Manual `workflow_dispatch` (`action`: `apply`/`destroy`, `ecs_min_capacity`: `0`/`1`) | Gated by GitHub Environment **`production`** (Required Reviewers + branch restricted to `main`) and isolated concurrency group `foundry-lms-infra`. Assumes OIDC `foundry-lms-github-infra-apply-role` (bounded by bootstrap-owned IAM Permissions Boundaries) to apply or destroy `infra/environments/prod/`. On `apply`, compares the live ECS service's adopted base revision against the latest `foundry-lms-backend-base` revision and flags when a `Deploy App` dispatch is required. On `destroy`, runs a fail-fast pre-destroy check to verify out-of-band SES SMTP access keys have already been deleted locally (`aws iam delete-access-key --user-name foundry-lms-ses-smtp-user --access-key-id <ACCESS_KEY_ID>`) before touching any AWS resources, and emits a recovery reminder if `terraform destroy` fails on `DependencyViolation`. |
| [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) | Push to `main` / manual `workflow_dispatch` (optional `desired_count`) | Isolated concurrency group `foundry-lms-deploy` (always builds both backend & frontend; no `environment:` block so OIDC `sub` stays `ref:refs/heads/main`). **Credential-free build jobs (`contents: read` only):** `backend-build` builds the Docker image, enforces Trivy (`CRITICAL,HIGH`, `ignore-unfixed: true`), and uploads a 1-day archive; `frontend-build` runs in parallel (`VITE_API_URL=/api`) and uploads `frontend/dist`. **OIDC deploy jobs:** `backend-deploy` pushes/resolves the immutable `@sha256` digest (re-scanning reused digests), renders Terraform's base family (`foundry-lms-backend-base`) into `foundry-lms-backend` with a `com.foundry-lms.base-task-definition` container label, waits for `services-stable`, verifies `PRIMARY` `taskDefinition` + `rolloutState == COMPLETED`, and warns if a newer base revision appeared mid-rollout. `frontend-deploy` runs only after `backend-deploy` succeeds, syncing the SPA to private S3 in 3-step cache-control order (`assets/` immutable without `--delete`, root files `max-age=300`, `index.html` `no-store`). **Smoke:** verifies `/courses` always and gates the 4 API assertions on non-zero effective ECS task count (`6 x 10s` retries). |
| [`.github/workflows/release.yml`](../.github/workflows/release.yml) & [`.github/release.yml`](../.github/release.yml) | Push of SemVer tag `v*` / manual `workflow_dispatch` (`tag`) | Validates SemVer tag format, checks release idempotency, extracts matching release notes from [`CHANGELOG.md`](../CHANGELOG.md), and publishes a GitHub Release (`--verify-tag`, `--latest` or `--prerelease`, `--generate-notes` using `.github/release.yml` categories). |
| [`codecov.yml`](../codecov.yml) | Upload from `ci.yml` | Tracks `backend/` coverage (`range: "60...90"`, `carryforward: true`, informational project/patch checks, ignores `backend/src/tests/**`, `backend/scripts/**`, `frontend/dist/**`). |

### AWS GitHub Actions Configuration Checklist

- **Repository Variables (`Settings → Secrets and variables → Actions → Variables`):** `AWS_REGION`, `TF_STATE_BUCKET`, `OIDC_PLAN_ROLE_ARN`, `OIDC_INFRA_APPLY_ROLE_ARN`, `OIDC_APP_DEPLOY_ROLE_ARN`, `ECR_REPOSITORY`, `ECS_CLUSTER`, `ECS_SERVICE`, `ECS_BASE_TASK_FAMILY`, `ECS_TASK_FAMILY`, `ECS_CONTAINER_NAME`, `SPA_BUCKET`, `CF_URL`, `TF_VAR_alert_email`, `TF_VAR_ses_sender_identity`, `TF_VAR_backend_image_tag`. *(Do **not** store a persistent `TF_VAR_ecs_min_capacity` variable.)*
- **GitHub Environment `production`:** Require manual reviewer approval and restrict deployment branches to `main` only.
- **Branch Protection (`main`):** Require status checks `Backend Tests`, `Frontend Lint, Build & i18n Parity`, and `build` *(do not require path-filtered `infra-ci.yml`)*.
