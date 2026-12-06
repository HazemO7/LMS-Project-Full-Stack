# Custom Hooks

## Overview
Reusable React hooks under `frontend/src/hooks` coordinating client media cookie sessions and background refresh lifecycles.

## Interface
- `[useMediaSession.js:useMediaSession]`: Exported React hook `(courseId)` returning `{ sessionReady, mediaError, refreshNow }`.
- `[mediaSessionQueue.js]`: Pure request queue, refcounted active session registry, key/view derivation, and TTL/backoff timing helpers (`requestMediaSession`, `retainSessionKey`, `releaseSessionKey`, `buildSessionKey`, `isIgnoredSessionError`, `normalizeSessionError`, `deriveSessionView`, `computeRefreshDelay`, `computeTransientRetryDelay`, `resolveExpiresAt`, `isTerminalSessionStatus`, `isRefreshDue`, `shouldFireScheduledRefresh`, `buildTransientErrorState`).

## Invariants
- `[mediaSessionQueue.js:requestMediaSession]`, `[mediaSessionQueue.js:retainSessionKey]`, & `[mediaSessionQueue.js:releaseSessionKey]`: Deduplicates concurrent `filesAPI.createSession(courseId)` calls for the same `${userToken}:${courseId}` via `inFlightSessions`, tracks mounted keys via refcounted `activeSessionKeys`, and serializes session calls per tab via `sessionQueueTail`, skipping obsolete queued requests whose key was released (`code: 'SUPERSEDED'`) so an earlier course response cannot overwrite a newer course's shared `lms_media` cookie grant.
- `[useMediaSession.js:useMediaSession]`: Derives `sessionReady = Boolean(sessionKey && state.readyKey === sessionKey)` so `sessionReady` resets immediately when `courseId` or `userToken` changes, flips `true` once the initial session succeeds, and never flips back to `false` during background refreshes; clears timers and stops further refreshes on `403`/`404`, triggers `logoutUser()` on `401`, and schedules up to `MAX_TRANSIENT_RETRIES` (`6`) bounded exponential retries (`10s..60s`) on transient network/5xx errors.
- `[mediaSessionQueue.js:computeRefreshDelay]`: Schedules proactive refresh `60_000ms` before `expiresAt` (or half the remaining TTL when under `65_000ms`, minimum `5_000ms`).

## Side Effects
- `[useMediaSession.js:useMediaSession]`: Invokes `POST /api/files/session` via `filesAPI.createSession(courseId)`, registers a `window.setTimeout` proactive refresh timer, and attaches/removes a `document` `'visibilitychange'` listener to refresh expired or near-expiry grants when returning to the tab.

## Verification
- Run: `npm run lint && npm run build` (from `frontend/`)
