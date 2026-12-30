/**
 * @file Authentication provider managing JWT persistence in `localStorage` (`token`),
 * `/users/me` hydration, quiz draft cleanup in `sessionStorage`, and cross-tab sync.
 */
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { AuthContext } from './AuthContext';
import { authAPI, usersAPI } from '../services/api';
import { disableGoogleAutoSelect } from '../services/googleIdentity';

// Prefix for unsaved quiz draft entries in `sessionStorage`, cleared on account transitions.
const QUIZ_DRAFT_PREFIX = 'foundry_quiz_draft_';

// Monotonic generation check prevents stale `/users/me` responses from overwriting newer auth state.
const isStaleAuthCall = (gen, authGenRef) => gen !== authGenRef.current;

/**
 * Removes all saved quiz draft keys for the current session from `sessionStorage`.
 */
const clearQuizDrafts = () => {
  try {
    Object.keys(sessionStorage)
      .filter((key) => key.startsWith(QUIZ_DRAFT_PREFIX))
      .forEach((key) => sessionStorage.removeItem(key));
  } catch {
    // Ignore restricted storage environments
  }
};

/**
 * Clears local auth credentials, quiz drafts, and provider state, bumping `authGenRef`
 * so any in-flight profile fetch resolves as stale.
 * @param {object} params - Provider refs and state setters.
 */
const clearStoredSession = ({
  authGenRef,
  tokenRef,
  setUserToken,
  setCurrentUser,
  setUserLoading,
}) => {
  authGenRef.current += 1;
  tokenRef.current = null;
  localStorage.removeItem('token');
  clearQuizDrafts();
  setUserToken(null);
  setCurrentUser(null);
  setUserLoading(false);
};

/**
 * Fetches `/users/me` for the token-change effect, honoring unmount cancellation
 * and only clearing the stored session on HTTP 401 (preserving it across transient failures).
 * @param {object} params - Generation token, cancellation check, refs, and setters.
 */
const fetchUserForEffect = ({
  gen,
  isCancelled,
  refs,
  setters,
}) => {
  const { authGenRef, tokenRef } = refs;
  const { setUserToken, setCurrentUser, setUserLoading } = setters;
  usersAPI
    .getMe()
    .then((res) => {
      if (isCancelled() || isStaleAuthCall(gen, authGenRef)) return;
      setCurrentUser(res.data || res);
    })
    .catch((err) => {
      if (isCancelled() || isStaleAuthCall(gen, authGenRef)) return;
      if (err.status === 401) {
        clearStoredSession({ authGenRef, tokenRef, setUserToken, setCurrentUser, setUserLoading });
      }
    })
    .finally(() => {
      if (!isCancelled() && !isStaleAuthCall(gen, authGenRef)) {
        setUserLoading(false);
      }
    });
};

/**
 * Provides authentication state and lifecycle helpers to the application tree.
 * Synchronizes `localStorage.token` across browser tabs via the `storage` event.
 * @param {{ children: React.ReactNode }} props
 * @returns {React.ReactElement}
 */
export const AuthProvider = ({ children }) => {
  const [userToken, setUserToken] = useState(() => localStorage.getItem('token'));
  const [currentUser, setCurrentUser] = useState(null);
  const [userLoading, setUserLoading] = useState(() => Boolean(localStorage.getItem('token')));
  const authGenRef = useRef(0);
  const tokenRef = useRef(userToken);

  const refreshUser = useCallback(async () => {
    const gen = authGenRef.current;
    const token = localStorage.getItem('token');
    if (!token) {
      if (!isStaleAuthCall(gen, authGenRef)) {
        setCurrentUser(null);
        setUserLoading(false);
      }
      return null;
    }

    setUserLoading(true);
    try {
      const res = await usersAPI.getMe();
      if (isStaleAuthCall(gen, authGenRef)) return null;
      const user = res.data || res;
      setCurrentUser(user);
      return user;
    } catch (err) {
      if (isStaleAuthCall(gen, authGenRef)) return null;
      if (err.status === 401) {
        clearStoredSession({
          authGenRef,
          tokenRef,
          setUserToken,
          setCurrentUser,
          setUserLoading,
        });
      }
      return null;
    } finally {
      if (!isStaleAuthCall(gen, authGenRef)) {
        setUserLoading(false);
      }
    }
  }, []);

  // Hydrate current user whenever `userToken` changes, ignoring stale/unmounted completions.
  useEffect(() => {
    let active = true;
    if (!userToken) {
      setCurrentUser(null);
      setUserLoading(false);
      return undefined;
    }

    setUserLoading(true);
    fetchUserForEffect({
      gen: authGenRef.current,
      isCancelled: () => !active,
      refs: { authGenRef, tokenRef },
      setters: { setUserToken, setCurrentUser, setUserLoading },
    });

    return () => {
      active = false;
    };
  }, [userToken]);

  const loginUser = useCallback(
    (token) => {
      try {
        sessionStorage.removeItem('foundry_just_logged_out');
      } catch {
        // Ignore restricted storage environments.
      }
      localStorage.setItem('token', token);
      // Re-fetch in place if the same token is re-applied; otherwise reset state and drafts for the new session.
      if (tokenRef.current === token) {
        refreshUser();
        return;
      }
      clearQuizDrafts();
      authGenRef.current += 1;
      tokenRef.current = token;
      setUserToken(token);
      setCurrentUser(null);
      setUserLoading(true);
    },
    [refreshUser]
  );

  const logoutUser = useCallback((options = {}) => {
    // Snapshot token before clearing storage; `skipApi` allows local-only sign-out.
    const tokenSnapshot = localStorage.getItem('token');
    try {
      disableGoogleAutoSelect();
      if (!options?.skipApi) {
        authAPI.logout(tokenSnapshot).catch(() => {});
      }
    } finally {
      clearStoredSession({
        authGenRef,
        tokenRef,
        setUserToken,
        setCurrentUser,
        setUserLoading,
      });
    }
  }, []);

  // Mirror login/logout/localStorage.clear() events across other tabs on the same origin.
  useEffect(() => {
    const handleStorage = (event) => {
      if (event.key !== 'token' && event.key !== null) return;
      const nextToken = (event.key === null ? null : event.newValue) || null;
      if (nextToken === tokenRef.current) return;
      clearQuizDrafts();
      authGenRef.current += 1;
      tokenRef.current = nextToken;
      setUserToken(nextToken);
      setCurrentUser(null);
      setUserLoading(Boolean(nextToken));
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const applyCurrentUser = useCallback((nextUser) => {
    setCurrentUser((prev) => {
      if (typeof nextUser === 'function') return nextUser(prev);
      if (!tokenRef.current) return null;
      if (!prev || !nextUser) return nextUser;
      const prevId = prev._id || prev.id;
      const nextId = nextUser._id || nextUser.id;
      if (prevId && nextId && String(prevId) !== String(nextId)) return prev;
      return nextUser;
    });
  }, []);

  return (
    <AuthContext.Provider
      value={{
        userToken,
        currentUser,
        userLoading,
        loginUser,
        logoutUser,
        refreshUser,
        setCurrentUser: applyCurrentUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
