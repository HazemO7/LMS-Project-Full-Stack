# Utilities

## Overview
Pure client-side helper modules under `frontend/src/utils` for reduced-motion media queries, password validation rules, role-based authorization predicates and badges, and YouTube URL parsing.

## Interface
- `[motion.js:REDUCED_MOTION_QUERY]`: Exported CSS media query constant `'(prefers-reduced-motion: reduce)'`.
- `[motion.js:prefersReducedMotion]`: Exported function `() => boolean` returning whether reduced motion is currently matched (SSR-safe `false`).
- `[motion.js:subscribeReducedMotion]`: Exported function `(listener) => () => void` subscribing to `prefers-reduced-motion` changes with cleanup.
- `[passwordRules.js:getPasswordRules]`: Exported function `(t)` returning validation rules `{ required, minLength, validate: { hasUpper, hasLower, hasNumber, hasSpecial } }`.
- `[passwordRules.js:getPasswordChecks]`: Exported function `(password = '', t)` returning 5 check descriptors `{ key, check, label }` for `'length'`, `'upper'`, `'lower'`, `'number'`, and `'special'`.
- `[roleUtils.js:ROLE_BADGE_CLASSES]`: Exported object mapping `'super_admin'`, `'admin'`, `'instructor'`, and `'student'` to CSS class strings.
- `[roleUtils.js:getRoleBadgeClass]`: Exported function `(role)` returning `ROLE_BADGE_CLASSES[role] || ROLE_BADGE_CLASSES.student`.
- `[roleUtils.js:isSuperAdmin]`: Exported function `(user)` returning `user?.role === 'super_admin'`.
- `[roleUtils.js:isAdminOrSuper]`: Exported function `(user)` returning `Boolean(user && ADMIN_ROLES.has(user.role))`.
- `[roleUtils.js:canAuthorCourses]`: Exported function `(user)` returning `Boolean(user && AUTHOR_ROLES.has(user.role))`.
- `[roleUtils.js:canManageCourse]`: Exported function `(user, course)` returning boolean authorization status.
- `[youtube.js:getYouTubeVideoId]`: Exported function `(url)` returning the extracted YouTube video ID string or `''`.
- `[youtube.js:getYouTubeEmbedUrl]`: Exported function `(url)` returning `'https://www.youtube.com/embed/' + videoId` or `null`.
- `[youtube.js:isDemoPlaceholderVideo]`: Exported function `(url)` returning whether the extracted video ID starts with `'placeholder'` (case-insensitive).

## Invariants
- `[motion.js:prefersReducedMotion]` & `[motion.js:subscribeReducedMotion]`: Guard `typeof window === 'undefined'` and fall back to `addListener`/`removeListener` when `addEventListener` is unavailable.
- `[passwordRules.js:getPasswordRules]` & `[passwordRules.js:getPasswordChecks]`: Both enforce length `>= 8`, `/[A-Z]/`, `/[a-z]/`, `/\d/`, and `/[!@#$%^&*(),.?":{}|<>]/`.
- `[roleUtils.js:ADMIN_ROLES]`, `[roleUtils.js:AUTHOR_ROLES]`, `[roleUtils.js:getRoleBadgeClass]`, & `[roleUtils.js:canManageCourse]`: `ADMIN_ROLES` contains `['super_admin', 'admin']`; `AUTHOR_ROLES` contains `['super_admin', 'admin', 'instructor']`; `getRoleBadgeClass` falls back to `ROLE_BADGE_CLASSES.student`; `canManageCourse` returns `false` if `!user || !course`, `true` for `isAdminOrSuper(user)`, checks `(course.instructor?._id || course.instructor) === user._id` for `'instructor'`, and denies other roles.
- `[youtube.js:getYouTubeVideoId]`, `[youtube.js:getYouTubeEmbedUrl]`, & `[youtube.js:isDemoPlaceholderVideo]`: Returns `''` when `!url`, `new URL(url)` throws, or hostname includes neither `'youtube.com'` nor `'youtu.be'`; parses `/embed/<id>`, `/shorts/<id>`, `?v=<id>` on `youtube.com` and the first path segment on `youtu.be`; `getYouTubeEmbedUrl` returns `null` when video ID is empty; `isDemoPlaceholderVideo` is true only when video ID is non-empty and starts with `'placeholder'` case-insensitively.

## Side Effects
- `["None"]` (pure functions and constants; no DOM, storage, or network side effects).

## Verification
- Run: `npm run lint && npm run build` (from `frontend/`)
