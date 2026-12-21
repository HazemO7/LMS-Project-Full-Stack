/**
 * @file Authentication React context and consumer hook.
 */
import { createContext, useContext } from 'react';

/** Context holding auth token, current user profile, loading flag, and session actions. */
export const AuthContext = createContext(null);

/**
 * Returns the active authentication context value.
 * @returns {{
 *   userToken: string | null,
 *   currentUser: object | null,
 *   userLoading: boolean,
 *   loginUser: (token: string) => void,
 *   logoutUser: (options?: { skipApi?: boolean }) => void,
 *   refreshUser: () => Promise<object | null>,
 *   setCurrentUser: Function,
 * }}
 * @throws {Error} When called outside an `AuthProvider`.
 */
export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
};
