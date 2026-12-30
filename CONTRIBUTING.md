# Contributing to Foundry LMS

Thank you for contributing! This guide covers local development workflows, coding standards, cross-platform dependency hygiene, verification commands, and documentation maintenance rules.

> Related docs: [Documentation Hub](./docs/README.md) · [Architecture](./docs/ARCHITECTURE.md) · [API Reference](./docs/API.md) · [Deployment Guide](./docs/DEPLOYMENT.md) · [Troubleshooting](./docs/TROUBLESHOOTING.md) · [Security Policy](./SECURITY.md)

---

## 1. Prerequisites

- **Node.js 22** (matches CI and Docker images `node:22-alpine`)
- **Docker Desktop / Docker Engine** with Compose v2 (recommended for MongoDB `rs0` replica set)
- **Git**
- Windows users: note that Windows PowerShell 5.1 uses `;` instead of `&&` for command chaining.

---

## 2. Local Development Workflows

Always keep frontend API calls on the **same-origin `/api` proxy** (leave `VITE_API_URL` unset or `/api` in `frontend/.env`) so HttpOnly `lms_media` cookies (`SameSite=Lax; Path=/api/files`) work for `<video>` scrubbing and inline PDF previews.

### Option A — Full Docker Compose (Production-Like)

```powershell
# PowerShell 5.1 (on Linux/macOS use: cp backend/.env.example backend/.env)
Copy-Item backend\.env.example backend\.env
# Edit backend\.env with your local JWT_SECRET and ADMIN_* values
docker compose up --build
```

- Frontend (Nginx + `/api` proxy): `http://localhost`
- Backend (loopback debug port): `http://127.0.0.1:8000`
- MongoDB (`rs0` replica set): `localhost:27017`

### Option B — Hybrid Mode (Recommended for Daily Coding)

Run MongoDB `rs0` in Docker and run backend/frontend natively with hot reload:

```powershell
# 1. Start MongoDB replica set only
docker compose up -d database

# 2. Backend terminal (ensure backend/.env has DB_URL=mongodb://localhost:27017/lms?directConnection=true and TRUST_PROXY=false)
Set-Location backend; npm install; npm run dev

# 3. Frontend terminal (Vite proxies /api -> http://localhost:8000)
Set-Location frontend; npm install; npm run dev
```

- Frontend (Vite dev server): `http://localhost:5173`
- Backend API (`nodemon`): `http://localhost:8000`

*Tip:* On Windows/local dev without Docker, set `UPLOAD_ROOT` in `backend/.env` to a writable local folder (e.g., `./uploads`).

### Option C — Local Without Docker

Requires a local MongoDB instance (standalone works in non-production because `governanceLockService.js` provides a standalone fallback when `NODE_ENV !== "production"`, though replica set `rs0` is strongly recommended for testing ACID transactions):

```powershell
# Backend terminal
Set-Location backend; npm install; npm run dev

# Frontend terminal
Set-Location frontend; npm install; npm run dev
```

Set `DB_URL=mongodb://localhost:27017/lms`, `TRUST_PROXY=false`, `COOKIE_SECURE=false`, and `CLIENT_URL=http://localhost:5173` in `backend/.env`.

---

## 3. Branch & Pull Request Workflow

1. Branch from an up-to-date `main`:
   ```bash
   git checkout main
   git pull origin main
   git checkout -b feat/short-description
   ```
   *(Common prefixes: `feat/`, `fix/`, `docs/`, `chore/`, `refactor/`.)*
2. Keep PRs focused, small, and single-purpose.
3. Never commit `.env` files, uploaded media, logs (`backend/logs/`), or coverage output (`backend/coverage/`).
4. Before opening a PR into `main`, verify every check enforced by GitHub Actions:
   - **Backend Tests** ([`.github/workflows/ci.yml`](./.github/workflows/ci.yml)): `npm ci` + `npm run test:coverage` with `NODE_ENV=test` and `JWT_SECRET` set (uploads `lcov.info` to Codecov per [`codecov.yml`](./codecov.yml)).
   - **Frontend Checks** ([`.github/workflows/ci.yml`](./.github/workflows/ci.yml)): `npm ci` + `npm run lint` + `npm test` + `npm run build` + EN/AR translation key parity check.
   - **Docker Image CI** ([`.github/workflows/docker-image.yml`](./.github/workflows/docker-image.yml)): both `backend/Dockerfile` and `frontend/Dockerfile` build cleanly.
   - *(Additional workflows under `.github/workflows/`: `infra-ci.yml` for Terraform PRs, manual `infra-apply.yml`, `deploy.yml` on `main`, and `release.yml` on `v*` tags.)*

---

## 4. Coding Standards & Quality Targets

Follow the repository's CodeScene and Express 5 / React 19 engineering conventions (also summarized in [`implementation_plan.md`](./implementation_plan.md)):

- **Small, readable functions:** Aim for `<= 4` parameters and low cyclomatic complexity (`<= 6`). Use options objects when a function needs more arguments.
- **Avoid bloating hotspot controllers:** Keep business logic, queries, and helpers in focused modules under `backend/src/services/` instead of growing `adminController.js`, `authController.js`, or `courseController.js`.
- **Concise tests:** Keep individual `it(...)` blocks focused (under ~35 lines) and reuse shared suite helpers under `backend/src/tests/helpers/`.
- **Validation & Express 5 safety:**
  - Validate request bodies with Joi schemas via `backend/src/validators/`.
  - Use explicit Express 5-safe query parsers (see `gradebookValidator.js`, `instructorValidator.js`, `adminValidator.js`) — never mutate `req.query` directly in Express 5.
- **Transactions & locking:** Wrap multi-document governance/ownership/curriculum mutations with `withSuperAdminLock`, `withGovernanceLock`, or `runOptionalTransaction` (`backend/src/services/governanceLockService.js`) so production runs fenced ACID transactions while local non-prod standalone MongoDB still works.
- **Safe logging:** Never log raw JWTs, passwords, `Cookie`/`Authorization` headers, or password reset URLs with raw tokens; pass URLs through `backend/src/utils/sanitizeUrlForLog.js`.
- **Bilingual EN/AR parity:** Every UI string must be added to **both** `TRANSLATIONS.en` and `TRANSLATIONS.ar` in `frontend/src/i18n/translations.js` with matching keys (supports LTR English and RTL Arabic layouts).
- **ESLint rules (frontend):** Scoped to `**/*.{js,jsx}` with `no-unused-vars` (`varsIgnorePattern: '^[A-Z_]'`), `react-hooks`, and `react-refresh` presets (`frontend/eslint.config.js`).

---

## 5. Cross-Platform `package-lock.json`

GitHub Actions and `backend/Dockerfile` run `npm ci` on Linux (`node:22`). When adding, removing, or upgrading dependencies on Windows or macOS, regenerate a Linux-compatible `package-lock.json` before committing:

```powershell
# PowerShell 5.1 — run inside backend/ or frontend/
docker run --rm -v "${PWD}:/app" -w /app node:22-bookworm-slim npm install --package-lock-only
```

```bash
# Linux / macOS
docker run --rm -v "$(pwd):/app" -w /app node:22-bookworm-slim npm install --package-lock-only
```

Commit both `package.json` and the updated `package-lock.json` together. (Do not edit `package-lock.json` by hand.)

---

## 6. Testing & Verification Commands

Run all commands from the indicated directory. In Windows PowerShell 5.1, chain commands with `;` rather than `&&`.

### Backend (`backend/`)

```powershell
Set-Location backend

# Run full Jest integration suite (--runInBand --forceExit)
npm test

# Run with coverage report (generates coverage/lcov.info, clover.xml, and text summary)
npm run test:coverage
```

*Note:* If running locally without `JWT_SECRET` in the environment, pass `$env:JWT_SECRET = "ci-test-jwt-secret"; $env:NODE_ENV = "test"` (existing test helpers also set a fallback `JWT_SECRET`).

### Frontend (`frontend/`)

```powershell
Set-Location frontend

# ESLint check
npm run lint

# Frontend unit tests (services, i18n, and route loaders)
npm test

# Production Vite build (outputs dist/)
npm run build

# Exact EN/AR i18n key parity check from .github/workflows/ci.yml
node --input-type=module -e "import { TRANSLATIONS } from './src/i18n/translations.js'; const en = Object.keys(TRANSLATIONS.en).sort(); const ar = Object.keys(TRANSLATIONS.ar).sort(); const missingInAr = en.filter((k) => !ar.includes(k)); const missingInEn = ar.filter((k) => !en.includes(k)); if (missingInAr.length || missingInEn.length) { console.error({ missingInAr, missingInEn }); process.exit(1); } console.log('i18n parity OK:', en.length, 'keys');"
```

### Docker Builds (repo root)

```bash
docker build ./backend --file ./backend/Dockerfile --tag lms-backend:local
docker build ./frontend --file ./frontend/Dockerfile --tag lms-frontend:local
```

---

## 7. Documentation Maintenance Rules

Keep documentation accurate in the same PR as the code change:

- **Directory `README.md` contracts:** Preserve the existing structured format (`Overview`, `Interface`, `Invariants`, `Side Effects`, `Verification`) in every README under `backend/` and `frontend/`. Update them whenever files are added, renamed, deleted, or change contracts.
- **Top-level docs (`docs/`):**
  - Update [`docs/API.md`](./docs/API.md) when adding/changing routes, middleware chains, request schemas, status codes, or response shapes.
  - Update [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) when changing Mongoose models, indexes, RBAC guards, locks/transactions, or frontend providers/routes.
  - Update [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md), `backend/.env.example`, or `frontend/.env.example` whenever adding/renaming environment variables, Docker volumes/ports, Nginx settings, or CI steps.
  - Update [`docs/TROUBLESHOOTING.md`](./docs/TROUBLESHOOTING.md) when resolving a recurring operational or setup issue.
  - Keep [`docs/README.md`](./docs/README.md) links accurate when adding or moving docs.
