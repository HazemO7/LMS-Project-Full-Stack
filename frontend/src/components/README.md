# Components

## Overview
Shared React layout, navigation, route-guard, preview, and curriculum-authoring modal components under `frontend/src/components`, plus specialized subpackages for administrative dashboards, course catalog and curriculum views, user profile editing, and reusable UI primitives.

## Interface
- `[AuthShell.jsx:AuthShell]`: Exported React layout component accepting `{ title, subtitle, asideTitle, asideBody, asidePoints = [], children }`.
- `[BrandMark.jsx:BrandMark]`: Exported React component accepting `{ className = '', invert = false, showWordmark = true }`.
- `[Navbar.jsx:Navbar]`: Exported React navigation bar component with responsive drawer, theme toggle, language switcher, and role-aware links.
- `[Footer.jsx:Footer]`: Exported React footer component rendering site navigation, role-gated course creation link, and copyright/GitHub links.
- `[ProtectedRoute.jsx:ProtectedRoute]`: Exported React route-guard component accepting `{ children, allowedRoles }`.
- `[HeroWorkspacePreview.jsx:HeroWorkspacePreview]`: Exported interactive React curriculum preview component for the landing hero.
- `[CreateModuleModal.jsx:CreateModuleModal]`: Exported React modal component accepting `{ show, onHide, courseId, onModuleCreated }`.
- `[EditModuleModal.jsx:EditModuleModal]`: Exported React modal component accepting `{ show, onHide, moduleData, onUpdate }`.
- `[CreateLessonModal.jsx:CreateLessonModal]`: Exported React modal component accepting `{ show, onHide, moduleId, onLessonCreated }`.
- `[EditLessonModal.jsx:EditLessonModal]`: Exported React modal component accepting `{ show, onHide, lessonData, onUpdate }`.
- `[EditCourseModal.jsx:EditCourseModal]`: Exported React modal component accepting `{ show, onHide, course, onUpdate }`.
- Subdirectories:
  - [admin](./admin/README.md) — Administrative dashboard tabs, modals, constants, and data hooks (`AdminOverviewTab`, `AdminUsersTab`, `AdminUserRow`, `AdminUserCard`, `AdminCoursesTab`, `AdminSettingsTab`, `AdminAuditLogsTab`, `AdminPaginationBar`, `CreateStaffModal`, `TransferCourseModal`, `CourseEnrollmentsModal`, `adminConstants`, `useAdminResources`).
  - [course](./course/README.md) — Course catalog, header, enrollment gate, syllabus sidebar, lesson list, catalog helpers, and catalog hooks (`CoursesHeader`, `CoursesTabsBar`, `ActiveSearchChip`, `CoursesGrid`, `CourseHeader`, `CourseEnrollmentGate`, `CourseSyllabusSidebar`, `ModuleLessonsList`, `catalogHelpers`, `useCatalogState`, `useCatalogData`).
  - [profile](./profile/README.md) — Authenticated profile identity and password change sections (`ProfileIdentitySection`, `ProfilePasswordSection`).
  - [ui](./ui/README.md) — Reusable accessible UI primitives (`AlertBanner`, `Breadcrumb`, `ConfirmDialog`, `FormErrorSummary`, `Modal`, `Pagination`, `PasswordInput`, `PasswordStrengthMeter`).

## Invariants
- `[AuthShell.jsx:AuthShell]` & `[BrandMark.jsx:BrandMark]`: `AuthShell` defaults `asidePoints` to `[]` and renders the bullet list only when `asidePoints.length > 0` (using `<BrandMark invert />` and `aria-hidden="true"` on `ArrowLeft`); `BrandMark` defaults `className` to `''`, `invert` to `false`, and `showWordmark` to `true`, generates a unique gradient ID via `useId()`, marks the SVG `aria-hidden="true"`, and sets `dir="ltr"` on the `'Foundry'` wordmark.
- `[CreateLessonModal.jsx:CreateLessonModal]` & `[CreateModuleModal.jsx:CreateModuleModal]`: Reset form fields and clear `error` whenever `show` becomes falsy; `CreateLessonModal` requires `title`/`description`/`content` with optional `videoUrl` (`type="url"`, `dir="ltr"`); `CreateModuleModal` requires `title`/`description`/`content`; both disable form buttons while `loading`.
- `[EditCourseModal.jsx:EditCourseModal]`, `[EditModuleModal.jsx:EditModuleModal]`, & `[EditLessonModal.jsx:EditLessonModal]`: Hydrate `formData` and clear `error` only when both `show` and the target record prop are truthy; resolve IDs via `_id || id` and extract updated records via `result.data || result.course || result`, `res.module || res.data || res`, or `res.lesson || res.data || res`; disable footer buttons while `loading`; `EditCourseModal` and `EditModuleModal` require `title`/`description` (`dir="auto"`), while `EditLessonModal` requires `title`/`description`/`content` (`dir="auto"`) with optional `videoUrl` (`type="url"`, `dir="ltr"`).
- `[Footer.jsx:Footer]`: Renders the `'/course/new'` link only when `canAuthorCourses(currentUser)` is true, sets `rel="noreferrer"` on the external `target="_blank"` GitHub link, and marks `GithubLogo` `aria-hidden="true"`.
- `[HeroWorkspacePreview.jsx:HeroWorkspacePreview]`: Falls back to `SAMPLE_BY_LANG.en` and `allLessons[0]`, initializes `activeId` to `'l2'` and `completedIds` to `['l1']`, computes percentage as `Math.round((completedCount / allLessons.length) * 100)`, sets `aria-pressed={isCompleted}` on completion toggle, `dir="ltr"` on `codeHint`, and `aria-hidden="true"` on icons.
- `[Navbar.jsx:getNavPermissions]`, `[Navbar.jsx:Navbar]`, `[Navbar.jsx:ThemeToggle]`, `[Navbar.jsx:LanguageToggle]`, & `[Navbar.jsx:MobileDrawer]`: `getNavPermissions` returns `{ canCreateCourse: false, canAccessAdmin: false }` if `!userToken`, `!currentUser`, or `currentUser.mustChangePassword` is truthy (otherwise evaluating `canAuthorCourses(currentUser)` and `isAdminOrSuper(currentUser)`); sets `aria-expanded={mobileOpen}` on mobile menu button, `aria-pressed={isDark}` on `ThemeToggle`, and `aria-label` on `LanguageToggle` and `<nav>` landmarks.
- `[ProtectedRoute.jsx:ProtectedRoute]`, `[ProtectedRoute.jsx:getRedirectTarget]`, `[ProtectedRoute.jsx:isRoleDenied]`, & `[ProtectedRoute.jsx:AccessLoadingSpinner]`: Renders `AccessLoadingSpinner` (`role="status"`) when `userToken && allowedRoles && userLoading` is true, and enforces redirect precedence: (1) `!userToken` -> `'/login'` (omitting `state.from` when `foundry_just_logged_out === '1'`); (2) `currentUser?.mustChangePassword && pathname !== '/profile'` -> `'/profile'` with `{ forcedPasswordChange: true }`; (3) `allowedRoles && currentUser && !allowedRoles.includes(currentUser.role)` -> `'/courses'`; (4) otherwise renders `children`.

## Side Effects
- `[CreateModuleModal.jsx:handleSubmit]`, `[EditModuleModal.jsx:handleSubmit]`, `[CreateLessonModal.jsx:handleSubmit]`, `[EditLessonModal.jsx:handleSubmit]`, & `[EditCourseModal.jsx:handleSubmit]`: Invoke `modulesAPI.create`/`update`, `lessonsAPI.create`/`update`, and `coursesAPI.update`, then invoke parent update callbacks (`onModuleCreated`, `onLessonCreated`, `onUpdate`), call `onHide()`, and reset creation modal state.
- `[HeroWorkspacePreview.jsx:HeroWorkspacePreview]`: Mutates local React state (`activeId`, `completedIds`) on lesson clicks and completion toggles with no backend persistence.
- `[Navbar.jsx:Navbar]` & `[Navbar.jsx:handleLogout]`: Attaches and removes a `window` `'keydown'` listener for `Escape` when `mobileOpen` is true; invokes `toggleTheme()` and `toggleLanguage()` from context; on logout sets `sessionStorage` `'foundry_just_logged_out'` to `'1'`, calls `logoutUser()`, and navigates to `'/login'` (`replace: true`).
- `[ProtectedRoute.jsx:getRedirectTarget]` & `[ProtectedRoute.jsx:ProtectedRoute]`: Reads and removes `sessionStorage` `'foundry_just_logged_out'` when `!userToken` and value equals `'1'`, and executes declarative route redirects via `<Navigate to={redirect.to} replace state={redirect.state} />`.

## Verification
- Run: `npm run lint && npm run build` (from `frontend/`)
