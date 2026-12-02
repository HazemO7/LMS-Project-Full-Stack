# API Services

## Overview
Centralized HTTP client module (`frontend/src/services/api.js`) exposing typed resource wrappers (`authAPI`, `coursesAPI`, `modulesAPI`, `lessonsAPI`, `progressAPI`, `usersAPI`, `adminAPI`) over `fetch`.

## Interface
- `[api.js:authAPI]`: Exported object with async methods `login(credentials)`, `register(userData)`, `logout()`, `forgotPassword(email)`, `resetPassword(token, password)`, `changePassword({ currentPassword, newPassword })`.
- `[api.js:coursesAPI]`: Exported object with async methods `getAll(page = 1, limit = 10, search = '')`, `getMyCourses()`, `getById(id)`, `getByIdFull(id)`, `enroll(id)`, `create(courseData)`, `update(id, courseData)`, `delete(id)`.
- `[api.js:modulesAPI]`: Exported object with async methods `create(moduleData)`, `update(id, moduleData)`, `delete(id)`.
- `[api.js:lessonsAPI]`: Exported object with async methods `create(lessonData)`, `update(id, lessonData)`, `delete(id)`.
- `[api.js:progressAPI]`: Exported object with async methods `getCourseProgress(courseId)`, `completeLesson(lessonId, courseId)`.
- `[api.js:usersAPI]`: Exported object with async methods `getMe()`, `updateMe(userData)`.
- `[api.js:adminAPI]`: Exported object with async methods `getStats()`, `getUsers({ page = 1, limit = 10, role = 'all', status = 'all', search = '', cursor = '', cursorMode = false } = {})`, `createUser(payload)`, `updateUserRole(userId, role)`, `updateUserStatus(userId, payload)`, `deleteUser(userId)`, `getCourses({ page = 1, limit = 10, search = '' } = {})`, `transferCourse(courseId, newInstructorId)`, `getCourseEnrollments(courseId)`, `enrollUser(courseId, payload)`, `unenrollUser(courseId, userId)`, `getSettings()`, `updateSettings(payload)`, `getAuditLogs({ page = 1, limit = 15, action = 'all' } = {})`.

## Invariants
- `[api.js:BASE_URL]`: Defaults to `'http://localhost:8000/api'` when `import.meta.env.VITE_API_URL` is falsy.
- `[api.js:getHeaders]`: Always sets `'Content-Type': 'application/json'` and attaches `'Authorization: Bearer <token>'` when `localStorage.getItem('token')` is truthy; `authAPI.forgotPassword` and `authAPI.resetPassword` bypass `getHeaders()` and send only `'Content-Type': 'application/json'`.
- `[api.js:customFetch]`: Maps `fetch` rejections with `message === 'Failed to fetch'` or `name === 'TypeError'` to `Error('Network error: Cannot connect to the server. Make sure the backend API is running.')`.
- `[api.js:parseError]`: Attaches `res.status` and optional `data.code`, `data.remainingAttempts`, and `data.lockedUntil` (when `!== undefined`) to thrown `Error` instances using `data.msg || data.message || fallbackMessage`; all endpoints throw `parseError` on `!res.ok` except `authAPI.logout`, which returns `{}`.
- `[api.js:adminAPI.getUsers]`: Appends `cursor` query parameter only when `cursor` is truthy and `cursorMode=true` only when `cursorMode` is truthy.

## Side Effects
- `[api.js:getHeaders]`: Reads `'token'` from `window.localStorage` via `localStorage.getItem('token')`.
- `[api.js:customFetch]`: Performs outbound HTTP requests via `fetch()` (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`) against `BASE_URL` endpoints.

## Verification
- Run: `npm run lint && npm run build` (from `frontend/`)
