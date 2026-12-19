# Gradebook Components

## Overview
Course-level Gradebook helpers, instructor data/export hook, paginated instructor gradebook matrix, client-derived student "My Grades" summary, and role-switching workspace container under `frontend/src/components/gradebook`.

## Interface
- `[gradebookHelpers.js:GRADEBOOK_SORT_OPTIONS]`: Exported constant `['enrolled_desc', 'enrolled_asc', 'name_asc', 'name_desc']`.
- `[gradebookHelpers.js:DEFAULT_GRADEBOOK_LIMIT]`: Exported constant `25`.
- `[gradebookHelpers.js:DEFAULT_EXPORT_LIMIT]`: Exported constant `5000`.
- `[gradebookHelpers.js:GRADEBOOK_TONE_CLASSES]`: Exported badge style map keyed by `'neutral'`, `'info'`, `'warning'`, `'success'`, and `'danger'`.
- `[gradebookHelpers.js:clampPointsToMax]`: Exported pure helper `(earned, maxPoints)` clamping numeric scores to `[0, maxPoints]` (`0` for non-numeric inputs).
- `[gradebookHelpers.js:computeOverallGradePercentage]`: Exported pure helper `(earnedPoints, totalPoints)` returning rounded percentage or `null` when `totalPoints <= 0` / invalid.
- `[gradebookHelpers.js:formatPointsValue]`: Exported pure helper `(value)` formatting individual or accumulated points to at most 4 decimal places without trailing zeros (`'0'` for non-numeric inputs).
- `[gradebookHelpers.js:formatGradePercentage]`: Exported pure helper `(value)` returning `'—'` for `null`/`undefined`/non-finite inputs or `${Math.round(num)}%`.
- `[gradebookHelpers.js:clampProgressWidth]`: Exported pure helper `(value)` returning an integer percentage clamped to `0..100`.
- `[gradebookHelpers.js:formatGradebookDate]`: Exported pure helper `(isoDate, lang)` delegating to `formatAssignmentDate` from `../assignment/assignmentHelpers` with `'—'` fallback.
- `[gradebookHelpers.js:buildFallbackCsvFilename]`: Exported pure helper `(courseTitle)` producing an ASCII-safe fallback filename (`*-gradebook.csv` or `'gradebook.csv'`).
- `[gradebookHelpers.js:triggerBlobDownload]`: Exported helper `(blob, filename)` creating an object URL, clicking a temporary `<a download>`, removing it, and revoking the URL after `1000ms`.
- `[gradebookHelpers.js:normalizeGradebookPayload]`: Exported pure helper `(res)` normalizing `{ course, assessments, students, pagination, exportLimit }`.
- `[gradebookHelpers.js:getQuizCellDisplay]`: Exported pure helper `(cell, totalPoints)` mapping `'not_attempted'`, `'in_progress'`, `'expired'`, and `'submitted'` cells to `{ status, scoreText, badgeKey, tone, attemptsUsed }`.
- `[gradebookHelpers.js:getAssignmentCellDisplay]`: Exported pure helper `(cell, maxPoints)` mapping `'not_submitted'`, `'submitted'`, `'resubmit_requested'`, and `'graded'` cells to `{ status, scoreText, badgeKey, tone, isLate }`.
- `[gradebookHelpers.js:deriveStudentGradesSummary]`: Exported pure helper `({ quizzes, assignments, progressData })` deriving published, sorted student quiz/assignment rows, clamped totals summed from loaded assessment rows, `overallGradePercentage`, and `progressPercentage`.
- `[useCourseGradebook.js:useCourseGradebook]`: Exported hook `({ courseId, enabled = false, refreshVersion = '' })` returning `{ data, loading, error, page, setPage, limit, searchInput, setSearchInput, committedSearch, clearSearch, sort, setSort, retry, exportCsv, exporting, exportError, clearExportError }`.
- `[InstructorGradebookTable.jsx:InstructorGradebookTable]`: Exported React component accepting `{ gradebook, courseTitle, lang, t, tServer }`.
- `[StudentGradesSummary.jsx:StudentGradesSummary]`: Exported React component accepting `{ quizzes, assignments, progressData, assessmentState, onSelectQuiz, onSelectAssignment, t }`.
- `[CourseGradebookView.jsx:CourseGradebookView]`: Exported React component accepting `{ courseId, course, canManage, isStudent, quizzes, assignments, progressData, assessmentState, refreshVersion, onSelectQuiz, onSelectAssignment, onBackToCurriculum, lang, t, formatCount, tServer }` (`formatCount` accepted as part of the Contract B props signature; currently unused internally).

## Invariants
- `[useCourseGradebook.js:useCourseGradebook]`: Dispatches zero API calls when `!enabled || !courseId`; debounces search commits by `300ms` (with immediate `clearSearch()`), resets `page` to `1` on committed search or sort changes, guards stale/post-unmount responses with `mountedRef` and monotonic `reqIdRef`, clears previous-course data synchronously via `dataState.courseId === courseId`, clamps `page` to `pagination.totalPages`, and guards `exportCsv` against concurrent double-clicks via `exportingRef`.
- `[gradebookHelpers.js:deriveStudentGradesSummary]`: Filters strictly to `isPublished !== false` using `sortQuizzes` / `sortAssignments`; maps finalized quiz attempts (`attemptsUsed > 0`) uniformly to clamped `score / totalPoints` (including `0 / totalPoints` + failed badge) rather than `'—'`, handles `hasInProgressAttempt` only when `attemptsUsed === 0`, clamps graded assignment scores to `maxPoints`, and derives `earnedPoints`/`totalPoints` directly from the loaded, clamped quiz and assignment rows so stale `progressData.gradebook` totals after a failed progress refresh never contradict displayed row scores.
- `[InstructorGradebookTable.jsx:InstructorGradebookTable]`: Uses logical RTL classes (`sticky start-0`, `border-e`, `text-start`, `ps-*`, `pe-*`) with solid opaque `bg-[#F0FDFA]` (header) and `bg-white` (body) sticky student cells so light and `html.dark` themes never bleed during horizontal scroll; wraps names in `<bdi>`, applies `dir="ltr" font-mono-tabular` to emails, dates, percentages, and score fractions, renders `grading.suspendedBadge` when `student.isActive === false` and `submission.lateBadge` when `isLate` is true, renders `'—'` when `overallGradePercentage === null`, never disables Export CSV based on `exportLimit` (so backend `413` surfaces in `AlertBanner`), shows `gradebook.noPublishedAssessmentsNote` for zero-assessment courses, and hides `Pagination` while `loading || error`.
- `[StudentGradesSummary.jsx:StudentGradesSummary]`: Makes zero network calls; renders `AlertBanner` (`gradebook.studentLoadError`) with Retry when `quizzesError || assignmentsError || quizzesLoadFailed || assignmentsLoadFailed` (staying in error state even if dismissible top warnings are cleared), pulsing skeleton (`role="status" aria-busy="true"`) while `!quizzesLoaded || !assignmentsLoaded`, 3 KPI cards with CSS `role="progressbar"` (zero charting libraries), empty state for zero published assessments, and clickable `<button>` rows navigating via `onSelectQuiz(id)` / `onSelectAssignment(id)` with `rtl:rotate-180` arrows.
- `[CourseGradebookView.jsx:CourseGradebookView]`: Calls `useCourseGradebook` unconditionally (Rules of Hooks, gated via `enabled: Boolean(canManage)`), renders a single root `<section aria-label={...}>` with `p-6 sm:p-8` padding, switches cleanly between `InstructorGradebookTable`, `StudentGradesSummary`, and warning `AlertBanner` (`gradebook.unavailable`), and keeps `.jsx` modules exporting only React components (`react-refresh` compliance).

## Side Effects
- `[useCourseGradebook.js:useCourseGradebook]`: Dispatches `gradebookAPI.getCourseGradebook` on active parameter/`refreshVersion` changes or retry, dispatches `gradebookAPI.exportCourseGradebookCsv` on export click, schedules/cancels a `300ms` search debounce timer via `window.setTimeout` / `window.clearTimeout`, and triggers Blob downloads on successful export.
- `[gradebookHelpers.js:triggerBlobDownload]`: Calls `URL.createObjectURL`, appends/clicks/removes a hidden `<a>` element on `document.body`, and schedules `URL.revokeObjectURL` after `1000ms` via `window.setTimeout`.

## Verification
- Run: `npm run lint && npm run build` (from `frontend/`)
