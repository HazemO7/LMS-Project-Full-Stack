/**
 * @file Session-bound user state sync helpers shared across Profile mutation sections.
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

const hasResponseUser = (res) => Boolean(res?.data) && typeof res.data === 'object';

/**
 * Applies a profile mutation response to AuthContext only while the initiating session token is active.
 *
 * @param {object} res - API response object optionally carrying `data` user document.
 * @param {(user: object) => void} [setCurrentUser] - AuthContext state setter.
 * @param {() => Promise<object|null>} refreshUser - Fallback AuthContext reload helper.
 * @param {string|null} tokenSnapshot - Auth token captured before starting the request.
 * @returns {Promise<void>}
 */
export const applyUserSync = async (res, setCurrentUser, refreshUser, tokenSnapshot) => {
  if (!isSameSession(tokenSnapshot)) return;
  if (typeof setCurrentUser === 'function' && hasResponseUser(res)) {
    setCurrentUser(res.data);
    return;
  }
  await refreshUser();
};
