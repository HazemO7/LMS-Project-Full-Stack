# Custom Hooks

## Overview
Reusable React hooks under `frontend/src/hooks` coordinating client media cookie sessions and background refresh lifecycles.

## Interface
- `[useMediaSession.js:useMediaSession]`: Exported React hook `(courseId)` returning `{ sessionReady, mediaError, refreshNow }`.
- `[mediaSessionQueue.js]`: Pure request queue, refcounted active session registry, key/visit/view derivation, and TTL/backoff timing helpers (`requestMediaSession`, `retainSessionKey`, `releaseSessionKey`, `buildSessionKey`, `buildVisitKey`, `isIgnoredSessionError`, `normalizeSessionError`, `deriveSessionView`, `computeRefreshDelay`, `computeTransientRetryDelay`, `resolveExpiresAt`, `isTerminalSessionStatus`, `isRefreshDue`, `shouldFireScheduledRefresh`, `buildTransientErrorState`).

## Invariants
- `[mediaSessionQueue.js:requestMediaSession]`, `[mediaSessionQueue.js:retainSessionKey]`, & `[mediaSessionQueue.js:releaseSessionKey]`: Deduplicates concurrent `filesAPI.createSession(courseId)` calls for the same `${userToken}:${courseId}` via `inFlightSessions`, tracks mounted keys via refcounted `activeSessionKeys`, and serializes session calls per tab via `sessionQueueTail`, skipping obsolete queued requests whose key was released (`code: 'SUPERSEDED'`) so an earlier course response cannot overwrite a newer course's shared `lms_media` cookie grant.
- `[useMediaSession.js:useMediaSession]`: Binds readiness (`visitKey = buildVisitKey(sessionKey, visitId)`) to the lifecycle visit that produced it so returning to a prior course never reuses stale readiness; keeps `sessionReady = true` and suppresses blocking `mediaError` when transient background refresh errors occur after session establishment while still blocking on initial failures and terminal `403`/`404` responses, triggering `logoutUser()` on `401`, and scheduling up to `MAX_TRANSIENT_RETRIES` (`6`) bounded exponential retries (`10s..60s`).
- `[mediaSessionQueue.js:computeRefreshDelay]`: Schedules proactive refresh `60_000ms` before `expiresAt` (or half the remaining TTL when under `65_000ms`, minimum `5_000ms`).

## Side Effects
- `[useMediaSession.js:useMediaSession]`: Invokes `POST /api/files/session` via `filesAPI.createSession(courseId)`, registers a `window.setTimeout` proactive refresh timer, and attaches/removes a `document` `'visibilitychange'` listener to refresh expired or near-expiry grants when returning to the tab.

## Verification
- Run: `npm run lint && npm run build` (from `frontend/`)
