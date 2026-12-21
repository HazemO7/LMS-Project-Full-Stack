/**
 * @file React hook managing the `lms_media` HttpOnly cookie session for a course.
 *
 * Coordinates with `mediaSessionQueue.js` to serialize session creation, retain/release
 * mount ref-counts, refresh proactively before expiry (and on tab visibility restore),
 * retry transient failures with bounded exponential backoff, ignore stale/superseded
 * responses via per-visit keys, and halt cleanly on HTTP 401 (forced logout) or 403/404.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  buildSessionKey,
  buildTransientErrorState,
  buildVisitKey,
  computeRefreshDelay,
  computeTransientRetryDelay,
  deriveSessionView,
  isIgnoredSessionError,
  isRefreshDue,
  isTerminalSessionStatus,
  MAX_TRANSIENT_RETRIES,
  normalizeSessionError,
  releaseSessionKey,
  requestMediaSession,
  resolveExpiresAt,
  retainSessionKey,
  shouldFireScheduledRefresh,
} from './mediaSessionQueue';

/**
 * Halts timers, marks the session permanently stopped for this visit, and exposes the terminal error.
 * @param {object} params
 */
const stopSessionOnTerminalError = ({
  clearRefreshTimer,
  stoppedRef,
  setState,
  currentKey,
  nextError,
}) => {
  clearRefreshTimer();
  stoppedRef.current = true;
  setState({ readyKey: null, errorKey: currentKey, error: nextError });
};

/**
 * Classifies and handles a failed media session request:
 * ignores superseded/stale-visit errors, logs out and stops on 401, stops and surfaces
 * error on 403/404, or records a transient error and schedules a backoff retry.
 * @param {object} params
 */
const handleSessionFailure = ({
  err,
  currentKey,
  clearRefreshTimer,
  activeKeyRef,
  stoppedRef,
  logoutUser,
  setState,
  scheduleTransientRetry,
}) => {
  if (isIgnoredSessionError(err, activeKeyRef.current, currentKey)) return;
  const nextError = normalizeSessionError(err);
  if (nextError.status === 401) {
    clearRefreshTimer();
    stoppedRef.current = true;
    logoutUser();
    return;
  }
  if (isTerminalSessionStatus(nextError.status)) {
    stopSessionOnTerminalError({ clearRefreshTimer, stoppedRef, setState, currentKey, nextError });
    return;
  }
  setState((prev) => buildTransientErrorState(prev, currentKey, nextError));
  scheduleTransientRetry(currentKey);
};

/**
 * Manages the single active refresh/retry timeout handle for a hook instance.
 * @returns {{ clearRefreshTimer: () => void, scheduleTimeout: (delay: number, callback: () => void) => void }}
 */
const useSessionTimer = () => {
  const timerRef = useRef(null);

  const clearRefreshTimer = useCallback(() => {
    if (timerRef.current === null) return;
    window.clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  const scheduleTimeout = useCallback(
    (delay, callback) => {
      clearRefreshTimer();
      timerRef.current = window.setTimeout(callback, delay);
    },
    [clearRefreshTimer]
  );

  return { clearRefreshTimer, scheduleTimeout };
};

/**
 * Builds callbacks for proactive pre-expiry refreshes and capped exponential transient retries.
 * @param {object} params
 * @returns {{ scheduleNextRefresh: (expiresAtMs: number) => void, scheduleTransientRetry: (currentKey: string) => void }}
 */
const useSessionScheduler = ({
  stoppedRef,
  activeKeyRef,
  refreshRef,
  transientRetryRef,
  scheduleTimeout,
}) => {
  const triggerScheduledRefresh = useCallback(
    (expectedKey) => {
      if (!shouldFireScheduledRefresh(stoppedRef, activeKeyRef, expectedKey)) return;
      refreshRef.current?.();
    },
    [activeKeyRef, refreshRef, stoppedRef]
  );

  const scheduleNextRefresh = useCallback(
    (expiresAtMs) => {
      scheduleTimeout(computeRefreshDelay(expiresAtMs), () => triggerScheduledRefresh(''));
    },
    [scheduleTimeout, triggerScheduledRefresh]
  );

  const scheduleTransientRetry = useCallback(
    (currentKey) => {
      if (transientRetryRef.current >= MAX_TRANSIENT_RETRIES) return;
      const delay = computeTransientRetryDelay(transientRetryRef.current);
      transientRetryRef.current += 1;
      scheduleTimeout(delay, () => triggerScheduledRefresh(currentKey));
    },
    [scheduleTimeout, transientRetryRef, triggerScheduledRefresh]
  );

  return { scheduleNextRefresh, scheduleTransientRetry };
};

/**
 * Memoizes the visit-scoped failure handler delegating to `handleSessionFailure`.
 * @param {object} params
 * @returns {(err: unknown, currentKey: string) => void}
 */
const useSessionErrorHandler = ({
  clearRefreshTimer,
  activeKeyRef,
  stoppedRef,
  logoutUser,
  setState,
  scheduleTransientRetry,
}) =>
  useCallback(
    (err, currentKey) =>
      handleSessionFailure({
        err,
        currentKey,
        clearRefreshTimer,
        activeKeyRef,
        stoppedRef,
        logoutUser,
        setState,
        scheduleTransientRetry,
      }),
    [activeKeyRef, clearRefreshTimer, logoutUser, scheduleTransientRetry, setState, stoppedRef]
  );

/**
 * Applies a successful session response if its `visitKey` is still active, resetting
 * `stoppedRef` and transient retry count and scheduling the next proactive refresh.
 * @param {object} params
 * @returns {(res: object, currentKey: string) => boolean}
 */
const useSessionSuccess = ({
  activeKeyRef,
  expiresAtRef,
  stoppedRef,
  transientRetryRef,
  setState,
  scheduleNextRefresh,
}) =>
  useCallback(
    (res, currentKey) => {
      if (activeKeyRef.current !== currentKey) return false;
      const expiresAt = resolveExpiresAt(res);
      expiresAtRef.current = expiresAt;
      stoppedRef.current = false;
      transientRetryRef.current = 0;
      setState({ readyKey: currentKey, errorKey: null, error: null });
      scheduleNextRefresh(expiresAt);
      return true;
    },
    [activeKeyRef, expiresAtRef, scheduleNextRefresh, setState, stoppedRef, transientRetryRef]
  );

/**
 * Assigns a monotonic `#id` suffix whenever `sessionKey` changes so stale promises
 * from an earlier visit cannot mutate state after returning to the same course/token.
 * @param {string | null} sessionKey
 * @returns {string | null}
 */
const useSessionVisitKey = (sessionKey) => {
  const [visit, setVisit] = useState({ key: sessionKey, id: 0 });
  const nextId = visit.key === sessionKey ? visit.id : visit.id + 1;
  if (visit.key !== sessionKey) {
    setVisit({ key: sessionKey, id: nextId });
  }
  return buildVisitKey(sessionKey, nextId);
};

/**
 * Exposes a manual/scheduled refresh callback that clears any pending timer and enqueues
 * a new serialized `POST /api/files/session` request for the current visit.
 * @param {object} params
 * @returns {() => Promise<boolean>}
 */
const useSessionRefresh = ({
  courseId,
  sessionKey,
  visitKey,
  clearRefreshTimer,
  applySessionSuccess,
  handleSessionError,
}) =>
  useCallback(async () => {
    clearRefreshTimer();
    if (!visitKey) return false;
    try {
      const res = await requestMediaSession(courseId, sessionKey);
      return applySessionSuccess(res, visitKey);
    } catch (err) {
      handleSessionError(err, visitKey);
      return false;
    }
  }, [applySessionSuccess, clearRefreshTimer, courseId, handleSessionError, sessionKey, visitKey]);

/**
 * Refreshes the media cookie when a hidden tab becomes visible again and the
 * proactive refresh window is due (skipped if the session was terminally stopped).
 * @param {object} params
 */
const useVisibilitySessionRefresh = ({ sessionKey, stoppedRef, expiresAtRef, refreshNow }) => {
  useEffect(() => {
    if (!sessionKey) return undefined;
    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      if (stoppedRef.current) return;
      if (isRefreshDue(expiresAtRef.current)) refreshNow();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [expiresAtRef, refreshNow, sessionKey, stoppedRef]);
};

/**
 * Drives session mount/unmount lifecycle: resets per-visit refs, retains/releases the
 * shared `sessionKey` ref-count, triggers initial session creation, clears timers on cleanup,
 * and registers the tab visibility refresh listener.
 * @param {object} params
 */
const useSessionLifecycle = ({
  courseId,
  sessionKey,
  visitKey,
  activeKeyRef,
  stoppedRef,
  expiresAtRef,
  transientRetryRef,
  refreshRef,
  refreshNow,
  applySessionSuccess,
  handleSessionError,
  clearRefreshTimer,
}) => {
  useEffect(() => {
    refreshRef.current = refreshNow;
  }, [refreshNow, refreshRef]);

  useEffect(() => {
    activeKeyRef.current = visitKey;
    stoppedRef.current = false;
    expiresAtRef.current = 0;
    transientRetryRef.current = 0;

    if (visitKey) {
      retainSessionKey(sessionKey);
      requestMediaSession(courseId, sessionKey)
        .then((res) => applySessionSuccess(res, visitKey))
        .catch((err) => handleSessionError(err, visitKey));
    }

    return () => {
      releaseSessionKey(sessionKey);
      activeKeyRef.current = null;
      clearRefreshTimer();
    };
  }, [
    activeKeyRef,
    applySessionSuccess,
    clearRefreshTimer,
    courseId,
    expiresAtRef,
    handleSessionError,
    sessionKey,
    stoppedRef,
    transientRetryRef,
    visitKey,
  ]);

  useVisibilitySessionRefresh({ sessionKey: visitKey, stoppedRef, expiresAtRef, refreshNow });
};

/**
 * Establishes and maintains a protected media cookie session (`lms_media`) for `courseId`.
 * @param {string | null | undefined} courseId - Target course ID whose media will be loaded.
 * @returns {{
 *   sessionReady: boolean,
 *   mediaError: { status: number, message: string } | null,
 *   refreshNow: () => Promise<boolean>,
 * }}
 */
export const useMediaSession = (courseId) => {
  const { userToken, logoutUser } = useAuth();
  const sessionKey = buildSessionKey(courseId, userToken);
  const visitKey = useSessionVisitKey(sessionKey);

  const [state, setState] = useState({ readyKey: null, errorKey: null, error: null });
  const expiresAtRef = useRef(0);
  const stoppedRef = useRef(false);
  const activeKeyRef = useRef(null);
  const refreshRef = useRef(null);
  const transientRetryRef = useRef(0);
  const { clearRefreshTimer, scheduleTimeout } = useSessionTimer();

  const { scheduleNextRefresh, scheduleTransientRetry } = useSessionScheduler({
    stoppedRef,
    activeKeyRef,
    refreshRef,
    transientRetryRef,
    scheduleTimeout,
  });

  const handleSessionError = useSessionErrorHandler({
    clearRefreshTimer,
    activeKeyRef,
    stoppedRef,
    logoutUser,
    setState,
    scheduleTransientRetry,
  });

  const applySessionSuccess = useSessionSuccess({
    activeKeyRef,
    expiresAtRef,
    stoppedRef,
    transientRetryRef,
    setState,
    scheduleNextRefresh,
  });

  const refreshNow = useSessionRefresh({
    courseId,
    sessionKey,
    visitKey,
    clearRefreshTimer,
    applySessionSuccess,
    handleSessionError,
  });

  useSessionLifecycle({
    courseId,
    sessionKey,
    visitKey,
    activeKeyRef,
    stoppedRef,
    expiresAtRef,
    transientRetryRef,
    refreshRef,
    refreshNow,
    applySessionSuccess,
    handleSessionError,
    clearRefreshTimer,
  });

  const { sessionReady, mediaError } = deriveSessionView(visitKey, state);
  return { sessionReady, mediaError, refreshNow };
};
