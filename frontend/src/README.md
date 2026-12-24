# Frontend Source (`src`)

## Overview
Application entry point, root React provider hierarchy, and client-side router shell (`frontend/src`) coordinating all UI components, context providers, localization dictionaries, pages, API services, and client utilities.

## Interface
- `[main.jsx:ReactDOM.createRoot]`: Entry module with no exports; imports `'./index.css'`, registers a `sessionStorage`-cooldown-guarded (`30s`) `vite:preloadError` listener to reload once on stale lazy-chunk `404`s after deployments, and mounts `<React.StrictMode><App /></React.StrictMode>` into `document.getElementById('root')`.
- `[index.css]`: Global Tailwind v4 stylesheet (`@import "tailwindcss"`), `@theme` typography and color tokens, `:root` CSS variables, `html.dark` `color-scheme: dark` plus selector/class color overrides (not CSS custom properties), `html[dir="rtl"]` fonts, `.ocean-grid-bg`, `.font-mono-tabular`, and `prefers-reduced-motion` rules.
- `[App.jsx:App]`: Default-exported root React component wrapping `AppShell` in `ThemeProvider` -> `LanguageProvider` -> `ToastProvider` -> `AuthProvider` -> `BrowserRouter` (`Router`).
- `[App.jsx:AppShell]`: Root layout and React Router `<Routes>` tree rendering skip link (`#main-content`), `<Navbar />`, `<main id="main-content" tabIndex={-1}>`, and `<Footer />`, mounting public routes (`/`, `/courses`, `/about`, `/contact`, `/login`, `/register`, `/forgot-password`, `/reset-password/:token`, `*`) and `ProtectedRoute`-guarded routes (`/course/new`, `/instructor`, `/admin`, `/course/:id` via `CourseDetailsRoute` keying `<CourseDetails key={id} />`, `/profile`).
- Subdirectories:
  - `assets/` — Static SVG/raster brand & hero media where `hero-studio.jpg` is imported directly by `Home.jsx`, while `hero.png`, `react.svg`, and `vite.svg` are unreferenced static assets.
  - [components](./components/README.md) — Shared layout, navigation, route guard, workspace preview, curriculum modals, plus `./admin`, `./assignment`, `./course`, `./gradebook`, `./instructor`, `./media`, `./profile`, `./quiz`, and `./ui` subpackages.
  - [context](./context/README.md) — `AuthContext`/`AuthProvider`, `LanguageContext`/`LanguageProvider`, `ThemeContext`/`ThemeProvider`, and `ToastContext`/`ToastProvider` state providers and hooks.
  - [hooks](./hooks/README.md) — Custom React hook (`useMediaSession`) and queue module (`mediaSessionQueue`) managing serialized course-scoped media cookie sessions and proactive refreshes.
  - [i18n](./i18n/README.md) — Bilingual (`en`/`ar`) `TRANSLATIONS`, `formatPluralCount`, and `translateServerError` helpers.
  - [pages](./pages/README.md) — Route-level page components (`Home`, `About`, `Contact`, `Login`, `Register`, `ForgotPassword`, `ResetPassword`, `Courses`, `CourseDetails`, `CreateCourse`, `Profile`, `InstructorDashboard`, `AdminDashboard`).
  - [services](./services/README.md) — Centralized HTTP client wrappers (`authAPI`, `filesAPI`, `coursesAPI`, `modulesAPI`, `lessonsAPI`, `quizzesAPI`, `assignmentsAPI`, `instructorAPI`, `gradebookAPI`, `progressAPI`, `usersAPI`, `adminAPI`), dual-mode upload client (`directUploadClient.js` + `uploadTransport.js`), and blob download helper (`downloadBlob`).
  - [utils](./utils/README.md) — Pure helpers for password validation rules, role-based access predicates/badges, and YouTube URL parsing.

## Invariants
- `[App.jsx:App]`: Provider and router nesting order is fixed as `ThemeProvider` -> `LanguageProvider` -> `ToastProvider` -> `AuthProvider` -> `Router` (`BrowserRouter`) -> `AppShell`.
- `[App.jsx:AppShell]` & `[App.jsx:isPasswordRotationExemptPath]`: When `Boolean(currentUser?.mustChangePassword)` is `true` and `location.pathname` is not `'/profile'`, `'/forgot-password'`, `'/reset-password'`, and does not start with `'/reset-password/'`, `<Routes>` is bypassed and `<Navigate to="/profile" replace state={{ forcedPasswordChange: true }} />` is rendered inside `<main>`.
- `[App.jsx:AppShell]` & `[App.jsx:CourseDetailsRoute]`: Restricts `/course/new` and `/instructor` to `allowedRoles={['super_admin', 'admin', 'instructor']}` and `/admin` to `allowedRoles={['super_admin', 'admin']}`, while `/course/:id` (keyed by route `:id` via `CourseDetailsRoute` so switching courses remounts cleanly without stale assessment lists) and `/profile` require authentication via `ProtectedRoute` without `allowedRoles`.
- `[App.jsx:AppShell]`: Always renders the skip-to-content link targeting `#main-content`, `<Navbar />`, `<main id="main-content" tabIndex={-1}>`, and `<Footer />`.
- `[App.jsx:AppShell]` & `[App.jsx:RouteFallback]`: Eagerly imports `Home` and `Courses`, and wraps `About`, `Contact`, `Login`, `Register`, `ForgotPassword`, `ResetPassword`, `CourseDetails`, `CreateCourse`, `Profile`, `InstructorDashboard`, and `AdminDashboard` in `React.lazy` inside `<Suspense fallback={<RouteFallback />}>`.
- `[main.jsx:ReactDOM.createRoot]`: Assumes a DOM element matching `document.getElementById('root')` exists at module evaluation time.

## Side Effects
- `[main.jsx:ReactDOM.createRoot]` & `[main.jsx:index.css]`: Queries `document.getElementById('root')`, registers the `vite:preloadError` listener (reading/writing `sessionStorage` key `'foundry_preload_reload_at'`), imports `'./index.css'`, and mounts `<App />` into the DOM at module evaluation time.
- `[App.jsx:lazy]`: Triggers on-demand dynamic ES module `import()` calls when lazy-loaded route components render.
- `[App.jsx:AppShell]`: Performs history-replacing navigation (`<Navigate to="/profile" replace state={{ forcedPasswordChange: true }} />`) whenever `mustRotatePw` is true outside exempt paths.

## Verification
- Run: `npm run lint && npm run build` (from `frontend/`)
