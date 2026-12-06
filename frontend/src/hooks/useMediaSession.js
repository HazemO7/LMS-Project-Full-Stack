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

const useSessionVisitKey = (sessionKey) => {
  const [visit, setVisit] = useState({ key: sessionKey, id: 0 });
  const nextId = visit.key === sessionKey ? visit.id : visit.id + 1;
  if (visit.key !== sessionKey) {
    setVisit({ key: sessionKey, id: nextId });
  }
  return buildVisitKey(sessionKey, nextId);
};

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
    if (!sessionKey || !visitKey) return false;
    try {
      const res = await requestMediaSession(courseId, sessionKey);
      return applySessionSuccess(res, visitKey);
    } catch (err) {
      handleSessionError(err, visitKey);
      return false;
    }
  }, [applySessionSuccess, clearRefreshTimer, courseId, handleSessionError, sessionKey, visitKey]);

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

    if (courseId && sessionKey && visitKey) {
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
