# Phase 4: Instructor Studio Dashboard, Course Gradebook & UTF-8 BOM CSV Export

*   **Author:** HazemO7
*   **Status:** Finalized
*   **Date:** 2026-12-15

--------------------------------------------------------------------------------

## Overview

Phase 4 adds the **Instructor Studio** dashboard (`/instructor`), a paginated **Course Gradebook** inside `CourseDetails` (`?view=gradebook`), a client-derived **Student "My Grades"** summary in the same view, and a **UTF-8 BOM CSV export** for course rosters across English (LTR) and Arabic (RTL) in **Foundry LMS** (`LMS-Project-Full-Stack`). It builds directly on Phases 1–3 with zero document migrations and three new read-only indexes.

To keep each change small, reviewable, and non-breaking against `main`, Phase 4 ships in **four sequential pull requests**:

*   **PR #4a (`feat/phase-4a-instructor-dashboard-backend`):** Adds the three read-only indexes, shared unified-progress and grade calculation service, `isEnrolled` annotation on assignment submissions, `/api/instructor/dashboard` and `/api/instructor/pending-submissions` endpoints, Jest integration tests, and backend directory `README.md` updates (including missing Phase 3 route/controller documentation).
*   **PR #4b (`feat/phase-4b-gradebook-csv-backend`):** Adds paginated Course Gradebook reads, 250-row batched streaming UTF-8 BOM CSV export with upfront 5,000-enrollment cap enforcement and formula-injection neutralization, Jest tests, and backend `README.md` updates.
*   **PR #4c (`feat/phase-4c-instructor-dashboard-frontend`):** Adds the `/instructor` Studio page, navigation bar link, assignment/submission deep-link URL preservation and pre-selection in `CourseDetails`, `Unenrolled` submission badges, and EN/AR translations.
*   **PR #4d (`feat/phase-4d-gradebook-export-frontend`):** Adds `?view=gradebook` inside `CourseDetails`, the paginated instructor gradebook matrix, client-derived Student "My Grades" summary, authenticated Blob CSV download, `/instructor` gradebook shortcuts, EN/AR RTL parity, and E2E verification.

## The Problem

After Phase 1 (4-tier RBAC, ownership/enrollment guards, Admin Console), Phase 2 (protected media storage, `buildContentDisposition`, `Course.status`), and Phase 3 (auto-graded quizzes, private assignments, grading/resubmission loop, unified progress), Foundry LMS still lacks cross-course teaching operations and roster-level grade reporting:

1.  **No Cross-Course Teaching Triage or KPI Visibility:** Instructors managing multiple `published`, `draft`, or `archived` courses must open each course and inspect individual assignments one by one to find ungraded `submitted` work. Admins also lack a teaching studio separate from `/admin` governance.
2.  **No Course-Wide Gradebook or Excel-Safe Roster Export:** `GET /api/courses/:id/progress` returns only the logged-in student's own `gradebook: { earnedPoints, totalPoints }`. Instructors have no paginated matrix across enrolled students, no way to distinguish unattempted or ungraded work from scored `0` or read-time expired `0` attempts, and no UTF-8 BOM CSV export protected against spreadsheet formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`).
3.  **Unextracted Progress Math, Missing Read Indexes & Unenrolled Contradictions:** Published-scope point clamping, `lesson: { $in: currentLessonIds }` orphan guards, and unified percentage rules live inside `progressController.js`. Meanwhile `Course`, `Enrollment`, and `Progress` lack course-leading or instructor-leading read indexes, `quizService.expireOverdueAttemptsForStudent` loops per-student writes, and `manualUnenrollUser` deletes `Enrollment` and `Progress` while keeping historical `Submission` rows—risking `0%` progress contradictions or misleading pending counts unless inbox and gradebook queries intersect `Enrollment`.
4.  **URL Parameter Overwriting on Deep-Links & Gradebook Views:** `useCurriculumNavigation.js` overwrites all search params (`setSearchParams({ [type]: id })`) whenever `?lesson=`, `?quiz=`, or `?assignment=` are absent or changed, which would wipe `?view=gradebook` and `?submission=` during hydration, and `useInstructorGrading` has no `initialSubmissionId` or missing-submission toast handling.

## Goals

*   **Instructor Studio (`/instructor`):** Provide course KPIs (owned course counts by status, enrolled students across owned courses, pending ungraded `submitted` items, and average course progress), course status filtering (`published`, `draft`, `archived`), and an oldest-first pending-grading inbox scoped to `scope=mine` by default (plus optional `scope=all` for `admin`/`super_admin` and explicit `403 Forbidden` when an `instructor` passes `scope=all`).
*   **Single Calculation Source of Truth Without Document Migrations:** Add strictly three pure read indexes (`Course { instructor: 1, status: 1 }`, `Enrollment { course: 1, createdAt: -1, _id: -1 }`, `Progress { course: 1, completed: 1, user: 1 }`) and extract published-scope progress, `lesson: { $in: currentLessonIds }` filtering, point clamping, and read-time overdue `QuizAttempt` expiry projection (`expiresAt + 30_000 < now` -> `earnedPoints: 0` in memory with zero `GET` writes) into `gradebookCalculationService.js` shared across `progressController.js`, `/instructor`, Gradebook JSON, and CSV export.
*   **Bounded Gradebook Matrix & 250-Row Streaming CSV Export:** Paginate `GET /api/courses/:id/gradebook` (`limit` default `25`, max `100`, course-scoped name/email `search`, bounded `sort` on `enrolled_desc`/`enrolled_asc`/`name_asc`/`name_desc`). Gate `GET /api/courses/:id/gradebook/export` upfront at `Enrollment.countDocuments({ course }) > 5000` (`413 Payload Too Large` before headers), stream UTF-8 BOM (`\uFEFF`) + canonical English headers + `250`-student `.lean()` keyset batches with `drain` backpressure and Node 22 `res.on("close")` disconnect handling, neutralize formula injection on headers and cells, emit RFC 5987 `Content-Disposition` filenames, and keep unattempted/ungraded/`resubmit_requested` cells blank (`""`) while reserving `0` for actual scored `0` or read-time expired `0`.
*   **Gradebook View & Assignment Deep-Linking:** Host both the instructor Gradebook matrix and the client-derived Student "My Grades" summary inside `CourseDetails` under `?view=gradebook` (accessible only when course enrollment or staff authorization succeeds, preserving `useMediaSession`), and deep-link inbox rows to `/course/:id?assignment=:aid&submission=:sid` (showing an `Unenrolled` badge when `isEnrolled === false` and stripping `?submission=` with a non-blocking info toast only when deleted or missing).
*   **CodeScene, Bilingual & Documentation Compliance:** Keep every function `<= 4` parameters and `CC <= 6`, maintain `100%` EN (LTR) / AR (RTL) key parity in `frontend/src/i18n/translations.js` with logical CSS (`start-0`, `text-start`, `dir="ltr"` / `<bdi>` on numbers and emails), and update the `README.md` in every modified directory within the same PR (including missing Phase 3 `progressController`, `assignmentController`, `quizController`, and `progressRoutes.js` notes in PR #4a).

## Non-Goals

*   Third-party charting libraries (use KPI cards, tables, and CSS progress bars only).
*   Redis caches, background materialized analytics workers, or scheduled write jobs.
*   Weighted grading categories, dropped lowest scores, extra credit, or grade curving.
*   PDF certificates, transcripts, or email/push notifications.
*   Adding Vitest or any new frontend test runner.
*   Document schema migrations or adding a 4th read index on `QuizAttempt`.
*   Server-side Gradebook sorting by computed grade or progress percentage.
*   A duplicate backend endpoint for student "My Grades" (derived on the client from existing Phase 3 endpoints).

## Open Questions

None. All product, RBAC, index, CSV, and deep-link rules are finalized.

## Critical User Journeys (CUJs)

### CUJ 1: Instructor Studio KPIs, Owned Course Filtering & Admin `scope=all` Boundary
*   **Given:** Instructor I1 owns Course C1 (`published`, 3 enrolled students, 2 `submitted` submissions on published Assignment A1 and 1 `resubmit_requested` submission on A1) and Course C2 (`draft`, 1 enrolled student, 1 `submitted` submission on unpublished Assignment A2 and 1 `submitted` submission on published Assignment A3); Instructor I2 owns Course C3 (`archived`, 2 enrolled students); Admin U1 owns no courses.
*   **When:** I1 opens `/instructor` (`scope=mine`), filters courses by `draft`, and then requests `?scope=all` (or calls `GET /api/instructor/pending-submissions?courseId=C3`); meanwhile U1 opens `/instructor` (`scope=mine`) and then switches to `scope=all`.
*   **Then:**
    *   I1's default `scope=mine` view displays only C1 and C2 (counts C1 under `published`, C2 under `draft`), excludes A1's `resubmit_requested` item and A2's unpublished-assignment submission, and reports `totalCourses: 2`, `totalEnrolledStudents: 4`, and `pendingGradingCount: 3` (2 from C1 + 1 from C2).
    *   Filtering by `draft` narrows the course list to C2; requesting `GET /api/instructor/dashboard?scope=all` or `/pending-submissions?scope=all` as I1 returns **`403 Forbidden`** (never silently clamped), and requesting `/pending-submissions?courseId=C3` (unowned) returns **`403 Forbidden`** while a nonexistent `courseId` returns **`404 Not Found`**.
    *   U1's default `scope=mine` view shows empty owned-course KPIs (`totalCourses: 0`, `averageProgressPercentage: null`) and offers the `scope=all` toggle, which surfaces C1, C2, and C3 across the platform (bucketing any legacy course lacking `status` as `"published"`).

### CUJ 2: Pending Grading Inbox Enrollment Filter & Deep-Link Fallbacks
*   **Given:** Course C1 has published Assignment A1 with Student S1 (`status: "submitted"`, currently enrolled, `User.isActive: false` suspended), Student S2 (`status: "submitted"`, unenrolled via `manualUnenrollUser`), and Student S3 (`status: "graded"`, currently enrolled).
*   **When:** Instructor I1 opens `/instructor`, sees S1 (`Suspended` badge) in the Pending Grading Inbox (without S2), clicks S1 to open `/course/C1?assignment=A1&submission=sub1`, and later visits deep-links to S2 (`/course/C1?assignment=A1&submission=sub2`), S3 (`/course/C1?assignment=A1&submission=sub3`), and a deleted submission (`/course/C1?assignment=A1&submission=missing`).
*   **Then:**
    *   `/api/instructor/pending-submissions` intersects `Submission` (`status: "submitted"`) against `Enrollment`, `Assignment` (`isPublished: true`), and existing `User` docs, so S1 appears oldest-first (`Account Status: Suspended`) while S2 does not inflate KPI counts or inbox rows.
    *   Clicking S1 opens `CourseDetails` directly on `AssignmentWorkspace` for A1 with `useInstructorGrading` selecting `sub1` (filter `'all'`), keeping `useMediaSession` mounted for inline PDF/image grading.
    *   Visiting `?assignment=A1&submission=sub2` loads `listAssignmentSubmissions` (preserving historical rows per Phase 3) with `isEnrolled: false`, pre-selects `sub2`, and displays an explicit `Unenrolled` badge; visiting `sub3` (already graded) selects `sub3` under `'all'`; visiting `missing` strips `?submission=` (`replace: true`), keeps the A1 grading list open, and shows a single StrictMode-safe non-blocking info toast.

### CUJ 3: Paginated Course Gradebook (`?view=gradebook`), Read-Time Quiz Expiry & Bounded Sorting
*   **Given:** Published Course C1 has 2 lessons, 1 published quiz (`totalPoints: 20`), 1 draft quiz (`isPublished: false`, `totalPoints: 10`), and 1 published assignment (`maxPoints: 80`). Enrolled Student S1 completed 2 current lessons plus 1 detached/orphaned `Progress` row, scored `0/20` on the published quiz, and has `status: "resubmit_requested"` on the assignment; Student S2 has an overdue `in_progress` quiz attempt (`expiresAt + 30s < now`) and no assignment submission; Student S3 (`isActive: false`, suspended) has `16/20` on the quiz and `70/80` on the assignment.
*   **When:** Course-owning Instructor I1 (or Admin U1) opens `/course/C1?view=gradebook`, sorts by `name_asc`, searches for S2 by email, and returns to Lesson 1.
*   **Then:**
    *   `useAutoPinSelection` stays suppressed while `?view=gradebook` is active, `focusMode` controls are hidden, `CourseSyllabusSidebar` clears active lesson/quiz/assignment highlights, `useMediaSession(C1)` remains mounted, and non-enrolled students visiting `?view=gradebook` see `CourseEnrollmentGate` (`data.accessDenied === true`) without firing gradebook API calls.
    *   `GET /api/courses/C1/gradebook` excludes the draft quiz (`totalPossiblePoints: 100`), computes S1's unified `Progress %` as **`50%`** (`2/4` published items: 2 lessons completed + 0 passed quizzes + 0 completed assignments out of 2 lessons + 1 quiz + 1 assignment, ignoring the detached `Progress` row via `lesson: { $in: currentLessonIds }`), projects S2's overdue `in_progress` attempt as `status: "expired", earnedPoints: 0` in memory without mutating MongoDB, renders S1's quiz as `0` and assignment as `Resubmit requested` badge (`—` points), renders S3 with `Suspended` badge and `86/100 (86%)`, and runs `Progress`/`QuizAttempt`/`Submission` queries strictly for the current page (`<= 100` IDs).
    *   Clicking a lesson in the sidebar clears `view` (`?lesson=<id>`).

### CUJ 4: Batched Streaming UTF-8 BOM CSV Export, 5,000-Row Ceiling & Formula Neutralization
*   **Given:** Course C1 titled `مسار / التطوير = 101` has 260 enrolled students (including `=HYPERLINK("http://evil","Click")`, `+cmd|...`, and Arabic names), published quiz `=SUM(A1:A2)` (`totalPoints: 20`), and published assignment `Lab "1"` (`maxPoints: 80`), plus Course C2 with 5,001 enrolled students.
*   **When:** Instructor I1 clicks **Export CSV** in C1's Gradebook view, and later clicks **Export CSV** in C2's Gradebook view.
*   **Then:**
    *   The frontend invokes `gradebookAPI.exportCourseGradebookCsv(C1, fallbackFilename)` via `downloadBlob` (`fetch()` with `Authorization: Bearer`), receives `200 text/csv; charset=utf-8` with `Content-Disposition: attachment; filename="101-gradebook.csv"; filename*=UTF-8''...` (readable via `exposedHeaders: ["Content-Disposition"]`), and saves the Blob locally.
    *   The file opens with `\uFEFF` (UTF-8 BOM) and canonical English headers: `Student Name`, `Email`, `Account Status`, `Enrolled At`, `Progress (%)`, `Quiz: '=SUM(A1:A2) (/20)`, `Assignment: Lab "1" (/80)`, `Earned Points`, `Total Possible Points`, and `Overall Grade (%)`.
    *   Formula neutralization (`'` prefix on `/^[\s]*[=+\-@\t\r]/`) runs on raw assessment titles before prefixing `Quiz: ` / `Assignment: ` and on every string cell; duplicate assessment titles append collision-free ` (#2)` / ` (#3)` suffixes tracked in a `Set`.
    *   Rows stream in index-aligned (`{ createdAt: -1, _id: -1 }`) batches of `250` students (`250 rows + 10 rows`), emitting plain integer percentages (`Progress (%)` and `Overall Grade (%)` with no `%` sign; `""` when `totalPoints === 0`), leaving unattempted/ungraded/`resubmit_requested` cells `""`, and emitting `0` only for scored `0` or read-time expired `0`.
    *   Exporting C2 checks `Enrollment.countDocuments({ course: C2 }) > 5000` **before** writing CSV headers, returns `413 Payload Too Large` JSON `{ status: "fail", message }`, and the UI surfaces the error in `AlertBanner` without downloading a truncated `.csv` file.

### CUJ 5: Client-Derived Student "My Grades" Summary & Parity with `progressController.js`
*   **Given:** Enrolled Student S1 opens `CourseDetails` for published Course C1 (with 1 published quiz `16/20`, 1 unattempted published quiz `totalPoints: 10`, 1 graded published assignment `70/80`, and 1 `resubmit_requested` assignment `maxPoints: 20`).
*   **When:** S1 switches to `?view=gradebook` ("My Grades").
*   **Then:**
    *   No extra student gradebook API request is sent; once `quizzesLoaded && assignmentsLoaded && !quizzesError && !assignmentsError`, `StudentGradesSummary` reads `progressData?.gradebook` (`earnedPoints: 86, totalPoints: 130`, falling back to client-summed clamped points if `progressData` failed transiently), derives `overallGradePercentage: 66` (`66%`) on the client, and renders each published quiz and assignment row using identical score clamping (capped at each assessment's `totalPoints` or `maxPoints`) and status badges (`16 / 20`, `Not attempted` `—`, `70 / 80`, `Resubmit requested` `—`; finalized `0`-point quiz attempts render uniformly as `0 / totalPoints` + failed badge).
    *   Clicking any quiz or assignment row closes `?view=gradebook` and navigates directly to `?quiz=<qid>` or `?assignment=<aid>` so S1 can inspect answer keys or grading feedback.

### CUJ 6: Zero-Assessment Courses, Draft/Archived Courses & EN/AR RTL Parity
*   **Given:** Published Course C4 has 0 published quizzes and 0 published assignments (`totalPossiblePoints: 0`), and Instructor I1 or Student S1 switches the UI language to Arabic (`dir="rtl"`).
*   **When:** I1 opens `/instructor` and `?view=gradebook`, or S1 opens `?view=gradebook`.
*   **Then:**
    *   `Overall Grade (%)` is `null` in JSON, `—` in the Gradebook/My Grades UI, and `""` in CSV (while `Progress (%)` continues reflecting completed lessons).
    *   In Arabic (`dir="rtl"`), sticky student columns use logical `sticky start-0` and `text-start`, all score fractions (`86 / 100`), percentages (`66%`), emails, and timestamps render in `dir="ltr" font-mono-tabular`, user/course/assessment names wrap in `<bdi>`, and all new labels and `403`/`404`/`413`/`429` server messages have 100% EN/AR parity in `translations.js`.

---

## Technical Plan (Architecture)

### 1. System Topology & PR #4a–#4d Boundaries

Phase 4 extends Phase 1's RBAC/ownership guards (`protect`, `authorize`, `isAdminRole`, `isCourseManager`), Phase 2's `buildContentDisposition` and `useMediaSession`, and Phase 3's assessment models (`Quiz`, `QuizAttempt`, `Assignment`, `Submission`) and `progressController.js` without modifying any document schema or adding background workers.

```mermaid
flowchart LR
    UI["Frontend SPA\n(/instructor + CourseDetails ?view=gradebook)"] -->|"GET /api/instructor/{dashboard,pending-submissions}"| IR["instructorRoutes (PR #4a)\nprotect + authorize(staff)"]
    UI -->|"GET /api/courses/:id/gradebook\nGET /api/courses/:id/gradebook/export (Blob)"| CR["courseRoutes (PR #4b)\nprotect + authorize(staff)"]
    UI -->|"Existing Phase 3 calls\n(progress, quizzes, assignments)"| PR3["progressController + submissionService\n(+ isEnrolled annotation in PR #4a)"]

    IR --> IS["instructorService"]
    CR --> GS["gradebookService + csvExportUtils"]
    PR3 --> CALC["gradebookCalculationService\n(Shared Scoring Logic + Read-Time Quiz Expiry)"]
    IS --> CALC
    GS --> CALC

    IS --> DB[("MongoDB\nCourse / Enrollment / Progress (3 Read Indexes)\nQuiz / QuizAttempt / Assignment / Submission")]
    GS --> DB
    CALC --> DB
```

*   **PR #4a (`feat/phase-4a-instructor-dashboard-backend`):** Adds the 3 pure read indexes on `Course`, `Enrollment`, and `Progress`; extracts `gradebookCalculationService.js` and refactors `progressController.js` to consume it; annotates `submissionService.listAssignmentSubmissions` with batched `isEnrolled: boolean` and `student.isActive`; adds `instructorValidator.js`, `instructorService.js`, `instructorController.js`, `instructorRoutes.js` (`/api/instructor/dashboard`, `/api/instructor/pending-submissions`), mounts `/api/instructor` in `backend/app.js`, adds Jest tests (`phase4a-instructor-dashboard.test.js`, `phase4TestHelpers.js`), and updates backend directory `README.md` files (including syncing missing Phase 3 documentation on `progressController.completeLesson`, `assignmentController`, `quizController`, and unmounted legacy `progressRoutes.js`).
*   **PR #4b (`feat/phase-4b-gradebook-csv-backend`):** Adds `gradebookExportLimiter` (`10` req / `5m`), `csvExportUtils.js` (UTF-8 BOM, CRLF, RFC 4180 quoting, formula neutralization on raw titles and cells, collision-free duplicate suffixing, safe ASCII filename fallback), `gradebookValidator.js`, `gradebookService.js` (unified `$lookup` paginated matrix + `250`-student index-aligned keyset CSV stream with upfront `> 5000` `413` gate), `gradebookController.js`, `GET /:id/gradebook/export` and `GET /:id/gradebook` before `GET /:id` in `courseRoutes.js`, `exposedHeaders: ["Content-Disposition"]` in `backend/app.js`, Jest tests (`phase4b-gradebook-csv.test.js`), and backend `README.md` updates.
*   **PR #4c (`feat/phase-4c-instructor-dashboard-frontend`):** Adds `instructorAPI` in `api.js`, `/instructor` route (`App.jsx`), compact `Studio` / `الاستوديو` link in `Navbar.jsx`, `pages/InstructorDashboard.jsx` + `components/instructor/*`, `?submission=` preservation in `useCurriculumNavigation.js`, `initialSubmissionId` / `onInvalidSubmission` handling (`!loading && !loadError && activeFilter === 'all'`) in `useInstructorGrading.js`, prop forwarding through `AssignmentWorkspace.jsx` -> `AssignmentRolePanel` -> `InstructorGradingPanel.jsx`, `Unenrolled` / `Suspended` badges in `InstructorGradingPanel.jsx` and `GradingFormFields.jsx` (`SelectedStudentHeader`), deep-link wiring in `CourseDetails.jsx`, EN/AR `translations.js` (including `SERVER_MESSAGE_AR`), and frontend `README.md` updates.
*   **PR #4d (`feat/phase-4d-gradebook-export-frontend`):** Adds `downloadBlob(path, fallbackFilename)` + `gradebookAPI.exportCourseGradebookCsv(courseId, fallbackFilename)` in `api.js`, `?view=gradebook` first-class view state in `useCurriculumNavigation.js`, Gradebook / My Grades button & `focusMode` hiding in `CourseHeader.jsx`, `?view=gradebook` workspace integration in `CourseDetails.jsx` (retaining `useMediaSession`, bypassing `!nav.isSelectionSettled`, gating on `!data.accessDenied`), `/course/:id?view=gradebook` shortcuts in `InstructorCoursesPanel.jsx`, `components/gradebook/*` (`CourseGradebookView`, `InstructorGradebookTable`, `StudentGradesSummary`, `useCourseGradebook`, `gradebookHelpers`), EN/AR RTL parity, frontend `README.md` updates, and E2E verification. Live inspection of `quizService.listQuizzesForStudent` and `assignmentService.listAssignmentsForStudent` confirms every field needed by `StudentGradesSummary` (`totalPoints`, `attemptsUsed`, `bestEarnedPoints`, `hasInProgressAttempt`, `passed`, `maxPoints`, `mySubmission.status`, `mySubmission.score`, `mySubmission.isLate`, `mySubmission.submittedAt`) is already returned, so zero backend changes are needed to `listCourseQuizzes` or `listCourseAssignments`.

---

### 2. Pure Read Indexes & Zero-Migration Data Contract

Phase 4 adds **zero fields** to any Mongoose schema, runs **zero document backfills**, and adds **strictly three additive read indexes**:

| Model | Index Specification | Queries Accelerated |
| --- | --- | --- |
| `Course` (`backend/src/models/Course.js`) | `{ instructor: 1, status: 1 }` | Owned-course listing and status counts on `/instructor` (`scope=mine`). |
| `Enrollment` (`backend/src/models/Enrollment.js`) | `{ course: 1, createdAt: -1, _id: -1 }` | Paginated Gradebook roster (`enrolled_desc`/`enrolled_asc`), index-aligned CSV keyset batching, and existing `getCourseEnrollments`. |
| `Progress` (`backend/src/models/Progress.js`) | `{ course: 1, completed: 1, user: 1 }` | Page-scoped and course-wide lesson completion counts (`Progress.js` already requires `course: ObjectId`). |

*   **Zero-Migration Legacy Data Guards:**
    *   **Unset `Course.status`:** Matches `courseController.js` and `enrollmentGuard.js`—any course where `status` is unset or `null` is bucketed as `"published"`.
    *   **Orphaned `Progress` rows & 1-level `modules` population:** `collectCourseLessonIds(course)` normalizes both populated `Lesson` objects and raw `ObjectId`s (`l?._id || l`) from `Course.findById(...).populate("modules", "lesson")`, deduplicates via `Map`/`Set`, and every `Progress` query filters `lesson: { $in: currentLessonIds }` so detached or deleted lessons never push `Progress %` above `100%`.
    *   **Enrollment timestamp & keyset fallback:** Legacy `Enrollment` rows normalize display/CSV timestamps via `enrollment.enrolledAt || enrollment.createdAt || null`. CSV keyset streaming runs in two index-aligned phases to avoid MongoDB type-bracketing skips when legacy rows lack `createdAt`: Phase 1 iterates `{ course: courseId, createdAt: { $type: "date" } }` descending by `{ createdAt: -1, _id: -1 }` (`$or: [{ createdAt: { $lt: lastCreatedAt } }, { createdAt: lastCreatedAt, _id: { $lt: lastId } }]`), and Phase 2 iterates `{ course: courseId, createdAt: null }` descending by `{ _id: -1 }` (`_id: { $lt: lastNullId }`).
    *   **Orphaned `Enrollment` rows:** Gradebook pagination filters out `user === null` via non-preserving `$unwind: "$user"` before `$facet` so `pagination.total` matches visible rows; CSV streaming advances keyset cursors and evaluates batch termination (`enrollments.length < CSV_BATCH_SIZE`) on raw `Enrollment` batches before skipping orphan `user === null` rows. Any existing enrolled user (including suspended `isActive: false`) is included consistently across counts and rows.

---

### 3. Shared Scoring Engine (`gradebookCalculationService.js`) & Read-Time Quiz Expiry

Extracting shared scoring and progress calculations out of `progressController.js` into `backend/src/services/gradebookCalculationService.js` ensures that `GET /api/courses/:id/progress`, `/instructor` average course progress, `GET /api/courses/:id/gradebook`, CSV export, and client-derived Student "My Grades" evaluate identical rules:

*   **Read-Time Quiz Expiry Projection (Zero `GET` Writes):** Gradebook and CSV queries load `QuizAttempt` via the existing `{ course: 1, student: 1, status: 1 }` index (`status: { $in: ["in_progress", "submitted", "expired"] }`, projecting only `quiz student status earnedPoints passed expiresAt`, excluding `gradedItems`). Any `in_progress` attempt where `expiresAt && expiresAt.getTime() + GRACE_WINDOW_MS < nowMs` (`GRACE_WINDOW_MS = 30_000`) is projected in memory as `{ status: "expired", earnedPoints: 0, passed: false }`. Inside `summarizeQuizProgress`, attempts whose projected status remains `"in_progress"` are skipped (`if (projected.status === "in_progress") continue;`) so `QuizAttempt`'s default `earnedPoints: 0` does not leak into finalized scores.
*   **Published Scope, Clamping & Tie-Breaking:** Only `Quiz` (`isPublished: true`) and `Assignment` (`isPublished: true`) count toward `totalPossiblePoints`, unified `overall.total`, and cell columns. Best quiz score takes the maximum `earnedPoints` across finalized (`submitted` and projected/persisted `expired`) attempts, clamped via `clampPointsToMax(earned, quiz.totalPoints)`; at equal `earnedPoints` (e.g., `0` from a submitted attempt and `0` from an expired attempt), `"submitted"` takes precedence over `"expired"` (`submitted` > `expired` > `in_progress` > `not_attempted`). Assignment earned score applies only when `submission.status === "graded"` and `typeof submission.score === "number"`, clamped via `clampPointsToMax(score, assignment.maxPoints)`.
*   **Bounded Dashboard `averageProgressPercentage` Aggregation:** In `instructorService.js`, `computeAverageCourseProgress` computes per-course completion percentages using bounded MongoDB `$group` aggregations intersected with active `Enrollment` pairs (`Progress { completed: true, lesson: { $in: currentLessonIds } }`, `QuizAttempt { status: "submitted", passed: true }`, and `Submission { status: { $in: ["submitted", "graded"] } }` on published assessments—read-time expiry always yields `passed: false`, so it cannot alter `overallCompleted`). A course with `enrolledCount === 0` reports `averageProgressPercentage: null` (`0` when `enrolledCount > 0 && overallTotal === 0`); top-level `kpis.averageProgressPercentage` is the rounded unweighted mean across scoped courses where `enrolledCount > 0` (`null` if no scoped course has enrollments).
*   **Unified Percentages & Zero-Points Rules:**
    *   `progressPercentage`: unified `overallTotal === 0 ? 0 : Math.round((overallCompleted / overallTotal) * 100)`, where `overallCompleted = lessonsCompleted + quizzesPassed + assignmentsCompleted` and `overallTotal = currentLessonIds.length + publishedQuizzes.length + publishedAssignments.length`.
    *   `overallGradePercentage`: `totalPossiblePoints === 0 ? null : Math.round((earnedPoints / totalPossiblePoints) * 100)`.

#### Cell State Semantics Across Gradebook JSON, UI Matrix & CSV Export

| Assessment State | Gradebook JSON Cell | Gradebook UI Matrix Cell | CSV Export Cell |
| --- | --- | --- | --- |
| Quiz: no attempt, or only unexpired `in_progress` | `{ status: "not_attempted" \| "in_progress", earnedPoints: null, passed: false, attemptsUsed: 0 }` | `Not attempted` / `In progress` badge (`—`) | `""` (blank) |
| Quiz: finalized `submitted` (including scored `0`) | `{ status: "submitted", earnedPoints: N, passed, attemptsUsed }` | Score (`N / totalPoints`) + pass/fail badge | `N` (number, `0` if scored `0`) |
| Quiz: persisted or read-time projected `expired` (with no `submitted` tie) | `{ status: "expired", earnedPoints: 0, passed: false, attemptsUsed }` | `Expired (0)` badge (`0 / totalPoints`) | `0` |
| Assignment: no submission | `{ status: "not_submitted", score: null, isLate: false, submissionId: null }` | `Not submitted` badge (`—`) | `""` (blank) |
| Assignment: `submitted` (awaiting grading) | `{ status: "submitted", score: null, isLate, submissionId }` | `Needs grading` badge (`—`) | `""` (blank) |
| Assignment: `resubmit_requested` | `{ status: "resubmit_requested", score: null, isLate, submissionId }` | `Resubmit requested` badge (`—`) | `""` (blank) |
| Assignment: `graded` (including scored `0`) | `{ status: "graded", score: N, isLate, submissionId }` | Score (`N / maxPoints`) + `Graded` badge | `N` (number, `0` if scored `0`) |
| Course has `totalPossiblePoints === 0` | `overallGradePercentage: null` | `—` | `""` (blank) |

---

### 4. API Contracts, Route Ordering & Guards

Express 5 exposes `req.query` as a read-only getter, and `authValidator.js:validateRequest` validates `req.body` and returns `{ msg }`. Phase 4 validators (`instructorValidator.js`, `gradebookValidator.js`) run pure `parse*Query(req.query)` calls with Joi `{ abortEarly: false, stripUnknown: true }`, never mutating `req.query`, and throw `AppError(..., 400)` (`{ status: "fail", message }`). Backend services reuse `resolveCurriculumActor(actorId, true)` (`curriculumService.js`), `escapeRegex` (`adminGovernanceHelper.js`), and `isCourseManager(course, actor)` (`quizService.js`/`assignmentService.js`/`submissionService.js`).

#### A. PR #4a Endpoints (`/api/instructor/*` & `/api/assignments/:id/submissions`)
Mounted at `app.use("/api/instructor", instructorRoutes)` with router-level `protect, authorize("super_admin", "admin", "instructor")`:

| Method & Path | Query Params & Validation | Summary Behavior |
| --- | --- | --- |
| `GET /api/instructor/dashboard` | `scope` (`"mine"` \| `"all"`, default `"mine"`), `status` (`"all"` \| `"published"` \| `"draft"` \| `"archived"`, default `"all"`), `page` (`>= 1`), `limit` (`1..100`, default `25`) | Rejects `instructor` + `scope=all` with `403 Forbidden`; computes scoped KPIs across all scoped courses (`statusCounts`, `enrolledCount`, `pendingGradingCount`, bounded `$group` `averageProgressPercentage`) and returns paginated filtered `courses[]` sorted `{ updatedAt: -1, _id: -1 }`. |
| `GET /api/instructor/pending-submissions` | `scope` (`"mine"` \| `"all"`, default `"mine"`), `courseId` (optional 24-hex ObjectId), `page` (`>= 1`), `limit` (`1..100`, default `25`) | Rejects `instructor` + `scope=all` (`403`), validates `courseId` (`400`, `404` if missing, `403` if unowned under `scope=mine`), and returns oldest-first (`submittedAt: 1, _id: 1`) `Submission` rows (`status: "submitted"`) joined to published `Assignment`, active `Enrollment`, and projected `User`. |
| `GET /api/assignments/:id/submissions` (Modify) | Existing `?status=all\|submitted\|resubmit_requested\|graded\|late` | Preserves Phase 3 historical submission list, populates `student` with `"_id name email isActive"`, and attaches `isEnrolled: boolean` via one batched `Enrollment` lookup (short-circuiting when `studentIds.length === 0`). |

*   **`GET /api/instructor/dashboard` Contract:**
    *   Buckets unset/null `Course.status` as `"published"`.
    *   Response (`200`): `{ status: "success", data: { scope, kpis: { totalCourses, statusCounts: { published, draft, archived }, totalEnrolledStudents, pendingGradingCount, averageProgressPercentage }, courses: [{ _id, title, status, thumbnail, instructor: { _id, name }, enrolledCount, publishedQuizCount, publishedAssignmentCount, pendingGradingCount, averageProgressPercentage, updatedAt }], pagination: { page, limit, total, totalPages } } }`.
*   **`GET /api/instructor/pending-submissions` Pipeline & Contract:**
    *   Passes `ObjectId` (`course._id` or scoped `courseIds`) into `Submission.aggregate` `$match: { course: { $in: targetCourseIds }, status: "submitted" }`, followed by `$lookup` on `assignments` (`isPublished: true`), `$lookup` on `enrollments` (`user === student && course === course`), `$lookup` on `courses` (`_id`, `title`, `status`), and pipeline `$lookup` on `users` (`$project: { _id: 1, name: 1, email: 1, isActive: 1 }`) with non-preserving `$unwind` stages **before** `$facet` (`metadata` + `data`). Excludes `resubmit_requested`, unpublished assignments, unenrolled students, and deleted `User` rows; keeps suspended enrolled students visible with `student.isActive`.
    *   Response (`200`): `{ status: "success", data: { scope, items: [{ submissionId, course: { _id, title, status }, assignment: { _id, title, maxPoints }, student: { _id, name, email, isActive }, submittedAt, isLate, submissionCount }], pagination: { page, limit, total, totalPages } } }`.

#### B. PR #4b Endpoints (`/api/courses/:id/gradebook*`)
Registered in `backend/src/routes/courseRoutes.js` **strictly in order** `GET /:id/gradebook/export` -> `GET /:id/gradebook` -> `GET /:id` (`protect, authorize("super_admin", "admin", "instructor")`, never `enrollmentGuard`):

| Method & Path | Query Params & Guards | Summary Behavior |
| --- | --- | --- |
| `GET /api/courses/:id/gradebook` | `page` (`>= 1`), `limit` (`1..100`, default `25`), `search` (trimmed, max 100 chars), `sort` (`"enrolled_desc"` default, `"enrolled_asc"`, `"name_asc"`, `"name_desc"`) | Validates `:id` (`400`), resolves active staff (`401`/`403`), loads `Course` (`404`), enforces `isCourseManager` (`403` `"Not authorized to view this course gradebook"`). Runs unified `Enrollment.aggregate` (`$lookup` projecting `{ _id: 1, name: 1, email: 1, isActive: 1 }` + non-preserving `$unwind`, escaped `escapeRegex(search)` filter, `collation: { locale: "en", strength: 2 }` on `name_*`, `{ createdAt: -1, _id: -1 }` / `{ createdAt: 1, _id: 1 }` on `enrolled_*`) before `$facet`, then hydrates `Progress`, `QuizAttempt`, and `Submission` strictly for `student: { $in: pageIds }`. |
| `GET /api/courses/:id/gradebook/export` | `gradebookExportLimiter` (`10` req / `5m` per user) | Runs same auth/manager checks, rejects `Enrollment.countDocuments({ course: courseId }) > 5000` with `413` **before** headers, and streams UTF-8 BOM + neutralized CSV in `250`-student index-aligned batches. |

*   **`GET /api/courses/:id/gradebook` Contract (`200`):**
    *   `{ status: "success", data: { course: { _id, title, status }, assessments: { quizzes: [{ _id, title, module, totalPoints, passingScore }], assignments: [{ _id, title, module, maxPoints, dueDate }], totalLessons, totalPossiblePoints }, students: [{ student: { _id, name, email, isActive }, enrolledAt, lessonsCompleted, progressPercentage, earnedPoints, totalPossiblePoints, overallGradePercentage, quizzes: { [quizId]: { status, earnedPoints, passed, attemptsUsed } }, assignments: { [assignmentId]: { status, score, isLate, submissionId } } }], pagination: { page, limit, total, totalPages }, exportLimit: 5000 } }`.

---

### 5. Batched 250-Row Streaming CSV Architecture & Security

*   **Pre-Header Size Gate & Zero-Enrollment Edge Case:** Checking `Enrollment.countDocuments({ course: courseId }) > 5000` upfront ensures oversized exports return a JSON `413` response instead of a truncated CSV file, and `0` enrollments return `200` with `\uFEFF` plus the canonical English header row.
*   **Index-Aligned Keyset Batch Streaming, Listener Cleanup & Node 22 Disconnect Safety:** Each batch fetches up to `250` `Enrollment` documents ordered by `{ createdAt: -1, _id: -1 }` (two-phase date-then-null cursor), advances cursor state and evaluates termination (`enrollments.length < CSV_BATCH_SIZE`) on raw `Enrollment` docs before skipping orphan `user === null` rows, loads `User` (`.select("_id name email isActive").lean()`), `Progress` (`lesson: { $in: currentLessonIds }`), `QuizAttempt` (projected without `gradedItems`), and `Submission` (projected to `assignment student status isLate score`) strictly for those `250` IDs, formats lines with `\r\n`, and awaits `drain` raced against `res` `"close"` (detaching both `res.off("drain", ...)` and `res.off("close", ...)` per batch so `MaxListenersExceededWarning` never triggers). Disconnect tracking attaches `res.on("close", onClose)` (`if (!res.writableFinished) aborted = true;`, never `req.on("close")` which fires immediately in Node 22 when a `GET` request finishes reading) and removes `onClose` in `finally`. `gradebookController.js:exportCourseGradebookCsv` wraps streaming in local `try/catch` (`next(err)` if `!res.headersSent`; `logger.error` + `res.destroy(err)` if `res.headersSent`).
*   **CSV Formula-Injection Neutralization & Filename Hygiene (`csvExportUtils.js`):**
    *   `disambiguateAssessmentTitles` neutralizes raw assessment titles (`neutralizeCsvFormula(rawTitle)` prepending `'` on `/^[\s]*[=+\-@\t\r]/`) **before** prefixing `Quiz: ` / `Assignment: ` and tracks formatted labels in a `Set` so ` (#2)` / ` (#3)` suffixes never collide with existing literal titles. `escapeCsvCell(value)` returns `""` for `null`/`undefined`, applies formula neutralization, and performs RFC 4180 CSV quoting.
    *   `buildGradebookExportFilename(courseTitle)` strips `/` and `\`, trims, truncates to `<= 150` chars, builds an ASCII-safe stem trimming leading/trailing `-._` (falling back to `"gradebook.csv"` when empty so Arabic-only titles never emit `"-gradebook.csv"`), and calls `buildContentDisposition` with UTF-8 `<sanitizedTitle>-gradebook.csv` for `filename*=UTF-8''...`.
    *   `backend/app.js` adds `exposedHeaders: ["Content-Disposition"]` to `cors(...)` so cross-origin `fetch()` clients can read the server-generated filename.
*   **Structured Telemetry:** Because `requestLogger.js:sanitizeUrlForLog` strips query parameters, `instructorController` and `gradebookController` emit non-PII `logger.info` events recording `{ requestId, userId, scope, page, limit, courseId, studentCount, lazyExpiredCount, durationMs, aborted, capRejected }` (never logging student names, emails, or scores).

---

### 6. Frontend Architecture, URL State Machine & Bilingual RTL Design

```mermaid
stateDiagram-v2
    [*] --> CurriculumItem: "?lesson= | ?quiz= | ?assignment="
    [*] --> GradebookView: "?view=gradebook"
    CurriculumItem --> GradebookView: "openGradebookView()\n(clears lesson/quiz/assignment/submission)"
    GradebookView --> CurriculumItem: "selectItem(type, id)\n(clears view=gradebook)"
    CurriculumItem --> AssignmentDeepLink: "?assignment=:aid&submission=:sid"
    AssignmentDeepLink --> CurriculumItem: "selectItem(other)\n(strips submission=)"
    AssignmentDeepLink --> AssignmentDeepLink: "missing submissionId -> strip ?submission= + info toast"
```

*   **PR #4c (`/instructor` Studio & Deep-Linking):**
    *   `App.jsx` registers `/instructor` behind `<ProtectedRoute allowedRoles={['super_admin', 'admin', 'instructor']}>`; `Navbar.jsx` adds a concise Studio link (`/instructor`, labeled `Studio` / `الاستوديو`) gated on `canCreateCourse` (`canAuthorCourses && !mustChangePassword`), verified in PR #4c for single-line fit at `lg` (`1024px`) in both EN and AR.
    *   `useCurriculumNavigation.js` preserves `?submission=` when `?assignment=` matches, strips `?submission=` whenever switching to any other item or view, and normalizes unmatched `?assignment=<deletedId>&submission=<sid>` back to the resolved fallback item once assessments finish loading.
    *   `useInstructorGrading({ assignmentId, initialSubmissionId, onInvalidSubmission })` (`<= 4` params; `activeFilter` already defaults to `'all'`) syncs `selectedId` and resets `activeFilter` to `'all'` via `useEffect` when `initialSubmissionId` changes while mounted, keeps `onInvalidSubmission` in a ref, keys `resolvedDeepLinkRef` on `${assignmentId}:${initialSubmissionId}` (StrictMode-safe), and invokes `onInvalidSubmission` **only** when `initialSubmissionId && !loading && !loadError && activeFilter === 'all'`. Manual submission row clicks stay strictly local (no URL rewrite).
    *   Props (`initialSubmissionId`, `onInvalidSubmission`) thread through `CourseDetails.jsx` -> `AssignmentWorkspace.jsx` -> `AssignmentRolePanel` -> `InstructorGradingPanel.jsx`. `InstructorGradingPanel.jsx` and `GradingFormFields.jsx` (`SelectedStudentHeader`) display `Unenrolled` (`isEnrolled === false`) and `Suspended` (`student?.isActive === false`) badges.
*   **PR #4d (`?view=gradebook`, Student "My Grades" & Blob CSV Download):**
    *   `useCurriculumNavigation.js` reads `searchParams.get('view') === 'gradebook'` (`isGradebookView`), suppresses `useAutoPinSelection`, clears `selectedLessonId`/`selectedQuizId`/`selectedAssignmentId` to `null` when `isGradebookView` is true, and exposes `openGradebookView()` / `closeGradebookView()` (falling back to `setSearchParams({}, { replace: true })` when `items.length === 0`), alongside existing `selectQuiz` / `selectAssignment`.
    *   `CourseHeader.jsx` mounts the Gradebook / My Grades trigger button (when `!accessDenied` for `canManage` or `isStudent`, calling `isGradebookView ? closeGradebookView : openGradebookView`) and hides the `focusMode` toggle while `isGradebookView` is true.
    *   `CourseDetails.jsx` keeps `useMediaSession(activeCourseId)` mounted at top level, computes `effectiveFocusMode = focusMode && !nav.isGradebookView`, renders `<CourseGradebookView>` inside the `lg:col-span-8` workspace slot **before** `!nav.isSelectionSettled` strictly when `!data.accessDenied`, and forwards `quizRefreshVersion`/`assignmentRefreshVersion` into `CourseGradebookView` (`useCourseGradebook` gated strictly on `canManage`).
    *   `InstructorCoursesPanel.jsx` adds `/course/:id?view=gradebook` shortcut buttons on course cards (landed in PR #4d alongside `?view=gradebook` support).
    *   `StudentGradesSummary.jsx` computes Student "My Grades" after `quizzesLoaded && assignmentsLoaded && !quizzesError && !assignmentsError`, reading `progressData?.gradebook` (falling back to client-summed clamped `quizzes` + `assignments` totals if `progressData` failed transiently), with clickable rows calling `nav.selectQuiz(id)` / `nav.selectAssignment(id)`.
    *   `api.js:downloadBlob(path, fallbackFilename)` sends `Authorization: Bearer` and `Accept: text/csv, application/json` (omitting `Content-Type: application/json`), calls `parseError` on `!res.ok` (surfacing JSON `413`/`429` errors in `AlertBanner`), and parses `filename*=` via `decodeURIComponent` (`try/catch`) before falling back to `filename=` and `fallbackFilename`.
    *   All Gradebook tables use logical Tailwind classes (`sticky start-0`, `text-start`, `ps-*`, `pe-*`), `dir="ltr" font-mono-tabular` on numeric fractions, percentages, emails, and dates, `<bdi>` around student/course/assessment names, table-driven CodeScene helpers (`<= 4` params, `CC <= 6`), and 100% EN/AR parity in `translations.js` (including `SERVER_MESSAGE_AR` entries for `"Access denied, requires one of roles: super_admin, admin, instructor"`, `"Not authorized to access platform-wide instructor scope"`, `"Not authorized to view this course gradebook"`, `"Course exceeds the 5,000-student CSV export limit"`, and `"Too many gradebook export requests. Please try again later."`).

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Adding a 4th `QuizAttempt` Index & Mutating Expired Attempts on `GET /gradebook`
*   **Pros:** Persists `status: "expired"` immediately in MongoDB whenever an instructor views the Gradebook or exports CSV.
*   **Cons:** Requires a 4th index (`{ course: 1, status: 1, expiresAt: 1 }`) on `QuizAttempt` or sequential per-student writes (`expireOverdueAttemptsForStudent`) across up to 5,000 students inside HTTP `GET` handlers, creating write amplification and lock/timeout risks on search keystrokes.
*   **Reason for Rejection:** Rejected by author: Gradebook and CSV export query `QuizAttempt` via the existing `{ course: 1, student: 1, status: 1 }` index and apply read-time in-memory expiry projection (`expiresAt + 30_000 < now` -> `earnedPoints: 0`) with zero `GET` database writes.

### Alternative B: Server-Side Gradebook Sorting by Computed Grade or Progress Percentage
*   **Pros:** Allows sorting an entire multi-thousand-student course by `overallGradePercentage` or `progressPercentage`.
*   **Cons:** Because `Progress`, `QuizAttempt`, and `Submission` live in separate collections from `Enrollment`, sorting by computed percentages requires aggregating and scoring every enrolled student on every page turn, defeating DB-first pagination and forcing full-roster scoring per request.
*   **Reason for Rejection:** Rejected by author: `GET /api/courses/:id/gradebook` restricts `sort` to `enrolled_desc`, `enrolled_asc`, `name_asc`, and `name_desc` so `Progress`, `QuizAttempt`, and `Submission` queries run only for `<= 100` `studentId`s on the current page.

### Alternative C: Full In-Memory Buffered CSV (`res.send`) Without Streaming
*   **Pros:** Simpler controller code without `res.write` backpressure or disconnect listeners.
*   **Cons:** Materializing up to 5,000 student rows × all course lessons/attempts/submissions in one buffer spikes Node heap and delays time-to-first-byte.
*   **Reason for Rejection:** Rejected by author: `GET /api/courses/:id/gradebook/export` gates `Enrollment.countDocuments > 5000` (`413`) before writing headers, then streams `250`-student keyset batches with `drain` backpressure and Node 22 `res.on("close")` cancellation.

### Alternative D: Dropping `scope=all` or Silently Clamping `instructor` `scope=all` to `mine`
*   **Pros:** Eliminates one query parameter or avoids `403` error paths on `/instructor`.
*   **Cons:** Dropping `scope=all` prevents admins from triaging platform-wide pending grading from Instructor Studio; silently clamping `instructor` `scope=all` to `mine` masks permission errors and misleads API consumers.
*   **Reason for Rejection:** Rejected by author: `scope=mine` is the default for all staff roles, `admin`/`super_admin` may pass `scope=all`, and `instructor` requests passing `scope=all` fail explicitly with `403 Forbidden`.

### Alternative E: Separate `GET /api/courses/:id/my-grades` Student Endpoint
*   **Pros:** Mirrors the instructor Gradebook JSON structure directly for students.
*   **Cons:** Duplicates payloads already loaded in `CourseDetails` (`quizzesAPI.listByCourse`, `assignmentsAPI.listByCourse`, `progressAPI.getCourseProgress`) and creates a second calculation path that can drift.
*   **Reason for Rejection:** Rejected by author: live `listQuizzesForStudent` and `listAssignmentsForStudent` already expose all required per-item fields alongside `progressData.gradebook`, so `StudentGradesSummary` derives rows purely on the client.

### Alternative F: Dedicated `/course/:id/gradebook` Route Outside `CourseDetails`
*   **Pros:** Isolates route components without modifying `useCurriculumNavigation`.
*   **Cons:** Unmounts `CourseDetails` and `useMediaSession(activeCourseId)`, tearing down active media cookie refresh timers whenever an instructor or student toggles between lessons and grades.
*   **Reason for Rejection:** Rejected by author: hosting the Gradebook at `/course/:id?view=gradebook` keeps `useMediaSession` mounted across workspace transitions.

### Alternative G: Reusing `courseOwnershipGuard("course")` on Gradebook & CSV Routes
*   **Pros:** Avoids writing a custom manager check in `gradebookService.js`.
*   **Cons:** `courseOwnershipGuard("course")` hardcodes `"Not authorized to modify this course curriculum"` on `403` (misleading on a read-only Gradebook/CSV route) and triggers a duplicate `Course.findById` lookup before service execution.
*   **Reason for Rejection:** Rejected during design review: `courseRoutes.js` gates `/gradebook` and `/gradebook/export` with `protect, authorize("super_admin", "admin", "instructor")` and delegates `404` / `isCourseManager` (`403`) checks once inside `gradebookService.js` (mirroring `quizService.js` and `assignmentService.js`).

### Alternative H: Direct `<a href>` / `window.open` CSV Download
*   **Pros:** Lets the browser stream downloads natively without Blob assembly.
*   **Cons:** `protect` middleware requires `Authorization: Bearer <token>` and rejects `lms_media` cookie tokens (`401`), and browsers cannot parse JSON `413`/`429` responses into an inline `AlertBanner` on direct navigation.
*   **Reason for Rejection:** Rejected during design review: `api.js:downloadBlob` uses `fetch()` with `Authorization: Bearer`, parses `!res.ok` JSON errors into `AlertBanner`, and triggers download via `URL.createObjectURL`.

### Alternative I: Charting Libraries, Redis/Workers, Weighted Grading, PDFs, Notifications & Vitest
*   **Pros:** Richer visualizations, background caching, weighted GPAs, and PDF certificates.
*   **Cons:** Introduces heavy bundle dependencies, external Redis/worker infrastructure, schema migrations, and extra test runners outside project scope.
*   **Reason for Rejection:** Rejected by author: excluded per Phase 4 scope constraints.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Security & Privacy:**
    *   `/api/instructor/*` requires `protect`, `authorize("super_admin", "admin", "instructor")`, and fresh active-user validation via `resolveCurriculumActor` (`401`/`403`); `instructor` + `scope=all` returns `403 Forbidden`; `pending-submissions?courseId=` returns `404` when missing and `403` when unowned under `scope=mine`.
    *   `/api/courses/:id/gradebook*` requires `protect`, `authorize("super_admin", "admin", "instructor")`, and `isCourseManager`; `enrollmentGuard` is never attached so students cannot access instructor gradebook or CSV endpoints (`403`).
    *   All `$lookup` stages and `User.find` queries project strictly `{ _id: 1, name: 1, email: 1, isActive: 1 }` so `password`, `resetPasswordToken`, and `tokenVersion` never enter Node memory.
    *   CSV export neutralizes formula injection (`/^[\s]*[=+\-@\t\r]/` -> `'`) on raw assessment titles and all cell values, emits `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`, sanitizes filenames safely, and enforces `gradebookExportLimiter` (`10` req / `5m` per user, `429`).
    *   Structured `logger.info` telemetry emits only non-PII operational counts (`requestId`, `userId`, `scope`, `page`, `limit`, `courseId`, `studentCount`, `lazyExpiredCount`, `durationMs`, `aborted`, `capRejected`).
*   **Performance & Resource Ceilings:**
    *   Strictly 3 pure read indexes (`Course { instructor: 1, status: 1 }`, `Enrollment { course: 1, createdAt: -1, _id: -1 }`, `Progress { course: 1, completed: 1, user: 1 }`) with zero document migrations.
    *   Gradebook executes one unified `Enrollment.aggregate` pipeline before hydrating `Progress`, `QuizAttempt` (projected without `gradedItems`), and `Submission` (projected without `text`/`files`/`feedback`) for at most `100` `studentId`s; dashboard `averageProgressPercentage` uses bounded `$group` aggregations.
    *   CSV export rejects `Enrollment.countDocuments({ course }) > 5000` upfront (`413`) before headers flush and streams `250`-student `.lean()` keyset batches with `drain` backpressure, listener cleanup, and Node 22 `res.on("close")` disconnect handling.
*   **Rollout & Backward Compatibility:**
    *   PRs `#4a`–`#4d` merge sequentially onto `main` using additive routes and indexes only, preserving existing Phase 1–3 API contracts and seeded data (verified by the Phase 1–3 and Phase 4 Jest integration suites).
    *   Handles legacy unset `Course.status` (bucketed `"published"`), legacy `Enrollment` docs lacking `createdAt` (two-phase keyset cursor + `enrolledAt || createdAt`), orphaned `Progress` docs (`lesson: { $in: currentLessonIds }`), and orphaned `enrollment.user === null` rows safely.
*   **Maintainability & Localization:**
    *   Every new/modified function complies with CodeScene thresholds (`<= 4` parameters, cyclomatic complexity `<= 6`) via table-driven sort/filter maps and small single-purpose helpers.
    *   `100%` EN (LTR) / AR (RTL) parity in `frontend/src/i18n/translations.js` (including `SERVER_MESSAGE_AR` mappings for all new `403`, `404`, `413`, and `429` messages) plus logical CSS (`start-0`, `text-start`, `dir="ltr"` / `<bdi>`).
    *   Update the `README.md` in every modified directory within the same PR.

### Future Improvements

*   **Async Export Job for >5,000-Student Cohorts:** When a single course exceeds the synchronous `5,000`-student export cap, offload generation to an async job storing a private `FileAsset` downloadable by the instructor.
*   **Optional Weighted Assessment Categories:** If future curriculum phases require category weights (`Quizzes 40%`, `Assignments 60%`), extend `Course` and `gradebookCalculationService.js` behind a feature flag.
*   **Per-Question & Per-Assignment Analytics:** Add item-level difficulty and score distribution summaries using existing `QuizAttempt.gradedItems` without altering core schemas.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Target Files to Create/Modify

#### PR #4a — Backend Indexes, Shared Scoring Service, `isEnrolled` Annotation & Instructor Studio APIs (`feat/phase-4a-instructor-dashboard-backend`)

##### 1. `backend/src/models/Course.js`, `backend/src/models/Enrollment.js`, & `backend/src/models/Progress.js` (Modify)
*   **Type / Scope:** Mongoose Schemas (Pure Read Indexes Only — Zero Migrations)
*   **Proposed Changes:**
    *   `Course.js`: add `courseSchema.index({ instructor: 1, status: 1 });`
    *   `Enrollment.js`: add `enrollmentSchema.index({ course: 1, createdAt: -1, _id: -1 });`
    *   `Progress.js`: add `progressSchema.index({ course: 1, completed: 1, user: 1 });` (alongside existing `{ user: 1, lesson: 1 }` unique index).

##### 2. `backend/src/services/gradebookCalculationService.js` & `backend/src/controllers/progressController.js` (Create / Modify)
*   **Type / Scope:** Shared Scoring & Progress Service (`<= 4` params, `CC <= 6`) & Refactored Controller
*   **Proposed Changes:**
    *   Extract into `gradebookCalculationService.js`:
        *   `collectCourseLessonIds(course)`: normalizes both populated `Lesson` objects and raw `ObjectId`s (`(course?.modules || []).flatMap((m) => (Array.isArray(m?.lesson) ? m.lesson.map((l) => l?._id || l).filter(Boolean) : []))`, deduplicated).
        *   `clampPointsToMax(earned, maxPoints)`, `isOverdueInProgressAttempt(attempt, nowMs)` (`GRACE_WINDOW_MS = 30_000` reused from `quizService.js`), and `projectAttemptForRead(attempt, nowMs)` (projecting overdue `in_progress` attempts to `{ status: "expired", earnedPoints: 0, passed: false }` in memory without DB writes).
        *   `summarizeQuizProgress(publishedQuizzes, attempts, nowMs)`: projects attempts via `projectAttemptForRead`, skips any attempt whose projected status remains `"in_progress"`, clamps best points via `clampPointsToMax`, and breaks ties at equal `earnedPoints` in favor of `"submitted"` over `"expired"`.
        *   `summarizeAssignmentProgress(publishedAssignments, submissions)` and `buildStudentGradeRow(studentInput)` (computing unified `progressPercentage`, `earnedPoints`, `totalPossiblePoints`, `overallGradePercentage`, and keyed `quizzes` / `assignments` cells matching Section 3's table).
        *   `computeAverageCourseProgress({ enrolledCount, overallTotal, completedPairsCount })`: returns `null` when `enrolledCount === 0`, `0` when `enrolledCount > 0 && overallTotal === 0`, and `Math.round((completedPairsCount / (enrolledCount * overallTotal)) * 100)` otherwise; `computePlatformAverageProgress(courseAverages)` returns the rounded unweighted mean across courses with non-null values (`null` if none).
    *   Update `progressController.js` to import `collectCourseLessonIds`, `summarizeQuizProgress`, and `summarizeAssignmentProgress` from `gradebookCalculationService.js` and simplify `Course.findById(courseId).populate("modules", "lesson")`, preserving exact legacy top-level keys (`percentage`, `completedCount`, `totalLessons`, `completedLessons`) and `expireOverdueAttemptsForStudent`.

##### 3. `backend/src/services/submissionService.js` (Modify)
*   **Type / Scope:** Existing Assignment Submission Service
*   **Proposed Changes:**
    *   In `listAssignmentSubmissions(assignmentId, query, userId)`: populate `student` with `"_id name email isActive"`. Collect unique non-null `student._id`s; if `studentIds.length === 0`, skip `Enrollment.find` (`enrolledSet = new Set()`), otherwise run `Enrollment.find({ course: course._id, user: { $in: studentIds } }).select("user").lean()`. Attach `isEnrolled: Boolean(sub.student?._id && enrolledSet.has(String(sub.student._id)))` via `formatManagerSubmissionRow(sub, enrolledSet)` while preserving all historical submission records.

##### 4. `backend/src/validators/instructorValidator.js` (Create)
*   **Type / Scope:** Express 5-Safe Pure Query Validation (`CC <= 6`)
*   **Proposed Changes:**
    *   Export `parseDashboardQuery(rawQuery)` and `parsePendingSubmissionsQuery(rawQuery)` using Joi `{ abortEarly: false, stripUnknown: true }` (never mutating Express 5's read-only `req.query`): validate `scope` (`"mine"` | `"all"`, default `"mine"`), `status` (`"all"` | `"published"` | `"draft"` | `"archived"`, default `"all"`), optional 24-hex `courseId` (allowing `""` -> `undefined`), `page` (`>= 1`, default `1`), and `limit` (`1..100`, default `25`), throwing `AppError(message, 400)`.

##### 5. `backend/src/services/instructorService.js` (Create)
*   **Type / Scope:** Application Service (`<= 4` params, `CC <= 6`)
*   **Proposed Changes:**
    *   Export `getInstructorDashboard(actorId, query)` and `listPendingSubmissions(actorId, query)`:
        *   Resolve active staff via `resolveCurriculumActor(actorId, true)` from `./curriculumService` (`401` / `403`).
        *   If `query.scope === "all"` and `!isAdminRole(actor.role)`, throw `AppError("Not authorized to access platform-wide instructor scope", 403)` (never silently clamp).
        *   `getInstructorDashboard`: query scoped courses (`scope === "mine" ? { instructor: actor._id } : {}`) with `.select("_id title status thumbnail instructor modules updatedAt").populate("modules", "lesson").populate("instructor", "_id name").sort({ updatedAt: -1, _id: -1 }).lean()`, bucket unset/null `course.status` as `"published"`, compute counts and `averageProgressPercentage` via bounded MongoDB `$group` aggregations intersected with active `Enrollment` (no unbounded `QuizAttempt.gradedItems` or `Submission.text` hydration), apply `status` filter and `page`/`limit` pagination, and return `{ scope, kpis, courses, pagination }`.
        *   `listPendingSubmissions`: if `query.courseId` is set, verify `Course.findById(query.courseId).select("_id instructor")` (`404` if missing) and under `scope === "mine"` verify `isCourseManager(course, actor)` (`403` if unowned); pass `ObjectId` `targetCourseIds` into `Submission.aggregate` `$match: { course: { $in: targetCourseIds }, status: "submitted" }`, `$lookup` `assignments` (`isPublished: true`), `$lookup` `enrollments` (`user === student && course === course`), `$lookup` `courses` (`_id`, `title`, `status`), and pipeline `$lookup` on `users` (`$project: { _id: 1, name: 1, email: 1, isActive: 1 }`) with non-preserving `$unwind` before `$facet` (`metadata` + `data` sorted `{ submittedAt: 1, _id: 1 }`). Emit non-PII `logger.info` telemetry.

##### 6. `backend/src/controllers/instructorController.js`, `backend/src/routes/instructorRoutes.js`, & `backend/app.js` (Create / Modify)
*   **Type / Scope:** Express Controller, Router & App Entry
*   **Proposed Changes:**
    *   `instructorController.js`: thin `catchAsync` handlers `getDashboard` and `getPendingSubmissions` delegating to `instructorValidator` and `instructorService` and returning `{ status: "success", data }`.
    *   `instructorRoutes.js`: router applying `router.use(protect, authorize("super_admin", "admin", "instructor"))` with `GET /dashboard` and `GET /pending-submissions`.
    *   `backend/app.js`: require `./src/routes/instructorRoutes` and mount `app.use("/api/instructor", instructorRoutes)` alongside existing routers (before `globalErrorHandler`).

##### 7. `backend/src/tests/phase4a-instructor-dashboard.test.js`, `backend/src/tests/helpers/phase4TestHelpers.js`, & Backend `README.md` Updates (Create / Modify)
*   **Type / Scope:** Jest Integration Tests & Directory Contracts
*   **Proposed Changes:**
    *   Test `scope=mine` vs admin `scope=all` vs `instructor` `scope=all` (`403`), invalid `scope`/`status`/`courseId` (`400`), `pending-submissions?courseId=` `404` (nonexistent) and `403` (unowned under `scope=mine`), exclusion of `resubmit_requested`, unpublished assignments (`isPublished: false`), deleted `User` rows, and unenrolled students from KPIs/inbox, inclusion of `draft`/`archived`/unset-`status` courses and suspended enrolled students (`isActive: false`), `0`-enrollment `averageProgressPercentage: null`, `listAssignmentSubmissions` `isEnrolled` + `isActive`, `gradebookCalculationService` 1-level `.populate("modules", "lesson")` parity with `GET /api/courses/:id/progress`, and schema index verification (`Course`, `Enrollment`, `Progress`).
    *   Update `backend/README.md`, `backend/src/README.md`, `backend/src/models/README.md`, `backend/src/validators/README.md`, `backend/src/services/README.md`, `backend/src/controllers/README.md` (adding `progressController.completeLesson` lock/actor/404 details and `assignmentController`/`quizController` admin-bypass 404 & `req.query.status` forwarding alongside `instructorController`), and `backend/src/routes/README.md` (documenting unmounted legacy `progressRoutes.js` vs `app.js` direct mounts and adding `instructorRoutes.js`); create `backend/src/tests/README.md` and `backend/src/tests/helpers/README.md`.

---

#### PR #4b — Backend Course Gradebook API & 250-Row Streaming UTF-8 BOM CSV Export (`feat/phase-4b-gradebook-csv-backend`)

##### 8. `backend/src/middleware/rateLimiter.js` & `backend/app.js` (Modify)
*   **Type / Scope:** Rate Limiter & CORS Configuration
*   **Proposed Changes:**
    *   `rateLimiter.js`: add `gradebookExportLimiter` (`windowMs: 5 * 60 * 1000`, `max: 10`, `keyGenerator: userOrIpKeyGenerator`, `{ status: "fail", message: "Too many gradebook export requests. Please try again later." }`).
    *   `backend/app.js`: add `exposedHeaders: ["Content-Disposition"]` to `cors(...)`.

##### 9. `backend/src/utils/csvExportUtils.js` (Create)
*   **Type / Scope:** Pure CSV Security & Formatting Utility (`<= 4` params, `CC <= 6`)
*   **Proposed Changes:**
    *   Export `UTF8_BOM` (`"\uFEFF"`), `neutralizeCsvFormula(value)` (prepends `'` when `String(value)` matches `/^[\s]*[=+\-@\t\r]/`), `escapeCsvCell(value)` (returns `""` for `null`/`undefined`; applies `neutralizeCsvFormula`, doubles internal `"`, quotes fields containing `,`, `"`, `\r`, `\n`), `formatCsvRow(cells)` (joins with `,` and appends `\r\n`), `disambiguateAssessmentTitles(items, prefix, pointsKey)` (calls `neutralizeCsvFormula` on raw `item.title` before prefixing `Quiz: ` / `Assignment: ` and tracks formatted labels in a `Set` to append collision-free ` (#2)`/` (#3)` suffixes), and `buildGradebookExportFilename(courseTitle)` (strips `/`, `\`, control chars, trims, truncates `<= 150` chars, trims leading/trailing `-._` on the ASCII stem so empty non-ASCII stems fall back to `"gradebook.csv"` rather than `"-gradebook.csv"`, while preserving UTF-8 `<sanitizedTitle>-gradebook.csv` for `buildContentDisposition(name, true)`).

##### 10. `backend/src/validators/gradebookValidator.js` (Create)
*   **Type / Scope:** Express 5-Safe Pure Query Validator (`CC <= 6`)
*   **Proposed Changes:**
    *   Export `parseGradebookQuery(rawQuery)`: validates `page` (`>= 1`, default `1`), `limit` (`1..100`, default `25`), `search` (trimmed string, `max(100)`, default `""`), and `sort` (`"enrolled_desc"` | `"enrolled_asc"` | `"name_asc"` | `"name_desc"`, default `"enrolled_desc"`) using Joi `{ abortEarly: false, stripUnknown: true }` without mutating `req.query`, throwing `AppError(message, 400)`.

##### 11. `backend/src/services/gradebookService.js` (Create)
*   **Type / Scope:** Gradebook & Streaming CSV Service (`<= 4` params, `CC <= 6`)
*   **Proposed Changes:**
    *   Export `MAX_CSV_EXPORT_STUDENTS = 5000`, `CSV_BATCH_SIZE = 250`, `getCourseGradebook(courseId, actorId, query)`, and `streamCourseGradebookCsv(courseId, actorId, res)`:
        *   Validate `courseId` via `isValidObjectId` (`400`), resolve active staff via `resolveCurriculumActor(actorId, true)` (`401`/`403`), load `Course.findById(courseId).populate("modules", "lesson")` (`404`), and enforce `isCourseManager(course, actor)` (`403` `"Not authorized to view this course gradebook"`).
        *   Load published `Quiz` (`isPublished: true`, sorted `{ module: 1, order: 1, createdAt: 1 }`, projected without `questions`) and published `Assignment` (`isPublished: true`, sorted `{ module: 1, order: 1, createdAt: 1 }`), plus `currentLessonIds` via `collectCourseLessonIds(course)`.
        *   For `getCourseGradebook`: run one unified `Enrollment.aggregate` pipeline (`$match: { course: course._id }`, `$sort` `{ createdAt: -1, _id: -1 }` / `{ createdAt: 1, _id: 1 }` before `$lookup` when `enrolled_* && !search`, pipeline `$lookup` on `users` projecting `{ _id: 1, name: 1, email: 1, isActive: 1 }` + non-preserving `$unwind: "$user"`, optional `escapeRegex(search)` `$match` on `user.name`/`user.email`, `$sort` with `collation: { locale: "en", strength: 2 }` when `name_*`, `$facet` `metadata`/`data`). Hydrate `Progress` (`lesson: { $in: currentLessonIds }`), `QuizAttempt` (`.select("quiz student status earnedPoints passed expiresAt").lean()`), and `Submission` (`.select("assignment student status isLate score").lean()`) strictly for `student: { $in: pageStudentIds }`, passing each through `gradebookCalculationService` (with read-time quiz expiry projection).
        *   For `streamCourseGradebookCsv`: check `await Enrollment.countDocuments({ course: course._id }) > 5000` **before** calling `res.setHeader` (`413` `AppError("Course exceeds the 5,000-student CSV export limit", 413)`); set headers (`Content-Type: text/csv; charset=utf-8`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Content-Disposition: buildGradebookExportFilename(course.title)`), attach `res.on("close", onClose)` (`if (!res.writableFinished) aborted = true;`), write `UTF8_BOM` + neutralized header row, and stream `250`-student `.lean()` batches via two-phase index-aligned keyset cursors (`{ createdAt: { $type: "date" } }` descending `{ createdAt: -1, _id: -1 }` then `{ createdAt: null }` descending `{ _id: -1 }`), advancing cursors and checking `enrollments.length < CSV_BATCH_SIZE` on raw batches before skipping orphan `user === null`, cleaning up per-batch `drain`/`close` listeners (`res.off(...)`) on settlement, and removing `onClose` in `finally`. Emit non-PII `logger.info` telemetry.

##### 12. `backend/src/controllers/gradebookController.js` & `backend/src/routes/courseRoutes.js` (Create / Modify)
*   **Type / Scope:** Controller & Express Router Ordering
*   **Proposed Changes:**
    *   `gradebookController.js`: `getCourseGradebook` (`catchAsync`, `200` `{ status: "success", data }`) and `exportCourseGradebookCsv` (wraps `streamCourseGradebookCsv` in local `try/catch`: forwards `err` to `next(err)` if `!res.headersSent`; logs via `logger.error` and calls `res.destroy(err)` if `res.headersSent`).
    *   `courseRoutes.js`: register **strictly before** `router.get("/:id", ...)`:
        1. `router.get("/:id/gradebook/export", protect, authorize("super_admin", "admin", "instructor"), gradebookExportLimiter, gradebookController.exportCourseGradebookCsv);`
        2. `router.get("/:id/gradebook", protect, authorize("super_admin", "admin", "instructor"), gradebookController.getCourseGradebook);`
        3. Existing `router.get("/:id", protect, courseController.getCourseById);`

##### 13. `backend/src/tests/phase4b-gradebook-csv.test.js` & Backend `README.md` Updates (Create / Modify)
*   **Type / Scope:** Jest Integration Tests & Directory Contracts
*   **Proposed Changes:**
    *   Test RBAC (`student` `403`, non-owner `instructor` `403`, owner & admins `200`, draft/archived course access for managers, `404` missing course), bounded `sort` (`enrolled_desc`/`enrolled_asc`/`name_asc`/`name_desc` + case-insensitive `collation` + `400` invalid), course-scoped `escapeRegex(search)` (`+`, `(`), read-time overdue quiz expiry (`expiresAt + 30s < now` -> `0` with MongoDB doc untouched) + `submitted` tie-breaking over `expired` at `0` + unexpired `in_progress` ignored, `isPublished: false` exclusion, orphaned `Progress` lesson guard, orphan `user === null` pagination & cursor safety, suspended student badge, blank `""` vs `0` vs `null`/`""` on zero-assessment courses, upfront `413` over mocked/threshold `> 5000` count before headers, `> 250` two-batch keyset streaming including legacy null-`createdAt` rows, Node 22 `res.on("close")` abort safety, UTF-8 BOM + CRLF + formula neutralization on raw titles & cells + ` (#2)` collision guard, RFC 5987 Arabic filename (`"gradebook.csv"` ASCII fallback), and `gradebookExportLimiter` (`429`).
    *   Update `backend/README.md`, `backend/src/README.md`, `backend/src/middleware/README.md`, `backend/src/validators/README.md`, `backend/src/services/README.md`, `backend/src/controllers/README.md`, `backend/src/routes/README.md`, `backend/src/utils/README.md`, and `backend/src/tests/README.md`.

---

#### PR #4c — Frontend `/instructor` Studio Dashboard & Deep-Linking (`feat/phase-4c-instructor-dashboard-frontend`)

##### 14. `frontend/src/services/api.js`, `frontend/src/App.jsx`, & `frontend/src/components/Navbar.jsx` (Modify)
*   **Type / Scope:** API Client, Route Guard & Navigation Entry
*   **Proposed Changes:**
    *   `api.js`: add `instructorAPI` (`getDashboard({ scope, status, page, limit })`, `getPendingSubmissions({ scope, courseId, page, limit })`) using `requestJson` + `URLSearchParams` (omitting empty `courseId` so filter resets do not trigger `400`).
    *   `App.jsx`: lazy-load `InstructorDashboard` and mount `<Route path="/instructor" element={<ProtectedRoute allowedRoles={['super_admin', 'admin', 'instructor']}><InstructorDashboard /></ProtectedRoute>} />`.
    *   `Navbar.jsx`: add a concise Studio link (`/instructor`, label `t('nav.instructorStudio')` -> `Studio` / `الاستوديو`) gated on `canCreateCourse` (`canAuthorCourses && !mustChangePassword`) in `PrimaryNavLinks`, verified for single-line fit at `lg` (`1024px`) in EN/AR.

##### 15. `frontend/src/pages/InstructorDashboard.jsx` & `frontend/src/components/instructor/*` (Create)
*   **Type / Scope:** Page & Feature Subpackage (`<= 4` params, `CC <= 6`)
*   **Proposed Changes:**
    *   Create `frontend/src/components/instructor/{useInstructorDashboard.js,InstructorKpiGrid.jsx,InstructorCoursesPanel.jsx,PendingGradingInbox.jsx,instructorHelpers.js,README.md}`:
        *   `InstructorKpiGrid`: 4 accessible KPI cards + CSS progress bar (no charting libraries) for owned/scoped courses, enrolled students, pending grading count, and average progress % (`—` when `null`).
        *   `InstructorCoursesPanel`: course status filter tabs (`all`, `published`, `draft`, `archived`), optional `scope=mine`/`scope=all` toggle visible strictly when `isAdminOrSuper(currentUser)` is true, course cards with status badges, instructor name when `scope=all`, enrolled/assessment counts, CSS progress bar, and links to `/course/:id` (gradebook shortcut buttons are added in PR #4d alongside `?view=gradebook`).
        *   `PendingGradingInbox`: oldest-first queue of `submitted` items with optional course filter, `Suspended` badge when `student.isActive === false`, `Late` badge, `dir="ltr"` timestamps/emails, `<bdi>` names, pagination (`Pagination.jsx`), and row links to `/course/:courseId?assignment=:assignmentId&submission=:submissionId`.
    *   Create `InstructorDashboard.jsx` composing these panels with `AlertBanner` error/retry states and EN/AR RTL layout.

##### 16. `frontend/src/components/course/useCurriculumNavigation.js`, `frontend/src/components/assignment/useInstructorGrading.js`, `frontend/src/components/assignment/AssignmentWorkspace.jsx`, `frontend/src/components/assignment/InstructorGradingPanel.jsx`, `frontend/src/components/assignment/GradingFormFields.jsx`, & `frontend/src/pages/CourseDetails.jsx` (Modify)
*   **Type / Scope:** Deep-Link Preservation & Pre-Selection
*   **Proposed Changes:**
    *   `useCurriculumNavigation.js`: expose `selectedSubmissionId` (`urlSubmissionId` when `activeItem?.type === 'assignment' && activeItem.id === urlAssignmentId`, else `null`) and `clearSubmissionParam()`; update `selectItem` and `useAutoPinSelection` to preserve `submission` **only** when selecting/pinning the same `?assignment=` target, strip `?submission=` when navigating to any other lesson, quiz, or assignment, and normalize unmatched `?assignment=<deletedId>&submission=<sid>` back to the resolved fallback item once assessments finish loading.
    *   `useInstructorGrading.js`: update signature to `useInstructorGrading({ assignmentId, initialSubmissionId = '', onInvalidSubmission })` (`<= 4` params; `activeFilter` already defaults to `'all'`); keep `onInvalidSubmission` in a ref; add a `useEffect` syncing `selectedId` and resetting `activeFilter` to `'all'` plus `resolvedDeepLinkRef` (`${assignmentId}:${initialSubmissionId}`) when `initialSubmissionId` changes while mounted; invoke `onInvalidSubmission()` once **only** when `initialSubmissionId && !loading && !loadError && activeFilter === 'all'` and `initialSubmissionId` is absent from results. Keep manual row clicks strictly local (no URL rewrite).
    *   `AssignmentWorkspace.jsx`, `InstructorGradingPanel.jsx`, & `GradingFormFields.jsx`: thread `initialSubmissionId` and `onInvalidSubmission` through `AssignmentWorkspace` -> `AssignmentRolePanel` -> `InstructorGradingPanel`, and render `Unenrolled` (`submission.isEnrolled === false`) and `Suspended` (`submission.student?.isActive === false`) badges in `InstructorGradingPanel.jsx` (`SubmissionRowMeta`) and `GradingFormFields.jsx` (`SelectedStudentHeader`).
    *   `CourseDetails.jsx`: pass `initialSubmissionId={nav.selectedSubmissionId}` and `onInvalidSubmission` (`clearSubmissionParam` + `addToast(t('grading.deepLinkNotFound'), 'info')`) into `AssignmentWorkspace`.

##### 17. `frontend/src/i18n/translations.js` & Frontend `README.md` Updates (Modify)
*   **Type / Scope:** EN/AR Translations & Directory Contracts
*   **Proposed Changes:**
    *   Add 100% matching EN/AR keys under `instructor.*`, `grading.unenrolledBadge`, `grading.suspendedBadge`, `grading.deepLinkNotFound`, `nav.instructorStudio` (`Studio` / `الاستوديو`), and `SERVER_MESSAGE_AR` entries for `"Access denied, requires one of roles: super_admin, admin, instructor"` and `"Not authorized to access platform-wide instructor scope"`.
    *   Update `frontend/src/README.md`, `frontend/src/pages/README.md`, `frontend/src/services/README.md`, `frontend/src/components/README.md`, `frontend/src/components/course/README.md`, `frontend/src/components/assignment/README.md`, `frontend/src/i18n/README.md`, and create `frontend/src/components/instructor/README.md`.

---

#### PR #4d — Frontend `?view=gradebook`, Instructor Matrix, Student "My Grades", Blob CSV Download & E2E (`feat/phase-4d-gradebook-export-frontend`)

##### 18. `frontend/src/services/api.js` (Modify)
*   **Type / Scope:** Authenticated Blob Helper & Gradebook API Wrapper
*   **Proposed Changes:**
    *   Add `downloadBlob(path, fallbackFilename)` reusing `BASE_URL`, `customFetch`, and `parseError` on `!res.ok`, sending `Authorization: Bearer` and `Accept: text/csv, application/json` (omitting `Content-Type: application/json`), parsing `filename*=` via `decodeURIComponent` (`try/catch`) before falling back to `filename=` and `fallbackFilename`, and returning `{ blob, filename }`.
    *   Add `gradebookAPI`: `getCourseGradebook(courseId, { page, limit, search, sort })` (`requestJson`, omitting empty `search`) and `exportCourseGradebookCsv(courseId, fallbackFilename)` (`downloadBlob`).

##### 19. `frontend/src/components/course/useCurriculumNavigation.js`, `frontend/src/components/course/CourseHeader.jsx`, `frontend/src/pages/CourseDetails.jsx`, & `frontend/src/components/instructor/InstructorCoursesPanel.jsx` (Modify)
*   **Type / Scope:** First-Class `?view=gradebook` Mode & Shortcut Integration
*   **Proposed Changes:**
    *   `useCurriculumNavigation.js`: read `view === 'gradebook'` (`isGradebookView`), suppress `useAutoPinSelection` and return `null` for `selectedLessonId`/`selectedQuizId`/`selectedAssignmentId` when `isGradebookView` is true, expose `openGradebookView()` (sets `{ view: 'gradebook' }` with `{ replace: true }`, clearing `lesson`/`quiz`/`assignment`/`submission`) and `closeGradebookView()` (restores fallback item via `selectItem` when `items.length > 0`, else clears query via `setSearchParams({}, { replace: true })`), and clear `view` in `selectItem` (preserving existing `selectQuiz` / `selectAssignment`).
    *   `CourseHeader.jsx`: accept `isStudent`, `isGradebookView`, and `onToggleGradebook`; render Gradebook / My Grades button when `!accessDenied && (canManage || isStudent)` and hide `focusMode` button when `isGradebookView` is true.
    *   `CourseDetails.jsx`: keep `useMediaSession(activeCourseId)` mounted at top level; compute `effectiveFocusMode = focusMode && !nav.isGradebookView`; render `<CourseGradebookView>` in `lg:col-span-8` **before** `!nav.isSelectionSettled` strictly when `!data.accessDenied && nav.isGradebookView`, passing `canManage`, `isStudent`, `course`, `quizzes`, `assignments`, `progressData`, `quizzesLoaded`, `assignmentsLoaded`, `quizzesError`, `assignmentsError`, `quizRefreshVersion`, `assignmentRefreshVersion`, and `nav` actions.
    *   `InstructorCoursesPanel.jsx`: add `/course/:id?view=gradebook` shortcut buttons on course cards.

##### 20. `frontend/src/components/gradebook/*` (Create)
*   **Type / Scope:** Gradebook UI & State Subpackage (`<= 4` params, `CC <= 6`)
*   **Proposed Changes:**
    *   Create `frontend/src/components/gradebook/{gradebookHelpers.js,useCourseGradebook.js,InstructorGradebookTable.jsx,StudentGradesSummary.jsx,CourseGradebookView.jsx,README.md}`:
        *   `gradebookHelpers.js`: pure helpers for student row derivation (clamping with `Math.min`), client fallback totals when `progressData` is `null`, blank/zero/badge cell formatting, CSV trigger helper (`URL.createObjectURL` + temporary `<a download>` + `URL.revokeObjectURL`), and client-derived `overallGradePercentage` (`null` -> `'—'`).
        *   `useCourseGradebook.js`: gated strictly on `canManage`, manages `page`, `limit` (`25`), `300ms` debounced `search`, bounded `sort` (`enrolled_desc | enrolled_asc | name_asc | name_desc`), `refreshVersion` re-fetch on assessment edits, stale-request guards, and CSV export loading/error state.
        *   `InstructorGradebookTable.jsx`: paginated matrix with sticky first student column (`sticky start-0 text-start`), `Suspended` badge when `!student.isActive`, `<bdi>` names, `dir="ltr" font-mono-tabular` scores/emails/dates, distinct status badges (`Not attempted`, `In progress`, `Expired (0)`, `Not submitted`, `Needs grading`, `Resubmit requested`), CSV Export button (showing `AlertBanner` on `413`/`429`), and `Pagination.jsx`.
        *   `StudentGradesSummary.jsx`: gated on `quizzesLoaded && assignmentsLoaded && !quizzesError && !assignmentsError` (with loading/error fallback), reads `progressData?.gradebook` with client-summed fallback if `progressData` is `null`, renders summary KPIs and clickable quiz/assignment rows calling `nav.selectQuiz(id)` / `nav.selectAssignment(id)` (rendering finalized `0`-point quiz attempts uniformly as `0 / totalPoints` + failed badge).
        *   `CourseGradebookView.jsx`: switches between `InstructorGradebookTable` (`canManage`) and `StudentGradesSummary` (`isStudent`), plus a Back-to-Curriculum button (`closeGradebookView`).

##### 21. `frontend/src/i18n/translations.js` & Frontend `README.md` Updates (Modify)
*   **Type / Scope:** EN/AR RTL Parity & Directory Contracts
*   **Proposed Changes:**
    *   Add 100% EN/AR parity keys under `gradebook.*` and `SERVER_MESSAGE_AR` entries for `"Not authorized to view this course gradebook"`, `"Course exceeds the 5,000-student CSV export limit"`, and `"Too many gradebook export requests. Please try again later."`.
    *   Update `frontend/src/README.md`, `frontend/src/pages/README.md`, `frontend/src/services/README.md`, `frontend/src/components/README.md`, `frontend/src/components/course/README.md`, `frontend/src/components/instructor/README.md`, `frontend/src/i18n/README.md`, and create `frontend/src/components/gradebook/README.md`.

### Verification Plan

*   **Backend Unit & Integration Tests:**
    *   PR #4a: `npm test` (inside `backend/`, running `jest --runInBand --forceExit`, including `phase4a-instructor-dashboard.test.js` and full regression suite).
    *   PR #4b: `npm test` and `npm run test:coverage` (inside `backend/`, including `phase4b-gradebook-csv.test.js` covering CSV BOM, raw-title and cell formula neutralization, `> 5000` `413`, `250`-row two-phase keyset batching, `res.on("close")` abort, and rate limiting).
*   **Frontend Lint & Production Build:**
    *   PR #4c & PR #4d: `npm run lint && npm run build` (inside `frontend/`, zero ESLint errors/warnings, clean Vite bundle).
*   **Static Quality & Bilingual Parity:**
    *   Verify every added/modified JS/JSX function stays within `<= 4` parameters and `CC <= 6`.
    *   Verify zero missing keys between `TRANSLATIONS.en` and `TRANSLATIONS.ar` in `frontend/src/i18n/translations.js`.
*   **E2E & RTL Verification (PR #4d):**
    *   Run live full-stack E2E verification across EN (`dir="ltr"`) and AR (`dir="rtl"`): `/instructor` (`scope=mine` vs admin `scope=all`, `403` guard, status filters), inbox deep-link (`/course/:id?assignment=:aid&submission=:sid` for enrolled, already-graded, unenrolled `isEnrolled: false`, and deleted toast), `?view=gradebook` for both instructor matrix (search, sort, pagination, read-time expired `0`, suspended badge, CSV Blob download opened and verified for BOM + headers + escaped formulas) and student "My Grades" (`progressData?.gradebook` match + row click to `?quiz=`/`?assignment=`).
