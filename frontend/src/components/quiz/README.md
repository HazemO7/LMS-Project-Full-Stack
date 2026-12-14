# Quiz Components

## Overview
Auto-graded quiz authoring, timed/untimed attempt player with server clock calibration and browser draft recovery, results and answer-key review panel, and quiz workspace orchestrator under `frontend/src/components/quiz`.

## Interface
- `[quizHelpers.js:QUIZ_DRAFT_PREFIX]`, `[quizHelpers.js:COUNTDOWN_MILESTONES]`: Exported constants (`'foundry_quiz_draft_'`, `[300, 60, 30, 0]`).
- `[quizHelpers.js:getDraftStorageKey]`, `[quizHelpers.js:saveQuizDraft]`, `[quizHelpers.js:loadQuizDraft]`, `[quizHelpers.js:clearQuizDraft]`, `[quizHelpers.js:pruneDraftToQuestions]`: Exported `sessionStorage` draft persistence helpers scoped by `attemptId`.
- `[quizHelpers.js:computeClockOffsetMs]`, `[quizHelpers.js:computeRemainingSeconds]`, `[quizHelpers.js:formatCountdown]`, `[quizHelpers.js:findCrossedMilestone]`: Exported server-calibrated timer and milestone detection helpers.
- `[quizHelpers.js:toggleOptionSelection]`, `[quizHelpers.js:buildAnswersPayload]`: Exported answer-map mutation and submission payload helpers.
- `[quizHelpers.js:createEmptyOption]`, `[quizHelpers.js:createEmptyQuestion]`, `[quizHelpers.js:adaptQuestionForType]`, `[quizHelpers.js:hydrateQuizForm]`, `[quizHelpers.js:computeFormTotalPoints]`, `[quizHelpers.js:validateQuizForm]`, `[quizHelpers.js:buildQuizPayload]`: Exported builder form state, validation, and payload serialization helpers.
- `[QuizBuilderModal.jsx:QuizBuilderModal]`: Exported React modal accepting `{ show, onHide, courseId, modules = [], defaultModuleId = null, initialQuiz = null, onSaved }`.
- `[QuizPlayer.jsx:QuizPlayer]`: Exported React component accepting `{ quiz, attempt, questions = [], serverNow, onSubmitted, onError, t, formatCount, tServer }`.
- `[QuizResultsPanel.jsx:QuizResultsPanel]`: Exported React component accepting `{ quiz, activeAttempt, attempts = [], canRevealAnswers = false, canRetake = false, loadingAttempt = false, startingAttempt = false, onSelectAttempt, onStartAttempt, t, formatCount }`.
- `[QuizWorkspace.jsx:QuizWorkspace]`: Exported React component accepting `{ quizId, moduleTitle, canManage, isStudent, refreshVersion = 0, navigation, actions, t, formatCount, tServer }`.

## Invariants
- `[quizHelpers.js:buildQuizPayload]`: Always omits `course` when `isEdit` is true, and strictly omits `questions` and `passingScore` when `isEdit && isLocked` (`hasAttempts === true`).
- `[QuizBuilderModal.jsx:QuizBuilderModal]`: Fetches full quiz details via `quizzesAPI.getById` when editing a list projection lacking `questions`; renders a structural-lock warning banner and disables `passingScore` and all question/option fields when `hasAttempts === true` or after a `409 Conflict` response.
- `[QuizPlayer.jsx:QuizPlayer]`: Calibrates countdown against `serverNow` once per attempt mount; restores and prunes `sessionStorage` drafts under `foundry_quiz_draft_${attemptId}`; renders timers and counts in `dir="ltr" font-mono-tabular`; emits polite `aria-live` announcements strictly at milestones `5m`, `1m`, `30s`, and `0s`; auto-submits once at calibrated `00:00` and clears drafts on submit or `409`.
- `[QuizResultsPanel.jsx:QuizResultsPanel]`: Renders `gradedItems`, `correctOptionIds`, per-question correctness, and `explanation` strictly when `canRevealAnswers === true`; otherwise displays the answer-key lock banner.
- `[QuizWorkspace.jsx:QuizWorkspace]`: Auto-resumes an active `in_progress` attempt on mount via `quizzesAPI.getAttempt(inProgressAttemptId)`, handling lazy expiry transitions cleanly; on initial finalized load, calls `getAttempt` only when `canRevealAnswers === true` and the newest attempt has `status === 'submitted'` (an `expired` newest attempt returns its summary without calling `getAttempt`); updates parent sidebar and unified progress on submission or expiry and ignores stale out-of-order detail/attempt responses.

## Side Effects
- `[quizHelpers.js:saveQuizDraft]`, `[quizHelpers.js:loadQuizDraft]`, `[quizHelpers.js:clearQuizDraft]`: Read, write, and delete `foundry_quiz_draft_<attemptId>` entries in `window.sessionStorage`.
- `[QuizBuilderModal.jsx:QuizBuilderModal]`: Calls `quizzesAPI.getById`, `quizzesAPI.create`, and `quizzesAPI.update`.
- `[QuizPlayer.jsx:QuizPlayer]`: Runs a `500ms` `window.setInterval` countdown timer when `attempt.expiresAt` is set and submits via `quizzesAPI.submitAttempt`.
- `[QuizWorkspace.jsx:QuizWorkspace]`: Calls `quizzesAPI.getById`, `quizzesAPI.startAttempt`, and `quizzesAPI.getAttempt`, and triggers toast notifications via `useToast()`.

## Verification
- Run: `npm run lint && npm run build` (from `frontend/`)
