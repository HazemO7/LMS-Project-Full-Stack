/**
 * @file Shared queue, reference-counting, timing, and state helpers for protected media sessions.
 *
 * All `useMediaSession` instances share this module-level queue so `POST /api/files/session`
 * calls execute strictly sequentially (avoiding overlapping `lms_media` `Set-Cookie` races),
 * coalesce duplicate in-flight requests per `sessionKey`, and skip queued work whose callers
 * all unmounted before their turn.
 */
import { filesAPI } from '../services/api';

// Active network promise per `sessionKey` for deduplicating concurrent mounts/refreshes.
const inFlightSessions = new Map();
// Mount reference count per `sessionKey`; queued requests abort when count reaches zero.
const activeSessionKeys = new Map();
// Tail of the global FIFO promise chain serializing every `filesAPI.createSession` call.
let sessionQueueTail = Promise.resolve();

/** Lead time (ms) before cookie expiration to trigger a proactive session refresh (60s). */
export const REFRESH_LEAD_MS = 60_000;
/** Fallback cookie TTL (ms) when the server response omits a valid `expiresAt` timestamp (5m). */
export const FALLBACK_TTL_MS = 300_000;
/** Maximum consecutive transient refresh retries before waiting for manual/visibility refresh. */
export const MAX_TRANSIENT_RETRIES = 6;

/**
 * Increments the active mount reference count for a `sessionKey`.
 * @param {string | null} key - Composite `${userToken}:${courseId}` key.
 */
export const retainSessionKey = (key) => {
  if (!key) return;
  activeSessionKeys.set(key, (activeSessionKeys.get(key) || 0) + 1);
};

/**
 * Decrements the active mount reference count for a `sessionKey`, deleting it at zero.
 * @param {string | null} key - Composite `${userToken}:${courseId}` key.
 */
export const releaseSessionKey = (key) => {
  if (!key) return;
  const count = activeSessionKeys.get(key) || 0;
  if (count <= 1) {
    activeSessionKeys.delete(key);
    return;
  }
  activeSessionKeys.set(key, count - 1);
};

/**
 * Checks whether at least one mounted consumer currently retains `key`.
 * @param {string | null} key - Composite session key.
 * @returns {boolean}
 */
export const isSessionKeyActive = (key) => Boolean(key && activeSessionKeys.has(key));

// Tagged error used when a queued request is skipped because its key was released first.
const createSupersededError = () =>
  Object.assign(new Error('Media session request superseded'), { code: 'SUPERSEDED' });

/**
 * Appends a `filesAPI.createSession` call onto the serialized global queue.
 * Advances `sessionQueueTail` with a swallowed rejection so one failure never stalls the queue.
 * @param {string} courseId - Course identifier passed to `/files/session`.
 * @param {string} sessionKey - Composite session key verified active right before execution.
 * @returns {Promise<object>}
 */
const enqueueMediaSession = (courseId, sessionKey) => {
  const run = () => {
    if (!isSessionKeyActive(sessionKey)) {
      return Promise.reject(createSupersededError());
    }
    return filesAPI.createSession(courseId);
  };
  const next = sessionQueueTail.then(run, run);
  sessionQueueTail = next.catch(() => {});
  return next;
};

/**
 * Requests or joins an in-flight serialized media session creation call for `sessionKey`.
 * Removes the deduplication entry once settled so subsequent refreshes issue a new call.
 * @param {string} courseId - Course identifier.
 * @param {string} sessionKey - Composite `${userToken}:${courseId}` key.
 * @returns {Promise<object>}
 */
export const requestMediaSession = (courseId, sessionKey) => {
  const existing = inFlightSessions.get(sessionKey);
  if (existing) return existing;

  const promise = enqueueMediaSession(courseId, sessionKey).finally(() => {
    inFlightSessions.delete(sessionKey);
  });
  inFlightSessions.set(sessionKey, promise);
  return promise;
};

/**
 * Computes the delay (ms) before the next proactive refresh so it lands `REFRESH_LEAD_MS`
 * before expiry, halving short remaining windows down to a 5-second floor.
 * @param {number} expiresAtMs - Session expiry epoch timestamp in milliseconds.
 * @returns {number}
 */
export const computeRefreshDelay = (expiresAtMs) => {
  const remaining = expiresAtMs - Date.now();
  if (remaining <= 0) return REFRESH_LEAD_MS;
  if (remaining > REFRESH_LEAD_MS + 5_000) return remaining - REFRESH_LEAD_MS;
  return Math.max(5_000, Math.floor(remaining / 2));
};

/**
 * Computes exponential backoff delay (ms) for transient failures: 10s, 20s, 40s, then capped at 60s.
 * @param {number} attempt - Zero-based transient retry counter.
 * @returns {number}
 */
export const computeTransientRetryDelay = (attempt) =>
  Math.min(10_000 * 2 ** Math.min(attempt, 3), 60_000);

/**
 * Extracts a positive numeric `expiresAt` timestamp from a session response, or falls back
 * to `Date.now() + FALLBACK_TTL_MS` when missing or invalid.
 * @param {object} res - Response returned by `filesAPI.createSession`.
 * @returns {number} Expiry timestamp in milliseconds.
 */
export const resolveExpiresAt = (res) => {
  const raw = res?.data?.expiresAt || res?.expiresAt;
  const parsed = Number(raw);
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  return Date.now() + FALLBACK_TTL_MS;
};

/**
 * Returns true for authorization/missing-resource statuses (403, 404) that stop retries
 * without triggering logout (HTTP 401 is handled separately as a forced logout).
 * @param {number} status - HTTP status code.
 * @returns {boolean}
 */
export const isTerminalSessionStatus = (status) => status === 403 || status === 404;

/**
 * Returns true when no valid expiry is known or the proactive refresh window has been reached.
 * @param {number} expiresAtMs - Expiry timestamp in milliseconds.
 * @returns {boolean}
 */
export const isRefreshDue = (expiresAtMs) => {
  if (!expiresAtMs) return true;
  return Date.now() >= expiresAtMs - REFRESH_LEAD_MS;
};

/**
 * Guards scheduled timer callbacks against firing after a terminal stop or after switching visits.
 * @param {{ current: boolean }} stoppedRef - True after a 401 or terminal 403/404 stop.
 * @param {{ current: string | null }} activeKeyRef - Currently mounted visit key.
 * @param {string} currentKey - Expected visit key for transient retries, or `''` for proactive refresh.
 * @returns {boolean}
 */
export const shouldFireScheduledRefresh = (stoppedRef, activeKeyRef, currentKey) => {
  if (stoppedRef.current) return false;
  if (!currentKey) return true;
  return activeKeyRef.current === currentKey;
};

/**
 * Updates state on a transient failure while preserving an already-ready session view
 * so temporary background refresh hiccups do not disrupt active playback.
 * @param {{ readyKey: string | null, errorKey: string | null, error: object | null }} prev
 * @param {string} currentKey - Active visit key.
 * @param {{ status: number, message: string }} nextError - Normalized error object.
 * @returns {{ readyKey: string | null, errorKey: string | null, error: object | null }}
 */
export const buildTransientErrorState = (prev, currentKey, nextError) => {
  if (prev.readyKey === currentKey) return prev;
  return { readyKey: null, errorKey: currentKey, error: nextError };
};

/**
 * Builds the shared queue/deduplication key scoped to both user token and course ID.
 * @param {string | null | undefined} courseId
 * @param {string | null | undefined} userToken
 * @returns {string | null}
 */
export const buildSessionKey = (courseId, userToken) => {
  if (!courseId || !userToken) return null;
  return `${userToken}:${courseId}`;
};

/**
 * Returns true when a rejected session promise should be ignored because it was
 * `SUPERSEDED` in the queue or belongs to a previous visit key.
 * @param {Error & { code?: string }} err - Caught error.
 * @param {string | null} activeKey - Currently mounted visit key.
 * @param {string} currentKey - Visit key captured when the request started.
 * @returns {boolean}
 */
export const isIgnoredSessionError = (err, activeKey, currentKey) => {
  if (err && err.code === 'SUPERSEDED') return true;
  return activeKey !== currentKey;
};

/**
 * Normalizes a thrown session error into a consistent `{ status, message }` shape.
 * @param {unknown} err
 * @returns {{ status: number, message: string }}
 */
export const normalizeSessionError = (err) => {
  const source = err || {};
  return {
    status: source.status || 0,
    message: source.message || 'Media session failed',
  };
};

/**
 * Projects internal keyed session state into the public flags for the active visit key,
 * preventing state from a previous course or user from flashing briefly.
 * @param {string | null} sessionKey - Active visit key.
 * @param {{ readyKey: string | null, errorKey: string | null, error: object | null }} state
 * @returns {{ sessionReady: boolean, mediaError: { status: number, message: string } | null }}
 */
export const deriveSessionView = (sessionKey, state) => {
  if (!sessionKey) return { sessionReady: false, mediaError: null };
  return {
    sessionReady: state.readyKey === sessionKey,
    mediaError: state.errorKey === sessionKey ? state.error : null,
  };
};

/**
 * Appends a monotonic visit suffix (`#<visitId>`) so leaving and re-entering the same
 * `(userToken, courseId)` still distinguishes stale promises from the new visit.
 * @param {string | null} sessionKey
 * @param {number} visitId
 * @returns {string | null}
 */
export const buildVisitKey = (sessionKey, visitId) =>
  sessionKey ? `${sessionKey}#${visitId}` : null;
