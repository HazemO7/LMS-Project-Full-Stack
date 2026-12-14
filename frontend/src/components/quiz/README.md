# Quiz Components

## Overview
Auto-graded quiz authoring, timed/untimed attempt player with server clock calibration and browser draft recovery, results and answer-key review panel, workspace orchestrator, hooks, and helpers under `frontend/src/components/quiz`.

## Interface
- `[quizHelpers.js:QUIZ_DRAFT_PREFIX]`, `[quizHelpers.js:COUNTDOWN_MILESTONES]`: Exported constants (`'foundry_quiz_draft_'`, `[300, 60, 30, 0]`).
- `[quizHelpers.js:getDraftStorageKey]`, `[quizHelpers.js:saveQuizDraft]`, `[quizHelpers.js:loadQuizDraft]`, `[quizHelpers.js:clearQuizDraft]`, `[quizHelpers.js:pruneDraftToQuestions]`: Exported `sessionStorage` draft persistence helpers scoped by `attemptId`.
- `[quizHelpers.js:computeClockOffsetMs]`, `[quizHelpers.js:computeRemainingSeconds]`, `[quizHelpers.js:formatCountdown]`, `[quizHelpers.js:findCrossedMilestone]`: Exported server-calibrated timer and milestone detection helpers.
- `[quizHelpers.js:toggleOptionSelection]`, `[quizHelpers.js:buildAnswersPayload]`: Exported answer-map mutation and submission payload helpers.
- `[quizBuilderHelpers.js:createEmptyOption]`, `[quizBuilderHelpers.js:createEmptyQuestion]`, `[quizBuilderHelpers.js:adaptQuestionForType]`, `[quizBuilderHelpers.js:hydrateQuizForm]`, `[quizBuilderHelpers.js:computeFormTotalPoints]`, `[quizBuilderHelpers.js:validateQuizForm]`, `[quizBuilderHelpers.js:buildQuizPayload]`: Exported builder form state, strict numeric validation, and payload serialization helpers.
- `[QuizBuilderFields.jsx:QuestionEditorCard]`, `[QuizBuilderFields.jsx:QuizSettingsFields]`: Exported quiz authoring form fieldsets (`step="any"` on `passingScore`, `htmlFor`/`id` per question field).
- `[useQuizBuilderForm.js:useQuizBuilderForm]`: Exported hook `({ courseId, defaultModuleId, initialQuiz, onSaved, onHide, setSaving })` managing quiz builder hydration, full-detail fetch fallback, question mutation handlers, attempt-lock tracking (`hasAttempts` or `409 Conflict`), validation, and submission.
- `[QuizBuilderModal.jsx:QuizBuilderModal]`: Exported React modal accepting `{ show, onHide, courseId, modules = [], defaultModuleId = null, initialQuiz = null, onSaved }`.
- `[useQuizCountdown.js:useQuizCountdown]`: Exported hook `({ expiresAt, clockOffsetMs, submission, t })` running the calibrated `500ms` countdown, milestone `aria-live` announcements, and bounded auto-submit retries.
- `[useQuizPlayer.js:useQuizPlayer]`: Exported hook `({ attempt, questions, serverNow, onSubmitted, onError, t })` managing clock calibration, draft recovery, countdown delegation, and submission locking.
- `[QuizPlayer.jsx:QuizPlayer]`: Exported React component accepting `{ quiz, attempt, questions = [], serverNow, onSubmitted, onError, t, formatCount, tServer }`.
- `[QuizResultsPanel.jsx:QuizResultsPanel]`: Exported React component accepting `{ quiz, activeAttempt, attempts = [], canRevealAnswers = false, canRetake = false, loadingAttempt = false, startingAttempt = false, onSelectAttempt, onStartAttempt, t }`.
- `[useQuizWorkspace.js:useQuizWorkspace]`: Exported hook `({ quizId, isStudent, refreshVersion, actions, t })` orchestrating quiz detail/attempt loading, active-attempt auto-resume, stale-request guards, and submission/expiry sync.
- `[QuizWorkspaceSections.jsx:QuizMetadataStrip]`, `[QuizWorkspaceSections.jsx:QuizHeaderSection]`, `[QuizWorkspaceSections.jsx:InstructorQuestionPreviewList]`, `[QuizWorkspaceSections.jsx:QuizNavigationFooter]`, `[QuizWorkspaceSections.jsx:StudentIntroCard]`: Exported presentational sections for the quiz workspace overview.
- `[QuizWorkspace.jsx:QuizWorkspace]`: Exported React component accepting `{ quizId, moduleTitle, canManage, isStudent, refreshVersion = 0, navigation, actions, t, formatCount, tServer }`.

## Invariants
- `[quizHelpers.js:findCrossedMilestone]`: Returns the smallest (most recent) milestone in `COUNTDOWN_MILESTONES` crossed between `prevSec` and `nextSec`.
- `[quizBuilderHelpers.js:buildQuizPayload]`: Always omits `course` when `isEdit` is true, and strictly omits `questions` and `passingScore` when `isEdit && isLocked` (`hasAttempts === true`); parses numeric fields via `parseNumberInput` so fractional `passingScore` and exponential strings remain consistent with validation.
- `[QuizBuilderModal.jsx:QuizBuilderModal]` & `[useQuizBuilderForm.js:useQuizBuilderForm]`: Fetch full quiz details via `quizzesAPI.getById` when editing a list projection lacking `questions`, blocking saves with a retryable error state if loading fails; disable form controls while `saving` is true; render a structural-lock warning banner and disable `passingScore` and all question/option fields when `hasAttempts === true` or after a `409 Conflict` response.
- `[useQuizPlayer.js:useQuizPlayer]`, `[useQuizCountdown.js:useQuizCountdown]`, & `[QuizPlayer.jsx:QuizPlayer]`: Calibrate countdown against `serverNow` once per attempt mount; restore and prune `sessionStorage` drafts under `foundry_quiz_draft_${attemptId}`; disable answer inputs while `submitting` is true; render timers and counts in `dir="ltr" font-mono-tabular`; emit polite `aria-live` announcements strictly at milestones `5m`, `1m`, `30s`, and `0s`; block premature auto-submit when `computeRemainingSeconds` returns `null` (`nextSec === null` / `initialSec === null`), memoize `timerControls` and keep `t` in `tRef` so answer clicks or countdown ticks never reset the `500ms` interval, and install the `500ms` interval even at `0` on mount so bounded auto-submit retries fire uniformly inside the grace window; clear drafts on submit or `409`.
- `[QuizResultsPanel.jsx:QuizResultsPanel]`: Renders `gradedItems`, `correctOptionIds`, per-question correctness, and `explanation` strictly when `canRevealAnswers === true` (with numeric `earned/points` ratios and `sr-only` loading text); otherwise displays the answer-key lock banner.
- `[useQuizWorkspace.js:useQuizWorkspace]` & `[QuizWorkspace.jsx:QuizWorkspace]`: Auto-resume an active `in_progress` attempt on mount via `quizzesAPI.getAttempt(inProgressAttemptId)`, handling lazy expiry transitions cleanly; on initial finalized load, call `getAttempt` only when `canRevealAnswers === true` and the newest attempt has `status === 'submitted'`, and defer expired-attempt parent refreshes (`onQuizStateChanged` / `onRefreshProgress`) via `shouldRefreshParent` until after `isCancelled()` and request-ID validation; guard detail, start, and history requests with monotonic IDs, reset `startingAttempt` on workspace reload, clear `loading` and `startingAttempt` on `handleSubmitted`, and clear `loadingAttempt` on history invalidation.

## Side Effects
- `[quizHelpers.js:saveQuizDraft]`, `[quizHelpers.js:loadQuizDraft]`, `[quizHelpers.js:clearQuizDraft]`: Read, write, and delete `foundry_quiz_draft_<attemptId>` entries in `window.sessionStorage`.
- `[useQuizBuilderForm.js:useQuizBuilderForm]` (delegated by `[QuizBuilderModal.jsx:QuizBuilderModal]`): Calls `quizzesAPI.getById`, `quizzesAPI.create`, and `quizzesAPI.update`.
- `[useQuizCountdown.js:useQuizCountdown]` & `[useQuizPlayer.js:useQuizPlayer]`: `useQuizCountdown` runs a `500ms` `window.setInterval` (and immediate `setTimeout(0)` when expired on mount) when `attempt.expiresAt` is set; `useQuizPlayer` submits attempts via `quizzesAPI.submitAttempt`.
- `[useQuizWorkspace.js:useQuizWorkspace]`: Calls `quizzesAPI.getById`, `quizzesAPI.startAttempt`, and `quizzesAPI.getAttempt`, and triggers toast notifications via `useToast()`.

## Verification
- Run: `npm run lint && npm run build` (from `frontend/`)
