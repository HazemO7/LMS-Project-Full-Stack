# LMS Full-Stack Platform

[![codecov](https://codecov.io/gh/HazemO7/LMS-Project-Full-Stack/graph/badge.svg)](https://codecov.io/gh/HazemO7/LMS-Project-Full-Stack)
[![License: All Rights Reserved](https://img.shields.io/badge/License-All%20Rights%20Reserved-red.svg)](./LICENSE)

A modern, full-stack Learning Management System (LMS) built with a Node.js/Express/MongoDB backend API and a React + Vite frontend client for managing courses, modules, lessons, enrollments, and student progress.

---

## Features

- **User Authentication & Security**: JWT-based registration, login, logout, password change, forced password rotation (`mustChangePassword`), and forgot/reset password flow using `bcrypt` hashing, `helmet`, CORS, and `express-rate-limit` account lockout/rate limiting.
- **4-Tier Role-Based Access Control & Governance**: Differentiated permissions for `super_admin`, `admin`, `instructor`, and `student` roles, plus the `/admin` Governance Console, platform settings, course ownership transfer, and immutable `AuditLog` tracking.
- **Curriculum Management**: Full CRUD management for Courses, Modules, and Lessons (including embedded YouTube lesson videos) protected by `courseOwnershipGuard` and `curriculumReadGuard`.
- **Enrollment & Progress Tracking**: Students can browse/search courses, enroll, mark lessons as complete, and track course completion progress.
- **Bilingual UI, Dark Study Mode & Notifications**: English (LTR) and Arabic (RTL) localization (`i18n`), light/dark study theme (`ThemeProvider`), accessible toast notifications (`ToastProvider`), client-side validation via React Hook Form, server-side Joi validation, and Morgan + Winston logging.
- **Automated Database Seeding**: Automatically creates or promotes a default `super_admin` account and seeds demo courses with modules and lessons on initial startup.

---

## Tech Stack

### Frontend
- **Framework**: React 19 + Vite 8
- **Styling & Icons**: Tailwind CSS (`@tailwindcss/vite`) & Phosphor Icons (`@phosphor-icons/react`)
- **Routing & Forms**: React Router DOM 7 & React Hook Form 7

### Backend
- **Runtime & Framework**: Node.js + Express 5
- **Database**: MongoDB via Mongoose 9
- **Security & Validation**: JSON Web Tokens (`jsonwebtoken`), `bcrypt`, `joi`, `helmet`, `cors`, `express-rate-limit`
- **Email & Logging**: Nodemailer (with automatic console mock fallback in dev), Morgan, Winston

### Infrastructure
- **Containerization**: Docker & Docker Compose (`mongo:6.0`, Node backend, Nginx frontend)

---

## Project Structure

```text
LMS-Project-Full-Stack/
├── codecov.yml              # Codecov thresholds, flags, and ignore patterns
├── docker-compose.yml       # Orchestrates MongoDB, backend, and frontend containers
├── README.md
├── backend/                 # Express REST API
│   ├── app.js               # Server entry point
│   ├── Dockerfile
│   ├── .env.example         # Backend environment template
│   ├── package.json         # Scripts: start, dev, test, test:coverage
│   ├── scripts/
│   │   └── createAdmin.js   # Manual super_admin creation/promotion script
│   └── src/
│       ├── controllers/     # Route handlers (plus controllers/validation/)
│       ├── middleware/      # Auth, ownership/enrollment guards, rate limiters, error & request logging
│       ├── models/          # Mongoose schemas (AuditLog, Course, Enrollment, GovernanceLock, Lesson, Module, PlatformSettings, Progress, User)
│       ├── routes/          # API route definitions
│       ├── seed/            # Idempotent super_admin & demo course seeders
│       ├── services/        # Admin governance, audit, auth token, curriculum, email, and governance lock services
│       ├── utils/           # Logger, AppError, catchAsync, password policy
│       └── validators/      # Joi validation schemas
└── frontend/                # React + Vite client application
    ├── Dockerfile
    ├── eslint.config.js     # ESLint flat config
    ├── nginx.conf
    ├── vite.config.js
    └── src/
        ├── components/      # Shared UI + admin/, course/, profile/, ui/ subpackages
        ├── context/         # Auth, Language, Theme, and Toast context providers
        ├── i18n/            # Bilingual EN/AR translations, pluralization, server error mapping
        ├── pages/           # Route-level page components
        ├── services/        # API client (defaults to http://localhost:8000/api)
        └── utils/           # Password rules, role helpers, YouTube URL parser
```

---

## Prerequisites

Choose either **Docker** (easiest) or **Local Development**:

- **For Docker**:
  - [Docker Desktop](https://www.docker.com/get-started) (with Docker Compose v2)
- **For Local Development (without Docker)**:
  - [Node.js](https://nodejs.org/) **v20.19+** or **v22.12+** (v22 LTS recommended; required by Vite 8 and Mongoose 9)
  - `npm` (v10+)
  - A MongoDB replica set (Atlas, the supplied Docker Compose database, or a local replica set). Governance and curriculum changes require transactions. When connecting from the host to the Compose database, append `?directConnection=true` to the localhost connection string.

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

   Edit `backend/.env` and replace `JWT_SECRET` with a strong random secret (and optionally set `CLIENT_URL=http://localhost` for Docker password-reset links).

3. **Build and start all containers**
   ```bash
   docker compose up -d --build
   ```

   This automatically:
   - Starts MongoDB (`mern_mongodb`) with persistent storage (`mongo_data` volume)
   - Waits for MongoDB to pass its health check
   - Starts the Express API (`mern_backend`) and connects to `mongodb://database:27017/lms`
   - Seeds the default admin user and 7 demo courses if the database is empty
   - Builds and serves the React app (`mern_frontend`) via Nginx

4. **Access the application**
   - **Frontend App**: [http://localhost](http://localhost) (Port `80`)
   - **Backend API**: [http://localhost:8000/api/courses](http://localhost:8000/api/courses) (Port `8000`)
   - **MongoDB**: `localhost:27017`

5. **Useful Docker commands**
   ```bash
   docker compose ps                 # Check container status
   docker compose logs -f backend    # View backend & seeding logs
   docker compose down               # Stop containers (keeps database data)
   docker compose down -v            # Stop containers and wipe database volume
   ```

---

## Hybrid Mode (Docker MongoDB + Local Dev Servers)

Best for active development when you want hot-reloading (`nodemon` + Vite HMR) without installing MongoDB locally:

1. **Start only the MongoDB container** (from `LMS-Project-Full-Stack/`):
   ```bash
   docker compose stop backend frontend   # only needed if the full Docker stack was running
   docker compose up -d database
   ```
   MongoDB will be available at `localhost:27017` with persistent storage (`mongo_data`).

2. **Configure and start the backend locally** (Terminal 1):
   ```bash
   cd backend
   npm install
   cp .env.example .env   # PowerShell: Copy-Item .env.example .env
   npm run dev
   ```
   *(Ensure `DB_URL=mongodb://localhost:27017/lms?directConnection=true` and `CLIENT_URL=http://localhost:5173` in `backend/.env`.)*

3. **Start the frontend locally** (Terminal 2):
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

4. **Access the application**:
   - **Frontend App**: [http://localhost:5173](http://localhost:5173)
   - **Backend API**: [http://localhost:8000/api/courses](http://localhost:8000/api/courses)

---

## Local Development (Without Docker)

> **Note**: If you previously started the Docker stack, stop the Docker `backend` and `frontend` containers first so ports `8000` and `80` are free (you can keep `database` running if you want to use containerized MongoDB):
> ```bash
> docker compose stop backend frontend
> ```

### 1. Start MongoDB
Ensure MongoDB is running on `localhost:27017`:
- **Using Docker just for MongoDB**:
  ```bash
  docker compose up -d database
  ```
- **Or using a local MongoDB installation / Atlas**: Start your local `mongod` / `MongoDB` service, or set `DB_URL` in `backend/.env` to your MongoDB Atlas connection string.

### 2. Backend Setup
```bash
cd backend
npm install
```

Create `backend/.env` from the example template:
```bash
# macOS / Linux / Git Bash
cp .env.example .env
```
```powershell
# Windows PowerShell
Copy-Item .env.example .env
```

Update `backend/.env` as needed (at minimum set a strong `JWT_SECRET` and `CLIENT_URL=http://localhost:5173`), then start the API server:
```bash
npm run dev     # Starts with nodemon (auto-reloads on file changes)
# or
npm start       # Starts directly with node app.js
```

The backend API will run at [http://localhost:8000](http://localhost:8000).

### 3. Frontend Setup
Open a new terminal in the repository root:
```bash
cd frontend
npm install
npm run dev
```

The frontend dev server will run at [http://localhost:5173](http://localhost:5173) and connect to `http://localhost:8000/api` by default.

Available frontend scripts:
- `npm run dev` — Start Vite development server
- `npm run build` — Build production bundle into `frontend/dist`
- `npm run preview` — Preview the production build locally
- `npm run lint` — Run ESLint

---

## Environment Variables

### Backend (`backend/.env`)

| Variable | Required | Default / Example | Description |
| :--- | :--- | :--- | :--- |
| `PORT` | No (Recommended) | `8000` (code fallback `3000`) | Port the Express API listens on. Keep `8000` so the frontend connects properly. |
| `DB_URL` | Yes | `mongodb://localhost:27017/lms` | MongoDB connection string (`MONGO_URI` is also accepted as an alias). `docker-compose.yml` automatically sets `mongodb://database:27017/lms` inside Docker. |
| `JWT_SECRET` | Yes | *(generate a strong random string)* | Secret key used to sign and verify JWT tokens. |
| `CLIENT_URL` | Recommended | `http://localhost:5173` (local) / `http://localhost` (Docker) | Allowed CORS origin and base URL for email links (`authController.js` falls back to `http://localhost:3000` for password-reset links; `adminGovernanceHelper.js` falls back to `http://localhost:5173` for staff onboarding emails). |
| `NODE_ENV` | Recommended | `development` | Set to `development` for verbose logs/stack traces, or `production` for info-level logs and sanitized errors. |
| `ADMIN_NAME` | For auto-seed | `Admin` | Display name for the seeded admin account. |
| `ADMIN_EMAIL` | For auto-seed | `admin@lms.com` | Email for the seeded admin account. |
| `ADMIN_PASSWORD` | For auto-seed | See `backend/.env.example` | Password for the seeded Super Admin account (hashed with bcrypt on insert). |
| `SMTP_HOST` | Optional | — | SMTP server host for sending password-reset emails. |
| `SMTP_PORT` | Optional | `587` | SMTP server port (`465` uses TLS/SSL). |
| `SMTP_USER` | Optional | — | SMTP authentication username. |
| `SMTP_PASS` | Optional | — | SMTP authentication password. |
| `SMTP_FROM` | Optional | `"LMS Support" <noreply@example.com>` | Sender address for outgoing emails. |

> **Email behavior in development**: If `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, or `SMTP_PASS` are omitted, password-reset requests still succeed and log the reset link (`MOCK EMAIL DISPATCHED ...`) to the backend console and `backend/logs/combined.log`.

### Frontend (`frontend/.env.local`, optional)

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `VITE_API_URL` | Optional | `http://localhost:8000/api` | Base API URL used by `frontend/src/services/api.js`. |

---

## Automatic Database Seeding & Default Admin

When the backend connects to MongoDB, `src/seed/index.js` runs automatically:
- **Default Super Admin**: When no Super Admin exists and the seed variables are set, the seeder creates the account or promotes an existing Admin with the configured email.
  - For a newly seeded account, sign in with your configured `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Set a unique password for production. Existing accounts keep their prior password, including when promoted by the seeder.
  - You can also run `node scripts/createAdmin.js` inside `backend/` manually.
- **Demo Courses**: Inserts 7 sample courses (with nested modules and lessons in the first course) only if the `courses` collection is empty.

### Password Rules (Registration & Password Reset)
New registrations and password updates/resets enforce a minimum of **8 characters** containing at least:
- 1 uppercase letter
- 1 lowercase letter
- 1 number
- 1 special character (`!@#$%^&*(),.?":{}|<>`)

---

## API Overview

Base URL: `http://localhost:8000/api`

### Authentication (`/api/auth`)
- `POST /register` — Register a new `student` user
- `POST /login` — Authenticate and receive a JWT token
- `POST /logout` — Logout user
- `POST /forgot-password` — Request a password reset link (15-minute expiry)
- `PUT /reset-password/:token` — Reset password using a reset token
- `PUT /change-password` — Change password for the authenticated user

### Users (`/api/users`)
- `GET /me` — Get current authenticated user profile (`protect`)
- `PATCH /me` — Update current user profile (`protect`)
- `PATCH /:id/role` — Update a user's role (`protect`, `authorize("super_admin", "admin")`, `validateRequest(updateUserRoleSchema)`)

### Admin Governance (`/api/admin`)
All endpoints require `protect` and `authorize("super_admin", "admin")` at router level (`backend/src/routes/adminRoutes.js`):
- `GET /stats` — Platform user, course, enrollment, and lesson counts
- `GET /users` — Paginated/cursor-filtered user directory
- `POST /users` — Onboard staff user (`validateRequest(createStaffUserSchema)`; only `super_admin` may create `admin` / `super_admin`)
- `PATCH /users/:id/role` — Update user role (`validateRequest(updateUserRoleSchema)`)
- `PATCH /users/:id/status` — Activate/suspend or unlock user (`validateRequest(updateUserStatusSchema)`)
- `GET /courses` — Paginated/searchable admin course list with enrollment counts
- `GET /courses/:id/enrollments` — List enrollments for a course
- `POST /courses/:id/enrollments` — Manually enroll a user (`validateRequest(manualEnrollSchema)`)
- `DELETE /courses/:id/enrollments/:userId` — Manually unenroll a user
- `DELETE /users/:id` — Permanently delete user (`authorize("super_admin")`)
- `PATCH /courses/:id/transfer` — Transfer course ownership (`authorize("super_admin")`, `validateRequest(transferCourseSchema)`)
- `GET /settings` & `PUT /settings` — Read/update `PlatformSettings` (`authorize("super_admin")`, `validateRequest(updatePlatformSettingsSchema)`)
- `GET /audit-logs` — Paginated audit log viewer (`authorize("super_admin")`)

### Courses (`/api/courses`)
- `GET /` — List courses (supports `page`, `limit`, `search`)
- `POST /` — Create a course (`protect`, `authorize("super_admin", "admin", "instructor")`)
- `GET /:id` — Get course summary (`protect`)
- `GET /:id/full` — Get course with modules and lessons (`protect`, `enrollmentGuard`)
- `PUT /:id` — Update a course (`protect`, `authorize("super_admin", "admin", "instructor")`, `courseOwnershipGuard("course")`)
- `DELETE /:id` — Delete a course (`protect`, `authorize("super_admin", "admin", "instructor")`, `courseOwnershipGuard("course")`)
- `POST /:id/enroll` — Enroll the authenticated student in a course (`protect`, `authorize("student")`)

### Modules (`/api/modules`) & Lessons (`/api/lessons`)
- `GET /` — List all modules or lessons (`protect`, `authorize("super_admin", "admin")`)
- `GET /:id` — Retrieve a module or lesson (`protect`, `curriculumReadGuard`)
- `POST /`, `PUT /:id`, `DELETE /:id` — Manage modules or lessons (`protect`, `authorize("super_admin", "admin", "instructor")`, `courseOwnershipGuard`)

### Progress & Enrollments
- `GET /api/my-courses` — List courses the authenticated student is enrolled in
- `POST /api/lessons/:id/complete` — Mark a lesson as complete (`student`)
- `GET /api/courses/:id/progress` — Get student progress percentage for a course (`student`)

---

## Troubleshooting

- **`env file .../backend/.env not found` when running Docker Compose**
  Create `backend/.env` from `backend/.env.example` before running `docker compose up --build`.
- **`error in connction Data Base: connect ECONNREFUSED 127.0.0.1:27017`**
  MongoDB is not running locally. Either start your local MongoDB service (on Windows PowerShell as Administrator: `Start-Service MongoDB`), use `docker compose up -d database`, or point `DB_URL` to a MongoDB Atlas URI.
- **`listen EADDRINUSE: address already in use :::8000` (or Port `80` / `5173`)**
  Another instance (such as a running Docker container or local dev server) is already bound to that port. Stop the conflicting process or run `docker compose down`.
- **Password reset link points to `localhost:3000`**
  Set `CLIENT_URL=http://localhost:5173` (for Vite local dev) or `CLIENT_URL=http://localhost` (for Docker) in `backend/.env`.
- **Frontend cannot reach the backend API**
  Verify `PORT=8000` in `backend/.env` and that `http://localhost:8000/api/courses` responds. If your backend runs on a different URL/port, set `VITE_API_URL` in `frontend/.env.local`.

---

## System Overview

**LMS-Project-Full-Stack** is organized as a two-package full-stack architecture:
- A Node.js + Express 5 + Mongoose 9 REST API (`backend/`) implementing 4-tier RBAC (`super_admin`, `admin`, `instructor`, `student`), governance locking (`GovernanceLock`), audit trails (`AuditLog`), singleton platform settings (`PlatformSettings`), curriculum CRUD, enrollment/ownership guards, and idempotent seeding.
- A React 19 + Vite 8 + Tailwind CSS single-page application (`frontend/`) implementing bilingual English (LTR) and Arabic (RTL) localization, Dark Study Mode (`ThemeProvider`), toast notifications (`ToastProvider`), JWT session management with forced password rotation, course catalog/player workflows, and the `/admin` governance console.

## Subdirectories & System Boundaries

- [backend](./backend/README.md) - Express 5 REST API entry point (`app.js`), CLI administration (`./backend/scripts/README.md`), and backend source subsystems (`./backend/src/README.md` covering `controllers`, `middleware`, `models`, `routes`, `seed`, `services`, `utils`, and `validators`).
- [frontend](./frontend/README.md) - React 19 + Vite 8 SPA configuration (`eslint.config.js`, `vite.config.js`) and client source subsystems (`./frontend/src/README.md` covering `components` [with `admin`, `course`, `profile`, `ui`], `context`, `i18n`, `pages`, `services`, and `utils`).

## Global Invariants

- **4-Tier RBAC & Ownership Boundaries**: User roles are restricted to `['super_admin', 'admin', 'instructor', 'student']` (`[User.js:role]`). Admin endpoints require `protect` and `authorize('super_admin', 'admin')`, with `super_admin`-only gates on platform settings, audit logs, course ownership transfer, privileged role edits, and user deletion (`[adminRoutes.js:router.use]`, `[adminGovernanceHelper.js:executeUserRoleUpdate]`, `[adminGovernanceHelper.js:executeUserDeletion]`). Course/module/lesson mutations enforce `courseOwnershipGuard` and student reads/progress enforce `Enrollment` (`[courseOwnershipGuard.js:courseOwnershipGuard]`, `[enrollmentGuard.js:enrollmentGuard]`).
- **Authentication, Lockout & Forced Password Rotation**: Login enforces `MAX_LOGIN_ATTEMPTS` (5) and `LOCK_TIME` (300000ms) and issues 1-day JWTs carrying `tokenVersion` (`[authController.js:login]`). Backend `protect` rejects inactive accounts, stale `tokenVersion`/changed passwords, and users with `mustChangePassword` outside `PASSWORD_ROTATION_ALLOWLIST` (`[authmiddleware.js:validateAuthenticatedUser]`); frontend `AppShell` and `ProtectedRoute` mirror this by redirecting `mustChangePassword=true` users to `/profile` (`[App.jsx:AppShell]`, `[ProtectedRoute.jsx:getRedirectTarget]`). Passwords require >= 8 chars and upper/lower/digit/special character classes on both client and server (`[passwordRules.js:getPasswordRules]`, `[passwordUtils.js:validatePasswordPolicy]`), while the 72-byte UTF-8 bcrypt ceiling is enforced on the backend (`[passwordUtils.js:validatePasswordPolicy]`).
- **Governance Concurrency & Transaction Policy**: Governance and curriculum mutations execute inside `withSuperAdminLock` / lease-fenced MongoDB transactions, prohibiting standalone fallback in `production` (`[governanceLockService.js:runFencedTransaction]`, `[governanceLockService.js:canUseStandaloneForTopology]`, `[adminController.js:runLockedGovernanceAction]`).
- **CORS, Middleware Ordering & API Contract**: Express registers `assignId` and `requestLogger` before `helmet`, `cors` (restricted to non-falsy entries in `[CLIENT_URL, "http://localhost", "http://localhost:5173"]` with `credentials: true`), `express.json()`, routes, and trailing `globalErrorHandler` (`[app.js:assignId]`, `[app.js:cors]`, `[app.js:globalErrorHandler]`). Frontend `api.js` defaults `BASE_URL` to `'http://localhost:8000/api'` and attaches `Authorization: Bearer` tokens from `localStorage` (`[api.js:BASE_URL]`, `[api.js:getHeaders]`).
- **Provider Composition, Localization, Theme & Toasts**: Frontend `App` composes providers in fixed order `ThemeProvider -> LanguageProvider -> ToastProvider -> AuthProvider -> Router -> AppShell` (`[App.jsx:App]`); defaults `lang` to `'ar'` unless `localStorage` `'foundry_lang'` is `'en'` (`[LanguageProvider.jsx:LanguageProvider]`, `[translations.js:COUNT_FORMS]`, `[translations.js:translateServerError]`), defaults `theme` to `'light'` unless `'foundry_theme'` is `'dark'` (`[ThemeProvider.jsx:ThemeProvider]`), and caps active toasts at 4 items (`[ToastProvider.jsx:ToastProvider]`).

## Global Side Effects

- **MongoDB Persistence**: Backend services, controllers, seeders, and `createAdmin.js` read and mutate the `User`, `Course`, `Module`, `Lesson`, `Enrollment`, `Progress`, `AuditLog`, `PlatformSettings`, and `GovernanceLock` collections (`[app.js:DBconnected]`, `[seed/index.js:seedAll]`).
- **Email Dispatch & Logging**: `emailService` sends SMTP mail via `nodemailer` or logs mock dispatches when SMTP credentials are absent (`[emailService.js:*]`); `logger` writes structured logs to `backend/logs/error.log`, `backend/logs/combined.log`, and console transports (`[logger.js:logger]`).
- **Browser State & DOM**: Frontend reads/writes `'token'`, `'foundry_lang'`, and `'foundry_theme'` in `localStorage` (and `'foundry_just_logged_out'` in `sessionStorage`), mutates `document.documentElement.lang`, `dir`, `classList` (`'dark'`), `document.title`, and `document.body.style.overflow` (in open modals), manages toast timers (`ToastProvider`), and issues `fetch()` requests to `BASE_URL` (`[AuthProvider.jsx:loginUser]`, `[LanguageProvider.jsx:useEffect]`, `[ThemeProvider.jsx:ThemeProvider]`, `[ToastProvider.jsx:ToastProvider]`, `[Modal.jsx:Modal]`, `[api.js:customFetch]`).

## System Verification

- Run: `npm test` (inside `backend/`, executes `jest --runInBand --forceExit`) or `npm run test:coverage` (executes `jest --runInBand --forceExit --coverage`)
- Run: `npm run lint` (inside `frontend/`, executes `eslint .`)
- Run: `npm run build` (inside `frontend/`, executes `vite build`)

---

## License

Copyright (c) 2026 HazemO7. All Rights Reserved. See [LICENSE](./LICENSE) for details.
