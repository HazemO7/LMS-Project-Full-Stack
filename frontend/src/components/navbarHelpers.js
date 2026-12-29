/**
 * @file Pure permission, initials, and ViewTransition helpers shared by the Navbar shell.
 */
import { flushSync } from 'react-dom';
import { canAuthorCourses, isAdminOrSuper } from '@/utils/roleUtils';
import { prefersReducedMotion } from '@/utils/motion';

const EMPTY_NAV_PERMISSIONS = { canCreateCourse: false, canAccessAdmin: false };

const silencePromise = (promise) => {
  promise?.catch?.(() => {});
};

const canUseSheetTransition = () => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (!document.startViewTransition) return false;
  return !prefersReducedMotion();
};

/**
 * Computes navigation role permissions for the current authenticated user.
 * @param {string|null} userToken Active session token.
 * @param {object|null} currentUser Active user object.
 * @returns {{ canCreateCourse: boolean, canAccessAdmin: boolean }} Role flags.
 */
export const getNavPermissions = (userToken, currentUser) => {
  if (!userToken || !currentUser) return EMPTY_NAV_PERMISSIONS;
  if (currentUser.mustChangePassword) return EMPTY_NAV_PERMISSIONS;
  return {
    canCreateCourse: canAuthorCourses(currentUser),
    canAccessAdmin: isAdminOrSuper(currentUser),
  };
};

/**
 * Runs a DOM state update inside a ViewTransition when supported, safely suppressing abort errors.
 * @param {Function} callback Synchronous state toggle callback.
 */
export const runSheetTransition = (callback) => {
  if (!canUseSheetTransition()) {
    callback();
    return;
  }
  try {
    const transition = document.startViewTransition(() => {
      flushSync(callback);
    });
    // Rapid consecutive theme/language toggles abort the previous transition by design.
    silencePromise(transition?.ready);
    silencePromise(transition?.finished);
  } catch {
    callback();
  }
};

/**
 * Derives up to two uppercase avatar initials from a display name.
 * @param {string} name Full user name.
 * @returns {string} Initials string, or empty string when missing.
 */
export const getInitials = (name) => {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};
