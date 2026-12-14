import React, { useState, useEffect, useCallback, useRef } from 'react';
import { AuthContext } from './AuthContext';
import { authAPI, usersAPI } from '../services/api';

const QUIZ_DRAFT_PREFIX = 'foundry_quiz_draft_';

const isStaleAuthCall = (gen, authGenRef) => gen !== authGenRef.current;

const clearQuizDrafts = () => {
  try {
    Object.keys(sessionStorage)
      .filter((key) => key.startsWith(QUIZ_DRAFT_PREFIX))
      .forEach((key) => sessionStorage.removeItem(key));
  } catch {
    // Ignore restricted storage environments
  }
};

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
      localStorage.setItem('token', token);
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
    const tokenSnapshot = localStorage.getItem('token');
    try {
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

  return (
    <AuthContext.Provider
      value={{
        userToken,
        currentUser,
        userLoading,
        loginUser,
        logoutUser,
        refreshUser,
        setCurrentUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
