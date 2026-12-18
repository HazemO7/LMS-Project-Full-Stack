# API Services

## Overview
Centralized HTTP client module (`frontend/src/services/api.js`) exposing typed resource wrappers (`authAPI`, `filesAPI`, `coursesAPI`, `modulesAPI`, `lessonsAPI`, `quizzesAPI`, `assignmentsAPI`, `progressAPI`, `usersAPI`, `adminAPI`, `instructorAPI`) over `fetch` and `XMLHttpRequest`.

## Interface
- `[api.js:authAPI]`: Exported object with async methods `login(credentials)`, `register(userData)`, `logout(tokenOverride)`, `forgotPassword(email)`, `resetPassword(token, password)`, `changePassword({ currentPassword, newPassword })`.
- `[api.js:filesAPI]`: Exported object with methods `getFileUrl(fileId, options = {})`, `createSession(courseId)`, `deleteFile(fileId)`, `upload(file, courseId, onProgress, options = {})`, and `uploadSubmission(file, courseId, onProgress, options = {})`.
- `[api.js:coursesAPI]`: Exported object with async methods `getAll(page = 1, limit = 10, search = '', options = {})`, `getMyCourses()`, `getById(id)`, `getByIdFull(id)`, `enroll(id)`, `create(courseData)`, `update(id, courseData)`, `delete(id)`.
- `[api.js:modulesAPI]`: Exported object with async methods `create(moduleData)`, `update(id, moduleData)`, `delete(id)`.
- `[api.js:lessonsAPI]`: Exported object with async methods `create(lessonData)`, `update(id, lessonData)`, `delete(id)`.
- `[api.js:quizzesAPI]`: Exported object with async methods `listByCourse(courseId)`, `getById(id)`, `create(quizData)`, `update(id, quizData)`, `delete(id)`, `startAttempt(quizId)`, `getAttempt(attemptId)`, `submitAttempt(attemptId, answers)`.
- `[api.js:assignmentsAPI]`: Exported object with async methods `listByCourse(courseId)`, `getById(id)`, `create(assignmentData)`, `update(id, assignmentData)`, `delete(id)`, `upsertSubmission(assignmentId, payload)`, `listSubmissions(assignmentId, status = 'all')`, `gradeSubmission(submissionId, payload)`.
- `[api.js:progressAPI]`: Exported object with async methods `getCourseProgress(courseId)`, `completeLesson(lessonId, courseId)`.
- `[api.js:usersAPI]`: Exported object with async methods `getMe()`, `updateMe(userData)`.
- `[api.js:adminAPI]`: Exported object with async methods `getStats()`, `getUsers({ page = 1, limit = 10, role = 'all', status = 'all', search = '', cursor = '', cursorMode = false } = {})`, `createUser(payload)`, `updateUserRole(userId, role)`, `updateUserStatus(userId, payload)`, `deleteUser(userId)`, `getCourses({ page = 1, limit = 10, search = '' } = {})`, `transferCourse(courseId, newInstructorId)`, `getCourseEnrollments(courseId)`, `enrollUser(courseId, payload)`, `unenrollUser(courseId, userId)`, `getSettings()`, `updateSettings(payload)`, `getAuditLogs({ page = 1, limit = 15, action = 'all' } = {})`.
- `[api.js:instructorAPI]`: Exported object with async methods `getDashboard({ scope = 'mine', status = 'all', page = 1, limit = 25 } = {})` (`GET /instructor/dashboard`) and `getPendingSubmissions({ scope = 'mine', courseId = '', page = 1, limit = 25 } = {})` (`GET /instructor/pending-submissions`).

## Invariants
- `[api.js:BASE_URL]`: Defaults to `'/api'` when `import.meta.env.VITE_API_URL` is falsy.
- `[api.js:getHeaders]`: Accepts optional `tokenOverride` (`!== undefined`), falling back to `localStorage.getItem('token')`, sets `'Content-Type': 'application/json'`, and attaches `'Authorization: Bearer <token>'` when truthy; `authAPI.forgotPassword` and `authAPI.resetPassword` omit `getHeaders()` and send only `'Content-Type': 'application/json'`.
- `[api.js:authAPI]` & `[api.js:filesAPI]`: Include `credentials: 'include'` (`xhr.withCredentials = true` on `upload` and `uploadSubmission`) on `login`, `logout`, `resetPassword`, `changePassword`, `createSession`, `deleteFile`, `upload`, and `uploadSubmission`; `filesAPI.upload` (`POST /files/upload`) and `filesAPI.uploadSubmission` (`POST /files/submission-upload`) share `uploadFileToEndpoint`, append only the `'file'` field to `FormData` with `courseId` in the query string, support optional `AbortSignal` cancellation (`err.code = 'ABORTED'`), and arm an inactivity stall watchdog (`createStallWatchdog`, default `stallTimeoutMs = 120_000`) rejecting with `err.code = 'TIMEOUT'` on stalled transfers.
- `[api.js:coursesAPI.getAll]`: Appends `includeManageable=true` only when `options?.includeManageable` is truthy.
- `[api.js:customFetch]`: Maps `fetch` rejections with `message === 'Failed to fetch'` or `name === 'TypeError'` to `Error('Network error: Cannot connect to the server. Make sure the backend API is running.')`.
- `[api.js:parseError]` & `[api.js:createUploadError]`: `parseError` attaches `res.status` and optional `data.code`, `data.remainingAttempts`, and `data.lockedUntil` (when `!== undefined`) using `data.msg || data.message || fallbackMessage`; all `fetch`-based endpoints throw `parseError` on `!res.ok` except `authAPI.logout` (which returns `{}`), whereas XHR upload endpoints (`filesAPI.upload`, `filesAPI.uploadSubmission`) reject via `createUploadError(data, xhr.status)` (setting `err.status` without `code`, `remainingAttempts`, or `lockedUntil`).
- `[api.js:quizzesAPI]` & `[api.js:assignmentsAPI]`: URL-encode IDs via `encodeURIComponent` and attach `getHeaders()` on all quiz, attempt, assignment, submission, and grading endpoints; `submitAttempt` sends `{ answers }` via `POST`; `listSubmissions` passes `status` query parameter defaulting to `'all'`.
- `[api.js:adminAPI.getUsers]`: Appends `cursor` query parameter only when `cursor` is truthy and `cursorMode=true` only when `cursorMode` is truthy.
- `[api.js:instructorAPI]`: Uses `requestJson`, `getHeaders()`, and `URLSearchParams` (via `buildQueryString` / `hasQueryValue`), omitting `undefined`, `null`, and `''` query parameters so resetting filters (e.g., `courseId: ''`) never sends empty query strings.

## Side Effects
- `[api.js:getHeaders]`, `[api.js:filesAPI.upload]`, & `[api.js:filesAPI.uploadSubmission]`: Read `'token'` from `window.localStorage` via `localStorage.getItem('token')`.
- `[api.js:customFetch]`, `[api.js:filesAPI.upload]`, `[api.js:filesAPI.uploadSubmission]`, & `[api.js:createStallWatchdog]`: Perform outbound HTTP requests via `fetch()` (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`) and `XMLHttpRequest` (`POST`) against `BASE_URL` endpoints, and schedule/clear inactivity timeout timers via `window.setTimeout` / `window.clearTimeout`.

## Verification
- Run: `npm run lint && npm run build` (from `frontend/`)
