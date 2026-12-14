# Assignment Components

## Overview
Assignment authoring modal, student submission and resubmission panel, inline instructor grading panel, shared submission previewer, workspace orchestrator, hooks, and pure validation/payload helpers under `frontend/src/components/assignment`.

## Interface
- `[assignmentHelpers.js]`: Exported constants (`PROMPT_ATTACHMENT_ACCEPT`, `SUBMISSION_FILE_ACCEPT`, `MAX_PROMPT_ATTACHMENTS`, `MAX_SUBMISSION_FILES`, `SUBMISSION_FILTER_KEYS`) and pure helpers (`getEntityId`, `getAssignmentModuleId`, `toDatetimeLocalValue`, `fromDatetimeLocalValue`, `formatAssignmentDate`, `isPastDueDate`, `computeSubmissionLockState`, `getSubmissionStatusMeta`, `getGraderDisplayName`, `partitionSubmissionFiles`, `hydrateAssignmentForm`, `validateAssignmentForm`, `dedupeAssetIds`, `buildAssignmentPayload`, `validateStudentSubmission`, `buildSubmissionPayload`, `validateGradeForm`, `buildGradePayload`).
- `[useAssignmentModalForm.js:useAssignmentModalForm]`: Exported hook `({ courseId, defaultModuleId, initialAssignment, callbacks, t })` managing assignment authoring state, pending prompt attachment cleanup, validation, and create/update requests.
- `[AssignmentModal.jsx:AssignmentModal]`: Exported React modal accepting `{ show, onHide, courseId, modules = [], defaultModuleId = null, initialAssignment = null, onSaved }`.
- `[SubmissionFilesPreview.jsx:SubmissionFilesPreview]`: Exported React component accepting `{ text, externalUrl, files = [], mediaSession, t }`.
- `[useStudentSubmission.js:useStudentSubmission]`: Exported hook `({ assignmentId, submission, onSubmissionSaved, t })` managing student submission form state, pending file tracking, validation, and `PUT /submission` requests.
- `[StudentSubmissionPanel.jsx:StudentSubmissionPanel]`: Exported React component accepting `{ assignment, courseId, submission, mediaSession, onSubmissionSaved, t, tServer, lang }`.
- `[useInstructorGrading.js:useInstructorGrading]`: Exported hook `(assignmentId)` managing filtered submission list fetching (`all | submitted | resubmit_requested | graded | late`) and active selection.
- `[InstructorGradingPanel.jsx:InstructorGradingPanel]`: Exported React component accepting `{ assignment, mediaSession, onGraded, t, tServer, lang }`.
- `[useAssignmentWorkspace.js:useAssignmentWorkspace]`: Exported hook `({ assignmentId, refreshVersion, actions, t })` loading full assignment details and coordinating student submission and grading refreshes.
- `[AssignmentWorkspace.jsx:AssignmentWorkspace]`: Exported React component accepting `{ assignmentId, courseId, moduleTitle, canManage, isStudent, mediaSession, refreshVersion = 0, navigation, actions, t, formatCount, tServer }`.

## Invariants
- `[assignmentHelpers.js:buildAssignmentPayload]` & `[AssignmentModal.jsx:AssignmentModal]`: Reuses `MarkdownNotesField` (with `label`, `placeholder`, `name="instructions"`) and `FileUploader` (`maxFiles={10}`, `PROMPT_ATTACHMENT_ACCEPT`), omits `course` when `isEdit` is true, parses `dueDate` in local `datetime-local` format, blocks modal dismissal while saving or uploading, and deletes unattached pending prompt uploads on cancel/unmount or after save.
- `[assignmentHelpers.js:computeSubmissionLockState]`, `[StudentSubmissionPanel.jsx:StudentSubmissionPanel]`, & `[SubmissionFilesPreview.jsx:SubmissionFilesPreview]`: Locks editing when `status === 'graded'` or when `isPastDue && !allowLateSubmission` unless `status === 'resubmit_requested'` (which bypasses deadlines while preserving prior feedback); validates `externalUrl` via `isSafeExternalUrl` (never rendering unsafe links as `<a href>`); uses `FileUploader` with `uploadFn={filesAPI.uploadSubmission}`, `maxFiles={5}`, and `SUBMISSION_FILE_ACCEPT` (`PDF`/`JPEG`/`PNG`/`WebP` only — no ZIP or video); renders null-safe `gradedBy` via `getGraderDisplayName`.
- `[InstructorGradingPanel.jsx:InstructorGradingPanel]` & `[useInstructorGrading.js:useInstructorGrading]`: Reuses `PdfViewerCard` and `ImageLightboxGallery` via `SubmissionFilesPreview` with the mounted `mediaSession` from `CourseDetails`, enforces numeric `score` in `0..maxPoints` for `'graded'` and mandatory `feedback` for `'resubmit_requested'`, passes `expectedSubmissionCount` on `gradeSubmission`, and offers a one-click reload action on `409 Conflict`.

## Side Effects
- `[useAssignmentModalForm.js:useAssignmentModalForm]`: Calls `assignmentsAPI.create`, `assignmentsAPI.update`, and `filesAPI.deleteFile` (best-effort cleanup of unattached pending prompt uploads).
- `[useStudentSubmission.js:useStudentSubmission]`: Calls `assignmentsAPI.upsertSubmission` and `filesAPI.deleteFile` (best-effort cleanup of unattached pending submission uploads on save/unmount).
- `[useInstructorGrading.js:useInstructorGrading]` & `[InstructorGradingPanel.jsx:InstructorGradingPanel]`: Call `assignmentsAPI.listSubmissions` and `assignmentsAPI.gradeSubmission`, and show toast notifications via `useToast()`.
- `[useAssignmentWorkspace.js:useAssignmentWorkspace]`: Calls `assignmentsAPI.getById` inside `useEffect` and callbacks, and shows toast notifications via `useToast()`.

## Verification
- Run: `npm run lint && npm run build` (from `frontend/`)
