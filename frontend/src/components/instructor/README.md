# Instructor Components

## Overview
Instructor Studio dashboard helpers, data-fetching hook, KPI grid, paginated managed courses panel, and oldest-first pending grading inbox under `frontend/src/components/instructor`.

## Interface
- `[instructorHelpers.js:COURSE_STATUS_FILTERS]`: Exported constant `['all', 'published', 'draft', 'archived']`.
- `[instructorHelpers.js:formatProgressDisplay]`: Exported helper `(value)` returning `'—'` for `null`/`undefined`/non-finite inputs or `${Math.round(num)}%`.
- `[instructorHelpers.js:clampProgressWidth]`: Exported helper `(value)` returning an integer percentage clamped to `0..100` (`0` for `null`/`undefined`/non-finite).
- `[instructorHelpers.js:buildSubmissionDeepLink]`: Exported helper `({ courseId, assignmentId, submissionId })` returning `/course/${encodeURIComponent(courseId)}?assignment=${encodeURIComponent(assignmentId)}&submission=${encodeURIComponent(submissionId)}` (or `''` when any ID is missing).
- `[instructorHelpers.js:normalizeDashboardPayload]`: Exported helper `(res)` returning `{ scope, kpis: { totalCourses, statusCounts: { published, draft, archived }, totalEnrolledStudents, pendingGradingCount, averageProgressPercentage }, courses, pagination: { page, limit, total, totalPages } }`.
- `[instructorHelpers.js:normalizePendingPayload]`: Exported helper `(res)` returning `{ scope, items, pagination: { page, limit, total, totalPages } }`.
- `[instructorHelpers.js:mergeCourseOptions]`: Exported helper `(prev = [], courses = [], pendingItems = [])` returning a deduplicated, title-sorted `Array<{ id, title }>` preserving existing entries across status-tab switches.
- `[instructorHelpers.js:formatStudioDate]`: Exported helper `(isoDate, lang)` delegating to `formatAssignmentDate` from `../assignment/assignmentHelpers` and falling back to `'—'`.
- `[useInstructorDashboard.js:useInstructorDashboard]`: Exported hook `({ canUseAllScope = false } = {})` returning `{ scope, setScope, statusFilter, setStatusFilter, coursesPage, setCoursesPage, dashboard, dashboardLoading, dashboardError, courseFilter, setCourseFilter, pendingPage, setPendingPage, pendingData, pendingLoading, pendingError, courseOptions, retryDashboard, retryPending, refreshAll }`.
- `[InstructorKpiGrid.jsx:InstructorKpiGrid]`: Exported React component accepting `{ kpis, scope, loading, t }`.
- `[InstructorCoursesPanel.jsx:InstructorCoursesPanel]`: Exported React component accepting `{ scope, statusFilter, onStatusChange, kpis, courses, pagination, loading, error, onRetry, onPageChange, lang, t, tServer }`.
- `[PendingGradingInbox.jsx:PendingGradingInbox]`: Exported React component accepting `{ courseFilter, onCourseFilterChange, courseOptions, items, pagination, loading, error, onRetry, onPageChange, lang, t, tServer }`.

## Invariants
- `[instructorHelpers.js:formatProgressDisplay]` & `[instructorHelpers.js:normalizeDashboardPayload]`: Preserve `null` for `averageProgressPercentage` when the backend reports `null`/absent enrollments rather than coercing to `0%`; `scope` normalizes strictly to `'all'` or `'mine'`.
- `[instructorHelpers.js:mergeCourseOptions]`: Deduplicates courses by stringified `id`/`_id` across previous options, dashboard `courses`, and pending queue `item.course` entries so filter dropdown options stay stable when switching course status tabs.
- `[useInstructorDashboard.js:useInstructorDashboard]`: Defaults `scope` to `'mine'` for all roles and clamps `effectiveScope = canUseAllScope ? scope : 'mine'`; uses `COURSES_PAGE_LIMIT = 12` and `PENDING_PAGE_LIMIT = 10`; guards both requests with independent monotonic request ID refs (`dashboardReqIdRef`, `pendingReqIdRef`) plus `mountedRef` so stale or post-unmount responses never overwrite state; tags `courseOptionsState` by scope so options reset cleanly whenever scope changes (both via `setScope` and if `canUseAllScope` flips externally); resets `coursesPage` on status changes, `pendingPage` on course filter changes, and clamps page numbers to `pagination.totalPages` when out of bounds.
- `[InstructorKpiGrid.jsx:InstructorKpiGrid]`: Renders a 4-card pulsing skeleton (`role="status" aria-busy="true"`) when `loading && !kpis`, returns `null` when `!kpis`, displays `'—'` with a decorative empty track when `averageProgressPercentage === null`, and renders a pure CSS `role="progressbar"` (zero charting libraries) with `dir="ltr" font-mono-tabular` values when numeric.
- `[InstructorCoursesPanel.jsx:InstructorCoursesPanel]`: Renders RTL-aware keyboard-navigable status filter tabs (`role="tablist"`, `all`, `published`, `draft`, `archived`) with counts from `kpis.statusCounts`; shows error `AlertBanner` with retry button, loading skeletons, unfiltered/filtered empty states, cover thumbnails via `getAssetId` + `filesAPI.getFileUrl` with `onError` fallback (`failedThumbId`), status pills via `getCourseStatusMeta`, `<bdi>` around course titles and instructor names (instructor line rendered strictly when `scope === 'all'`), `dir="ltr" font-mono-tabular` metrics/percentages/dates, links strictly to `/course/${encodeURIComponent(courseId)}` (no `?view=gradebook` shortcut), and shared `Pagination`.
- `[PendingGradingInbox.jsx:PendingGradingInbox]`: Renders an optional course filter `<select>` whose default empty option resets `courseId` to `''` (omitted on the wire by `instructorAPI.getPendingSubmissions`), responsive desktop `<table>` (`md:block`) and mobile card `<ul>` (`md:hidden`) layouts with logical RTL classes (`text-start`, `ps-*`, `pe-*`), `<bdi>` around student/course/assignment names, `dir="ltr" font-mono-tabular` email/points/revision/submittedAt, `Suspended` badge (`grading.suspendedBadge`) when `student.isActive === false`, `Late` badge (`submission.lateBadge`) when `isLate === true`, deep-link CTA to `/course/:id?assignment=:aid&submission=:sid`, and shared `Pagination`.

## Side Effects
- `[useInstructorDashboard.js:useInstructorDashboard]`: Dispatches `instructorAPI.getDashboard(...)` and `instructorAPI.getPendingSubmissions(...)` inside `useEffect` and retry/refresh callbacks, updating component state when the active request completes while mounted.
- `[InstructorCoursesPanel.jsx:StatusFilterTabs]`: Reads `document.documentElement.dir`, calls `e.preventDefault()`, invokes `onStatusChange(nextStatus)`, and focuses `#studio-status-tab-${nextStatus}` via `document.getElementById(...)?.focus()` on arrow/Home/End keys.

## Verification
- Run: `npm run lint && npm run build` (from `frontend/`)
