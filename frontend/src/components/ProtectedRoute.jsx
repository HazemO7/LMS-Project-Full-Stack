/**
 * @file Route guard enforcing authentication, forced password rotation, and RBAC role checks.
 */
import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

const AccessLoadingSpinner = ({ label }) => (
  <div className="flex min-h-[60vh] items-center justify-center">
    <div
      className="h-7 w-7 animate-spin rounded-full border-2 border-[#99F6E4] border-t-[#0D9488]"
      role="status"
      aria-label={label}
    />
  </div>
);

/**
 * Checks whether an authenticated user lacks any role required by the route.
 *
 * @param {string[]|undefined} allowedRoles - Permitted role names, or undefined for any signed-in user.
 * @param {object|null} currentUser - Authenticated user object.
 * @returns {boolean} True when the user's role is explicitly disallowed.
 */
const isRoleDenied = (allowedRoles, currentUser) => {
  if (!allowedRoles || !currentUser) return false;
  return !allowedRoles.includes(currentUser.role);
};

/**
 * Resolves the highest-priority redirect for a protected route, if any.
 * Precedence: (1) unauthenticated -> /login, (2) mustChangePassword -> /profile, (3) denied role -> /courses.
 *
 * @param {object} params - Route guard inputs.
 * @param {string|null} params.userToken - Active JWT token.
 * @param {object|null} params.currentUser - Loaded user profile.
 * @param {string[]|undefined} params.allowedRoles - Optional role allowlist.
 * @param {string} params.pathname - Current route pathname.
 * @param {object} params.location - React Router location object preserved in login state.
 * @returns {{ to: string, state?: object }|null} Redirect descriptor, or null to allow rendering.
 */
const getRedirectTarget = ({ userToken, currentUser, allowedRoles, pathname, location }) => {
  if (!userToken) {
    // Explicit logout clears the return URL so the next user doesn't land on the previous page.
    const justLoggedOut = sessionStorage.getItem('foundry_just_logged_out') === '1';
    if (justLoggedOut) {
      sessionStorage.removeItem('foundry_just_logged_out');
      return { to: '/login', state: undefined };
    }
    return { to: '/login', state: { from: location } };
  }
  // Allow /profile through so users with temporary passwords can rotate them without a redirect loop.
  if (currentUser?.mustChangePassword && pathname !== '/profile') {
    return { to: '/profile', state: { forcedPasswordChange: true } };
  }
  if (isRoleDenied(allowedRoles, currentUser)) {
    return { to: '/courses' };
  }
  return null;
};

/**
 * Wraps route elements to enforce login, forced password rotation, and optional role restrictions.
 *
 * @param {object} props - Component props.
 * @param {React.ReactNode} props.children - Protected route element to render when allowed.
 * @param {string[]} [props.allowedRoles] - Optional list of roles permitted to view the route.
 * @returns {React.ReactElement} Spinner, redirect Navigate, or protected children.
 */
export const ProtectedRoute = ({ children, allowedRoles }) => {
  const { userToken, currentUser, userLoading } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();

  // Only block while resolving user profile on role-restricted routes to avoid delaying generic auth pages.
  if (userToken && allowedRoles && userLoading) {
    return <AccessLoadingSpinner label={t('common.verifyingAccess')} />;
  }

  const redirect = getRedirectTarget({
    userToken,
    currentUser,
    allowedRoles,
    pathname: location.pathname,
    location,
  });
  if (redirect) {
    return <Navigate to={redirect.to} replace state={redirect.state} />;
  }

  return children;
};
