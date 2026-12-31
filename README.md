# LMS Full-Stack Platform

[![codecov](https://codecov.io/gh/HazemO7/LMS-Project-Full-Stack/graph/badge.svg)](https://codecov.io/gh/HazemO7/LMS-Project-Full-Stack)
[![License: All Rights Reserved](https://img.shields.io/badge/License-All%20Rights%20Reserved-red.svg)](./LICENSE)

A modern, full-stack Learning Management System (LMS) built with a Node.js 22 / Express 5 / MongoDB (Mongoose 9) REST API and a React 19 / Vite 8 / Tailwind CSS v4 frontend client supporting 4-tier RBAC governance, Google OAuth 2.0 Sign-In, verified email changes, dual-mode protected media storage (local disk & direct-to-S3), auto-graded quizzes, assignments, unified course progress, Instructor Studio, course gradebook, streaming CSV export, and AWS Terraform + OIDC CI/CD deployment.

---

## Platform Walkthrough Video

A 3-minute guided walkthrough of **Foundry LMS** in action — showcasing the English UI with Arabic narration captions across Public Discovery, Super Admin Governance, Instructor Studio & Content Authoring, and the Student Learning journey.

[![Foundry LMS — Full Platform Walkthrough Video (3:08)](./docs/assets/foundry-lms-showcase-poster.png)](./docs/assets/foundry-lms-showcase.mp4)

> **Watch / Download HD 720p MP4:** [`docs/assets/foundry-lms-showcase.mp4`](./docs/assets/foundry-lms-showcase.mp4) (`3:08` · `11.4 MB` · H.264/AAC). *(GitHub strips inline `<video>` tags pointing to repository paths, so click the preview above to open or download the video directly.)*

### Video Chapters

| Timestamp | Chapter | Highlights |
| :---: | :--- | :--- |
| `0:04` | **01 · Platform & Discovery** | Academic Cobalt & Gold hero carousel, syllabus preview drawer, `Ctrl+K` command search, tabbed Profile & Google OAuth linking |
| `0:33` | **02 · Super Admin Governance** | Overview metrics, staff onboarding with temporary passwords, 4-tier RBAC matrix, atomic course transfer, `PlatformSettings`, immutable `AuditLog` |
| `1:11` | **03 · Instructor Studio & Content Authoring** | Grading inbox, course creation & cover upload, Markdown preview, MP4 upload / YouTube URL, PDF attachments & links, quiz & assignment builders, grading panel, UTF-8 BOM CSV export |
| `2:13` | **04 · Student Learning & Progress** | Student catalog, protected HttpOnly cookie video stream, focus mode, calibrated timed quiz with auto-grading & feedback, unified `100%` progress bar, "My Grades" summary |
| `3:00` | **Closing Summary** | Full-stack capability recap |

---

## Features

- **Authentication, Google OAuth & Security**: JWT-based registration, login, Google Identity Services ID-token sign-in (`GET /api/auth/providers`, `POST /api/auth/google`) with explicit link/unlink flows preventing pre-account takeover, soft logout (`tokenVersion` revocation), password change, forced password rotation (`mustChangePassword`), and forgot/reset password flow (SHA-256 hashed 15-minute tokens) with `bcrypt` hashing (10 rounds, 72-byte UTF-8 ceiling), account lockout (5 attempts / 5 minutes), `helmet`, environment-aware CORS allowlist, `cookie-parser`, `express-rate-limit`, and fail-closed SMTP delivery outside `development`/`test` (with redacted mock logs).
- **Profile & Account Settings (`/profile`)**: Tabbed URL-synced settings (`profile`, `security`, `preferences`, `activity`) supporting rich identity fields (`specialty`, `bio`, `location`, `socialLinks`) for all roles, verified email change requests (15-min SHA-256 token, password check, Google-unlink guard, 60s resend cooldown, old-address notice email), dual-mode public avatar uploads (PNG/JPEG/WebP ≤ 5 MB), connected Google accounts, and persisted appearance/language preferences.
- **4-Tier RBAC & Governance**: Differentiated permissions for `super_admin`, `admin`, `instructor`, and `student` roles, plus the `/admin` Governance Console, singleton `PlatformSettings` (registration toggle and per-kind upload limits), course ownership transfer, immutable `AuditLog` tracking, and lease-fenced `GovernanceLock` ACID transactions.
- **Curriculum & Course Status Lifecycle**: Full CRUD for Courses (`draft` / `published` / `archived`), Modules, and Lessons (supporting Markdown notes rendered with `react-markdown` + `remark-gfm`, YouTube embeds, uploaded videos, attachments, and `http:`/`https:` `externalLinks`) guarded by `courseOwnershipGuard`, `curriculumReadGuard`, and `enrollmentGuard`.
- **Dual-Mode Protected Media Storage & HTTP `206` Range Streaming**: Supports both local POSIX disk storage (`STORAGE_DRIVER=local`) and direct-to-S3 presigned uploads (`STORAGE_DRIVER=s3` with `hybrid`/`redirect`/`proxy` delivery modes and `ConsumedUploadTicket` replay markers). Magic-byte validation rejects SVG/XML/OOXML; `FileAsset` (`pending` / `attached` / `deleting`, visibilities `public` / `enrolled` / `submission` / `avatar`) manages course-scoped HttpOnly `lms_media` cookie sessions (`POST /api/files/session`, 5-min TTL, max 8 grants), public published thumbnails and avatars, private student submission isolation, HTTP `206`/`416` Range streaming, PDF CSP headers, RFC 5987 `?download=1` attachments, and `PendingDeletion` tombstones reaped every 15 minutes by `mediaReaperService`.
- **Auto-Graded Quizzes, Assignments & Unified Course Progress**: Timed or untimed quizzes (`single_choice`, `multiple_choice`, `true_false`) with server-calibrated countdown, 30s grace window, lazy expiry, `hasAttempts` structural locking, and `canRevealAnswers` gating; assignments with up to 5 deduplicated private submission files, deadline enforcement, and `resubmit_requested` grading loops; and additive unified `/api/courses/:id/progress` aggregating lessons, quizzes, and assignments.
- **Instructor Studio, Gradebook & Streaming UTF-8 BOM CSV Export**: `/instructor` studio dashboard KPIs (`scope=mine|all`), paginated managed courses, and oldest-first pending grading queue with assignment deep-linking; paginated course gradebook matrix, student "My Grades" summary, and batched streaming UTF-8 BOM CSV export with formula-injection neutralization (capped at 5,000 enrollments).
- **Bilingual EN/AR RTL & Dark Study Mode**: Full English (LTR) and Arabic (RTL, default) localization with 1,212 translation keys at 100% EN/AR parity, Arabic/English pluralization (`COUNT_FORMS`), server error translation (`translateServerError`), light/dark study theme (`ThemeProvider`), accessible toast notifications (`ToastProvider`, max 4), command search palette, route prefetching, React Hook Form, Joi validation, and Morgan + Winston logging (text or JSON).
- **Cloud-Ready Operations & AWS Infrastructure**: `/api/health` and `/api/health/ready` probes, graceful `SIGTERM`/`SIGINT` draining, 2-stage Trivy-hardened Alpine backend image, modular Terraform stack (`infra/`), and keyless GitHub Actions OIDC DevSecOps CI/CD workflows (including automated `v*` tag releases).
- **Automated Database Seeding**: Idempotently creates or promotes the initial `super_admin` account and seeds 7 demo courses (with modules and lessons on the first course) plus link/status backfill on startup.

---

## Tech Stack

### Frontend
- **Framework & Build**: React 19 + Vite 8
- **Styling, UI Primitives & Icons**: Tailwind CSS v4 (`@tailwindcss/vite`), Radix UI primitives, & Phosphor Icons (`@phosphor-icons/react`)
- **Routing, Forms & Markdown**: React Router DOM 7, React Hook Form 7, `react-markdown`, `remark-gfm`

### Backend
- **Runtime & Framework**: Node.js 22 (LTS) + Express 5
- **Database**: MongoDB 6.0 replica set (`rs0`) via Mongoose 9
- **Security, Auth, Uploads & Validation**: `jsonwebtoken`, `bcrypt`, `google-auth-library`, `joi`, `helmet`, `cors`, `cookie-parser`, `express-rate-limit`, `multer`, `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`
- **Email & Logging**: `nodemailer` (fail-closed outside `development`/`test`, redacted mock log fallback in dev/test), `morgan`, `winston`

### Testing & Quality
- **Backend Tests**: Jest 30, Supertest 7, `mongodb-memory-server` 11 (15 suites)
- **Frontend Tests & Linting**: Node built-in test runner (`node --test`, 41 tests), ESLint 9
- **Coverage & Security Scanning**: Codecov (`codecov.yml`), Trivy, TFLint (`.tflint.hcl`), Checkov (`.checkov.yaml`)

### Infrastructure
- **Local Containerization & Proxy**: Docker & Docker Compose (`mongo:6.0` `rs0`, 2-stage Trivy-hardened non-root Node 22 Alpine backend, Nginx Alpine reverse proxy & SPA server)
- **AWS Production (Terraform)**: `infra/` (S3 remote state bootstrap, VPC, internal ALB, ECR, ECS Fargate, CloudFront VPC Origin + Private S3 SPA, Media S3, SES, CloudWatch Observability) + GitHub Actions OIDC CI/CD

---

## AWS Infrastructure & CI/CD Pipeline

Foundry LMS is deployed to **AWS `eu-central-1` (Frankfurt)** using modular **Terraform** (`infra/`) and keyless **GitHub Actions OIDC** pipelines (zero static AWS access keys in GitHub). Static assets are served from private S3 via **CloudFront (OAC)**, `/api/*` traverses a private **CloudFront VPC Origin → Internal ALB → ECS Fargate** (`assign_public_ip = false`), media uploads go directly to private S3, and database traffic exits through a single static NAT EIP locked in MongoDB Atlas (`<nat-eip>/32`).

![Foundry LMS — AWS Production Infrastructure & Data Flow](./docs/assets/aws/foundry-lms-aws-infra.gif)

### Animated Diagram Legend (Steps 1–10)

| Step | Color Track | Flow |
| :---: | :--- | :--- |
| **1** | **Web & API** | User requests enter **Amazon CloudFront** over HTTPS; SPA routes (`/*`) load from private **Amazon S3 (SPA)** via OAC (`sigv4`). |
| **2** | **Web & API** | `/api/*` bypasses caching and enters the private **Internal ALB** through a **CloudFront VPC Origin**. |
| **3** | **Web & API** | The ALB routes API requests to private-subnet **AWS Fargate** containers (`:8000`, health check `/api/health`). |
| **4** | **Media & S3** | Browsers upload directly to private **Amazon S3 (Media)** (`staging/` → `files/`) via presigned `PUT` URLs and stream videos/public thumbnails via `302` presigned `GET` (`S3_DELIVERY_MODE=hybrid`). |
| **5** | **Media & S3** | Fargate accesses S3 media APIs, proxied files (PDFs, student submissions, non-public images), and ECR layer blobs privately via the free **S3 VPC Gateway Endpoint**. |
| **6** | **Multiple** | Non-S3 outbound egress from both private subnets (`10.0.11.0/24`, `10.0.12.0/24`) flows through the Single-AZ **NAT Gateway**. |
| **7** | **Images & Secrets** | Tasks pull container manifests from **Amazon ECR** and resolve `SecureString` runtime secrets from **Systems Manager Parameter Store** (`/lms/prod/*`). |
| **8** | **Logs, Alerts & FinOps** | JSON logs stream to **Amazon CloudWatch** (`14`d retention); 7 alarms publish alerts/recoveries via **Amazon SNS** to the operator. |
| **9** | **Email (SES)** | Transactional emails (resets, email change, onboarding) send over STARTTLS `:587` through **Amazon SES** to verified recipients. |
| **10** | **Database (Atlas)** | Mongoose connects over TLS to **MongoDB Atlas** from the NAT Gateway's static EIP (`<nat-eip>/32`). |

> **Account Foundations:** **Bootstrap** (`infra/bootstrap/`) manages the versioned Terraform state bucket, GitHub OIDC provider/roles + IAM Permissions Boundaries, and `$60.00/mo` alert-only **AWS Budgets**. **Cost Anomaly Detection** monitors unexpected spend spikes and emails the operator.

### Keyless OIDC CI/CD Pipeline

![Foundry LMS — Keyless OIDC DevSecOps CI/CD Pipeline](./docs/assets/aws/foundry-lms-cicd-pipeline.gif)

> **Animated Flow (`1–10`):** PR checks & redacted read-only OIDC plan (**1–3**) → credential-free Trivy/Vite builds, `@sha256` two-family ECS deploy, 3-step S3 SPA sync & 5 live CloudFront smoke checks (**4–8**) → approval-gated Terraform apply/destroy (**9**) → SemVer GitHub Releases (**10**).

| Workflow | Steps | Trigger | Purpose |
| :--- | :---: | :--- | :--- |
| [`.github/workflows/ci.yml`](./.github/workflows/ci.yml) | **1–2** | Push / PR to `main` | Backend Jest + Codecov coverage, frontend ESLint, unit tests, Vite build, and EN/AR parity check |
| [`.github/workflows/docker-image.yml`](./.github/workflows/docker-image.yml) | **1–2** | Push / PR to `main` | Verifies both `backend/Dockerfile` and `frontend/Dockerfile` build cleanly |
| [`.github/workflows/infra-ci.yml`](./.github/workflows/infra-ci.yml) | **1, 3** | PR touching `infra/**` | `terraform fmt`/`validate`, TFLint, Checkov, and redacted `-lock=false` OIDC plan summary comment |
| [`.github/workflows/infra-apply.yml`](./.github/workflows/infra-apply.yml) | **9** | Manual (`production` Env) | Approval-gated Terraform `apply`/`destroy` with base-revision adoption & pre-destroy SES key checks |
| [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) | **4–8** | Push to `main` / manual | Credential-free Trivy-gated builds → OIDC `@sha256` ECR + ECS rollout verification → 3-step S3 sync → 5 live smoke checks |
| [`.github/workflows/release.yml`](./.github/workflows/release.yml) | **10** | SemVer tag `v*` / manual | Extracts notes from [`CHANGELOG.md`](./CHANGELOG.md) and publishes a GitHub Release |

See [`docs/AWS_INFRASTRUCTURE.md`](./docs/AWS_INFRASTRUCTURE.md) for the full architecture & step-by-step AWS deployment runbook, [`infra/README.md`](./infra/README.md) for the Terraform module contract, and [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md) for Docker Compose & CI/CD operations.

---

## Documentation

Start at the central [Documentation Hub](./docs/README.md) for the complete index including all subdirectory READMEs and historical phase design specs.

| Document | Description |
| :--- | :--- |
| [docs/README.md](./docs/README.md) | Central documentation index linking all guides, design specs, and package/subsystem READMEs |
| [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) | Topology diagrams, 4-tier RBAC matrix, all 16 Mongoose models, core workflow sequences, and frontend architecture |
| [docs/API.md](./docs/API.md) | Full REST API reference (all 10 mounted routers + 5 direct endpoints = 87 mounted routes), schemas, rate limits, status codes, and `curl` examples |
| [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) | Production Docker Compose, `rs0` replica set, local & S3 media backup/restore, Nginx contract, HTTPS/TLS checklist, and AWS OIDC CI/CD |
| [docs/AWS_INFRASTRUCTURE.md](./docs/AWS_INFRASTRUCTURE.md) | AWS `eu-central-1` topology, animated data-flow walkthrough (steps 1–10), IAM/OIDC & SSM secrets, end-to-end deployment runbook, CI/CD, observability & FinOps |
| [infra/README.md](./infra/README.md) | Terraform `bootstrap/`, `environments/prod/`, and 8 reusable module contracts, invariants, and local verification commands |
| [docs/TROUBLESHOOTING.md](./docs/TROUBLESHOOTING.md) | Symptom → Cause → Fix runbook for Docker, MongoDB, uploads/streaming, auth/RBAC, i18n, Windows PowerShell, and tests |
| [docs/BILINGUAL_COPYWRITING_GUIDE.md](./docs/BILINGUAL_COPYWRITING_GUIDE.md) | Locked English/Arabic terminology glossary, voice, and RTL copywriting conventions |
| [CHANGELOG.md](./CHANGELOG.md) | Keep a Changelog release notes ledger (synced with automated `v*` GitHub Releases) |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | Local dev workflows, PR/CI standards, EN/AR parity check, cross-platform lockfiles, and documentation rules |
| [SECURITY.md](./SECURITY.md) | Security controls, auth/lockout constants, rate limiters, upload/media safety, production checklist, and disclosure policy |
| [backend/README.md](./backend/README.md) | Backend package contract, `app.js` wiring, `Dockerfile`, scripts, and invariants |
| [frontend/README.md](./frontend/README.md) | Frontend package contract, Vite proxy, `nginx.conf`, `Dockerfile`, and `.env.example` |
| [implementation_plan.md](./implementation_plan.md) | Historical engineering plan (Phases 1–4 / PRs #1–#15) alongside [phase-2-media.md](./docs/designs/phase-2-media.md), [phase-3-assessments.md](./docs/designs/phase-3-assessments.md), and [phase-4-instructor-gradebook.md](./docs/designs/phase-4-instructor-gradebook.md) |

---

## Project Structure

```text
LMS-Project-Full-Stack/
├── .github/
│   ├── release.yml          # Auto-generated release note category rules
│   └── workflows/           # CI, Docker build, Terraform CI/apply, AWS OIDC deploy, and release workflows
├── docs/                    # Architecture, API, Deployment, AWS Infrastructure, Troubleshooting, Bilingual Copywriting, and Hub README
│   ├── assets/              # Platform walkthrough video (foundry-lms-showcase.mp4 + poster) & animated AWS/CI-CD GIFs (aws/foundry-lms-aws-infra.gif, aws/foundry-lms-cicd-pipeline.gif)
│   └── designs/             # Phase 2, Phase 3, and Phase 4 design specifications
├── infra/                   # Production AWS Terraform infrastructure (see infra/README.md)
│   ├── bootstrap/           # S3 state backend, GitHub OIDC roles, IAM boundaries, and budget
│   ├── environments/prod/   # Root production Terraform composition
│   ├── modules/             # 8 modules: alb, ecr, ecs, frontend_cdn, media_s3, observability, ses, vpc
│   └── README.md            # Terraform directory contract, invariants, and verification commands
├── .checkov.yaml            # Checkov Terraform security policy config
├── .tflint.hcl              # TFLint ruleset config
├── CHANGELOG.md             # Keep a Changelog release notes ledger
├── codecov.yml              # Codecov thresholds, backend flag, and ignore rules
├── CONTRIBUTING.md          # Contributor guidelines and verification commands
├── docker-compose.yml       # Orchestrates MongoDB rs0, backend API, and Nginx frontend
├── implementation_plan.md   # Historical engineering plan (Phases 1–4)
├── LICENSE                  # All Rights Reserved license
├── README.md                # This file
├── SECURITY.md              # Security controls and responsible disclosure policy
├── backend/                 # Express 5 REST API (Node 22)
│   ├── app.js               # Server entry point, middleware, mounted routers, health probes, reaper lifecycle
│   ├── Dockerfile           # 2-stage Trivy-hardened node:22-alpine non-root (USER node) container
│   ├── .env.example         # Backend environment variable template
│   ├── package.json         # Scripts: start, dev, test, test:coverage
│   ├── README.md            # Backend package README
│   ├── scripts/
│   │   └── createAdmin.js   # Standalone CLI super_admin creation/promotion script
│   └── src/
│       ├── controllers/     # 13 HTTP controllers (+ legacy validation/authvalidation.js)
│       ├── middleware/      # 7 modules (auth, ownership/enrollment guards, upload precheck, rate limiters, logging, error handler)
│       ├── models/          # 16 Mongoose models (Assignment, AuditLog, ConsumedUploadTicket, Course, Enrollment, FileAsset, GovernanceLock, Lesson, Module, PendingDeletion, PlatformSettings, Progress, Quiz, QuizAttempt, Submission, User)
│       ├── routes/          # 11 route modules (10 mounted + legacy unmounted progressRoutes.js)
│       ├── seed/            # 3 idempotent seeders (index.js, adminSeeder.js, courseSeeder.js)
│       ├── services/        # 30 domain services (governance, auth/OAuth, email change, avatars, curriculum, dual-mode media, assessments, instructor, gradebook)
│       ├── tests/           # 15 Jest + Supertest integration suites (+ helpers/ with 5 fixture modules)
│       ├── utils/           # 8 utilities (AppError, catchAsync, csvExportUtils, logger, passwordUtils, rangePrevalidation, sanitizeUrlForLog, urlValidator)
│       └── validators/      # 7 Joi body schemas & Express 5-safe pure query parsers
└── frontend/                # React 19 + Vite 8 SPA
    ├── Dockerfile           # Multi-stage node:22-alpine build -> nginx:alpine runtime
    ├── .env.example         # Optional frontend environment variable template
    ├── DESIGN.md            # Academic Cobalt & Gold design tokens and system guidelines
    ├── PRODUCT.md           # Product framing and audience reference
    ├── eslint.config.js     # ESLint 9 flat config
    ├── nginx.conf           # Reverse proxy (/api/) and SPA fallback config
    ├── package.json         # Scripts: dev, build, lint, test, preview
    ├── README.md            # Frontend package README
    ├── vite.config.js       # Vite 8 config with /api dev proxy to http://localhost:8000
    └── src/
        ├── App.jsx          # Provider stack and eager/lazy route definitions
        ├── index.css        # Tailwind v4 theme tokens, dark mode & RTL rules
        ├── main.jsx         # React root mount + preload-error reload guard
        ├── assets/          # Static brand, hero carousel, auth backdrop, and course cover imagery
        ├── components/      # 15 shared components + 12 subpackages: about/, admin/, assignment/, auth/, course/, gradebook/, home/, instructor/, media/, profile/, quiz/, ui/
        ├── context/         # 8 files (Auth, Language, Theme, and Toast contexts/providers)
        ├── hooks/           # 2 files (useMediaSession.js, mediaSessionQueue.js)
        ├── i18n/            # translations.js (1,212 EN/AR keys, pluralization, error mapping) + tests
        ├── lib/             # Shared class-name helper (utils.js)
        ├── pages/           # 14 route-level page components
        ├── routes/          # Shared lazy route loaders (routeLoaders.js) + tests
        ├── services/        # 5 modules (api.js, directUploadClient.js, uploadTransport.js, googleIdentity.js, googleScriptLoader.js) + tests
        └── utils/           # 4 helpers (motion.js, passwordRules.js, roleUtils.js, youtube.js)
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
- `npm run test` — Run Node unit tests (`services`, `i18n`, and `routes`)
- `npm run preview` — Preview the production build locally
- `npm run lint` — Run ESLint

---

## Environment Variables

### Backend (`backend/.env` — 30 variables)

| Variable | Required | Default / Example | Description |
| :--- | :--- | :--- | :--- |
| `PORT` | No (Recommended) | `8000` (code fallback `3000`) | Port the Express API listens on. Keep `8000` for Docker Compose and Vite proxy defaults. |
| `DB_URL` | Yes | `mongodb://localhost:27017/lms?directConnection=true` | MongoDB connection string. Compose overrides to `mongodb://database:27017/lms`. |
| `MONGO_URI` | Optional alias | — | Fallback alias read by `app.js` only when `DB_URL` is unset (`scripts/createAdmin.js` reads `DB_URL` only). |
| `JWT_SECRET` | Yes | *(generate a strong random secret)* | Secret key used to sign and verify bearer auth JWTs, HS256 `lms_media` cookie JWTs, and S3 upload tickets. |
| `CLIENT_URL` | Recommended | `http://localhost:5173` (local) / `http://localhost` (Docker) | Production CORS origin (`localhost` origins are included only when `NODE_ENV !== "production"`) and base URL for auth/verification emails. |
| `NODE_ENV` | Recommended | `development` / `production` | Controls Winston level (`info` in prod, `debug` otherwise), `errorMiddleware` stack traces, prod HTTPS cookie default, CORS origins, SMTP mock-fallback gate, and forbids standalone transaction fallback in `production`. |
| `MONGO_MAX_POOL_SIZE` | No | `20` | Maximum Mongoose connection pool size per Node process. |
| `LOG_TO_FILE` | No | `true` | Set `false` on read-only containers (e.g., AWS ECS Fargate) to omit Winston file transports. |
| `LOG_FORMAT` | No | `text` | Set `json` for ISO-8601 structured stdout logs (e.g., CloudWatch Logs). |
| `TRUST_PROXY` | Recommended | `1` (`.env.example` / Compose); code fallback `false` | Passed through `app.parseTrustProxy`: accepts `false`/`0`, `true`, positive integer hop count, or Express presets (`loopback`, `linklocal`, `uniquelocal`). |
| `COOKIE_SECURE` | Recommended | `false` | Sets `Secure` on the `lms_media` cookie when `'true'` (also auto-enabled when `NODE_ENV=production` and `req.secure` is true). |
| `UPLOAD_ROOT` | Recommended | `/usr/src/app/uploads` | Base directory for local uploaded media (`tmp/` and `files/`). Persisted by the `media_data` volume in Docker Compose when `STORAGE_DRIVER=local`. |
| `STORAGE_DRIVER` | No | `local` | Selects local disk storage (`local`) or direct-to-S3 presigned uploads (`s3`). |
| `AWS_REGION` | When `s3` | — | AWS region for the S3 client (required when `STORAGE_DRIVER=s3`). |
| `AWS_S3_BUCKET` | When `s3` | — | Private S3 bucket holding `staging/` and `files/` prefixes (required when `STORAGE_DRIVER=s3`). |
| `S3_KEY_PREFIX` | No | `""` | Optional key prefix (e.g., `lms`) placed before `staging/` and `files/`. |
| `S3_DELIVERY_MODE` | No | `hybrid` | Read delivery mode for `GET /api/files/:id` in S3 mode: `hybrid` (`302` video/public thumbnail, proxy PDF/non-public images), `redirect`, or `proxy`. |
| `S3_PRESIGN_UPLOAD_TTL_SECONDS` | No | `300` | Presigned PUT URL lifetime in seconds (clamped to `60..3600`). |
| `S3_PRESIGN_READ_TTL_SECONDS` | No | `900` | Presigned GET URL lifetime in seconds (clamped to `60..3600`). |
| `AWS_S3_ENDPOINT` | No | — | Optional S3-compatible endpoint for local testing (e.g., MinIO / LocalStack). |
| `AWS_S3_FORCE_PATH_STYLE` | No | `false` | Forces path-style addressing when `AWS_S3_ENDPOINT` is set. |
| `ADMIN_NAME` | For auto-seed | `Admin` | Display name for the seeded `super_admin` account (also read by `scripts/createAdmin.js`). |
| `ADMIN_EMAIL` | For auto-seed | `admin@lms.com` | Email for the seeded `super_admin` account (also read by `scripts/createAdmin.js`). |
| `ADMIN_PASSWORD` | For auto-seed | See `backend/.env.example` | Password for the seeded `super_admin` account (hashed with `bcrypt`, 10 rounds; replace in production). |
| `SMTP_HOST` | Optional* | — | SMTP host for outgoing password-reset, email-change, and staff onboarding emails. |
| `SMTP_PORT` | Optional* | — | SMTP port (`1..65535`; `465` uses implicit TLS, other ports require STARTTLS). |
| `SMTP_USER` | Optional* | — | SMTP authentication username. |
| `SMTP_PASS` | Optional* | — | SMTP authentication password. |
| `SMTP_FROM` | Optional | `"LMS Support"` / `"Foundry LMS" <noreply@example.com>` | Sender address for auth, email-change, and staff onboarding emails. |
| `GOOGLE_CLIENT_ID` | Optional | — | Google OAuth 2.0 Web Client ID enabling Sign in with Google and Profile linking when set. |

> **\*Email behavior**: All four of `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, and `SMTP_PASS` must be set and valid to enable real SMTP delivery. Mock fallback (with redacted reset/verification links and temporary passwords) is permitted **strictly** when `NODE_ENV` is `development` or `test`; outside those environments, incomplete SMTP configuration fails closed with HTTP `503`.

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
| `/api/auth` | `authRouters.js` | `GET /providers`; `POST /register`, `/login`, `/google`, `/google/link`, `/logout`, `/forgot-password`; `PUT /reset-password/:token`, `/change-password`; `DELETE /google/link` |
| `/api/users` | `userRoutes.js` | `GET /me`; `PATCH /me`, `/:id/role`; `POST /me/email-change`, `/me/email-change/resend`, `/me/avatar`, `/me/avatar/presign`, `/me/avatar/complete`; `PUT /verify-email/:token`; `DELETE /me/email-change`, `/me/avatar` |
| `/api/admin` | `adminRoutes.js` | `GET /stats`, `/users`, `/courses`, `/courses/:id/enrollments`, `/settings`, `/audit-logs`; `POST /users`, `/courses/:id/enrollments`; `PATCH /users/:id/role`, `/users/:id/status`, `/courses/:id/transfer`; `PUT /settings`; `DELETE /users/:id`, `/courses/:id/enrollments/:userId` |
| `/api/courses` | `courseRoutes.js` | `GET /`, `/:id`, `/:id/full`, `/:id/quizzes`, `/:id/assignments`, `/:id/gradebook`, `/:id/gradebook/export`; `POST /`, `/:id/enroll`; `PUT /:id`; `DELETE /:id` |
| `/api/modules` | `moudleRoutes.js` | `GET /`, `/:id`; `POST /`; `PUT /:id`; `DELETE /:id` |
| `/api/lessons` | `lessonRoutes.js` | `GET /`, `/:id`; `POST /`; `PUT /:id`; `DELETE /:id` |
| `/api/files` | `fileRoutes.js` | `GET /config`, `/:id` (HTTP `206` Range / S3 hybrid); `POST /presign`, `/complete`, `/submission-presign`, `/submission-complete`, `/upload`, `/submission-upload`, `/session`; `DELETE /:id` |
| `/api/quizzes` | `quizRoutes.js` | `POST /`, `/:id/attempts`, `/attempts/:attemptId/submit`; `GET /:id`, `/attempts/:attemptId`; `PUT /:id`; `DELETE /:id` |
| `/api/assignments` | `assignmentRoutes.js` | `POST /`; `GET /:id`, `/:id/submissions`; `PUT /:id`, `/:id/submission`; `PATCH /submissions/:submissionId/grade`; `DELETE /:id` |
| `/api/instructor` | `instructorRoutes.js` | `GET /dashboard`, `GET /pending-submissions` |
| *(Direct on `app.js`)* | `app.js` | `GET /api/health`, `/api/health/ready` (public probes); `GET /api/my-courses`, `POST /api/lessons/:id/complete`, `GET /api/courses/:id/progress` (`student` role) |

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

- [docs](./docs/README.md) — Central documentation hub linking architecture, API, deployment, troubleshooting, bilingual copywriting, contributor, security, and phase design docs.
- [infra](./infra/README.md) — Production AWS Terraform infrastructure (`infra/bootstrap/`, `infra/environments/prod/`, and 8 modules: `alb`, `ecr`, `ecs`, `frontend_cdn`, `media_s3`, `observability`, `ses`, `vpc`).
- [backend](./backend/README.md) — Express 5 REST API entry point (`app.js`), CLI administration ([backend/scripts](./backend/scripts/README.md)), and source subsystems ([backend/src](./backend/src/README.md): `controllers`, `middleware`, `models`, `routes`, `seed`, `services`, `utils`, `validators`, and `tests`).
- [frontend](./frontend/README.md) — React 19 + Vite 8 SPA configuration (`eslint.config.js`, `vite.config.js`, `nginx.conf`, `Dockerfile`, `.env.example`) and client source subsystems ([frontend/src](./frontend/src/README.md): `components` [12 subpackages], `context`, `hooks`, `i18n`, `lib`, `pages`, `routes`, `services`, and `utils`).

## Global Invariants

- **4-Tier RBAC & Ownership Boundaries**: Roles are restricted to `['super_admin', 'admin', 'instructor', 'student']` (`User.js`). Admin endpoints require `protect` + `authorize('super_admin', 'admin')`, with `super_admin`-only gates on settings, audit logs, ownership transfer, privileged role edits, and user deletion. Curriculum mutations enforce `courseOwnershipGuard`; student reads and submissions enforce `Enrollment` on published courses; Instructor Studio and gradebook enforce `isCourseManager`.
- **Auth, Lockout, Token Revocation & Forced Rotation**: Login enforces `MAX_LOGIN_ATTEMPTS` (`5`) and `LOCK_TIME` (`300000` ms) and issues 1-day JWTs carrying `tokenVersion`. `protect` rejects media-purpose JWTs, inactive accounts (`ACCOUNT_SUSPENDED`), stale `tokenVersion`/changed passwords, and `mustChangePassword=true` users outside `PASSWORD_ROTATION_ALLOWLIST`; `AppShell` and `ProtectedRoute` mirror this by redirecting to `/profile`.
- **Governance Concurrency & Transaction Policy**: Governance, curriculum, and assessment mutations execute inside `withSuperAdminLock` / `withGovernanceLock` lease-fenced MongoDB transactions; `NODE_ENV=production` strictly forbids standalone non-transactional fallback.
- **Same-Origin Proxy, CORS & Media Isolation**: Express configures `trust proxy` via `parseTrustProxy`, assigns request IDs (`assignId`) and logs sanitized URLs (`requestLogger`), enables `helmet({ crossOriginResourcePolicy: false })`, disables `x-powered-by`, restricts CORS to `[CLIENT_URL]` in production (adding `"http://localhost"` and `"http://localhost:5173"` only when `NODE_ENV !== "production"`) with `credentials: true` and `exposedHeaders: ["Content-Disposition"]`, parses cookies (`cookieParser`) and JSON, and mounts `globalErrorHandler` last. `frontend/src/services/api.js` defaults `BASE_URL` to `import.meta.env.VITE_API_URL || '/api'`. Media `storageKey` is never exposed, and `visibility: "submission"` files are isolated behind async zero-window ownership/enrollment checks.
- **Provider Composition, Localization, Theme & Toasts**: `App` nests `ThemeProvider -> LanguageProvider -> ToastProvider -> AuthProvider -> Router -> AppShell`, defaults `lang` to `'ar'` unless `'foundry_lang'` is `'en'` (1,212 EN/AR keys at 100% parity), defaults `theme` to `'light'` unless `'foundry_theme'` is `'dark'`, and caps active toasts at 4 items.

## Global Side Effects

- **MongoDB Persistence**: Backend services, controllers, seeders, and `createAdmin.js` read and mutate 16 collections (`User`, `Course`, `Module`, `Lesson`, `Enrollment`, `Progress`, `Quiz`, `QuizAttempt`, `Assignment`, `Submission`, `FileAsset`, `ConsumedUploadTicket`, `PendingDeletion`, `AuditLog`, `PlatformSettings`, `GovernanceLock`).
- **Media Storage & Background Reaper**: `storageService` manages blobs under `UPLOAD_ROOT/tmp` and `UPLOAD_ROOT/files` (`STORAGE_DRIVER=local`) or `staging/` and `files/` on private AWS S3 (`STORAGE_DRIVER=s3`); `mediaReaperService` runs every 15 minutes (unref'd timer, stopped cleanly on `SIGTERM`/`SIGINT`).
- **Email Dispatch & Logging**: `emailService` sends SMTP mail via `nodemailer` (redacted mock fallback allowed strictly in `development`/`test`, fails closed with `503` otherwise); Winston writes rotated logs (`10 MB`, max 5 files, unless `LOG_TO_FILE=false`) to `backend/logs/error.log`, `backend/logs/combined.log`, and console transports (text or JSON via `LOG_FORMAT=json`).
- **Browser State & DOM**: Frontend reads/writes `'token'`, `'foundry_lang'`, and `'foundry_theme'` in `localStorage` (`'foundry_just_logged_out'`, `'foundry_preload_reload_at'`, and `'foundry_quiz_draft_*'` in `sessionStorage`), manages `lms_media` cookie sessions via `useMediaSession`, mutates `document.documentElement` (`lang`, `dir`, `classList`), `document.title`, and `document.body.style.overflow`, and sends HTTP/XHR requests to `BASE_URL` (plus direct presigned S3 PUTs when `STORAGE_DRIVER=s3`).

## System Verification

Matches [`.github/workflows/ci.yml`](./.github/workflows/ci.yml):

- **Backend tests**: `npm test` (inside `backend/`, runs `jest --runInBand --forceExit`)
- **Backend tests with coverage**: `npm run test:coverage` (inside `backend/`, runs `jest --runInBand --forceExit --coverage`)
- **Frontend lint**: `npm run lint` (inside `frontend/`, runs `eslint .`)
- **Frontend unit tests**: `npm test` (inside `frontend/`, runs `node --test`)
- **Frontend build**: `npm run build` (inside `frontend/`, runs `vite build`)
- **EN/AR i18n parity check** (inside `frontend/`):
  ```bash
  node --input-type=module -e "import { TRANSLATIONS } from './src/i18n/translations.js'; const en = Object.keys(TRANSLATIONS.en).sort(); const ar = Object.keys(TRANSLATIONS.ar).sort(); const missingInAr = en.filter((k) => !ar.includes(k)); const missingInEn = ar.filter((k) => !en.includes(k)); if (missingInAr.length || missingInEn.length) { console.error({ missingInAr, missingInEn }); process.exit(1); } console.log('i18n parity OK:', en.length, 'keys');"
  ```

---

## License

Copyright (c) 2026 HazemO7. All Rights Reserved. See [LICENSE](./LICENSE) for details.
