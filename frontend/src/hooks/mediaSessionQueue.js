import { filesAPI } from '../services/api';

const inFlightSessions = new Map();
const activeSessionKeys = new Map();
let sessionQueueTail = Promise.resolve();

export const REFRESH_LEAD_MS = 60_000;
export const FALLBACK_TTL_MS = 300_000;
export const MAX_TRANSIENT_RETRIES = 6;

export const retainSessionKey = (key) => {
  if (!key) return;
  activeSessionKeys.set(key, (activeSessionKeys.get(key) || 0) + 1);
};

export const releaseSessionKey = (key) => {
  if (!key) return;
  const count = activeSessionKeys.get(key) || 0;
  if (count <= 1) {
    activeSessionKeys.delete(key);
    return;
  }
  activeSessionKeys.set(key, count - 1);
};

export const isSessionKeyActive = (key) => Boolean(key && activeSessionKeys.has(key));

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

export const requestMediaSession = (courseId, sessionKey) => {
  const existing = inFlightSessions.get(sessionKey);
  if (existing) return existing;

  const promise = enqueueMediaSession(courseId, sessionKey).finally(() => {
    inFlightSessions.delete(sessionKey);
  });
  inFlightSessions.set(sessionKey, promise);
  return promise;
};

export const computeRefreshDelay = (expiresAtMs) => {
  const remaining = expiresAtMs - Date.now();
  if (remaining <= 0) return REFRESH_LEAD_MS;
  if (remaining > REFRESH_LEAD_MS + 5_000) return remaining - REFRESH_LEAD_MS;
  return Math.max(5_000, Math.floor(remaining / 2));
};

export const computeTransientRetryDelay = (attempt) =>
  Math.min(10_000 * 2 ** Math.min(attempt, 3), 60_000);

export const resolveExpiresAt = (res) => {
  const raw = res?.data?.expiresAt || res?.expiresAt;
  const parsed = Number(raw);
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  return Date.now() + FALLBACK_TTL_MS;
};

export const isTerminalSessionStatus = (status) => status === 403 || status === 404;

export const isRefreshDue = (expiresAtMs) => {
  if (!expiresAtMs) return true;
  return Date.now() >= expiresAtMs - REFRESH_LEAD_MS;
};

export const shouldFireScheduledRefresh = (stoppedRef, activeKeyRef, currentKey) => {
  if (stoppedRef.current) return false;
  if (!currentKey) return true;
  return activeKeyRef.current === currentKey;
};

export const buildTransientErrorState = (prev, currentKey, nextError) => {
  if (prev.readyKey === currentKey) return prev;
  return { readyKey: null, errorKey: currentKey, error: nextError };
};

export const buildSessionKey = (courseId, userToken) => {
  if (!courseId || !userToken) return null;
  return `${userToken}:${courseId}`;
};

export const isIgnoredSessionError = (err, activeKey, currentKey) => {
  if (err && err.code === 'SUPERSEDED') return true;
  return activeKey !== currentKey;
};

export const normalizeSessionError = (err) => {
  const source = err || {};
  return {
    status: source.status || 0,
    message: source.message || 'Media session failed',
  };
};

export const deriveSessionView = (sessionKey, state) => {
  if (!sessionKey) return { sessionReady: false, mediaError: null };
  return {
    sessionReady: state.readyKey === sessionKey,
    mediaError: state.errorKey === sessionKey ? state.error : null,
  };
};

export const buildVisitKey = (sessionKey, visitId) =>
  sessionKey ? `${sessionKey}#${visitId}` : null;
