# Phase 3: Auto-Graded Quizzes, Assignments, Grading/Resubmission Loop & Unified Progress

*   **Author:** HazemO7
*   **Status:** Finalized
*   **Date:** 2026-12-06

--------------------------------------------------------------------------------

## Overview

Phase 3 adds auto-graded quizzes, multi-mode assignments with an instructor grading and resubmission loop, and additive unified course progress to **Foundry LMS** (`LMS-Project-Full-Stack`) across both English (LTR) and Arabic (RTL). Instructors and admins can author quizzes and assignments inside individual modules (grouped after lessons) or as course-final assessments (`module: null`). Enrolled students can take timed or untimed quizzes, submit assignments combining text, safe external links, and protected file uploads (`PDF`, `JPEG`, `PNG`, `WebP`) via Phase 2's `FileAsset` pipeline, and track completion across lessons, quizzes, and assignments while laying the raw-points foundation required by Phase 4's Instructor Dashboard and Gradebook CSV export.

To keep every pull request small, reviewable, and non-breaking against `main`, Phase 3 ships in **four sequential pull requests**:

*   **PR #3a (Backend Quizzes & Lock TTL Hygiene):** Adds a MongoDB TTL index on `GovernanceLock.expiresAt` so dynamic lock keys never accumulate; introduces `Quiz` (with `hasAttempts` lock guard) and `QuizAttempt` models, uniform option-set auto-grading (`single_choice`, `multiple_choice`, `true_false`), lazy expiry (`expiresAt + 30s` grace), `409` structural edit locks, `/api/quizzes/*` and `GET /api/courses/:id/quizzes`, quiz cascade and module-move guards, and Jest tests.
*   **PR #3b (Backend Assignments, Private Submission Media & Additive Unified Progress):** Extends `FileAsset` with `visibility: "submission"` and nullable `assignment`/`submission` refs; adds student submission upload (`POST /api/files/submission-upload`, non-video ceiling, document/image types only), student pending-file deletion (`DELETE /api/files/:id`), zero-window async submission delivery checks (active user, role, enrollment, published course), and a cross-domain visibility firewall blocking `visibility: "submission"` from course/lesson/prompt attachments; adds `Assignment`, `Submission`, `/api/assignments/*`, `GET /api/courses/:id/assignments`, full cascade cleanup, additive `GET /api/courses/:id/progress` (`overall`, `lessons`, `quizzes`, `assignments`, `gradebook`), and Jest tests.
*   **PR #3c (Frontend Quizzes & Unified Progress UI):** Focuses strictly on quizzes and unified progress — extracts lesson/quiz curriculum navigation (`?lesson=`, `?quiz=`, unified Prev/Next) out of `CourseDetails.jsx`, updates `CourseHeader` to display unified `overall` progress, updates `CourseSyllabusSidebar` for grouped `Lessons -> Quizzes` per module plus Course Final Quizzes (even when a course has zero modules), adds quiz authoring/taking/results components with server-calibrated countdown timers and browser draft recovery, clears drafts on auth changes, and maintains EN/AR parity.
*   **PR #3d (Frontend Assignments & Instructor Grading UI):** Adds assignment navigation (`?assignment=`) and `Assignments` sidebar subsections, extends `FileUploader` with custom upload handler and upfront `maxFiles` batch enforcement plus reusable props on `MarkdownNotesField`, adds assignment authoring, student submission/resubmission, and inline instructor grading views reusing Phase 2 PDF/image/Markdown components, and completes EN/AR parity.

## The Problem

After Phase 1 (4-tier RBAC, ownership/enrollment guards, Admin Console) and Phase 2 (protected local `FileAsset` storage, `HTTP 206` MP4 streaming, inline PDF/image viewers, Markdown notes), Foundry LMS still lacks automated assessment and coursework collection:

1.  **No Automated Assessment or Timed Evaluation:** Courses consist exclusively of static lessons marked complete manually. Instructors cannot build auto-graded quizzes, enforce time limits or attempt caps, or control when answer keys and explanations are revealed.
2.  **No Private Student File Submissions or Grading Loop:** Phase 2's upload and pending-delete routes restrict access to instructors and admins and enforce a 250 MB video upload ceiling, while `FileAsset.visibility` only supports `"public"` and `"enrolled"` (which would expose one student's homework to every enrolled classmate). There is no workflow for students to submit assignments or for instructors to score work, give feedback, and request resubmissions.
3.  **Lesson-Only Progress & Missing Phase 4 Gradebook Foundation:** `GET /api/courses/:id/progress` counts only completed lessons. Without normalized quiz attempts and graded assignment records exposed under a published-scope raw-points contract, Phase 4's Instructor Dashboard and Gradebook CSV export would require retroactive schema migrations.
4.  **Unbounded Dynamic Lock Retention & Hotspot Growth:** `GovernanceLock` leaves released lock documents in MongoDB indefinitely with no TTL index, and `curriculumService.js` and `CourseDetails.jsx` are already large modules that must not absorb new assessment responsibilities inline.

## Goals

*   **Module-Grouped & Course-Final Placement:** Organize assessments cleanly as grouped sections inside each module (`Lessons -> Quizzes -> Assignments`, ordered within each section) plus a Course Final Assessments section (`module: null`, rendered even on module-less courses), using direct `{ course, module, order }` pointers on `Quiz` and `Assignment` without duplicating arrays on `Module` or `Course`.
*   **Tamper-Resistant Auto-Graded Quizzes Without Background Cron Workers:** Support `single_choice`, `multiple_choice` (exact option-set match), and `true_false` via one uniform option-set model; reject duplicate `questionId` payloads (`400`) and grade strictly over `quiz.questions` with set-normalized selections; enforce `expiresAt = startedAt + timeLimitMinutes * 60_000` with a 30-second network grace window, server clock calibration, browser draft recovery, and atomic lazy expiry (`status: "expired"`, `earnedPoints: 0`, `percentage: 0`, `submittedAt: expiresAt`) on every read, list, start, submit, and progress call; enforce idempotent active-attempt resume (`questionOrder` preserved), highest-score grading, pass-or-exhausted answer-key reveal, immutable graded snapshots, and atomic `409 Conflict` structural edit locks (including `passingScore`) once `hasAttempts` becomes `true`.
*   **Private, Phase-2-Reusing Assignments & Resubmission Loop:** Allow any non-empty combination of text, `http:`/`https:` external URL, and up to 5 deduplicated uploaded `PDF`/`JPEG`/`PNG`/`WebP` files (using existing `PlatformSettings` document/image limits); enforce zero-window privacy on `visibility: "submission"` assets (active user, matching role, enrolled student in a published course, owning instructor for attached submissions only, and admins) plus a cross-domain visibility firewall blocking submission files from attaching to courses, lessons, or assignment prompts; store one in-place `(assignment, student)` `Submission` whose `submissionCount` increments on every student edit, with deadline enforcement on pre-grading edits and deadline bypass exclusively for `status: "resubmit_requested"` (preserving original `isLate` and prior instructor `feedback`).
*   **Additive Unified Progress & Phase 4 Gradebook Readiness:** Preserve every existing top-level key on `GET /api/courses/:id/progress` (`status`, `percentage`, `completedCount`, `totalLessons`, `completedLessons`) lesson-scoped so `main`'s `CourseHeader.jsx` never breaks across PR #3b/#3c, while adding `overall`, `lessons`, `quizzes`, `assignments`, and `gradebook: { earnedPoints, totalPoints }` scoped strictly to published items (`isPublished: true`).
*   **Complete Deletion Cascades, Safe Concurrency & Bilingual Quality:** Cascade-delete dependent attempts/submissions and stage all linked prompt, submission, and unsubmitted pending `FileAsset`s into `PendingDeletion` on course, module, quiz, assignment, and Super Admin user (`executeUserDeletion`, preserving transferred-course `enrolled`/`public` assets and nulling `gradedBy`) deletion while preserving records with immediate access block on `manualUnenrollUser`; bound dynamic `GovernanceLock` keys with a 3600s TTL index on `expiresAt`; prevent cross-lock races without nested transactions; and maintain full EN LTR / AR RTL parity and updated EGM directory `README.md` contracts on every PR.

## Non-Goals

*   WebSockets, live proctoring, tab-switch telemetry, or browser lockdown.
*   Background cron workers or job queues for auto-submitting expired quizzes (handled solely via lazy expiry + client auto-submit inside the 30s grace window).
*   Question banks, randomized question pools, or essay/short-answer/AI grading.
*   `ZIP` or archive file uploads (student submissions stay strictly within `PDF`, `JPEG`, `PNG`, and `WebP`).
*   Per-assignment submission-mode toggle flags or multi-version submission history tables.
*   Weighted grading categories, custom rubric engines, or plagiarism detection.
*   Instructor Dashboard (`/instructor`), full Course Gradebook UI tab, or CSV export (deferred to Phase 4, which will read Phase 3's data models directly with zero schema migrations).
*   Adding Vitest or any new frontend test runner.

## Open Questions

None. All product, security, concurrency, and PR-sequencing rules are finalized.

## Critical User Journeys (CUJs)

### CUJ 1: Instructor Authors a Module Quiz and Hits Structural Edit Lock
*   **Given:** An authenticated course-owning `instructor` (or `admin`/`super_admin`) managing Course C (any `Course.status`).
*   **When:** The instructor opens `QuizBuilderModal` in `CourseDetails.jsx`, creates a draft quiz (`isPublished: false`) under Module M (or Course Final `module: null`) with `single_choice`, `multiple_choice`, and `true_false` questions (`points >= 1`), `timeLimitMinutes: 15`, `passingScore: 70`, `maxAttempts: 2`, and `shuffleQuestions: true`, publishes it (`isPublished: true`), and later tries to edit a question's options or `passingScore` after Student S starts Attempt 1—and then saves metadata-only changes (`title`, `description`, `timeLimitMinutes`, `maxAttempts`).
*   **Then:** Creating/updating validates question option counts and answer sets and computes `totalPoints`; once Student S starts Attempt 1, `Quiz.hasAttempts` atomically flips to `true`, causing any payload supplying `questions` or `passingScore` to fail with `409 Conflict`; `QuizBuilderModal` omits locked structural fields when `hasAttempts === true` so safe metadata edits (`title`, `description`, `isPublished`, `maxAttempts`, `timeLimitMinutes`, `shuffleQuestions`, `order`, same-course `module` move) succeed without altering `expiresAt` or `questionOrder` on any already-active `in_progress` attempt.

### CUJ 2: Student Takes a Timed Quiz, Refreshes Mid-Attempt, Expires Lazily, and Triggers Answer-Key Reveal
*   **Given:** Enrolled Student S in `published` Course C with published Quiz Q (`timeLimitMinutes: 10`, `maxAttempts: 2`, `passingScore: 70`, `shuffleQuestions: true`).
*   **When:** S opens Quiz Q (`GET /api/quizzes/:id`), clicks Start (`POST /api/quizzes/:id/attempts`), answers two questions, refreshes the browser mid-attempt, submits Attempt 1 with `50%` (fail), starts Attempt 2, closes the tab without submitting, and returns 12 minutes later (past `expiresAt + 30s`).
*   **Then:** `GET /api/quizzes/:id` returns quiz metadata and attempt summaries **without `questions`**; `startAttempt` returns `serverNow`, `expiresAt`, and stripped questions ordered by `questionOrder`; refreshing auto-resumes the active `in_progress` attempt idempotently (keeping `startedAt`, `expiresAt`, `questionOrder`, and restoring browser draft answers); Attempt 1 immediately shows score (`50%`) and `passed: false` while omitting `gradedItems` (including `correctOptionIds`, per-question `isCorrect`, and `explanation`); returning after `expiresAt + 30s` lazily transitions Attempt 2 to `status: "expired"`, `earnedPoints: 0`, `percentage: 0`, `submittedAt: expiresAt`; because finalized attempts (`2`) now reach `maxAttempts` (`2`), `canRevealAnswers` becomes `true` across Quiz Q's finalized attempts and S can inspect Attempt 1's frozen `gradedItems` snapshot while unified progress records Quiz Q as not passed and Gradebook uses S's highest score (`50%`).

### CUJ 3: Student Submits a Private Multi-File Assignment and Zero-Window Privacy Holds
*   **Given:** Enrolled Student S1 and enrolled Student S2 in `published` Course C, course-owning Instructor I1, non-owning Instructor I2, and published Assignment A (with an instructor-uploaded PDF prompt attachment).
*   **When:** S1 downloads A's prompt PDF (`visibility: "enrolled"`), uploads 2 `PDF`/`PNG` files via `POST /api/files/submission-upload?courseId=C`, removes 1 pending file via `DELETE /api/files/:id`, attaches a replacement image plus text and an `https://` link, and submits via `PUT /api/assignments/:id/submission`; meanwhile S2 and I2 attempt `GET /api/files/:subFileId`, I1 attempts `GET /api/files/:pendingSubFileId` before S1 submits, and later an admin unenrolls S1 (`manualUnenrollUser`) or suspends S1 while S1 still holds a valid 5-minute `lms_media` cookie.
*   **Then:** `POST /api/files/submission-upload` enforces `Math.max(maxDocumentSizeMB, maxImageSizeMB)` pre-Multer and inside Multer (blocking chunked bypasses) and rejects `MP4` or `ZIP` (`415`); `DELETE /api/files/:id` atomically claims and deletes S1's own pending submission file without racing with `PUT /submission`; submitting deduplicates repeated `FileAsset` IDs before capping at 5 files and transitions attached files to `status: "attached", visibility: "submission", submission: subId`; S2 and I2 receive `403` on S1's submission files; I1 receives `403` on S1's unsubmitted `pending` files and `200` on S1's `attached` submission files; an admin cannot attach any `visibility: "submission"` file to a course, lesson, or assignment prompt (`403`); and immediately after `manualUnenrollUser` or suspension, S1's submission record and files remain preserved in MongoDB while S1's next `GET /api/files/:subFileId` (both `pending` and `attached`) immediately returns `403` because async delivery verifies active user, matching role, published course, and `Enrollment.exists`.

### CUJ 4: Pre-Grading Edit, Late Policy Enforcement & Resubmission Loop
*   **Given:** Assignment A with `dueDate = T`, `allowLateSubmission: false`, `maxPoints: 100`, and Student S who submitted on time (`originalSubmittedAt < T`, `isLate: false`, `status: "submitted"`, `submissionCount: 1`).
*   **When:** (a) Before `T`, S edits their `submitted` submission; (b) after `T`, S tries to edit their still-ungraded `submitted` submission; (c) Instructor I1 opens the inline grading panel (even if Course C is later set to `draft` or `archived`), reviews S's attached PDF/images, and sets `status: "resubmit_requested"` with mandatory `feedback`; (d) After `T`, S replaces an uploaded file and resubmits; (e) I1 grades S `85/100` (`status: "graded"`), and later tries to lower `Assignment.maxPoints` to `80`.
*   **Then:** (a) Pre-grading edit before `T` succeeds and increments `submissionCount` to `2` (so an instructor holding stale `expectedSubmissionCount: 1` receives `409 Conflict`); (b) pre-grading edit after `T` is rejected (`403`) because `allowLateSubmission` is `false`; (c) transitioning to `resubmit_requested` requires non-empty `feedback`, clears `score`/`gradedAt`/`gradedBy` to `null`, and drops Assignment A from S's unified progress completion count; (d) resubmitting while `status === "resubmit_requested"` bypasses `dueDate`/`allowLateSubmission: false`, increments `submissionCount`, preserves `isLate: false` from `originalSubmittedAt` and preserves I1's prior `feedback` until re-graded, stages the replaced `FileAsset` into `PendingDeletion`, and restores Assignment A's completed status in unified progress; (e) once `status === "graded"`, S cannot edit (`403`), and lowering `Assignment.maxPoints` below `85` fails with `409 Conflict` serialized against grading under `"assignment:" + assignmentId`.

### CUJ 5: Additive Unified Progress & Phase 4 Gradebook Consistency Across PRs #3b–#3d
*   **Given:** Published Course C containing 2 lessons, 1 published quiz (`totalPoints: 20`), 1 unpublished draft quiz (`totalPoints: 10`), and 1 published assignment (`maxPoints: 80`). Enrolled Student S has completed both lessons, passed the published quiz with `16/20` (after an earlier `10/20` attempt), and received `70/80` on the assignment.
*   **When:** `main`'s pre-PR-#3c `CourseHeader.jsx` OR PR #3c+'s updated `CourseHeader.jsx` calls `GET /api/courses/:id/progress`.
*   **Then:** The response preserves exact legacy lesson-scoped top-level keys (`completedCount: 2`, `totalLessons: 2`, `percentage: 100`, `completedLessons: [l1, l2]`) so pre-PR-#3c `CourseHeader.jsx` renders `2/2 (100%)` cleanly, AND returns additive unified fields: `overall: { completed: 4, total: 4, percentage: 100 }`, `lessons: { completed: 2, total: 2, completedIds: [l1, l2] }`, `quizzes: { passed: 1, total: 1, passedIds: [q1] }`, `assignments: { completed: 1, total: 1, completedIds: [a1], resubmitRequestedIds: [] }`, and `gradebook: { earnedPoints: 86, totalPoints: 100 }` (strictly excluding the unpublished draft quiz from both `overall.total` and `gradebook.totalPoints`).

### CUJ 6: Deletion Cascades, Protected Module Moves & Super Admin User Deletion
*   **Given:** Course C with Module M containing Quiz Q (with attempts) and Assignment A (with prompt attachments and student submissions holding `visibility: "submission"` `FileAsset`s), plus a former instructor whose course was transferred via `executeCourseTransfer`.
*   **When:** An instructor/admin tries to detach or cross-course move Module M, deletes Module M / Quiz Q / Assignment A / Course C (after explicit UI `ConfirmDialog` cascade warning), or a `super_admin` permanently deletes Student S or the former instructor (`executeUserDeletion`).
*   **Then:** Detaching or moving Module M across courses fails with `409 Conflict` BEFORE `Course` is mutated; deleting Module M, Quiz Q, Assignment A, or Course C cascade-deletes dependent `QuizAttempt`/`Submission` rows (strictly after shared-curriculum `409` checks pass) and stages all linked prompt and submission `FileAsset`s into `PendingDeletion`; and `executeUserDeletion` deletes the user's student `QuizAttempt`s and `Submission`s, nulls `Submission.gradedBy` references, and stages the user's deleted submission files plus any `visibility: "submission"` or `status: "pending"` `FileAsset`s into `PendingDeletion` while preserving attached `enrolled`/`public` assets on transferred courses.

---

## Technical Plan (Architecture)

### 1. System Topology & PR #3a–#3d Boundaries

Phase 3 builds directly on Phase 1's RBAC/governance middleware (`protect`, `authorize`, `isAdminRole`, `courseOwnershipGuard`, `enrollmentGuard`, `governanceLockService`) and Phase 2's media engine (`FileAsset`, `PendingDeletion`, `storageService`, `fileValidationService`, `mediaCleanupService`, `mediaReaperService`, `fileDeliveryService`, `useMediaSession`, `FileUploader`, `PdfViewerCard`, `ImageLightboxGallery`, `MarkdownRenderer`). `GET /api/courses/:id/progress` is mounted directly in `backend/app.js` (line 95), while `backend/src/routes/progressRoutes.js` is legacy and unmounted; Phase 3 extends `progressController.getCourseProgress` on the live `GET /api/courses/:id/progress` route.

```mermaid
flowchart LR
    UI["CourseDetails SPA\n(useCurriculumNavigation + useMediaSession)"] -->|"GET /api/courses/:id/{full,quizzes,assignments,progress}"| API["Express API"]
    UI -->|"POST/PUT/DELETE /api/quizzes/*\nPOST /api/quizzes/:id/attempts\nPOST /api/quizzes/attempts/:aid/submit"| QZ["Quiz Layer (PR #3a)\nquizController + quizService + quizGradingService"]
    UI -->|"POST/PUT/DELETE /api/assignments/*\nPUT /api/assignments/:id/submission\nPATCH /api/assignments/submissions/:sid/grade"| AS["Assignment Layer (PR #3b)\nassignmentController + assignmentService + submissionService"]
    UI -->|"POST /api/files/submission-upload\nDELETE /api/files/:id\nGET /api/files/:id (lms_media cookie)"| FM["Phase 2 Media Engine (Extended in PR #3b)\nuploadPrecheck + fileValidation + async fileDelivery"]
    QZ --> DB[("MongoDB\nQuiz / QuizAttempt / GovernanceLock (TTL)")]
    AS --> DB2[("MongoDB\nAssignment / Submission / FileAsset / PendingDeletion")]
    FM --> DB2
    FM --> FS["Local UPLOAD_ROOT\n(tmp/ -> files/)"]
    CS["assessmentCleanupService\n(Course / Module / Quiz / Assignment / User Delete)"] --> DB
    CS --> DB2
```

*   **PR #3a (Backend Quizzes & Lock TTL Hygiene):** Adds `GovernanceLock.expiresAt` TTL index (`3600s`), `Quiz`/`QuizAttempt` models, quiz validator/grading/service/controller/router, `GET /api/courses/:id/quizzes`, and quiz cascade + module-move guards wired into `curriculumService.js` and `adminGovernanceHelper.js`.
*   **PR #3b (Backend Assignments, Private Submission Media & Additive Unified Progress):** Extends `FileAsset` (`visibility: "submission"`, `assignment`, `submission`), adds `POST /api/files/submission-upload` (non-video ceiling in precheck + Multer, document/image types only), updates `DELETE /api/files/:id` for atomic student pending-file deletion, makes `fileDeliveryService.authorizeFileAccess` `async` with active-user/role/enrollment checks, adds cross-domain visibility firewall across course/lesson/assignment prompt attachment paths, adds `Assignment`/`Submission` models/services/controller/router + `GET /api/courses/:id/assignments`, extends `assessmentCleanupService`, and extends `GET /api/courses/:id/progress` additively.
*   **PR #3c (Frontend Quizzes & Unified Progress UI):** Scoped strictly to quizzes and unified progress — extracts lesson/quiz navigation (`?lesson=`, `?quiz=`) out of `CourseDetails.jsx`, updates `CourseHeader` for unified `overall` progress, updates `CourseSyllabusSidebar` for grouped `Lessons -> Quizzes` plus Course Final Quizzes (even when `modules.length === 0`), builds `components/quiz/*` with calibrated timers, draft recovery, and auto-resume, clears drafts across auth transitions in `AuthProvider.jsx`, and updates EN/AR i18n.
*   **PR #3d (Frontend Assignments & Instructor Grading UI):** Extends navigation and syllabus for `?assignment=` and `Assignments` subsections, adds `uploadFn` and upfront `maxFiles` batch enforcement to `FileUploader` plus optional `label`/`placeholder`/`name` props on `MarkdownNotesField`, builds `components/assignment/*` reusing Phase 2 media viewers, and completes EN/AR i18n.

---

### 2. Data Models, Indexes & Lifecycle State Machines

#### A. `Quiz` (`backend/src/models/Quiz.js`, `timestamps: true`)
*   `course`: `{ type: ObjectId, ref: "Course", required: true, index: true }`
*   `module`: `{ type: ObjectId, ref: "Module", default: null }` (`null` = Course Final Assessment)
*   `order`: `{ type: Number, default: 0, min: 0 }`
*   `title`: `{ type: String, required: true, trim: true, maxlength: 200 }`
*   `description`: `{ type: String, trim: true, default: "", maxlength: 2000 }`
*   `questions`: Array (`min 1`, `max 100`) of `{ _id, type: enum["single_choice", "multiple_choice", "true_false"], prompt (required, trim, maxlength 2000), options: [{ _id, text (required, trim, maxlength 500), isCorrect (Boolean, default false) }], points (Number, integer, min 1, max 100, default 1), explanation (String, trim, default "", maxlength 2000) }`
    *   Uniform option-set rules: `single_choice` (2..6 options, exact 1 `isCorrect`), `multiple_choice` (2..6 options, `>= 1` `isCorrect`), `true_false` (exact 2 options, exact 1 `isCorrect`).
*   `totalPoints`: `{ type: Number, required: true, min: 1 }` (derived server-side on save as sum of `questions[].points`)
*   `timeLimitMinutes`: `{ type: Number, default: null, min: 1, max: 300 }` (`null` = untimed)
*   `passingScore`: `{ type: Number, default: 70, min: 0, max: 100 }`
*   `maxAttempts`: `{ type: Number, default: 0, min: 0, max: 100 }` (`0` = unlimited)
*   `shuffleQuestions`: `{ type: Boolean, default: false }`
*   `isPublished`: `{ type: Boolean, default: false }`
*   `hasAttempts`: `{ type: Boolean, default: false }` (flipped atomically to `true` on first `startAttempt`; guards structural `PUT /api/quizzes/:id` with `{ _id, hasAttempts: false }` -> `409`)
*   `createdBy`: `{ type: ObjectId, ref: "User", required: true }`
*   **Indexes:** `{ course: 1, module: 1, order: 1 }`, `{ course: 1, isPublished: 1 }`.

#### B. `QuizAttempt` (`backend/src/models/QuizAttempt.js`, `timestamps: true`)
*   `quiz`: `{ type: ObjectId, ref: "Quiz", required: true }`
*   `course`: `{ type: ObjectId, ref: "Course", required: true }`
*   `student`: `{ type: ObjectId, ref: "User", required: true }`
*   `attemptNumber`: `{ type: Number, required: true, min: 1 }`
*   `status`: `{ type: String, enum: ["in_progress", "submitted", "expired"], default: "in_progress" }`
*   `questionOrder`: `[{ type: ObjectId }]` (frozen order at `startAttempt`)
*   `startedAt`: `{ type: Date, required: true }`
*   `expiresAt`: `{ type: Date, default: null }` (`startedAt + timeLimitMinutes * 60_000` when timed; immutable after creation)
*   `submittedAt`: `{ type: Date, default: null }` (`expiresAt` when expired)
*   `earnedPoints`: `{ type: Number, default: 0, min: 0 }`
*   `totalPoints`: `{ type: Number, required: true, min: 1 }` (snapshotted at `startAttempt`)
*   `percentage`: `{ type: Number, default: 0, min: 0, max: 100 }` (rounded for display; `passed` uses unrounded `(earnedPoints / totalPoints) * 100 >= passingScoreSnapshot`)
*   `passed`: `{ type: Boolean, default: false }`
*   `passingScoreSnapshot`: `{ type: Number, required: true, min: 0, max: 100 }`
*   `gradedItems`: Array (populated on `submitted` only; empty on `in_progress`/`expired`) of `{ questionId, prompt, type, points, earnedPoints, isCorrect, selectedOptionIds: [ObjectId], correctOptionIds: [ObjectId], options: [{ _id, text }], explanation }` (`{ _id: false }`).
*   **Indexes:**
    *   Partial unique: `{ quiz: 1, student: 1 }` (`{ unique: true, partialFilterExpression: { status: "in_progress" } }`)
    *   Compound unique: `{ quiz: 1, student: 1, attemptNumber: 1 }` (`{ unique: true }`)
    *   Query indexes: `{ course: 1, student: 1, status: 1 }`, `{ course: 1, student: 1, passed: 1 }`.

```mermaid
stateDiagram-v2
    [*] --> in_progress: "POST /api/quizzes/:id/attempts\n(quiz_attempt:<qid>:<sid> lock + Quiz.hasAttempts=true)"
    in_progress --> in_progress: "Page reload / repeat startAttempt\n(now <= expiresAt -> idempotent resume)"
    in_progress --> submitted: "POST /api/quizzes/attempts/:aid/submit\n(timed: now <= expiresAt + 30s -> atomic findOneAndUpdate)"
    in_progress --> expired: "Lazy expiry on list/get/start/submit/progress\n(now > expiresAt + 30s -> earnedPoints: 0, percentage: 0, submittedAt: expiresAt)"
```

#### C. `Assignment` (`backend/src/models/Assignment.js`, `timestamps: true`)
*   `course`: `{ type: ObjectId, ref: "Course", required: true, index: true }`
*   `module`: `{ type: ObjectId, ref: "Module", default: null }` (`null` = Course Final Assessment)
*   `order`: `{ type: Number, default: 0, min: 0 }`
*   `title`: `{ type: String, required: true, trim: true, maxlength: 200 }`
*   `instructions`: `{ type: String, required: true, maxlength: 20000 }` (raw Markdown rendered via safe `MarkdownRenderer`)
*   `attachments`: `[{ type: ObjectId, ref: "FileAsset" }]` (`visibility: "enrolled"`, max 10)
*   `maxPoints`: `{ type: Number, required: true, min: 1, max: 1000, default: 100 }`
*   `dueDate`: `{ type: Date, default: null }`
*   `allowLateSubmission`: `{ type: Boolean, default: true }`
*   `isPublished`: `{ type: Boolean, default: false }`
*   `createdBy`: `{ type: ObjectId, ref: "User", required: true }`
*   **Indexes:** `{ course: 1, module: 1, order: 1 }`, `{ course: 1, isPublished: 1 }`.

#### D. `Submission` (`backend/src/models/Submission.js`, `timestamps: true`)
*   `assignment`: `{ type: ObjectId, ref: "Assignment", required: true }`
*   `course`: `{ type: ObjectId, ref: "Course", required: true }`
*   `student`: `{ type: ObjectId, ref: "User", required: true }`
*   `status`: `{ type: String, enum: ["submitted", "resubmit_requested", "graded"], default: "submitted" }`
*   `text`: `{ type: String, trim: true, default: "", maxlength: 20000 }`
*   `externalUrl`: `{ type: String, trim: true, default: "", maxlength: 2000 }` (`http:`/`https:` validated when non-empty)
*   `files`: `[{ type: ObjectId, ref: "FileAsset" }]` (`visibility: "submission"`, max 5)
*   `submissionCount`: `{ type: Number, default: 1, min: 1 }` (incremented on **every** student edit/resubmission)
*   `originalSubmittedAt`: `{ type: Date, required: true }` (set on first submit; preserved on `resubmit_requested` resubmissions)
*   `submittedAt`: `{ type: Date, required: true }` (updated on every edit/resubmit)
*   `isLate`: `{ type: Boolean, default: false }`
*   `score`: `{ type: Number, default: null, min: 0 }` (validated `<= assignment.maxPoints`)
*   `feedback`: `{ type: String, trim: true, default: "", maxlength: 5000 }` (preserved on student resubmission until re-graded)
*   `gradedBy`: `{ type: ObjectId, ref: "User", default: null }`
*   `gradedAt`: `{ type: Date, default: null }`
*   **Indexes:**
    *   Compound unique: `{ assignment: 1, student: 1 }` (`{ unique: true }`)
    *   Query indexes: `{ course: 1, student: 1, status: 1 }`, `{ assignment: 1, status: 1, submittedAt: -1 }`, `{ course: 1, status: 1, submittedAt: 1 }` (ready for Phase 4 Instructor Dashboard pending-grading queue with zero index migration).

```mermaid
stateDiagram-v2
    [*] --> submitted: "PUT /api/assignments/:id/submission\n(checks dueDate/allowLate; sets originalSubmittedAt, isLate, submissionCount=1)"
    submitted --> submitted: "Student pre-grading edit\n(enforces dueDate/allowLate; submissionCount++; replaces old files via PendingDeletion)"
    submitted --> graded: "Instructor PATCH .../grade { status: graded, score, feedback? }"
    submitted --> resubmit_requested: "Instructor PATCH .../grade { status: resubmit_requested, feedback (required) }\n(clears score/gradedAt/gradedBy)"
    graded --> graded: "Instructor updates score or feedback"
    graded --> resubmit_requested: "Instructor requests resubmission\n(clears score/gradedAt/gradedBy; drops progress)"
    resubmit_requested --> submitted: "Student resubmits\n(BYPASSES dueDate & allowLateSubmission:false; keeps original isLate & feedback; submissionCount++)"
    resubmit_requested --> graded: "Instructor grades directly without waiting for resubmission"
    resubmit_requested --> resubmit_requested: "Instructor updates resubmission feedback"
```

#### E. Phase 2 Model Extensions (`FileAsset.js` & `GovernanceLock.js`)
*   **`FileAsset.js` (PR #3b):**
    *   `visibility`: `{ type: String, enum: ["public", "enrolled", "submission"], default: "enrolled" }`
    *   `assignment`: `{ type: ObjectId, ref: "Assignment", default: null, index: true }` (populated exclusively on instructor prompt attachments; `null` on student submission files)
    *   `submission`: `{ type: ObjectId, ref: "Submission", default: null, index: true }` (populated exclusively on attached student submission files)
*   **`GovernanceLock.js` (PR #3a):**
    *   Add standard TTL index: `governanceLockSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 3600 });`
    *   Clean releases (`expiresAt: new Date(0)`) are reaped on MongoDB's next ~60s TTL sweep; crashed/abandoned dynamic locks (`expiresAt = now + 10s`) are immediately stealable after 10s and automatically deleted 3600s after `expiresAt`; active locks (`expiresAt > now`) are never deleted; and `tryAcquireLock` already recreates reaped lock documents safely on demand via `createLockDocument` (`11000` race-safe).

---

### 3. API Request / Response Contracts & Backward Compatibility

#### Express Route Ordering Requirement
Static sub-routes MUST be registered **before** wildcard `/:id` routes in every router so Express never captures static path segments as `:id`:
*   `backend/src/routes/fileRoutes.js`: `POST /upload`, `POST /submission-upload`, `POST /session` BEFORE `GET /:id` and `DELETE /:id`.
*   `backend/src/routes/quizRoutes.js`: `POST /attempts/:attemptId/submit`, `GET /attempts/:attemptId` BEFORE `GET /:id`, `PUT /:id`, `DELETE /:id`, `POST /:id/attempts`.
*   `backend/src/routes/assignmentRoutes.js`: `PATCH /submissions/:submissionId/grade` BEFORE `GET /:id`, `PUT /:id`, `DELETE /:id`, `PUT /:id/submission`, `GET /:id/submissions`.
*   `backend/src/routes/courseRoutes.js`: `GET /:id/full`, `GET /:id/quizzes`, `GET /:id/assignments` BEFORE `GET /:id` (while `GET /api/courses/:id/progress` stays mounted in `backend/app.js`).

#### Quiz Answer-Key Reveal & Attempt Summary Contract
*   **`attemptsUsed`:** Strictly counts finalized attempts (`status: { $in: ["submitted", "expired"] }`), matching `maxAttempts` enforcement.
*   **`canRevealAnswers`:** Computed at the quiz level for the student as `hasPassedAnyAttempt || (quiz.maxAttempts > 0 && finalizedCount >= quiz.maxAttempts)`. When `maxAttempts === 0` (unlimited), `canRevealAnswers` remains `false` until the student passes an attempt. Once `canRevealAnswers === true` (either by passing or reaching `maxAttempts`), all finalized attempts for that quiz unlock their frozen `gradedItems` snapshot (including `correctOptionIds`, per-question `isCorrect`, and `explanation`). When `canRevealAnswers === false`, `gradedItems` is omitted entirely (preventing `true_false` inference on Attempt 1).

#### A. Quiz Endpoints (PR #3a)

| Method & Path | Auth & Guard | Behavior & Response Contract |
| --- | --- | --- |
| `GET /api/courses/:id/quizzes` | `protect`, `enrollmentGuard` | Verifies `Course.exists({ _id: courseId })` -> `404` (covering admin callers bypassed by `enrollmentGuard`). For `student`: lazily expires overdue `in_progress` attempts first, then returns ONLY `isPublished: true` quizzes (on `published`/unset course), stripped of `questions` (includes `questionCount`, `totalPoints`, plus `{ attemptsUsed, bestPercentage, bestEarnedPoints, passed, hasInProgressAttempt, inProgressAttemptId }`). For owning `instructor` / admins (any `Course.status`): returns all quizzes with metadata, `hasAttempts`, and `attemptCount`. |
| `POST /api/quizzes` | `protect`, `authorize("super_admin","admin","instructor")` | Runs under `withSuperAdminLock`. Verifies course ownership and (when `module` is provided) verifies `module` belongs to `course` (checking `mod.course?.equals(courseId) \|\| course.modules.some(m => m.equals(mod._id))` for legacy module support). Validates uniform option-set questions (`>= 1`, `points >= 1`), derives `totalPoints`, creates `Quiz` with `hasAttempts: false` (`201`). |
| `GET /api/quizzes/:id` | `protect` + course access check | **Student** (`published` course, enrolled, `isPublished: true`): lazily expires any overdue `in_progress` attempt, returns quiz metadata + `questionCount` + student attempt summaries + `canRevealAnswers` + `inProgressAttemptId` **without `questions`**. **Owner instructor / admin** (any `Course.status`): returns full quiz including `questions` and `hasAttempts`. |
| `PUT /api/quizzes/:id` | `protect`, `authorize(...)`, course owner / admin | Joi schema forbids `course` (`course: Joi.any().forbidden()` -> `400`) and makes `questions` and `passingScore` optional. Runs under `withSuperAdminLock` when `module` changes (verifying same-course `module` -> `400`) or `runOptionalTransaction` otherwise. If payload includes `questions` or `passingScore`, executes atomic conditional `Quiz.findOneAndUpdate({ _id: quizId, hasAttempts: false }, ...)` -> returns `409 Conflict` if `hasAttempts` is `true`. Safe metadata-only payloads (`title`, `description`, `isPublished`, `maxAttempts`, `timeLimitMinutes`, `shuffleQuestions`, `order`, same-course `module`) update without the `hasAttempts` guard and never mutate `expiresAt` or `questionOrder` on active `in_progress` attempts (`200`). |
| `DELETE /api/quizzes/:id` | `protect`, `authorize(...)`, course owner / admin | Runs under `withSuperAdminLock`. Deletes `Quiz` first, then cascade-deletes all `QuizAttempt` rows (`200`). |
| `POST /api/quizzes/:id/attempts` | `protect`, `authorize("student")` | Runs under `withGovernanceLock("quiz_attempt:" + quizId + ":" + studentId)`. Verifies active student, `published` course, `Enrollment.exists`, and `quiz.isPublished === true` (`403` otherwise). Lazily expires any overdue `in_progress` attempt first. If an unexpired `in_progress` attempt exists, returns it idempotently (`200`) with `{ attempt, questions, serverNow }`. Otherwise checks `maxAttempts === 0 \|\| finalizedCount < maxAttempts` (`403` if exhausted), atomically executes `Quiz.findOneAndUpdate({ _id: quizId, isPublished: true }, { $set: { hasAttempts: true } }, { returnDocument: "after" })` (`403`/`404` if unpublished/deleted), builds `questionOrder`, computes `expiresAt`, inserts `QuizAttempt` (`201`), verifies `Quiz.exists({ _id: quizId })` post-insert in standalone mode (deleting the attempt and returning `404` if concurrently deleted), and returns stripped questions + `serverNow`. |
| `GET /api/quizzes/attempts/:attemptId` | `protect` | Student (own attempt on `published` course + `Enrollment.exists` + `quiz.isPublished`) or course owner / admin (any `Course.status`). Lazily expires overdue `in_progress` attempt. If `in_progress`, returns `{ attempt, questions (stripped, ordered), serverNow }`. If finalized (`submitted`/`expired`), computes quiz-level `canRevealAnswers` and returns projected attempt (omitting `gradedItems` when `canRevealAnswers === false` for students; returning full frozen `gradedItems` when `true` or for instructor/admin). |
| `POST /api/quizzes/attempts/:attemptId/submit` | `protect`, `authorize("student")` | Validates `answers[].questionId` and `answers[].selectedOptionIds[]` as 24-hex ObjectIds and rejects duplicate `questionId` entries (`400`). Lock-free atomic transition via `runOptionalTransaction` + `findOneAndUpdate({ _id, student, status: "in_progress" })`. Verifies active student, `published` course, `Enrollment.exists`, and `quiz.isPublished === true` (`403` otherwise). If timed and `now > expiresAt + 30_000`, atomically sets `status: "expired", earnedPoints: 0, percentage: 0, passed: false, submittedAt: expiresAt` (`200`). Otherwise iterates strictly over `quiz.questions` via keyed `Map` with `Set`-normalized option IDs, freezes `gradedItems`, evaluates unrounded `(earnedPoints / totalPoints) * 100 >= passingScoreSnapshot`, saves `status: "submitted"`, computes quiz-level `canRevealAnswers`, and returns the projected attempt (`200`). Already finalized attempts return `409`. |

#### B. Private Submission File & Assignment Endpoints (PR #3b)

| Method & Path | Auth & Guard | Behavior & Response Contract |
| --- | --- | --- |
| `POST /api/files/submission-upload?courseId=<id>` | `protect`, `authorize("student")`, `submissionUploadLimiter`, `submissionUploadPrecheck` | Pre-Multer: checks active student, `published`/unset course, `Enrollment.exists`, `Content-Length <= Math.max(maxDocumentSizeMB, maxImageSizeMB) * 1024^2 + 1 MB` (`413`), dirs + `>= 256 MB` free disk (`503`), and binds Multer `limits.fileSize` to `studentCeilingBytes` (preventing chunked-transfer bypasses). Validates via `fileValidationService` with `allowedKinds: ["document", "image"]` (rejecting `MP4`/`ZIP`/`SVG` with `415`), promotes atomically, re-verifies active student + `published` course + `Enrollment.exists` under `runOptionalTransaction`, and creates `FileAsset` (`status: "pending", visibility: "submission"`) (`201`). |
| `DELETE /api/files/:id` | `protect`, `authorize("super_admin","admin","instructor","student")` | Runs under `runOptionalTransaction` (with active-user role branching — no `resolveCurriculumActor` for students and no global `withSuperAdminLock`). Existing staff rules unchanged. For `student`: verifies active user, `asset.visibility === "submission"`, `asset.uploadedBy.equals(student._id)`, `published` course, and `Enrollment.exists` (`403` if any fail) **before** checking attached state; then atomically claims `FileAsset.findOneAndUpdate({ _id: asset._id, status: "pending" }, { $set: { status: "deleting", lesson: null, assignment: null, submission: null } })` (`409` if already attached), inserts `PendingDeletion`, and schedules post-commit disk unlink (`200`). |
| `GET /api/courses/:id/assignments` | `protect`, `enrollmentGuard` | Verifies `Course.exists({ _id: courseId })` -> `404` (covering admins). Lists course assignments sorted by `{ module, order, createdAt }`. For `student`: `isPublished: true` only on `published` course, attaching compact `mySubmission` summary (`status`, `isLate`, `score`, `submittedAt`, `submissionCount`). For owner instructor / admins (any `Course.status`): all assignments + `{ submissionCount, pendingGradingCount }`. |
| `POST /api/assignments` | `protect`, `authorize("super_admin","admin","instructor")` | Runs under `withSuperAdminLock`. Verifies course ownership, same-course `module` (with legacy `course.modules` fallback), `maxPoints` (`1..1000`), deduplicated `attachments` (shared `"enrolled"` attachment helper rejecting `visibility: "submission"`, max 10), and attaches prompt files (`visibility: "enrolled", assignment: id`) (`201`). |
| `GET /api/assignments/:id` | `protect` + course access check | Populates `attachments` (`PUBLIC_FILE_ASSET_FIELDS`). **Student** (`published` course, enrolled, `isPublished: true`): returns assignment + full own `submission` (with populated `files`, null-safe `gradedBy: { _id, name }`). **Owner instructor / admin** (any `Course.status`): returns assignment + submission counts. |
| `PUT /api/assignments/:id` | `protect`, `authorize(...)`, course owner / admin | Joi schema forbids `course` (`course: Joi.any().forbidden()` -> `400`). Runs under `withGovernanceLock("assignment:" + assignmentId)` (serializing cleanly with `PATCH .../grade` — zero nested locks). Verifies same-course `module` (`400`, with legacy `course.modules` fallback); rejects lowering `maxPoints` below highest existing graded `Submission.score` (`409`); validates/swaps deduplicated `attachments` (rejecting `visibility: "submission"`, staging removed prompt files via `PendingDeletion`) (`200`). |
| `DELETE /api/assignments/:id` | `protect`, `authorize(...)`, course owner / admin | Runs under `withSuperAdminLock`. Deletes `Assignment` first, then cascade-deletes all `Submission` rows and stages all prompt + submission `FileAsset`s into `PendingDeletion` (`200`). |
| `PUT /api/assignments/:id/submission` | `protect`, `authorize("student")` | Runs under `withGovernanceLock("submission:" + assignmentId + ":" + studentId)`. Verifies active student, `published` course, `Enrollment.exists`, `assignment.isPublished === true` (`403`). Joi validates `files` as 24-hex ObjectIds without `.max(5)` so service deduplicates repeated IDs via `Set` BEFORE enforcing `<= 5` files and diffing attached/removed assets. Requires `>= 1` non-empty input (`text`, `http:`/`https:` `externalUrl`, or `files` 1..5). If existing submission is `status === "graded"`, rejects `403`. **Deadline & counter rules:** first submission sets `originalSubmittedAt`, `isLate`, `submissionCount: 1`; pre-grading edit (`status === "submitted"`) enforces `dueDate`/`allowLateSubmission` (`403` when late & `!allowLateSubmission`, else updates `isLate`) and increments `submissionCount` via atomic conditional filter `{ _id, status: "submitted" }`; resubmission (`status === "resubmit_requested"`) **bypasses** `dueDate`/`allowLateSubmission: false`, preserves `originalSubmittedAt`, `isLate`, and prior `feedback`, sets `status: "submitted"`, and increments `submissionCount` via `{ _id, status: "resubmit_requested" }`. Validates all `files` (`visibility: "submission"`, `kind !== "video"`, `uploadedBy === student._id`, `course === assignment.course`, `pending` or owned by this submission), attaches (`submission: subId`), stages removed files into `PendingDeletion`, and in standalone mode verifies `Assignment.exists` post-write (`200`/`201`). |
| `GET /api/assignments/:id/submissions` | `protect`, `authorize("super_admin","admin","instructor")` | Course owner / admin (any `Course.status`). Supports `?status=all\|submitted\|resubmit_requested\|graded\|late`. Returns submissions populated with `student` (`_id name email`), `files` (`PUBLIC_FILE_ASSET_FIELDS`), and `gradedBy` (`_id name`, null-safe). |
| `PATCH /api/assignments/submissions/:submissionId/grade` | `protect`, `authorize("super_admin","admin","instructor")` | Course owner / admin (any `Course.status`). Runs under `withGovernanceLock("assignment:" + sub.assignment)` (matching `PUT /api/assignments/:id` so `score <= maxPoints` never skews, with zero nested locks). Applies an atomic conditional `Submission.findOneAndUpdate` matching `{ _id: submissionId, ...(expectedSubmissionCount !== undefined ? { submissionCount: expectedSubmissionCount } : {}) }` -> `409 Conflict` if student edited concurrently. When `status === "graded"`: requires numeric `score` in `0..assignment.maxPoints`, sets `score`, `feedback`, `gradedBy`, `gradedAt`. When `status === "resubmit_requested"`: requires non-empty `feedback`, resets `score: null, gradedBy: null, gradedAt: null` (`200`). |

#### C. Additive `GET /api/courses/:id/progress` Contract (PR #3b)

Preserves all Phase 1/2 top-level keys (`status`, `percentage`, `completedCount`, `totalLessons`, `completedLessons`) strictly lesson-scoped so `main`'s `CourseHeader.jsx` continues functioning without modification before PR #3c merges, and appends the unified breakdown + Phase 4 raw-points gradebook summary:

```json
{
  "status": "success",
  "percentage": 100,
  "completedCount": 2,
  "totalLessons": 2,
  "completedLessons": ["<lessonId1>", "<lessonId2>"],
  "overall": { "completed": 4, "total": 4, "percentage": 100 },
  "lessons": { "completed": 2, "total": 2, "completedIds": ["<lessonId1>", "<lessonId2>"] },
  "quizzes": { "passed": 1, "total": 1, "passedIds": ["<quizId1>"] },
  "assignments": {
    "completed": 1,
    "total": 1,
    "completedIds": ["<assignmentId1>"],
    "resubmitRequestedIds": []
  },
  "gradebook": { "earnedPoints": 86, "totalPoints": 100 }
}
```

*   **Explicit Denominator & Numerator Definitions:**
    *   `overall.completed = lessons.completed + quizzes.passed + assignments.completed`.
    *   `overall.total = totalLessons + publishedQuizCount + publishedAssignmentCount` (unpublished items excluded; `overall.percentage = overall.total === 0 ? 0 : Math.round((overall.completed / overall.total) * 100)`).
    *   `quizzes.passed`: count of published quizzes where the student has at least one finalized attempt (`submitted`) with `passed === true`.
    *   `assignments.completed`: count of published assignments where the student has a `Submission` with `status` in `["submitted", "graded"]` (drops immediately if `status === "resubmit_requested"`).
    *   **`gradebook.totalPoints`:** Sum of `Quiz.totalPoints` across all **published** quizzes (`isPublished: true`) in the course **plus** sum of `Assignment.maxPoints` across all **published** assignments (`isPublished: true`) in the course.
    *   **`gradebook.earnedPoints`:** Sum of the student's **highest finalized** (`status: "submitted" | "expired"`) `QuizAttempt.earnedPoints` for each published quiz (`0` if unattempted) **plus** sum of `Submission.score` for each published assignment where `Submission.status === "graded"` (`0` if unsubmitted, `submitted`, or `resubmit_requested`).

---

### 4. Security, Privacy, Concurrency & Cascade Invariants

| Concern | Enforcement Rule |
| --- | --- |
| **Course Status Guard** | Students require `!course.status \|\| course.status === "published"` and active `Enrollment` on every quiz/assignment read, attempt, submission, and submission file request (`403` on `draft`/`archived`). Course-owning instructors and admins retain full read/author/grading access on `draft` and `archived` courses. |
| **Zero-Window Submission File Privacy** | `fileDeliveryService.authorizeFileAccess` becomes `async` (and `await`ed in `fileController.getFile`). Whenever `asset.visibility === "submission"`: first load `User.findById(decoded.userId).select("_id role isActive")` and deny (`401`/`403`) if missing, suspended (`isActive === false`), or role-changed (`user.role !== decoded.role`); then (1) allow `admin`/`super_admin`; (2) allow `instructor` **only** when `asset.status === "attached"` and `String(asset.course.instructor) === decoded.userId`; (3) allow `student` **only** when `String(asset.uploadedBy) === decoded.userId`, `isPublishedOrUnsetCourse(asset.course)`, AND `await Enrollment.exists({ user: decoded.userId, course: asset.course._id })` — enforced identically for **both `pending` and `attached`** states for 0-second revocation on unenrollment or suspension. |
| **Cross-Domain Visibility Firewall** | Course thumbnail, lesson media, and assignment prompt attachment validation explicitly reject `asset.visibility === "submission"` (`403`) AND include `visibility: { $ne: "submission" }` in atomic `FileAsset.updateOne`/`updateMany` attachment filters so even an admin cannot attach student homework to a course cover, lesson, or assignment prompt. |
| **Quiz Answer-Key, Payload & Clock Security** | Students never receive `questions` on `GET /api/quizzes/:id`. Active attempts strip `isCorrect` and `explanation`. `submitAttempt` validates 24-hex ObjectIds, rejects duplicate `questionId` entries (`400`), iterates strictly over `quiz.questions` via keyed `Map`, and normalizes `selectedOptionIds` via `Set`. Finalized attempts omit `gradedItems` (including per-question `isCorrect`) whenever `!canRevealAnswers`. `Quiz.timeLimitMinutes` / `shuffleQuestions` edits never mutate `expiresAt` or `questionOrder` on existing `in_progress` attempts. |
| **Unenrollment vs. Account & Curriculum Deletion** | `manualUnenrollUser`: preserves `QuizAttempt`, `Submission`, and `visibility: "submission"` `FileAsset`s in MongoDB while blocking all access immediately. `executeCourseDelete`, `executeModuleDelete`, `deleteQuiz`, and `deleteAssignment`: run assessment cascades strictly after shared-curriculum `409` checks pass and stage linked prompt + submission `FileAsset`s into `PendingDeletion`. `executeUserDeletion` (Super Admin): deletes the user's student `QuizAttempt`s and `Submission`s, nulls `Submission.gradedBy`, and stages `{ $or: [{ _id: { $in: deletedSubmissionFileIds } }, { uploadedBy: userId, visibility: "submission" }, { uploadedBy: userId, status: "pending" }], status: { $ne: "deleting" } }` — preserving attached `enrolled`/`public` assets on transferred courses. Detaching or cross-course moving a module containing any `Quiz` or `Assignment` returns `409 Conflict` **before** `Course` is mutated. |
| **Lock Hygiene & Zero Nested Locks** | `GovernanceLock` TTL index on `expiresAt` (`3600s`) prevents unbounded growth of dynamic keys (`quiz_attempt:<qid>:<sid>`, `assignment:<aid>`, `submission:<aid>:<sid>`). Zero nested `withGovernanceLock` calls: `startAttempt` uses `quiz_attempt:<qid>:<sid>` + atomic `Quiz.hasAttempts=true` (serializing against structural `PUT /api/quizzes/:id` on the `Quiz` document); `submitAttempt` and lazy expiry run lock-free via atomic `findOneAndUpdate`; `PUT /api/assignments/:id` and `PATCH .../grade` share `assignment:<aid>`; student `PUT /submission` and instructor `PATCH .../grade` serialize on the single `Submission` document via atomic `status` and `submissionCount` predicates; and `DELETE /api/files/:id` atomically claims `FileAsset` with `status: "pending"` (`409` if attached). |

---

### 5. Frontend Workspace, Decomposition & Bilingual Accessibility (PR #3c & PR #3d)

*   **Clean PR #3c vs. PR #3d Split:** PR #3c extracts lesson/quiz navigation (`?lesson=`, `?quiz=`) out of `CourseDetails.jsx` and renders grouped `Lessons -> Quizzes` plus Course Final Quizzes (remaining visible even when a course has `0` modules). PR #3d adds `?assignment=` navigation, `Assignments` sidebar subsections, and `AssignmentWorkspace` alongside `assignmentsAPI`. `useMediaSession(courseId)` stays mounted in `CourseDetails.jsx`, keeping the `lms_media` cookie warm across lessons, assignment prompts, and instructor submission PDF/image grading.
*   **Clock Calibration, Auto-Resume & Accessibility:** `QuizPlayer.jsx` calibrates its countdown against `serverNow`, buffers selections in `sessionStorage` (cleared on submit, expiry, and every auth session/token change in `AuthProvider.jsx`), auto-resumes active `in_progress` attempts on `QuizWorkspace` mount after page refresh, auto-submits at calibrated `00:00` inside the 30s grace window, renders timers and score fractions in `dir="ltr" font-mono-tabular`, and emits polite `aria-live` countdown announcements only at milestone thresholds (`5m`, `1m`, `30s`, `0s`).
*   **Reuse & EN/AR Parity:** PR #3d extends `FileUploader` with `uploadFn` and upfront `maxFiles` batch validation + disabled picker when full, adds optional `label`/`placeholder`/`name` props to `MarkdownNotesField`, validates `externalUrl` via `isSafeExternalUrl`, null-guards `submission.gradedBy`, updates `CourseHeader.jsx` completion badges for `overall.percentage === 100 && overall.total > 0`, updates `courses.deleteMsg` for course deletion cascade warnings, and maintains 100% EN/AR key parity in `frontend/src/i18n/translations.js`.

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Dual-Pointer Arrays (`Module.quizzes[]` & `Course.assignments[]`)
*   **Pros:** Mirrors the legacy `Module.lesson` <-> `Lesson.module` traversal pattern.
*   **Cons:** Duplicates references across two collections, forces multi-document array sync on every create/delete/reorder, increases shared-module conflict handling, and expands `curriculumService.js`.
*   **Reason for Rejection:** Rejected in favor of single-pointer `{ course, module: ObjectId | null, order }` fields on `Quiz` and `Assignment`, which handle both module-scoped and course-final (`module: null`) items with one indexed query `{ course: 1, module: 1, order: 1 }`.

### Alternative B: Embedding Quizzes and Assignments Inside `GET /api/courses/:id/full`
*   **Pros:** Fewer initial HTTP requests on course load.
*   **Cons:** Expands `courseController.js`, mixes answer-key-adjacent quiz payloads into the course tree response, and couples PR #3a, PR #3b, PR #3c, and PR #3d deployments together.
*   **Reason for Rejection:** Rejected in favor of dedicated `GET /api/courses/:id/quizzes` and `GET /api/courses/:id/assignments` endpoints fetched in parallel with `getCourseByIdFull`, keeping `courseController.js` unchanged and decoupling every PR.

### Alternative C: Reusing `POST /api/files/upload` with Role-Branching for Students
*   **Pros:** One fewer upload route path.
*   **Cons:** `uploadPrecheckMiddleware` enforces `maxVideoSizeMB` (250 MB) before Multer streams to disk, allowing students to stream large video payloads before rejection; mixes instructor ownership checks with student enrollment checks and shares one rate limiter.
*   **Reason for Rejection:** Rejected in favor of `POST /api/files/submission-upload` sharing `storageService` and `fileValidationService` while enforcing `Math.max(maxDocumentSizeMB, maxImageSizeMB)` in both precheck and Multer, `allowedKinds: ["document", "image"]`, `authorize("student")`, and `submissionUploadLimiter` at the route boundary.

### Alternative D: Global `withSuperAdminLock` or Per-Quiz Lock for Student Quiz Attempts and Submissions
*   **Pros:** Fewer lock key patterns.
*   **Cons:** Global `super_admin_mutation` or per-quiz `"quiz:" + quizId` serializes an entire class onto a single 5-second timeout mutex during simultaneous timed quizzes, causing `409` storms.
*   **Reason for Rejection:** Rejected in favor of per-student locks (`quiz_attempt:<qid>:<sid>`, `submission:<aid>:<sid>`) plus atomic document-level guards (`Quiz.hasAttempts`, `Submission.submissionCount`, `FileAsset.status === "pending"`), shared `"assignment:" + assignmentId` for instructor edit/grade mutations, lock-free atomic `submitAttempt`/lazy expiry, and a `3600s` TTL index on `GovernanceLock.expiresAt`.

### Alternative E: Mutating Top-Level `getCourseProgress().percentage` in PR #3b
*   **Pros:** Frontend would immediately display a unified percentage without touching `CourseHeader.jsx`.
*   **Cons:** `main`'s `CourseHeader.jsx` renders `{completedCount}/{totalLessons} ({percentage}%)` and gates completion badges on `percentage === 100 && totalLessons > 0`; changing top-level `percentage` before PR #3c ships renders visibly broken fractions (e.g., `4/4 (80%)`).
*   **Reason for Rejection:** Rejected in favor of keeping legacy top-level keys strictly lesson-scoped and emitting additive `overall`, `lessons`, `quizzes`, `assignments`, and `gradebook` objects.

### Alternative F: Allowing `ZIP` Archives for Student Submissions
*   **Pros:** Students could bundle multi-file code projects into one archive.
*   **Cons:** Contradicts Phase 2's `PK` prefix rejection (`415`) designed to block `.docm`/`.xlsm` and archive/zip-bomb payloads, and `PlatformSettings` has no archive size limit.
*   **Reason for Rejection:** Rejected by author: student submissions stay strictly within Phase 2's safe non-video whitelist (`PDF`, `JPEG`, `PNG`, `WebP`) capped at 5 files per submission.

### Alternative G: Separate `correctBoolean` Field for `true_false` Questions
*   **Pros:** Slightly smaller payload for boolean questions.
*   **Cons:** Splits validation, grading, snapshot serialization, and `QuizPlayer` UI logic into conditional branches per question type.
*   **Reason for Rejection:** Rejected in favor of a uniform `options: [{ _id, text, isCorrect }]` array across all 3 question types (`true_false` has 2 options with 1 `isCorrect`) evaluated by one exact set-equality helper.

### Alternative H: Separate `/courses/:id/quizzes/:qid` and `/grading` Pages
*   **Pros:** Smaller individual route components.
*   **Cons:** Unmounts `CourseDetails.jsx` and `useMediaSession(courseId)` on navigation, forcing redundant `POST /api/files/session` cookie handshakes and breaking sidebar curriculum continuity.
*   **Reason for Rejection:** Rejected in favor of a unified `CourseDetails` workspace (`?lesson=`, `?quiz=`, `?assignment=`) with extracted hooks and subcomponents.

### Alternative I: Per-Assignment Submission-Mode Toggles & Versioned Submission History
*   **Pros:** Lets instructors restrict an assignment to file-only or inspect every historical draft.
*   **Cons:** Adds schema complexity, UI authoring switches, and multi-version `FileAsset` retention overhead on disk.
*   **Reason for Rejection:** Rejected by author: every assignment accepts any non-empty combination of text, external URL, and up to 5 files on one in-place `(assignment, student)` record (`submissionCount++`), staging replaced files cleanly into `PendingDeletion`.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Security & Privacy:**
    *   Zero-window revocation of `visibility: "submission"` assets on student unenrollment, suspension, or role change via async `User` + `Enrollment.exists` checks in `fileDeliveryService.authorizeFileAccess`.
    *   Strict cross-domain visibility firewall preventing `visibility: "submission"` files from ever attaching to `Course.thumbnail`, `Lesson`, or `Assignment.attachments`.
    *   Strict `http:`/`https:` validation on `Submission.externalUrl` (reusing shared `backend/src/utils/urlValidator.js` and `frontend/src/components/media/mediaFormatters.js:isSafeExternalUrl`), zero `rehype-raw` in `MarkdownRenderer`, and `gradedItems` suppression when `canRevealAnswers === false`.
    *   Student upload rate limiting (`submissionUploadLimiter`: 20 uploads / 15m per user) and non-video ceiling enforced both pre-Multer and in Multer `limits.fileSize`.
*   **Performance & Storage Hygiene:**
    *   All query patterns backed by compound indexes (`{ course, module, order }`, `{ course, isPublished }`, `{ quiz, student } (in_progress)`, `{ quiz, student, attemptNumber }`, `{ course, student, status }`, `{ assignment, student }`, `{ assignment, status, submittedAt }`, `{ course, status, submittedAt }`).
    *   `GovernanceLock` TTL index on `expiresAt` (`3600s`) prevents unbounded lock document accumulation.
    *   Post-commit disk unlink (`PendingDeletion` + `mediaReaperService`) reclaims replaced/deleted prompt, submission, and unsubmitted pending files without orphaned disk growth.
*   **Rollout & Backward Compatibility:**
    *   All 4 PRs (`#3a`, `#3b`, `#3c`, `#3d`) merge independently into `main` without breaking existing Phase 1/2 clients, seeded courses, or Docker CI builds.
    *   Standalone MongoDB development environments continue functioning via `governanceLockService` non-production fallback while `NODE_ENV=production` enforces full ACID transactions.
*   **Maintainability & Code Quality:**
    *   Every new/modified function complies with CodeScene caps (`<= 4` parameters, cyclomatic complexity `<= 6`, Jest `it(...)` blocks `<= ~35` lines via shared test helpers).
    *   Every touched directory (including top-level `backend/README.md`, `backend/src/README.md`, and `frontend/src/README.md`) updates its EGM `README.md` contract in the same PR.

### Future Improvements

*   **Phase 4 Instructor Studio & Course Gradebook:** Phase 4 will aggregate `Quiz`, `QuizAttempt`, `Assignment`, and `Submission` directly (using `{ course, status, submittedAt }` for the pending-grading inbox and `gradebook` raw-points formulas for student/instructor grade tables and UTF-8 BOM CSV export) with zero schema migrations.
*   **Cloud Object Storage Adapter:** Because all submission and prompt disk I/O flows through `storageService`, a future S3/R2 adapter can replace local disk storage without modifying quiz or assignment services.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Target Files to Create/Modify — PR #3a (Backend Quizzes & Lock TTL Hygiene)

#### 1. `backend/src/models/GovernanceLock.js` (Modify)
*   **Type / Scope:** Mongoose Model
*   **Proposed Changes:** Add `governanceLockSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 3600 });` so released (`expiresAt: Date(0)`) and abandoned dynamic locks (`quiz_attempt:<qid>:<sid>`, `assignment:<aid>`, `submission:<aid>:<sid>`) are reaped automatically by MongoDB TTL without adding fields.

#### 2. `backend/src/models/Quiz.js` (Create)
*   **Type / Scope:** Mongoose Model
*   **Proposed Changes:** Define `Quiz` schema (`course`, nullable `module`, `order`, `title`, `description`, `questions[{ _id, type, prompt, options[{ _id, text, isCorrect }], points, explanation }]`, `totalPoints`, `timeLimitMinutes`, `passingScore`, `maxAttempts`, `shuffleQuestions`, `isPublished`, `hasAttempts: { type: Boolean, default: false }`, `createdBy`) with `{ timestamps: true }` and indexes `{ course: 1, module: 1, order: 1 }` and `{ course: 1, isPublished: 1 }`.

#### 3. `backend/src/models/QuizAttempt.js` (Create)
*   **Type / Scope:** Mongoose Model
*   **Proposed Changes:** Define `QuizAttempt` schema (`quiz`, `course`, `student`, `attemptNumber`, `status: "in_progress"|"submitted"|"expired"`, `questionOrder`, `startedAt`, `expiresAt`, `submittedAt`, `earnedPoints`, `totalPoints`, `percentage`, `passed`, `passingScoreSnapshot`, `gradedItems`) with `{ timestamps: true }`, partial unique index `{ quiz: 1, student: 1 }` (`partialFilterExpression: { status: "in_progress" }`), unique `{ quiz: 1, student: 1, attemptNumber: 1 }`, and query indexes `{ course: 1, student: 1, status: 1 }` and `{ course: 1, student: 1, passed: 1 }`.

#### 4. `backend/src/validators/assessmentValidator.js` (Create)
*   **Type / Scope:** Joi Validator Module
*   **Proposed Changes:** Export `createQuizSchema`, `updateQuizSchema`, and `submitQuizAttemptSchema` reusing `validateRequest` from `authValidator.js`:
    *   `updateQuizSchema`: declare `course: Joi.any().forbidden()` (preventing `stripUnknown: true` from silently dropping cross-course moves -> `400`), make `questions` and `passingScore` optional (so locked metadata-only saves omit them cleanly), and validate optional same-course `module` (`null` or 24-hex).
    *   `submitQuizAttemptSchema`: validate `answers[].questionId` and `answers[].selectedOptionIds[]` strictly as 24-hex ObjectIds (`400` instead of Mongoose `CastError` `500`), and reject duplicate `questionId` entries via `.unique("questionId")` (`400`).

#### 5. `backend/src/services/quizGradingService.js` (Create)
*   **Type / Scope:** Pure Domain Service (`CC <= 6`, `<= 4` params per function)
*   **Proposed Changes:** Export `validateQuizQuestions` (3-row option-set table for `single_choice`, `multiple_choice`, `true_false`), `computeTotalPoints`, `stripQuestionsForStudent` (ordering by `questionOrder`, omitting `isCorrect` & `explanation`), `areOptionSetsEqual` (`Set`-normalized exact equality), `gradeAttemptAnswers` (validating no duplicate `questionId`, building keyed `Map<string, Set<string>>`, iterating strictly over `quiz.questions` to compute `earnedPoints`, rounded display `percentage`, unrounded `passed` boolean, and frozen `gradedItems`), `computeCanRevealAnswers({ hasPassedAnyAttempt, maxAttempts, finalizedCount })` (`hasPassedAnyAttempt || (maxAttempts > 0 && finalizedCount >= maxAttempts)`), and `projectAttemptForActor(attempt, { canRevealAnswers })` (accepting precomputed `canRevealAnswers` and omitting `gradedItems` whenever `false`).

#### 6. `backend/src/services/quizService.js` (Create)
*   **Type / Scope:** Application Service
*   **Proposed Changes:** Export `expireOverdueAttemptsForStudent({ courseId, studentId, quizId })` (returns count of transitioned attempts; atomically updates overdue `in_progress` attempts where `expiresAt <= now - 30_000` to `status: "expired", earnedPoints: 0, percentage: 0, passed: false, submittedAt: expiresAt`), `listCourseQuizzes`, `getQuizDetail`, `createQuiz`, `updateQuiz`, `startQuizAttempt`, `getQuizAttempt`, and `submitQuizAttempt`.
    *   Verify `Course.exists({ _id: courseId })` -> `404` in `listCourseQuizzes` (covering admins bypassed by `enrollmentGuard`), and run `expireOverdueAttemptsForStudent` for student callers before summarizing (`attemptsUsed` = finalized `submitted` + `expired` count).
    *   Validate `module` belongs to `course` using `mod.course?.equals(courseId) || course.modules.some((m) => m.equals(mod._id))` (supporting legacy modules with `course: null`).
    *   Run `createQuiz` (and `updateQuiz` when `module` changes) under `withSuperAdminLock`; for `updateQuiz` payloads supplying `questions` or `passingScore`, execute atomic `Quiz.findOneAndUpdate({ _id: quizId, hasAttempts: false }, ...)` -> `409 Conflict` if `null`; metadata-only updates omit `hasAttempts: false` and never alter `expiresAt`/`questionOrder` on active `in_progress` attempts.
    *   Run `startQuizAttempt` under `withGovernanceLock("quiz_attempt:" + quizId + ":" + studentId)`, atomically execute `Quiz.findOneAndUpdate({ _id: quizId, isPublished: true }, { $set: { hasAttempts: true } }, { returnDocument: "after" })`, create `QuizAttempt`, and in standalone mode verify `Quiz.exists({ _id: quizId })` post-insert (removing the orphan attempt if concurrently deleted).
    *   Run `submitQuizAttempt` lock-free via `runOptionalTransaction` + atomic `findOneAndUpdate({ _id, student, status: "in_progress" })`, compute quiz-level `canRevealAnswers`, and return `projectAttemptForActor(attempt, { canRevealAnswers })`.

#### 7. `backend/src/services/assessmentCleanupService.js` (Create)
*   **Type / Scope:** Domain Cleanup Service
*   **Proposed Changes:** Export `assertModulesHaveNoAssessments(moduleIds)` (throws `AppError("Cannot detach or move a module that contains quizzes or assignments", 409)` when any `Quiz` references `moduleIds`), `deleteQuizWithAttempts(quizId)` (deletes `Quiz` first, then `QuizAttempt.deleteMany`), `deleteModuleAssessments(moduleIds)`, `deleteCourseAssessments(courseId)`, and `deleteUserAssessments(userId)` (deletes `QuizAttempt({ student: userId })`).

#### 8. `backend/src/services/curriculumService.js` & `backend/src/services/adminGovernanceHelper.js` (Modify)
*   **Type / Scope:** Existing Governance/Curriculum Services
*   **Proposed Changes:**
    *   In `curriculumService.js:executeCourseUpdate`: compute BOTH `removedModuleIds` (detached) and `crossCourseMovedModuleIds` (incoming `uniqueModuleIds` whose `module.course` is another course or that appear in another course's `modules`) and invoke `await assertModulesHaveNoAssessments([...removedModuleIds, ...crossCourseMovedModuleIds])` **before** `applyValidatedCourseUpdate` mutates `Course`.
    *   In `curriculumService.js:executeCourseDelete` & `executeModuleDelete`: invoke `deleteCourseAssessments` / `deleteModuleAssessments` strictly **after** `deleteCourseModulesAndLessons` / `deleteModuleLessonsAndProgress` pass shared-curriculum `409` checks.
    *   In `adminGovernanceHelper.js:executeUserDeletion`: invoke `await deleteUserAssessments(target._id)`.

#### 9. `backend/src/controllers/quizController.js`, `backend/src/routes/quizRoutes.js`, `backend/src/routes/courseRoutes.js`, & `backend/app.js` (Create / Modify)
*   **Type / Scope:** Controller, Express Routers & App Entry
*   **Proposed Changes:** Thin controller delegating to `quizService` and `assessmentCleanupService`. In `quizRoutes.js`, register `POST /attempts/:attemptId/submit` and `GET /attempts/:attemptId` **before** `GET /:id`, `PUT /:id`, `DELETE /:id`, and `POST /:id/attempts`. In `courseRoutes.js`, register `GET /:id/quizzes` (`protect`, `enrollmentGuard`) **before** `GET /:id`. Mount `app.use("/api/quizzes", quizRoutes)` in `app.js`.

#### 10. `backend/src/tests/helpers/phase3QuizTestHelpers.js`, `backend/src/tests/phase3a-quizzes.test.js`, & Backend EGM `README.md`s (Create / Modify)
*   **Type / Scope:** Integration Tests & EGM Contracts
*   **Proposed Changes:** Cover quiz CRUD, RBAC/course-status guards, admin `404` on `GET /api/courses/:id/quizzes`, `questions` omission on `GET /api/quizzes/:id`, `listCourseQuizzes` lazy expiry & `attemptsUsed` (finalized-only), idempotent attempt resume & `questionOrder` stability, malformed ObjectId & duplicate `questionId` `400` + `Set` normalization, 30s grace submit vs lazy expiry (`earnedPoints: 0, percentage: 0`), `canRevealAnswers` (`maxAttempts === 0` stays `false` until pass; `true_false` per-question `isCorrect` hidden; quiz-level unlock), atomic `Quiz.hasAttempts` `409` structural lock (including `passingScore`) vs metadata-only updates (`timeLimitMinutes` not mutating active `expiresAt`), `course` forbidden `400` on `PUT`, `GovernanceLock` TTL index verification, and module/course/quiz/user deletion cascades + pre-mutation detach/cross-course move `409`. Update `backend/README.md`, `backend/src/README.md`, and `backend/src/{models,validators,services,controllers,routes}/README.md`.

---

### Target Files to Create/Modify — PR #3b (Backend Assignments, Private Submission Media & Additive Unified Progress)

#### 11. `backend/src/utils/urlValidator.js`, `backend/src/models/Lesson.js`, `backend/src/models/FileAsset.js`, `backend/src/models/Assignment.js`, & `backend/src/models/Submission.js` (Create / Modify)
*   **Type / Scope:** Shared Utility & Mongoose Models
*   **Proposed Changes:**
    *   Extract `isHttpOrHttpsUrl` from `Lesson.js` into `backend/src/utils/urlValidator.js` and reuse it in `Lesson.js` and `Submission.js`.
    *   In `FileAsset.js`: extend `visibility` enum to `["public", "enrolled", "submission"]`; add nullable indexed ObjectId refs `assignment` (prompt attachments only) and `submission` (attached student submissions only).
    *   Create `Assignment.js` (`course`, nullable `module`, `order`, `title`, `instructions`, `attachments`, `maxPoints`, `dueDate`, `allowLateSubmission`, `isPublished`, `createdBy`; indexes `{ course: 1, module: 1, order: 1 }`, `{ course: 1, isPublished: 1 }`).
    *   Create `Submission.js` (`assignment`, `course`, `student`, `status`, `text`, `externalUrl` validated with `isHttpOrHttpsUrl`, `files`, `submissionCount`, `originalSubmittedAt`, `submittedAt`, `isLate`, `score`, `feedback`, `gradedBy`, `gradedAt`; unique `{ assignment: 1, student: 1 }`, plus `{ course: 1, student: 1, status: 1 }`, `{ assignment: 1, status: 1, submittedAt: -1 }`, `{ course: 1, status: 1, submittedAt: 1 }`).

#### 12. `backend/src/middleware/rateLimiter.js`, `backend/src/middleware/uploadPrecheckMiddleware.js`, & `backend/src/services/fileValidationService.js` (Modify)
*   **Type / Scope:** Upload Middleware & Validation Service
*   **Proposed Changes:**
    *   Add `submissionUploadLimiter` (`20` req / `15m` per user/IP) in `rateLimiter.js`.
    *   Refactor `uploadPrecheckMiddleware.js` to implement `createUploadPrecheck({ mode })` and attach it to the default CommonJS export (`uploadPrecheckMiddleware.createUploadPrecheck = createUploadPrecheck`) so existing `require("../middleware/uploadPrecheckMiddleware")` callers continue working unchanged. `"submission"` mode checks active student + `published`/unset course + `Enrollment.exists`, computes `studentCeilingBytes = Math.max(maxDocumentSizeMB, maxImageSizeMB) * 1024 * 1024`, rejects `Content-Length > studentCeilingBytes + 1 MB` (`413`), ensures dirs + `>= 256 MB` free disk (`503`), and sets `req.uploadContext = { course, settings, maxFileSizeBytes: studentCeilingBytes, mode: "submission", allowedKinds: ["document", "image"] }` (while `"course"` mode sets `maxFileSizeBytes: globalCeilingBytes` and keeps `globalCeilingBytes` alias).
    *   Add optional `allowedKinds` parameter to `fileValidationService.validateUploadedFile` rejecting disallowed kinds (e.g., `video`) with `415`.

#### 13. `backend/src/services/fileDeliveryService.js`, `backend/src/services/mediaCleanupService.js`, `backend/src/services/mediaReaperService.js`, `backend/src/services/courseThumbnailService.js`, & `backend/src/services/lessonMediaService.js` (Modify)
*   **Type / Scope:** Media Delivery, Cleanup, Shared Attachment Helper & Visibility Firewall
*   **Proposed Changes:**
    *   Make `fileDeliveryService.authorizeFileAccess` `async`. For `asset.visibility === "submission"`: load `User.findById(decoded.userId).select("_id role isActive")` and deny (`401`/`403`) if missing, suspended (`isActive === false`), or role-changed (`user.role !== decoded.role`); allow `admin`/`super_admin`; allow `instructor` only when `asset.status === "attached"` and `String(asset.course.instructor) === decoded.userId`; allow `student` only when `String(asset.uploadedBy) === decoded.userId`, `isPublishedOrUnsetCourse(asset.course)`, AND `await Enrollment.exists({ user: decoded.userId, course: asset.course._id })` for **both `pending` and `attached`** states.
    *   In `mediaCleanupService.stageAssetsForDeletion` and `mediaReaperService.claimPendingAssetAtomically`: null `assignment: null, submission: null` alongside `lesson: null`.
    *   Add `visibility === "submission"` rejection (`403`) + atomic filter `visibility: { $ne: "submission" }` in `courseThumbnailService.js` and `lessonMediaService.js`.
    *   Export a reusable `"enrolled"` attachment validation & commit helper (`validateEnrolledAttachments` / `applyEnrolledAttachments`) from `lessonMediaService.js` (parameterized by owner field `"lesson"` or `"assignment"` and `maxCount`), avoiding a duplicate `assignmentMediaService.js`.

#### 14. `backend/src/controllers/fileController.js` & `backend/src/routes/fileRoutes.js` (Modify)
*   **Type / Scope:** File Controller & Router
*   **Proposed Changes:**
    *   In `fileController.js`:
        *   Pass `req.uploadContext.maxFileSizeBytes ?? req.uploadContext.globalCeilingBytes` into `createTempDiskUpload(...)` (enforcing `studentCeilingBytes` inside Multer even on chunked uploads omitting `Content-Length`).
        *   Forward `allowedKinds: req.uploadContext.allowedKinds` inside `finalizeValidatedUpload` to `fileValidationService.validateUploadedFile`.
        *   Add `uploadSubmissionFile` using a dedicated `persistSubmissionAsset` helper (re-verifying active `User`, `role === "student"`, `published`/unset course, and `Enrollment.exists` under `runOptionalTransaction`, inserting `FileAsset` with `visibility: "submission"`, `status: "pending"`).
        *   Update `getFile` to `await fileDeliveryService.authorizeFileAccess(req, asset, isPublic)`.
        *   Refactor `executePendingFileDelete` / `deleteFile` to use role-branched active-user validation (no `resolveCurriculumActor` for students) under `runOptionalTransaction`: for `student`, check `asset.visibility === "submission"`, `asset.uploadedBy.equals(actor._id)`, `published` course, and `Enrollment.exists` (`403`) **before** attached check; then atomically claim `FileAsset.findOneAndUpdate({ _id: asset._id, status: "pending" }, { $set: { status: "deleting", lesson: null, assignment: null, submission: null } })` (`409` if already attached), insert `PendingDeletion`, and schedule post-commit unlink.
    *   In `fileRoutes.js`: register `POST /submission-upload` (`protect`, `authorize("student")`, `submissionUploadLimiter`, `createUploadPrecheck({ mode: "submission" })`, `fileController.uploadSubmissionFile`) **before** `/:id`; add `"student"` to `DELETE /:id` `authorize(...)`.

#### 15. `backend/src/validators/assessmentValidator.js`, `backend/src/services/submissionMediaService.js`, `backend/src/services/assignmentService.js`, `backend/src/services/submissionService.js`, & `backend/src/services/assessmentCleanupService.js` (Create / Modify)
*   **Type / Scope:** Assessment Services & Validators
*   **Proposed Changes:**
    *   Extend `assessmentValidator.js` with `createAssignmentSchema`, `updateAssignmentSchema` (explicit `course: Joi.any().forbidden()`), `upsertSubmissionSchema` (`files` validated as array of 24-hex ObjectIds **without** `.max(5)` so service deduplicates via `Set` first; `externalUrl` validated with `isHttpOrHttpsUrl`), and `gradeSubmissionSchema`.
    *   Create `submissionMediaService.js`: deduplicate `files` via `Set` before enforcing `<= 5`, verify `visibility === "submission"`, `kind !== "video"`, `uploadedBy === student._id`, `course === assignment.course`, `pending` or attached to this submission, commit `status: "attached", submission: subId`, and stage removed files via `PendingDeletion`.
    *   Create `assignmentService.js`: CRUD (reusing `lessonMediaService`'s shared `"enrolled"` attachment helper for prompt attachments, max 10); verify `Course.exists` -> `404` on `listCourseAssignments`; run `createAssignment` under `withSuperAdminLock` and `updateAssignment` under `withGovernanceLock("assignment:" + assignmentId)` checking same-course `module` (`400`, legacy `course.modules` fallback) and `newMaxPoints >= highestGradedScore` (`409`).
    *   Create `submissionService.js`:
        *   `upsertStudentSubmission` under `withGovernanceLock("submission:" + assignmentId + ":" + studentId)`: enforces `>= 1` non-empty input, blocks `graded` (`403`), enforces `dueDate`/`allowLateSubmission` on first submit and `submitted -> submitted` edits, bypasses deadline on `resubmit_requested -> submitted` (preserving `originalSubmittedAt`, `isLate`, and prior `feedback`), increments `submissionCount` on **every** update using atomic conditional `status` filters, attaches/diffs files via `submissionMediaService`, and post-checks `Assignment.exists` in standalone mode.
        *   `gradeSubmission` under `withGovernanceLock("assignment:" + sub.assignment)` (shared with `updateAssignment`): applies atomic conditional `Submission.findOneAndUpdate` matching `submissionCount: expectedSubmissionCount` (`409` on concurrent student edit), validates `0 <= score <= assignment.maxPoints` when `graded`, or requires non-empty `feedback` and clears `score`/`gradedAt`/`gradedBy` to `null` when `resubmit_requested`.
    *   Extend `assessmentCleanupService.js`: extend `assertModulesHaveNoAssessments`, `deleteModuleAssessments`, and `deleteCourseAssessments` to cover `Assignment`, `Submission`, and prompt + submission `FileAsset`s; add `deleteAssignmentWithSubmissions(assignmentId)` (deleting `Assignment` first); update `deleteUserAssessments(userId)` to delete `Submission({ student: userId })`, run `Submission.updateMany({ gradedBy: userId }, { $set: { gradedBy: null } })`, and stage `FileAsset`s matching `{ $or: [{ _id: { $in: deletedSubmissionFileIds } }, { uploadedBy: userId, visibility: "submission" }, { uploadedBy: userId, status: "pending" }], status: { $ne: "deleting" } }` (preserving attached `enrolled`/`public` assets on transferred courses).

#### 16. `backend/src/controllers/assignmentController.js`, `backend/src/routes/assignmentRoutes.js`, `backend/src/routes/courseRoutes.js`, `backend/app.js`, & `backend/src/controllers/progressController.js` (Create / Modify)
*   **Type / Scope:** Controllers, Routers & Unified Progress
*   **Proposed Changes:** Wire `assignmentController` and `assignmentRoutes.js` (registering `PATCH /submissions/:submissionId/grade` **before** `/:id`, `/:id/submission`, `/:id/submissions`), register `GET /:id/assignments` **before** `GET /:id` in `courseRoutes.js`, mount `app.use("/api/assignments", assignmentRoutes)` in `app.js`. Extend `progressController.getCourseProgress` on `GET /api/courses/:id/progress` to call `expireOverdueAttemptsForStudent({ courseId, studentId })`, preserve all legacy top-level keys (`percentage`, `completedCount`, `totalLessons`, `completedLessons`) strictly lesson-scoped, and return additive `overall`, `lessons`, `quizzes`, `assignments`, and `gradebook: { earnedPoints, totalPoints }` scoped to published items only.

#### 17. `backend/src/tests/helpers/phase3AssignmentTestHelpers.js`, `backend/src/tests/phase3b-assignments-progress.test.js`, & Backend EGM `README.md`s (Create / Modify)
*   **Type / Scope:** Integration Tests & EGM Contracts
*   **Proposed Changes:** Cover `submission-upload` non-video cap (including chunked transfer without `Content-Length`) & MP4/ZIP `415`, student pending `DELETE /api/files/:id` (check order: unenrolled `403` before attached `409`, plus concurrent `DELETE` vs `PUT /submission` race), zero-window revocation on `manualUnenrollUser`, account suspension, and role change (both `pending` and `attached`), cross-student/non-owner `403`, instructor pending vs attached isolation, visibility firewall blocking admin cross-domain attachment, duplicate `files` deduplication (`[id1, id1, id2, id3, id4, id5]` succeeds with 5 unique files) & `> 5` rejection, `submissionCount` increment on pre-grading edit + stale `expectedSubmissionCount` `409`, pre-grading edit after `dueDate` `403`, `resubmit_requested` deadline bypass preserving `isLate` & prior `feedback`, `maxPoints` lowering `409` serialized against grading, `course` forbidden & cross-course `module` `400` on `PUT /api/assignments/:id`, admin `404` on `GET /api/courses/:id/assignments`, additive `GET /api/courses/:id/progress` (excluding `isPublished: false` items from `overall.total` and `gradebook.totalPoints` + triggering lazy expiry), course/module/assignment deletion cascades, and `executeUserDeletion` (staging unsubmitted `pending` submission files, nulling `gradedBy`, and preserving transferred-course `enrolled` assets). Update `backend/README.md`, `backend/src/README.md`, and `backend/src/{models,middleware,validators,services,controllers,routes,utils}/README.md`.

---

### Target Files to Create/Modify — PR #3c (Frontend Quizzes & Unified Progress UI)

#### 18. `frontend/src/services/api.js` & `frontend/src/context/AuthProvider.jsx` (Modify)
*   **Type / Scope:** API Client & Auth Lifecycle
*   **Proposed Changes:** Add `quizzesAPI` (`listByCourse`, `getById`, `create`, `update`, `delete`, `startAttempt`, `getAttempt`, `submitAttempt`) in `api.js`. Clear `foundry_quiz_draft_*` keys from `sessionStorage` inside `AuthProvider.jsx`'s `clearStoredSession`, `loginUser` (when token changes), and `handleStorage` (when token changes).

#### 19. `frontend/src/components/course/useCurriculumNavigation.js`, `frontend/src/components/course/CourseHeader.jsx`, & `frontend/src/components/course/CourseSyllabusSidebar.jsx` (Create / Modify)
*   **Type / Scope:** Lesson/Quiz Curriculum Navigation, Progress Header & Syllabus
*   **Proposed Changes:**
    *   Create `useCurriculumNavigation.js` scoped strictly to `?lesson=` and `?quiz=` query params (preserving legacy `?lesson=` links) and unified Prev/Next traversal across module `Lessons -> Quizzes` plus Course Final Quizzes (PR #3d will extend it for `?assignment=`).
    *   Update `CourseHeader.jsx` to prefer `progressData?.overall` (falling back to legacy `completedCount`/`totalLessons`/`percentage`), update the completion badge check to `overall.percentage === 100 && overall.total > 0`, and render lesson/quiz/assignment breakdown counts.
    *   Update `CourseSyllabusSidebar.jsx` to render per-module `Lessons -> Quizzes` subsections plus a **Course Final Assessments** section (rendering Course Final Quizzes and `+ Quiz` for `canManage` even when `modules.length === 0`, instead of short-circuiting to `<EmptyModulesState />`). Hide empty quiz subsections for students.

#### 20. `frontend/src/components/quiz/{quizHelpers.js,QuizBuilderModal.jsx,QuizPlayer.jsx,QuizResultsPanel.jsx,QuizWorkspace.jsx,README.md}` (Create)
*   **Type / Scope:** Quiz Authoring & Taking Components
*   **Proposed Changes:**
    *   `quizHelpers.js`: `serverNow` clock-offset calibration (`Date.parse(serverNow) - Date.now()`), `foundry_quiz_draft_${attemptId}` `sessionStorage` helpers, option-set state helpers, and timer formatter.
    *   `QuizBuilderModal.jsx`: question/option authoring, structural-lock banner when `hasAttempts === true` (omitting `questions` and `passingScore` from `PUT` payload when locked), draft/publish toggle.
    *   `QuizPlayer.jsx`: calibrated countdown timer (`dir="ltr" font-mono-tabular`), milestone-only `aria-live` announcements (`5m`, `1m`, `30s`, `0s`), `sessionStorage` draft restore, and automatic submit at calibrated `00:00`.
    *   `QuizResultsPanel.jsx`: score/pass card, finalized attempt history list, and `canRevealAnswers`-gated answer-key & explanation review.
    *   `QuizWorkspace.jsx`: auto-calls `getAttempt(inProgressAttemptId)` on mount when `GET /api/quizzes/:id` reports an active `in_progress` attempt (immediately restoring `QuizPlayer` after refresh), and switches cleanly between intro/player/results for students and preview/edit/delete for `canManage`.

#### 21. `frontend/src/pages/CourseDetails.jsx`, `frontend/src/i18n/translations.js`, & Frontend EGM `README.md`s (Modify)
*   **Type / Scope:** Course Workspace Page, Bilingual i18n & Contracts
*   **Proposed Changes:** Wire `quizzesAPI.listByCourse`, `useCurriculumNavigation`, `QuizWorkspace`, `QuizBuilderModal`, and explicit cascade warnings in `ConfirmDialog` (plus update `courses.deleteMsg` in `translations.js` so `frontend/src/pages/Courses.jsx` warns that deleting a course cascades to lessons, quizzes, assignments, and submissions). Add EN/AR `quiz.*`/`progress.*` keys, `COUNT_FORMS` (`quiz`, `question`, `attempt`, `point`, `minute`), and `SERVER_MESSAGE_AR` entries in `translations.js`. Update `frontend/src/README.md` and `frontend/src/{services,context,components,components/course,pages,i18n}/README.md`.

---

### Target Files to Create/Modify — PR #3d (Frontend Assignments & Instructor Grading UI)

#### 22. `frontend/src/services/api.js` (Modify)
*   **Type / Scope:** API Client
*   **Proposed Changes:** Add `filesAPI.uploadSubmission(file, courseId, onProgress, options)` (calling `POST /api/files/submission-upload?courseId=...`) and `assignmentsAPI` (`listByCourse`, `getById`, `create`, `update`, `delete`, `upsertSubmission`, `listSubmissions`, `gradeSubmission`).

#### 23. `frontend/src/components/media/{fileUploaderActions.js,useFileUploader.js,FileUploader.jsx,LessonResourcesEditor.jsx}` (Modify)
*   **Type / Scope:** Reusable Media Uploader & Markdown Field
*   **Proposed Changes:**
    *   In `fileUploaderActions.js`, `useFileUploader.js`, and `FileUploader.jsx`: add optional `uploadFn` (defaulting to `filesAPI.upload`) and `maxFiles` (default `Infinity`); enforce remaining capacity (`existingFiles.length + batch.length <= maxFiles`) upfront inside `performBatchUpload` (showing `t('media.maxFilesExceeded', { max: maxFiles })`) and disable file picking/dropping when `existingFiles.length >= maxFiles`.
    *   In `LessonResourcesEditor.jsx`: add optional `label`, `placeholder`, and `name` props to `MarkdownNotesField` (defaulting to `t('modal.lessonNotesLabel')`, `t('modal.lessonNotesPh')`, and `'content'`) so `AssignmentModal.jsx` reuses it with assignment-specific copy.

#### 24. `frontend/src/components/assignment/{assignmentHelpers.js,AssignmentModal.jsx,StudentSubmissionPanel.jsx,InstructorGradingPanel.jsx,AssignmentWorkspace.jsx,README.md}` (Create)
*   **Type / Scope:** Assignment Authoring, Submission & Grading Components
*   **Proposed Changes:** Build `AssignmentModal` (reusing `MarkdownNotesField` with assignment props + `FileUploader`), `StudentSubmissionPanel` (combined files via `uploadFn={filesAPI.uploadSubmission}` + `maxFiles={5}`, text, `isSafeExternalUrl`-validated URL from `frontend/src/components/media/mediaFormatters.js`, late/resubmit/grade banners, preserved prior instructor feedback while resubmitting, locked `graded` view), `InstructorGradingPanel` (status/late filters, inline `PdfViewerCard`/`ImageLightboxGallery` preview via active `useMediaSession(courseId)`, score/feedback/resubmit controls sending `expectedSubmissionCount`, null-safe `gradedBy`), and `AssignmentWorkspace`.

#### 25. `frontend/src/components/course/useCurriculumNavigation.js`, `frontend/src/components/course/CourseSyllabusSidebar.jsx`, `frontend/src/pages/CourseDetails.jsx`, `frontend/src/i18n/translations.js`, & Frontend EGM `README.md`s (Modify)
*   **Type / Scope:** Workspace Wiring, Bilingual i18n & Contracts
*   **Proposed Changes:** Extend `useCurriculumNavigation.js` with `?assignment=` selection and unified Prev/Next across `Lessons -> Quizzes -> Assignments` + Course Final Assessments; add `Assignments` subsections and `+ Assignment` controls (including on module-less courses) in `CourseSyllabusSidebar.jsx`; wire `assignmentsAPI.listByCourse`, `AssignmentWorkspace`, `AssignmentModal`, and assignment cascade warning in `CourseDetails.jsx`. Add complete EN/AR `assignment.*`/`submission.*`/`grading.*`, `media.maxFilesExceeded`, `COUNT_FORMS` (`assignment`), and `SERVER_MESSAGE_AR` entries in `translations.js`. Update `frontend/src/README.md` and `frontend/src/{services,components,components/media,components/course,pages,i18n}/README.md`.

---

### Verification Plan

Run these checks before pushing each PR (`#3a`–`#3d`):

*   **Backend Unit & Integration Tests (`PR #3a` & `PR #3b`):**
    ```powershell
    Set-Location "c:\Users\dell\Downloads\lms\LMS-Project-Full-Stack\backend"
    npm test
    ```
    All existing Phase 1/2 suites plus `phase3a-quizzes.test.js` and `phase3b-assignments-progress.test.js` must pass with zero skipped assertions.
*   **Frontend Static Analysis & Production Build (`PR #3c` & `PR #3d`):**
    ```powershell
    Set-Location "c:\Users\dell\Downloads\lms\LMS-Project-Full-Stack\frontend"
    npm run lint; npm run build
    ```
*   **EN/AR Translation Parity Check (`PR #3c` & `PR #3d`):**
    Run a Node check verifying `Object.keys(TRANSLATIONS.en)` and `Object.keys(TRANSLATIONS.ar)` have 0 missing or extra keys, and every `COUNT_FORMS` entry defines both `en` and `ar`.
*   **Docker CI Parity (every PR):**
    ```powershell
    Set-Location "c:\Users\dell\Downloads\lms\LMS-Project-Full-Stack"
    docker build ./backend --file ./backend/Dockerfile --tag lms-backend:test
    docker build ./frontend --file ./frontend/Dockerfile --tag lms-frontend:test
    ```
*   **Manual Verification:**
    1.  Take a timed quiz as a student, refresh mid-attempt (verify auto-resume, timer calibration, and draft restore), fail Attempt 1 (verify `gradedItems` hidden), exhaust attempts (verify answer key revealed), and confirm structural edit returns `409` while metadata-only edit succeeds for the instructor.
    2.  Upload `PDF`/`PNG` files as a student (confirm upfront 5-file cap and `MP4`/`ZIP` `415` rejection), verify another enrolled student gets `403` on the submission file, verify immediate `403` after `manualUnenrollUser` or suspension, request resubmission after `dueDate` with `allowLateSubmission: false` and verify student can resubmit while `isLate` and prior `feedback` stay preserved, grade inline, and verify `ConfirmDialog` cascade warnings on course/module/quiz/assignment deletion, Prev/Next traversal into `module: null` Course Final Assessments, and EN LTR + AR RTL layouts across all views.

--------------------------------------------------------------------------------

*Drafted with EGM*
