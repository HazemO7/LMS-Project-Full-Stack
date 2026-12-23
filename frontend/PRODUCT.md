# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary (Learners):** Anyone actively studying or taking structured courses — university students, recent graduates, independent learners, and professionals or teams building engineering and technical skills.
- **Secondary (Operating Roles):**
  - **Instructors (`instructor`):** Author course curricula (modules, lessons, rich media, quizzes, assignments), review student progress, grade pending submissions, and export course gradebooks as CSV.
  - **Administrators (`admin`) and Super Administrators (`super_admin`):** Govern user accounts, roles, course ownership transfers, enrollments, platform settings, and audit logs.

## Product Purpose

Foundry is a bilingual engineering and technical Learning Management System (LMS) where learners enroll in and complete structured multi-module courses combining video lessons, PDFs, image galleries, Markdown notes, downloadable attachments, timed quizzes, file-based assignments, and personal grade summaries. Instructors author curricula and grade pending submissions in a dedicated studio with gradebook CSV export, and administrators govern users, roles, enrollments, platform settings, and audit trails.

## Positioning

Bilingual-first (Arabic RTL default, English LTR toggle) structured technical learning that unifies dual-mode direct-to-S3 media uploads, real-time per-lesson completion tracking, timed quizzes, assignment grading workflows, gradebook matrices with CSV export, and role-based governance inside one web application.

## Operating Context

- Used on desktop and mobile web browsers in both daylight and dark study environments, with persisted Light and Dark themes (`localStorage` key `foundry_theme`).
- Arabic (`ar`, `dir="rtl"`) is the default language (`localStorage` key `foundry_lang`) with instant switching to English (`en`, `dir="ltr"`).
- Protected routes enforce JWT authentication, role-based access control (`student`, `instructor`, `admin`, `super_admin`), and forced password rotation (`mustChangePassword` redirects authenticated users to `/profile` until rotated).
- Learners and instructors frequently work across multi-panel views (syllabus sidebar + media stage + assessments), dense data tables (gradebooks, user management, audit logs), and file upload flows.

## Capabilities and Constraints

- **Frontend Stack:** React `19.2.4`, Vite `8.0.1`, Tailwind CSS `4.3.5` (`@tailwindcss/vite`), React Router `7.13.2`, React Hook Form `7.72.0`, `@phosphor-icons/react` `2.1.10`, `react-markdown` `10.1.0` + `remark-gfm` `4.0.1`, plain JavaScript (`.js`/`.jsx`, no TypeScript).
- **Confirmed Redesign Foundation:** Adopt `shadcn/ui` (Radix UI primitives with RTL `DirectionProvider` and Tailwind v4 semantic CSS tokens) replacing custom primitives in `src/components/ui/`, keeping `@phosphor-icons/react` as the single icon family.
- **Preserved Routes (13 + fallback):** `/`, `/courses`, `/about`, `/contact`, `/login`, `/register`, `/forgot-password`, `/reset-password/:token`, `/instructor`, `/course/new`, `/admin`, `/course/:id`, `/profile`, `*`.
- **Preserved Systems & Contracts:** All 4 RBAC roles, forced password rotation guard, `LanguageProvider` / `src/i18n/translations.js`, `ThemeProvider`, `ToastProvider`, backend REST API contracts, and PR #17 dual-mode direct-to-S3 upload services and unit tests (`src/services/api.js`, `src/services/directUploadClient.js`, `src/services/uploadTransport.js`, `src/services/__tests__/*.test.js` — 24/24 passing).
- **Scope Boundary:** Modify `LMS-Project-Full-Stack/frontend` only; do not modify `promo-studio/` or `backend/`.
- **Workflow Decisions:** Comp-first path confirmed for the public landing surface (`/`); Operate/Read application surfaces remain code-first. Proceeding without Mobbin MCP (current Mobbin account plan does not include MCP access). Parallel page execution in Phase 3 is planned via Swarm with strict file ownership.

## Brand Commitments

- Keep the name **Foundry** (Arabic document title: `Foundry — منصة التعليم الهندسي والتقني`; English document title: `Foundry — Engineering & Technical Learning`).
- Complete visual reinvention mandate: replace the incumbent teal/amber/hairline-grid aesthetic (`#0B3B3C`, `#0F766E`, `#F59E0B`, `#F0FDFA`, `.ocean-grid-bg`, `Plus Jakarta Sans`, `border-t-4` rounded card accents) — treat the incumbent look strictly as baseline evidence and anti-reference.

## Evidence on Hand

- Live frontend source code (`LMS-Project-Full-Stack/frontend/src`), including full bilingual dictionary (`src/i18n/translations.js`) and interactive sample workspace fixture (`src/components/HeroWorkspacePreview.jsx`).
- Local Node/Express backend (`LMS-Project-Full-Stack/backend`).
- **Absences not to fabricate:** No verified learner counts, institutional partner logos, testimonials, pricing tiers, accreditation/certification claims, or uptime SLAs.

## Product Principles

- **Learning flow clarity over chrome:** Learners always see where they stand in the curriculum, what is complete, and the next action.
- **Bilingual parity by construction:** Arabic (RTL) is the first-class default rather than a mirrored afterthought.
- **Mode-true surface density:** Public discovery persuades clearly; lesson and reading views optimize comprehension; instructor and admin consoles optimize operational speed and scanability.
- **Accessible, resilient states:** WCAG AA contrast in Light and Dark themes, full keyboard navigation, inline plus linked-summary form validation, and clear loading, empty, and error states.

## Accessibility & Inclusion

- Target WCAG 2.1 AA minimum (`>=4.5:1` body/placeholder text contrast, `>=3:1` large text and non-text interactive boundaries) independently verified in both Light and Dark themes.
- Logical RTL/LTR layout properties and mirrored keyboard arrow navigation in tabs, menus, and drawers (`DirectionProvider`).
- Visible keyboard focus rings, `>=44x44px` touch targets on mobile controls, skip-to-content landmark, and intentional `prefers-reduced-motion` alternatives (replacing the incumbent global `0.01ms` duration kill).
