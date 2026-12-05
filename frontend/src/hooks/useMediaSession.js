import { useCallback, useEffect, useRef, useState } from 'react';
import { filesAPI } from '../services/api';
import { useAuth } from '../context/AuthContext';

const inFlightSessions = new Map();
const activeSessionKeys = new Map();
let sessionQueueTail = Promise.resolve();

const REFRESH_LEAD_MS = 60_000;
const FALLBACK_TTL_MS = 300_000;
const MAX_TRANSIENT_RETRIES = 6;

const retainSessionKey = (key) => {
  if (!key) return;
  activeSessionKeys.set(key, (activeSessionKeys.get(key) || 0) + 1);
};

const releaseSessionKey = (key) => {
  if (!key) return;
  const count = activeSessionKeys.get(key) || 0;
  if (count <= 1) {
    activeSessionKeys.delete(key);
  } else {
    activeSessionKeys.set(key, count - 1);
  }
};

const isSessionKeyActive = (key) => Boolean(key && activeSessionKeys.has(key));

const createSupersededError = () =>
  Object.assign(new Error('Media session request superseded'), { code: 'SUPERSEDED' });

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

const requestMediaSession = (courseId, sessionKey) => {
  const existing = inFlightSessions.get(sessionKey);
  if (existing) return existing;

  const promise = enqueueMediaSession(courseId, sessionKey).finally(() => {
    inFlightSessions.delete(sessionKey);
  });
  inFlightSessions.set(sessionKey, promise);
  return promise;
};

const computeRefreshDelay = (expiresAtMs) => {
  const remaining = expiresAtMs - Date.now();
  if (remaining <= 0) return REFRESH_LEAD_MS;
  if (remaining > REFRESH_LEAD_MS + 5_000) return remaining - REFRESH_LEAD_MS;
  return Math.max(5_000, Math.floor(remaining / 2));
};

const computeTransientRetryDelay = (attempt) =>
  Math.min(10_000 * 2 ** Math.min(attempt, 3), 60_000);

const resolveExpiresAt = (res) => {
  const raw = res?.data?.expiresAt || res?.expiresAt;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : Date.now() + FALLBACK_TTL_MS;
};

const isTerminalSessionStatus = (status) => status === 403 || status === 404;

const isRefreshDue = (expiresAtMs) => {
  if (!expiresAtMs) return true;
  return Date.now() >= expiresAtMs - REFRESH_LEAD_MS;
};

const shouldFireScheduledRefresh = (stoppedRef, activeKeyRef, currentKey) => {
  if (stoppedRef.current) return false;
  if (!currentKey) return true;
  return activeKeyRef.current === currentKey;
};

const buildTransientErrorState = (prev, currentKey, nextError) => ({
  readyKey: prev.readyKey === currentKey ? prev.readyKey : null,
  errorKey: currentKey,
  error: nextError,
});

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

export const useMediaSession = (courseId) => {
  const { userToken, logoutUser } = useAuth();
  const sessionKey = courseId && userToken ? `${userToken}:${courseId}` : null;

  const [state, setState] = useState({ readyKey: null, errorKey: null, error: null });
  const expiresAtRef = useRef(0);
  const stoppedRef = useRef(false);
  const activeKeyRef = useRef(null);
  const refreshRef = useRef(null);
  const transientRetryRef = useRef(0);
  const { clearRefreshTimer, scheduleTimeout } = useSessionTimer();

  const triggerScheduledRefresh = useCallback(
    (expectedKey) => {
      if (!shouldFireScheduledRefresh(stoppedRef, activeKeyRef, expectedKey)) return;
      refreshRef.current?.();
    },
    []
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
    [scheduleTimeout, triggerScheduledRefresh]
  );

  const handleSessionError = useCallback(
    (err, currentKey) => {
      if (err?.code === 'SUPERSEDED') return;
      if (activeKeyRef.current !== currentKey) return;
      if (err?.status === 401) {
        clearRefreshTimer();
        stoppedRef.current = true;
        logoutUser();
        return;
      }
      const nextError = { status: err?.status || 0, message: err?.message || 'Media session failed' };
      if (isTerminalSessionStatus(err?.status)) {
        clearRefreshTimer();
        stoppedRef.current = true;
        setState({ readyKey: null, errorKey: currentKey, error: nextError });
        return;
      }
      setState((prev) => buildTransientErrorState(prev, currentKey, nextError));
      scheduleTransientRetry(currentKey);
    },
    [clearRefreshTimer, logoutUser, scheduleTransientRetry]
  );

  const applySessionSuccess = useCallback(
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
    [scheduleNextRefresh]
  );

  const refreshNow = useCallback(async () => {
    clearRefreshTimer();
    if (!courseId || !sessionKey) return false;
    try {
      const res = await requestMediaSession(courseId, sessionKey);
      return applySessionSuccess(res, sessionKey);
    } catch (err) {
      handleSessionError(err, sessionKey);
      return false;
    }
  }, [applySessionSuccess, clearRefreshTimer, courseId, handleSessionError, sessionKey]);

  useEffect(() => {
    refreshRef.current = refreshNow;
  }, [refreshNow]);

  useEffect(() => {
    const key = sessionKey;
    activeKeyRef.current = key;
    stoppedRef.current = false;
    expiresAtRef.current = 0;
    transientRetryRef.current = 0;

    if (courseId && key) {
      retainSessionKey(key);
      requestMediaSession(courseId, key)
        .then((res) => applySessionSuccess(res, key))
        .catch((err) => handleSessionError(err, key));
    }

    return () => {
      releaseSessionKey(key);
      activeKeyRef.current = null;
      clearRefreshTimer();
    };
  }, [applySessionSuccess, clearRefreshTimer, courseId, handleSessionError, sessionKey]);

  useVisibilitySessionRefresh({ sessionKey, stoppedRef, expiresAtRef, refreshNow });

  const sessionReady = Boolean(sessionKey && state.readyKey === sessionKey);
  const mediaError = sessionKey && state.errorKey === sessionKey ? state.error : null;

  return { sessionReady, mediaError, refreshNow };
};
