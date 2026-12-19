# LMS Full-Stack Platform

[![codecov](https://codecov.io/gh/HazemO7/LMS-Project-Full-Stack/graph/badge.svg)](https://codecov.io/gh/HazemO7/LMS-Project-Full-Stack)
[![License: All Rights Reserved](https://img.shields.io/badge/License-All%20Rights%20Reserved-red.svg)](./LICENSE)

A modern, full-stack Learning Management System (LMS) built with a Node.js 22 / Express 5 / MongoDB (Mongoose 9) REST API and a React 19 / Vite 8 / Tailwind CSS v4 frontend client supporting 4-tier RBAC governance, protected media streaming, auto-graded quizzes, assignments, unified course progress, Instructor Studio, course gradebook, and streaming CSV export.

---

## Features

- **Authentication & Security**: JWT-based registration, login, soft logout (`tokenVersion` revocation), password change, forced password rotation (`mustChangePassword`), and forgot/reset password flow (SHA-256 hashed 15-minute tokens) with `bcrypt` hashing (10 rounds, 72-byte UTF-8 ceiling), account lockout (5 attempts / 5 minutes), `helmet`, CORS allowlist, `cookie-parser`, and `express-rate-limit`.
- **4-Tier RBAC & Governance**: Differentiated permissions for `super_admin`, `admin`, `instructor`, and `student` roles, plus the `/admin` Governance Console, singleton `PlatformSettings` (registration toggle and per-kind upload limits), course ownership transfer, immutable `AuditLog` tracking, and lease-fenced `GovernanceLock` ACID transactions.
- **Curriculum & Course Status Lifecycle**: Full CRUD for Courses (`draft` / `published` / `archived`), Modules, and Lessons (supporting Markdown notes rendered with `react-markdown` + `remark-gfm`, YouTube embeds, uploaded videos, attachments, and `http:`/`https:` `externalLinks`) guarded by `courseOwnershipGuard`, `curriculumReadGuard`, and `enrollmentGuard`.
- **Protected Media Storage & HTTP `206` Range Streaming**: Multer disk uploads with magic-byte validation (rejecting SVG/XML/OOXML), `FileAsset` (`pending` / `attached` / `deleting`) lifecycle, course-scoped HttpOnly `lms_media` cookie sessions (`POST /api/files/session`, 5-min TTL, max 8 grants), public published course thumbnails, private student submission isolation, HTTP `206`/`416` Range streaming, PDF CSP headers, RFC 5987 `?download=1` attachments, and `PendingDeletion` tombstones reaped every 15 minutes by `mediaReaperService`.
- **Auto-Graded Quizzes, Assignments & Unified Course Progress**: Timed or untimed quizzes (`single_choice`, `multiple_choice`, `true_false`) with server-calibrated countdown, 30s grace window, lazy expiry, `hasAttempts` structural locking, and `canRevealAnswers` gating; assignments with up to 5 deduplicated private submission files, deadline enforcement, and `resubmit_requested` grading loops; and additive unified `/api/courses/:id/progress` aggregating lessons, quizzes, and assignments.
- **Instructor Studio, Gradebook & Streaming UTF-8 BOM CSV Export**: `/instructor` studio dashboard KPIs (`scope=mine|all`), paginated managed courses, and oldest-first pending grading queue with assignment deep-linking; paginated course gradebook matrix, student "My Grades" summary, and batched streaming UTF-8 BOM CSV export with formula-injection neutralization (capped at 5,000 enrollments).
- **Bilingual EN/AR RTL & Dark Study Mode**: Full English (LTR) and Arabic (RTL, default) localization with 889 translation keys at 100% EN/AR parity, Arabic/English pluralization (`COUNT_FORMS`), server error translation (`translateServerError`), light/dark study theme (`ThemeProvider`), accessible toast notifications (`ToastProvider`, max 4), React Hook Form, Joi validation, and Morgan + Winston logging.
- **Automated Database Seeding**: Idempotently creates or promotes the initial `super_admin` account and seeds 7 demo courses (with modules and lessons on the first course) plus link/status backfill on startup.

---

## Tech Stack

### Frontend
- **Framework & Build**: React 19 + Vite 8
- **Styling & Icons**: Tailwind CSS v4 (`@tailwindcss/vite`) & Phosphor Icons (`@phosphor-icons/react`)
- **Routing, Forms & Markdown**: React Router DOM 7, React Hook Form 7, `react-markdown`, `remark-gfm`

### Backend
- **Runtime & Framework**: Node.js 22 (LTS) + Express 5
- **Database**: MongoDB 6.0 replica set (`rs0`) via Mongoose 9
- **Security, Uploads & Validation**: `jsonwebtoken`, `bcrypt`, `joi`, `helmet`, `cors`, `cookie-parser`, `express-rate-limit`, `multer`
- **Email & Logging**: `nodemailer` (with automatic console/log mock fallback when SMTP is unset), `morgan`, `winston`

### Testing & Quality
- **Backend Tests**: Jest 30, Supertest 7, `mongodb-memory-server` 11
- **Linting & Coverage**: ESLint 9, Codecov (`codecov.yml`)

### Infrastructure
- **Containerization & Proxy**: Docker & Docker Compose (`mongo:6.0` `rs0`, non-root Node 22 Alpine backend, Nginx Alpine reverse proxy & SPA server)

---

## Documentation

Start at the central [Documentation Hub](./docs/README.md) for the complete index including all subdirectory READMEs and historical phase design specs.

| Document | Description |
| :--- | :--- |
| [docs/README.md](./docs/README.md) | Central documentation index linking all guides, design specs, and package/subsystem READMEs |
| [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) | Topology diagrams, 4-tier RBAC matrix, all 15 Mongoose models, core workflow sequences, and frontend architecture |
| [docs/API.md](./docs/API.md) | Full REST API reference (all 10 mounted routers + 3 direct endpoints), schemas, rate limits, status codes, and `curl` examples |
| [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) | Production Docker Compose, `rs0` replica set, `media_data` backup/restore, Nginx contract, HTTPS/TLS checklist, and CI/CD |
| [docs/TROUBLESHOOTING.md](./docs/TROUBLESHOOTING.md) | Symptom → Cause → Fix runbook for Docker, MongoDB, uploads/streaming, auth/RBAC, i18n, Windows PowerShell, and tests |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | Local dev workflows, PR/CI standards, EN/AR parity check, cross-platform lockfiles, and documentation rules |
| [SECURITY.md](./SECURITY.md) | Security controls, auth/lockout constants, rate limiters, upload/media safety, production checklist, and disclosure policy |
| [backend/README.md](./backend/README.md) | Backend package contract, `app.js` wiring, `Dockerfile`, scripts, and invariants |
| [frontend/README.md](./frontend/README.md) | Frontend package contract, Vite proxy, `nginx.conf`, `Dockerfile`, and `.env.example` |
| [implementation_plan.md](./implementation_plan.md) | Historical engineering plan (Phases 1–4 / PRs #1–#15) alongside [phase-2-media.md](./docs/designs/phase-2-media.md), [phase-3-assessments.md](./docs/designs/phase-3-assessments.md), and [phase-4-instructor-gradebook.md](./docs/designs/phase-4-instructor-gradebook.md) |

---

## Project Structure

```text
LMS-Project-Full-Stack/
├── .github/workflows/       # CI (ci.yml) and Docker build (docker-image.yml) workflows
├── docs/                    # Architecture, API, Deployment, Troubleshooting, and Hub README
│   └── designs/             # Phase 2, Phase 3, and Phase 4 design specifications
├── codecov.yml              # Codecov thresholds, backend flag, and ignore rules
├── CONTRIBUTING.md          # Contributor guidelines and verification commands
├── docker-compose.yml       # Orchestrates MongoDB rs0, backend API, and Nginx frontend
├── implementation_plan.md   # Historical engineering plan (Phases 1–4)
├── LICENSE                  # All Rights Reserved license
├── README.md                # This file
├── SECURITY.md              # Security controls and responsible disclosure policy
├── backend/                 # Express 5 REST API (Node 22)
│   ├── app.js               # Server entry point, middleware, mounted routers, reaper lifecycle
│   ├── Dockerfile           # node:22-alpine non-root (USER node) container
│   ├── .env.example         # Backend environment variable template
│   ├── package.json         # Scripts: start, dev, test, test:coverage
│   ├── README.md            # Backend package README
│   ├── scripts/
│   │   └── createAdmin.js   # Standalone CLI super_admin creation/promotion script
│   └── src/
│       ├── controllers/     # 13 HTTP controllers (+ legacy validation/authvalidation.js)
│       ├── middleware/      # 7 modules (auth, ownership/enrollment guards, upload precheck, rate limiters, logging, error handler)
│       ├── models/          # 15 Mongoose models (Assignment, AuditLog, Course, Enrollment, FileAsset, GovernanceLock, Lesson, Module, PendingDeletion, PlatformSettings, Progress, Quiz, QuizAttempt, Submission, User)
│       ├── routes/          # 11 route modules (10 mounted + legacy unmounted progressRoutes.js)
│       ├── seed/            # 3 idempotent seeders (index.js, adminSeeder.js, courseSeeder.js)
│       ├── services/        # 23 domain services (governance, curriculum, media, assessments, instructor, gradebook)
│       ├── tests/           # 9 Jest + Supertest integration suites (+ helpers/ with 5 fixture modules)
│       ├── utils/           # 8 utilities (AppError, catchAsync, csvExportUtils, logger, passwordUtils, rangePrevalidation, sanitizeUrlForLog, urlValidator)
│       └── validators/      # 5 Joi body schemas & Express 5-safe pure query parsers
└── frontend/                # React 19 + Vite 8 SPA
    ├── Dockerfile           # Multi-stage node:22-alpine build -> nginx:alpine runtime
    ├── .env.example         # Optional frontend environment variable template
    ├── eslint.config.js     # ESLint 9 flat config
    ├── nginx.conf           # Reverse proxy (/api/) and SPA fallback config
    ├── package.json         # Scripts: dev, build, lint, preview
    ├── README.md            # Frontend package README
    ├── vite.config.js       # Vite 8 config with /api dev proxy to http://localhost:8000
    └── src/
        ├── App.jsx          # Provider stack and eager/lazy route definitions
        ├── index.css        # Tailwind v4 theme tokens, dark mode & RTL rules
        ├── main.jsx         # React root mount
        ├── assets/          # 4 static image/SVG assets
        ├── components/      # 11 shared components + 9 subpackages: admin/, assignment/, course/, gradebook/, instructor/, media/, profile/, quiz/, ui/
        ├── context/         # 8 files (Auth, Language, Theme, and Toast contexts/providers)
        ├── hooks/           # 2 files (useMediaSession.js, mediaSessionQueue.js)
        ├── i18n/            # translations.js (889 EN/AR keys, pluralization, error mapping)
        ├── pages/           # 13 route-level page components
        ├── services/        # api.js (defaults BASE_URL to import.meta.env.VITE_API_URL || '/api')
        └── utils/           # 3 helpers (passwordRules.js, roleUtils.js, youtube.js)
```

---

## Prerequisites

Choose either **Docker** (recommended) or **Local Development**:

- **For Docker**:
  - [Docker Desktop](https://www.docker.com/get-started) (with Docker Compose v2)
- **For Local Development (without Docker)**:
  - [Node.js](https://nodejs.org/) **v20.19+** or **v22.12+** (**v22 LTS** recommended; matches Dockerfiles and CI)
  - `npm` (v10+)
  - A MongoDB replica set (Atlas, the supplied Docker Compose `rs0` container, or a local replica set). Governance, curriculum, and production operations require transactions (`NODE_ENV=production` strictly prohibits standalone fallback). When connecting from the host to the Compose database, append `?directConnection=true` to the localhost URI.

---

## Quick Start (Docker — Recommended)

1. **Clone the repository**
   ```bash
   git clone https://github.com/HazemO7/LMS-Project-Full-Stack.git
   cd LMS-Project-Full-Stack
   ```

2. **Create `backend/.env` (Required before running Docker Compose)**
   `docker-compose.yml` loads environment variables from `./backend/.env`.

   **macOS / Linux / Git Bash:**
   ```bash
   cp backend/.env.example backend/.env
   ```

   **Windows PowerShell:**
   ```powershell
   Copy-Item backend\.env.example backend\.env
   ```

   Edit `backend/.env` and replace `JWT_SECRET` with a strong random secret and set a unique `ADMIN_PASSWORD`. Set `CLIENT_URL=http://localhost` so password-reset and onboarding links target port `80`.

3. **Build and start all containers**
   ```bash
   docker compose up -d --build
   ```

   This automatically:
   - Starts MongoDB 6.0 (`mern_mongodb`) as single-node replica set `rs0` with persistent storage (`mongo_data:/data/db`)
   - Waits for the health check to initiate `rs0` and elect a writable primary
   - Starts the Express API (`mern_backend`, non-root `USER node`) connected to `mongodb://database:27017/lms` with `UPLOAD_ROOT=/usr/src/app/uploads` (persisted in the `media_data` volume), `TRUST_PROXY=1`, and host binding `127.0.0.1:8000:8000`
   - Seeds the default `super_admin` user and 7 demo courses if the database is empty
   - Builds and serves the React app (`mern_frontend`) via Nginx on port `80`, proxying `/api/` same-origin to `http://backend:8000`

4. **Access the application**
   - **Frontend App (same-origin `/api` proxy)**: [http://localhost](http://localhost) (Port `80`)
   - **Backend API (localhost-only)**: [http://127.0.0.1:8000/api/courses](http://127.0.0.1:8000/api/courses) (Port `8000`)
   - **MongoDB**: `localhost:27017` (use `?directConnection=true` from host tools)

5. **Useful Docker commands**
   ```bash
   docker compose ps                 # Check container status
   docker compose logs -f backend    # View backend, seeding & mock email logs
   docker compose down               # Stop containers (preserves mongo_data & media_data)
   docker compose down -v            # Stop containers and wipe database + media volumes
   ```

---

## Hybrid Mode (Docker MongoDB + Local Dev Servers)

Best for active development with hot-reloading (`nodemon` + Vite HMR) without installing MongoDB locally:

1. **Start only the MongoDB container** (from `LMS-Project-Full-Stack/`):
   ```bash
   docker compose stop backend frontend   # only needed if the full Docker stack was running
   docker compose up -d database
   ```

2. **Configure and start the backend locally** (Terminal 1):
   ```bash
   cd backend
   npm install
   cp .env.example .env   # PowerShell: Copy-Item .env.example .env
   npm run dev
   ```
   *(Ensure `DB_URL=mongodb://localhost:27017/lms?directConnection=true`, `CLIENT_URL=http://localhost:5173`, `TRUST_PROXY=false`, and a writable local `UPLOAD_ROOT`, e.g. `./uploads`, in `backend/.env`.)*

3. **Start the frontend locally** (Terminal 2):
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   Vite (`frontend/vite.config.js`) proxies `/api` to `http://localhost:8000`, so `frontend/src/services/api.js` uses same-origin `/api` by default—ensuring HttpOnly `lms_media` cookies work for videos, PDFs, and images.

4. **Access the application**:
   - **Frontend App**: [http://localhost:5173](http://localhost:5173)
   - **Backend API**: [http://localhost:8000/api/courses](http://localhost:8000/api/courses)

---

## Local Development (Without Docker)

> **Note**: If the Docker stack is running, stop `backend` and `frontend` first so ports `8000` and `80` are free (`docker compose stop backend frontend`).

### 1. Start MongoDB
Start a local MongoDB replica set (or use `docker compose up -d database` or a MongoDB Atlas URI in `DB_URL`).

### 2. Backend Setup
```bash
cd backend
npm install
cp .env.example .env   # PowerShell: Copy-Item .env.example .env
```
Update `backend/.env` (at minimum set a strong `JWT_SECRET`, `CLIENT_URL=http://localhost:5173`, `TRUST_PROXY=false`, and a writable `UPLOAD_ROOT` such as `./uploads`), then start the API:
```bash
npm run dev     # nodemon auto-reload
# or
npm start       # node app.js
```

### 3. Frontend Setup
Open a new terminal:
```bash
cd frontend
npm install
npm run dev
```
The Vite dev server runs at [http://localhost:5173](http://localhost:5173) and proxies `/api` same-origin to `http://localhost:8000` (matching the `BASE_URL` default of `'/api'` in `frontend/src/services/api.js`).

Available frontend scripts:
- `npm run dev` — Start Vite development server
- `npm run build` — Build production bundle into `frontend/dist`
- `npm run preview` — Preview the production build locally
- `npm run lint` — Run ESLint

---

## Environment Variables

### Backend (`backend/.env` — 17 variables)

| Variable | Required | Default / Example | Description |
| :--- | :--- | :--- | :--- |
| `PORT` | No (Recommended) | `8000` (code fallback `3000`) | Port the Express API listens on. Keep `8000` for Docker Compose and Vite proxy defaults. |
| `DB_URL` | Yes | `mongodb://localhost:27017/lms?directConnection=true` | MongoDB connection string. Compose overrides to `mongodb://database:27017/lms`. |
| `MONGO_URI` | Optional alias | — | Fallback alias read by `app.js` only when `DB_URL` is unset (`scripts/createAdmin.js` reads `DB_URL` only). |
| `JWT_SECRET` | Yes | *(generate a strong random secret)* | Secret key used to sign and verify bearer auth JWTs and HS256 `lms_media` cookie JWTs. |
| `CLIENT_URL` | Recommended | `http://localhost:5173` (local) / `http://localhost` (Docker) | Added to the CORS allowlist and used in email links (`authController.js` falls back to `http://localhost:3000`; `adminGovernanceHelper.js` falls back to `http://localhost:5173`). |
| `NODE_ENV` | Recommended | `development` / `production` | Controls Winston level (`info` in prod, `debug` otherwise), `errorMiddleware` stack traces, prod HTTPS cookie default, and forbids standalone transaction fallback in `production`. |
| `TRUST_PROXY` | Recommended | `1` (`.env.example` / Compose); code fallback `false` | Passed through `app.parseTrustProxy`: accepts `false`/`0`, `true`, positive integer hop count, or Express presets (`loopback`, `linklocal`, `uniquelocal`). |
| `COOKIE_SECURE` | Recommended | `false` | Sets `Secure` on the `lms_media` cookie when `'true'` (also auto-enabled when `NODE_ENV=production` and `req.secure` is true). |
| `UPLOAD_ROOT` | Recommended | `/usr/src/app/uploads` | Base directory for uploaded media (`tmp/` and `files/`). Persisted by the `media_data` volume in Docker Compose; override to a writable folder when running natively. |
| `ADMIN_NAME` | For auto-seed | `Admin` | Display name for the seeded `super_admin` account (also read by `scripts/createAdmin.js`). |
| `ADMIN_EMAIL` | For auto-seed | `admin@lms.com` | Email for the seeded `super_admin` account (also read by `scripts/createAdmin.js`). |
| `ADMIN_PASSWORD` | For auto-seed | See `backend/.env.example` | Password for the seeded `super_admin` account (hashed with `bcrypt`, 10 rounds; replace in production). |
| `SMTP_HOST` | Optional | — | SMTP host for outgoing password-reset and staff onboarding emails. |
| `SMTP_PORT` | Optional | — | SMTP port (`465` uses implicit TLS; other ports require STARTTLS). |
| `SMTP_USER` | Optional | — | SMTP authentication username. |
| `SMTP_PASS` | Optional | — | SMTP authentication password. |
| `SMTP_FROM` | Optional | `"LMS Support"` / `"Foundry LMS" <noreply@example.com>` | Sender address for password-reset (`"LMS Support"`) and staff onboarding (`"Foundry LMS"`) emails. |

> **Email behavior in development**: When any of `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, or `SMTP_PASS` is missing, emails still succeed and log `MOCK EMAIL DISPATCHED` or `MOCK STAFF ONBOARDING EMAIL` to the backend console and `backend/logs/combined.log`.

### Frontend (`frontend/.env.local`, optional — 1 variable)

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `VITE_API_URL` | Optional | `'/api'` | Base API URL in `frontend/src/services/api.js` (also `ARG VITE_API_URL=/api` in `frontend/Dockerfile`). Leave unset to use same-origin proxying via Vite (`5173`) or Nginx (`80`), which is required for HttpOnly `lms_media` cookies. |

---

## Automatic Database Seeding & Default Admin

When `app.js` connects to MongoDB, `src/seed/index.js` runs automatically:
- **Default Super Admin**: If no `super_admin` exists and `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` are set, creates the account (or promotes an existing `admin` with `ADMIN_EMAIL` while preserving its password). Run `node scripts/createAdmin.js` inside `backend/` to execute this manually.
- **Demo Courses**: Inserts 7 published sample courses (with 2 modules and 3 lessons in the first course) when the `courses` collection is empty; on subsequent boots, backfills missing `status` to `'published'` and repairs missing `Module.course` / `Lesson.module` references.

### Password Rules
Registration, password resets, password updates, and staff onboarding enforce **8+ characters** (and a **72-byte UTF-8 bcrypt ceiling** on the backend) containing at least:
- 1 uppercase letter (`A–Z`)
- 1 lowercase letter (`a–z`)
- 1 number (`0–9`)
- 1 special character (`!@#$%^&*(),.?":{}|<>`)

---

## API Overview

Base URL: `/api` (same-origin via Nginx on port `80` or Vite dev proxy on port `5173`), or `http://127.0.0.1:8000/api` directly. See **[docs/API.md](./docs/API.md)** for full request/response schemas, query parameters, rate limits, error envelopes, status codes, and `curl` examples.

| Mount Path | Router File | Key Endpoints |
| :--- | :--- | :--- |
| `/api/auth` | `authRouters.js` | `POST /register`, `/login`, `/logout`, `/forgot-password`; `PUT /reset-password/:token`, `/change-password` |
| `/api/users` | `userRoutes.js` | `GET /me`, `PATCH /me`, `PATCH /:id/role` |
| `/api/admin` | `adminRoutes.js` | `GET /stats`, `/users`, `/courses`, `/courses/:id/enrollments`, `/settings`, `/audit-logs`; `POST /users`, `/courses/:id/enrollments`; `PATCH /users/:id/role`, `/users/:id/status`, `/courses/:id/transfer`; `PUT /settings`; `DELETE /users/:id`, `/courses/:id/enrollments/:userId` |
| `/api/courses` | `courseRoutes.js` | `GET /`, `/:id`, `/:id/full`, `/:id/quizzes`, `/:id/assignments`, `/:id/gradebook`, `/:id/gradebook/export`; `POST /`, `/:id/enroll`; `PUT /:id`; `DELETE /:id` |
| `/api/modules` | `moudleRoutes.js` | `GET /`, `/:id`; `POST /`; `PUT /:id`; `DELETE /:id` |
| `/api/lessons` | `lessonRoutes.js` | `GET /`, `/:id`; `POST /`; `PUT /:id`; `DELETE /:id` |
| `/api/files` | `fileRoutes.js` | `POST /upload`, `/submission-upload`, `/session`; `GET /:id` (HTTP `206` Range); `DELETE /:id` |
| `/api/quizzes` | `quizRoutes.js` | `POST /`, `/:id/attempts`, `/attempts/:attemptId/submit`; `GET /:id`, `/attempts/:attemptId`; `PUT /:id`; `DELETE /:id` |
| `/api/assignments` | `assignmentRoutes.js` | `POST /`; `GET /:id`, `/:id/submissions`; `PUT /:id`, `/:id/submission`; `PATCH /submissions/:submissionId/grade`; `DELETE /:id` |
| `/api/instructor` | `instructorRoutes.js` | `GET /dashboard`, `GET /pending-submissions` |
| *(Direct on `app.js`)* | `app.js` | `GET /api/my-courses`, `POST /api/lessons/:id/complete`, `GET /api/courses/:id/progress` (`student` role) |

> **Legacy note:** `backend/src/routes/progressRoutes.js` is required in `app.js` without mounting via `app.use`; the active progress routes are mounted directly on `app.js` as shown above.

---

## Troubleshooting

Quick pointers — see **[docs/TROUBLESHOOTING.md](./docs/TROUBLESHOOTING.md)** for full Symptom → Cause → Fix steps:

- **`env file .../backend/.env not found`**: Copy `backend/.env.example` to `backend/.env` before running `docker compose up --build`.
- **`connect ECONNREFUSED 127.0.0.1:27017` or transaction errors**: Ensure MongoDB `rs0` is running (`docker compose up -d database`) and use `?directConnection=true` when connecting from the host.
- **Media playback/PDF fails with `401` locally**: Keep `VITE_API_URL` unset so Vite/Nginx proxies `/api` same-origin, and keep `COOKIE_SECURE=false` over plain HTTP `localhost`.
- **Password reset links point to `localhost:3000`**: Set `CLIENT_URL=http://localhost:5173` (local/hybrid) or `CLIENT_URL=http://localhost` (Docker) in `backend/.env`.
- **`EADDRINUSE` on ports `80`, `8000`, or `5173`**: Stop conflicting Docker containers or dev servers (`docker compose down`).

---

## System Overview

**LMS-Project-Full-Stack** is organized as a two-package full-stack architecture:
- A Node.js 22 + Express 5 + Mongoose 9 REST API (`backend/`) implementing 4-tier RBAC (`super_admin`, `admin`, `instructor`, `student`), governance locking (`GovernanceLock`), audit trails (`AuditLog`), singleton `PlatformSettings`, curriculum CRUD with course statuses, protected local media with HTTP `206` Range streaming and background reaping, auto-graded quizzes, assignments with private submission media, unified progress, Instructor Studio, gradebook & streaming CSV export, and idempotent seeding.
- A React 19 + Vite 8 + Tailwind CSS v4 single-page application (`frontend/`) implementing bilingual English (LTR) / Arabic (RTL) localization, Dark Study Mode (`ThemeProvider`), toast notifications (`ToastProvider`), JWT + serialized `lms_media` session management with forced password rotation, course catalog/theater/assessments, Instructor Studio (`/instructor`), gradebook / My Grades, and the `/admin` governance console.

## Subdirectories & System Boundaries

- [docs](./docs/README.md) — Central documentation hub linking architecture, API, deployment, troubleshooting, contributor, security, and phase design docs.
- [backend](./backend/README.md) — Express 5 REST API entry point (`app.js`), CLI administration ([backend/scripts](./backend/scripts/README.md)), and source subsystems ([backend/src](./backend/src/README.md): `controllers`, `middleware`, `models`, `routes`, `seed`, `services`, `utils`, `validators`, and `tests`).
- [frontend](./frontend/README.md) — React 19 + Vite 8 SPA configuration (`eslint.config.js`, `vite.config.js`, `nginx.conf`, `Dockerfile`, `.env.example`) and client source subsystems ([frontend/src](./frontend/src/README.md): `components` [9 subpackages], `context`, `hooks`, `i18n`, `pages`, `services`, and `utils`).

## Global Invariants

- **4-Tier RBAC & Ownership Boundaries**: Roles are restricted to `['super_admin', 'admin', 'instructor', 'student']` (`User.js`). Admin endpoints require `protect` + `authorize('super_admin', 'admin')`, with `super_admin`-only gates on settings, audit logs, ownership transfer, privileged role edits, and user deletion. Curriculum mutations enforce `courseOwnershipGuard`; student reads and submissions enforce `Enrollment` on published courses; Instructor Studio and gradebook enforce `isCourseManager`.
- **Auth, Lockout, Token Revocation & Forced Rotation**: Login enforces `MAX_LOGIN_ATTEMPTS` (`5`) and `LOCK_TIME` (`300000` ms) and issues 1-day JWTs carrying `tokenVersion`. `protect` rejects media-purpose JWTs, inactive accounts (`ACCOUNT_SUSPENDED`), stale `tokenVersion`/changed passwords, and `mustChangePassword=true` users outside `PASSWORD_ROTATION_ALLOWLIST`; `AppShell` and `ProtectedRoute` mirror this by redirecting to `/profile`.
- **Governance Concurrency & Transaction Policy**: Governance, curriculum, and assessment mutations execute inside `withSuperAdminLock` / `withGovernanceLock` lease-fenced MongoDB transactions; `NODE_ENV=production` strictly forbids standalone non-transactional fallback.
- **Same-Origin Proxy, CORS & Media Isolation**: Express configures `trust proxy` via `parseTrustProxy`, assigns request IDs (`assignId`) and logs sanitized URLs (`requestLogger`), enables `helmet({ crossOriginResourcePolicy: false })`, disables `x-powered-by`, restricts CORS to non-falsy entries in `[CLIENT_URL, "http://localhost", "http://localhost:5173"]` with `credentials: true` and `exposedHeaders: ["Content-Disposition"]`, parses cookies (`cookieParser`) and JSON, and mounts `globalErrorHandler` last. `frontend/src/services/api.js` defaults `BASE_URL` to `import.meta.env.VITE_API_URL || '/api'`. Media `storageKey` is never exposed, and `visibility: "submission"` files are isolated behind async zero-window ownership/enrollment checks.
- **Provider Composition, Localization, Theme & Toasts**: `App` nests `ThemeProvider -> LanguageProvider -> ToastProvider -> AuthProvider -> Router -> AppShell`, defaults `lang` to `'ar'` unless `'foundry_lang'` is `'en'` (889 EN/AR keys at 100% parity), defaults `theme` to `'light'` unless `'foundry_theme'` is `'dark'`, and caps active toasts at 4 items.

## Global Side Effects

- **MongoDB Persistence**: Backend services, controllers, seeders, and `createAdmin.js` read and mutate 15 collections (`User`, `Course`, `Module`, `Lesson`, `Enrollment`, `Progress`, `Quiz`, `QuizAttempt`, `Assignment`, `Submission`, `FileAsset`, `PendingDeletion`, `AuditLog`, `PlatformSettings`, `GovernanceLock`).
- **Media Filesystem & Background Reaper**: `storageService` creates/reads/renames/unlinks blobs under `UPLOAD_ROOT/tmp` and `UPLOAD_ROOT/files`; `mediaReaperService` runs every 15 minutes (unref'd timer, stopped cleanly on `SIGTERM`/`SIGINT`).
- **Email Dispatch & Logging**: `emailService` sends SMTP mail via `nodemailer` or logs mock dispatches when SMTP credentials are absent; Winston writes rotated logs (`10 MB`, max 5 files) to `backend/logs/error.log`, `backend/logs/combined.log`, and console transports.
- **Browser State & DOM**: Frontend reads/writes `'token'`, `'foundry_lang'`, and `'foundry_theme'` in `localStorage` (`'foundry_just_logged_out'` and `'foundry_quiz_draft_*'` in `sessionStorage`), manages `lms_media` cookie sessions via `useMediaSession`, mutates `document.documentElement` (`lang`, `dir`, `classList`), `document.title`, and `document.body.style.overflow`, and sends HTTP/XHR requests to `BASE_URL`.

## System Verification

Matches [`.github/workflows/ci.yml`](./.github/workflows/ci.yml):

- **Backend tests**: `npm test` (inside `backend/`, runs `jest --runInBand --forceExit`)
- **Backend tests with coverage**: `npm run test:coverage` (inside `backend/`, runs `jest --runInBand --forceExit --coverage`)
- **Frontend lint**: `npm run lint` (inside `frontend/`, runs `eslint .`)
- **Frontend build**: `npm run build` (inside `frontend/`, runs `vite build`)
- **EN/AR i18n parity check** (inside `frontend/`):
  ```bash
  node --input-type=module -e "import { TRANSLATIONS } from './src/i18n/translations.js'; const en = Object.keys(TRANSLATIONS.en).sort(); const ar = Object.keys(TRANSLATIONS.ar).sort(); const missingInAr = en.filter((k) => !ar.includes(k)); const missingInEn = ar.filter((k) => !en.includes(k)); if (missingInAr.length || missingInEn.length) { console.error({ missingInAr, missingInEn }); process.exit(1); } console.log('i18n parity OK:', en.length, 'keys');"
  ```

---

## License

Copyright (c) 2026 HazemO7. All Rights Reserved. See [LICENSE](./LICENSE) for details.
