import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  buildTransientErrorState,
  computeRefreshDelay,
  computeTransientRetryDelay,
  isRefreshDue,
  isTerminalSessionStatus,
  MAX_TRANSIENT_RETRIES,
  releaseSessionKey,
  requestMediaSession,
  resolveExpiresAt,
  retainSessionKey,
  shouldFireScheduledRefresh,
} from './mediaSessionQueue';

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

const useSessionErrorHandler = ({
  clearRefreshTimer,
  activeKeyRef,
  stoppedRef,
  logoutUser,
  setState,
  scheduleTransientRetry,
}) =>
  useCallback(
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
    [activeKeyRef, clearRefreshTimer, logoutUser, scheduleTransientRetry, setState, stoppedRef]
  );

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

const useSessionLifecycle = ({
  courseId,
  sessionKey,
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
    activeKeyRef.current = sessionKey;
    stoppedRef.current = false;
    expiresAtRef.current = 0;
    transientRetryRef.current = 0;

    if (courseId && sessionKey) {
      retainSessionKey(sessionKey);
      requestMediaSession(courseId, sessionKey)
        .then((res) => applySessionSuccess(res, sessionKey))
        .catch((err) => handleSessionError(err, sessionKey));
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
  ]);

  useVisibilitySessionRefresh({ sessionKey, stoppedRef, expiresAtRef, refreshNow });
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

  useSessionLifecycle({
    courseId,
    sessionKey,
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

  const sessionReady = Boolean(sessionKey && state.readyKey === sessionKey);
  const mediaError = sessionKey && state.errorKey === sessionKey ? state.error : null;

  return { sessionReady, mediaError, refreshNow };
};
