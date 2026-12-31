# Documentation Hub

Welcome to the documentation for the **LMS Full-Stack Platform** — a Node.js / Express 5 / MongoDB (Mongoose 9) API and React 19 / Vite 8 / Tailwind CSS client covering authentication, 4-tier RBAC governance, curriculum authoring, protected media streaming, auto-graded quizzes, assignments, unified course progress, Instructor Studio, course gradebook, and streaming CSV export.

> **Source of truth:** Historical design specs under [`./designs/`](./designs/) and [`../implementation_plan.md`](../implementation_plan.md) capture planning intent at the time each phase was built. Where any spec diverges from shipped behavior, the source code, [`./ARCHITECTURE.md`](./ARCHITECTURE.md), [`./API.md`](./API.md), and package/directory READMEs are canonical.

---

## Core Documentation

| Document | Purpose |
| :--- | :--- |
| [README.md](../README.md) | Project overview, feature summary, quick start (Docker, Hybrid, Local), environment variables, API overview, and system invariants |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | System topology, 4-tier RBAC matrix, all 16 Mongoose models and indexes, core workflow diagrams (auth, governance locking, protected media, assessments/gradebook), frontend architecture, and seeding |
| [API.md](./API.md) | Complete REST API reference for all 10 mounted routers and 5 direct `app.js` endpoints (87 mounted routes), rate limiters, error envelopes, schemas, status codes, and `curl` examples |
| [DEPLOYMENT.md](./DEPLOYMENT.md) | Production Docker Compose topology, MongoDB `rs0` replica set, local & S3 media backup/restore, Nginx reverse proxy contract, HTTPS/TLS checklist, SMTP, observability, and AWS OIDC CI/CD |
| [AWS_INFRASTRUCTURE.md](./AWS_INFRASTRUCTURE.md) | Complete AWS `eu-central-1` architecture, animated AWS infra & CI/CD GIFs (`docs/assets/aws/`), IAM/OIDC & SSM secrets, end-to-end deployment runbook, CI/CD, observability, and FinOps |
| [TROUBLESHOOTING.md](./TROUBLESHOOTING.md) | Symptom → Cause → Fix guide covering Docker/MongoDB, uploads & Range streaming, auth/lockout/RBAC, frontend/i18n/Windows PowerShell, and Jest tests |
| [BILINGUAL_COPYWRITING_GUIDE.md](./BILINGUAL_COPYWRITING_GUIDE.md) | Locked English/Arabic glossary, tone, RTL punctuation, and localization conventions |
| [CHANGELOG.md](../CHANGELOG.md) | Keep a Changelog release ledger used by automated `v*` GitHub Releases |
| [CONTRIBUTING.md](../CONTRIBUTING.md) | Local development workflows, branch & PR process, coding standards, EN/AR i18n parity check, verification commands, and doc maintenance rules |
| [SECURITY.md](../SECURITY.md) | Security architecture, authentication & lockout parameters, rate limits, protected media/upload controls, input validation, audit logging, production checklist, and vulnerability reporting |

---

## Visual Showcase & Architecture Media

| Asset | Summary |
| :--- | :--- |
| [foundry-lms-showcase.mp4 (Release v1.0.0)](https://github.com/HazemO7/LMS-Project-Full-Stack/releases/download/v1.0.0/foundry-lms-showcase.mp4) | Full `3:08` HD 720p platform walkthrough video (Discovery, Super Admin, Instructor Studio, Student Journey; also embedded inline in [README.md](../README.md#platform-walkthrough-video)) |
| [assets/aws/foundry-lms-aws-infra.gif](./assets/aws/foundry-lms-aws-infra.gif) | Animated AWS `eu-central-1` production infrastructure & data-flow diagram (`1200×690`, Steps 1–10) |
| [assets/aws/foundry-lms-cicd-pipeline.gif](./assets/aws/foundry-lms-cicd-pipeline.gif) | Animated keyless GitHub Actions OIDC DevSecOps CI/CD pipeline diagram (Steps 1–10) |

---

## Infrastructure (`infra/`)

Production AWS infrastructure managed by Terraform and GitHub Actions OIDC pipelines (`.github/workflows/infra-ci.yml` and `infra-apply.yml`). See [infra/README.md](../infra/README.md), [AWS_INFRASTRUCTURE.md](./AWS_INFRASTRUCTURE.md), and the animated diagrams [`assets/aws/foundry-lms-aws-infra.gif`](./assets/aws/foundry-lms-aws-infra.gif) and [`assets/aws/foundry-lms-cicd-pipeline.gif`](./assets/aws/foundry-lms-cicd-pipeline.gif).

| Path | Summary |
| :--- | :--- |
| [infra/README.md](../infra/README.md) | Terraform structure, module contracts, remote backend interface, invariants, and local verification commands |
| `infra/bootstrap/` | S3 remote state bucket, GitHub OIDC provider & roles, IAM Permissions Boundaries, and billing budget |
| `infra/environments/prod/` | Root production Terraform environment composing the 8 modules below |
| `infra/modules/` | 8 reusable modules: `alb` (internal ALB), `ecr`, `ecs` (Fargate service), `frontend_cdn` (CloudFront VPC Origin + Private S3 SPA), `media_s3`, `observability` (CloudWatch alarms/logs), `ses`, and `vpc` |

---

## Historical Planning & Phase Design Specifications

These documents record the engineering plan and design specifications from Phases 1–4 (PRs #1–#15, merged into `main`).

| Document | Scope |
| :--- | :--- |
| [implementation_plan.md](../implementation_plan.md) | Historical engineering plan and PR handoff ledger across Phases 1–4 |
| [designs/phase-2-media.md](./designs/phase-2-media.md) | Phase 2 design specification: foundation, transactions, protected local media storage, `lms_media` sessions, HTTP `206` Range streaming, and background reaper |
| [designs/phase-3-assessments.md](./designs/phase-3-assessments.md) | Phase 3 design specification: auto-graded quizzes, attempts, assignments, private submission media, grading loop, and unified course progress |
| [designs/phase-4-instructor-gradebook.md](./designs/phase-4-instructor-gradebook.md) | Phase 4 design specification: Instructor Studio dashboard, pending grading queue, read indexes, paginated course gradebook, and streaming UTF-8 BOM CSV export |

---

## Package & Subsystem Engineering READMEs

Every package and source subdirectory maintains a co-located README documenting its contracts, invariants, side effects, and verification commands.

### Backend (`backend/`)

| Directory | README | Summary |
| :--- | :--- | :--- |
| `backend/` | [backend/README.md](../backend/README.md) | Express 5 server entry point (`app.js`), `TRUST_PROXY`, `Dockerfile`, scripts, and package invariants |
| `backend/scripts/` | [backend/scripts/README.md](../backend/scripts/README.md) | Standalone `createAdmin.js` CLI bootstrap/promotion script |
| `backend/src/` | [backend/src/README.md](../backend/src/README.md) | Intermediate blueprint indexing all 9 backend source subtrees |
| `backend/src/controllers/` | [backend/src/controllers/README.md](../backend/src/controllers/README.md) | 13 Express HTTP controllers across auth, governance, curriculum, media, assessments, instructor, and gradebook |
| `backend/src/controllers/validation/` | [backend/src/controllers/validation/README.md](../backend/src/controllers/validation/README.md) | Legacy/local Joi auth validation schemas (`authvalidation.js`) |
| `backend/src/middleware/` | [backend/src/middleware/README.md](../backend/src/middleware/README.md) | 7 middleware modules: JWT auth, ownership/enrollment guards, upload precheck, rate limiters, request logger, and error handler |
| `backend/src/models/` | [backend/src/models/README.md](../backend/src/models/README.md) | All 16 Mongoose models, indexes, and schema constraints |
| `backend/src/routes/` | [backend/src/routes/README.md](../backend/src/routes/README.md) | 11 Express router modules (10 mounted routers plus legacy unmounted `progressRoutes.js`) |
| `backend/src/seed/` | [backend/src/seed/README.md](../backend/src/seed/README.md) | 3 idempotent bootstrap seeders (`index.js`, `adminSeeder.js`, `courseSeeder.js`) |
| `backend/src/services/` | [backend/src/services/README.md](../backend/src/services/README.md) | 30 domain services covering governance locks, Google OAuth, email change, avatars, dual-mode media lifecycle, quizzes, assignments, grading, instructor, and gradebook |
| `backend/src/utils/` | [backend/src/utils/README.md](../backend/src/utils/README.md) | 8 shared utilities (`AppError`, `catchAsync`, `csvExportUtils`, `logger`, `passwordUtils`, `rangePrevalidation`, `sanitizeUrlForLog`, `urlValidator`) |
| `backend/src/validators/` | [backend/src/validators/README.md](../backend/src/validators/README.md) | 7 Joi body validators and Express 5-safe pure query parsers |
| `backend/src/tests/` | [backend/src/tests/README.md](../backend/src/tests/README.md) | 15 Jest + Supertest integration test suites (`MongoMemoryReplSet` / `MongoMemoryServer`) |
| `backend/src/tests/helpers/` | [backend/src/tests/helpers/README.md](../backend/src/tests/helpers/README.md) | 5 shared lifecycle, fixture, stream, and assertion helper modules |

### Frontend (`frontend/`)

| Directory | README | Summary |
| :--- | :--- | :--- |
| `frontend/` | [frontend/README.md](../frontend/README.md) | React 19 + Vite 8 package config, `nginx.conf`, `Dockerfile`, `.env.example`, and scripts |
| `frontend/src/` | [frontend/src/README.md](../frontend/src/README.md) | App entry (`main.jsx`), global Tailwind v4 stylesheet (`index.css`), provider hierarchy, and route tree (`App.jsx`) |
| `frontend/src/components/` | [frontend/src/components/README.md](../frontend/src/components/README.md) | 15 shared layout, navigation, command search, guard, and curriculum modal components (plus `about/`, `auth/`, `home/` subdirectories) |
| `frontend/src/components/admin/` | [frontend/src/components/admin/README.md](../frontend/src/components/admin/README.md) | `/admin` Governance Console tabs, modals, pagination bar, constants, and data hooks |
| `frontend/src/components/assignment/` | [frontend/src/components/assignment/README.md](../frontend/src/components/assignment/README.md) | Assignment authoring modal, student submission/resubmission flow, and inline instructor grading panel |
| `frontend/src/components/course/` | [frontend/src/components/course/README.md](../frontend/src/components/course/README.md) | Course catalog, header, enrollment gate, syllabus sidebar, assessments, and navigation/data hooks |
| `frontend/src/components/gradebook/` | [frontend/src/components/gradebook/README.md](../frontend/src/components/gradebook/README.md) | Course gradebook matrix, student "My Grades" summary, CSV export hook, and helpers |
| `frontend/src/components/instructor/` | [frontend/src/components/instructor/README.md](../frontend/src/components/instructor/README.md) | Instructor Studio KPI grid, managed courses panel, pending grading inbox, and protected cover loader |
| `frontend/src/components/media/` | [frontend/src/components/media/README.md](../frontend/src/components/media/README.md) | Video player, PDF viewer, lightbox gallery, XHR uploader, lesson resource editor, and Markdown renderer |
| `frontend/src/components/profile/` | [frontend/src/components/profile/README.md](../frontend/src/components/profile/README.md) | Tabbed Account Settings sections (avatar, identity, verified email change, password, Google linking, preferences, activity) |
| `frontend/src/components/quiz/` | [frontend/src/components/quiz/README.md](../frontend/src/components/quiz/README.md) | Quiz builder modal, calibrated timed player, results/answer-key panel, and workspace hooks |
| `frontend/src/components/ui/` | [frontend/src/components/ui/README.md](../frontend/src/components/ui/README.md) | 25 accessible UI primitives & Radix wrappers (`AlertBanner`, `Breadcrumb`, `ConfirmDialog`, `FormErrorSummary`, `Modal`, `Pagination`, `PasswordInput`, `PasswordStrengthMeter`, `RouteLoadingBar`, `SmoothImage`, `UserAvatar`, `button`, `dialog`, `tabs`, etc.) |
| `frontend/src/context/` | [frontend/src/context/README.md](../frontend/src/context/README.md) | Auth, Language (EN/AR RTL), Theme (light/dark), and Toast providers/hooks |
| `frontend/src/hooks/` | [frontend/src/hooks/README.md](../frontend/src/hooks/README.md) | `useMediaSession` and `mediaSessionQueue` for serialized course-scoped media cookies |
| `frontend/src/i18n/` | [frontend/src/i18n/README.md](../frontend/src/i18n/README.md) | Bilingual EN/AR `TRANSLATIONS` (1,212 keys), `formatPluralCount`, and `translateServerError` |
| `frontend/src/pages/` | [frontend/src/pages/README.md](../frontend/src/pages/README.md) | 14 route-level page components (public, auth, email verification, catalog, player, profile, Instructor Studio, Admin Console) |
| `frontend/src/services/` | [frontend/src/services/README.md](../frontend/src/services/README.md) | 5 HTTP/XHR & Google Identity modules (`api.js`, `directUploadClient.js`, `uploadTransport.js`, `googleIdentity.js`, `googleScriptLoader.js`) |
| `frontend/src/utils/` | [frontend/src/utils/README.md](../frontend/src/utils/README.md) | 4 pure helper modules (`motion.js`, `passwordRules.js`, `roleUtils.js`, `youtube.js`) |

---

## Documentation Conventions

- **Structured subdirectory READMEs:** Keep leaf subdirectory READMEs in the `Overview / Interface / Invariants / Side Effects / Verification` format (intermediate directory blueprints such as `backend/src/README.md` summarize child subtrees via `Overview` and `Subdirectories & Boundaries`).
- **Keep docs in sync with code:** Update the relevant guide in `docs/`, environment templates (`.env.example`), and affected subdirectory READMEs in the same pull request whenever routes, Mongoose models, middleware, environment variables, or invariants change.
- **Avoid duplicating exhaustive specs:** Summarize concepts in the root [`README.md`](../README.md) and link to the specialized guide in `docs/` for deep architecture diagrams, full REST payloads, operational runbooks, or security details.
