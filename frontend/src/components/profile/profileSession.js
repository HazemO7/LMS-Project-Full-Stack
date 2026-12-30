/**
 * @file Session-bound user state sync and mutation helpers shared across Profile sections.
 */

export const readSessionToken = () => {
  try {
    return localStorage.getItem('token');
  } catch {
    return null;
  }
};

export const isSameSession = (tokenSnapshot) => {
  if (!tokenSnapshot) return false;
  return readSessionToken() === tokenSnapshot;
};

const noop = () => {};

const hasResponseUser = (res) => Boolean(res?.data) && typeof res.data === 'object';

export const getErrorMessage = (err, fallbackError) => (err && err.message) || fallbackError;

/**
 * Applies a profile mutation response to AuthContext only while the initiating session token is active.
 */
export const applyUserSync = async (res, setCurrentUser, refreshUser, tokenSnapshot) => {
  if (!isSameSession(tokenSnapshot)) return;
  if (typeof setCurrentUser === 'function' && hasResponseUser(res)) {
    setCurrentUser(res.data);
    return;
  }
  await refreshUser();
};

/**
 * Runs an async profile mutation bound to the active session token, syncing the returned user
 * and reporting errors only when the session has not changed.
 */
export const runSessionMutation = async ({
  actionFn,
  setCurrentUser,
  refreshUser,
  onSuccess = noop,
  onError = noop,
  onStart = noop,
  onFinish = noop,
  fallbackError,
}) => {
  const tokenSnapshot = readSessionToken();
  onStart(tokenSnapshot);
  try {
    const res = await actionFn(tokenSnapshot);
    if (!isSameSession(tokenSnapshot)) return;
    await applyUserSync(res, setCurrentUser, refreshUser, tokenSnapshot);
    if (!isSameSession(tokenSnapshot)) return;
    onSuccess(res);
  } catch (err) {
    if (isSameSession(tokenSnapshot)) onError(getErrorMessage(err, fallbackError));
  } finally {
    onFinish();
  }
};
