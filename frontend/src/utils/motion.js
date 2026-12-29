/**
 * @file Shared reduced-motion media query helpers for animations and ViewTransitions.
 */

export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/**
 * Checks whether the user currently prefers reduced motion.
 *
 * @returns {boolean} True when `prefers-reduced-motion: reduce` matches.
 */
export const prefersReducedMotion = () => {
  if (typeof window === 'undefined') return false;
  return Boolean(window.matchMedia?.(REDUCED_MOTION_QUERY)?.matches);
};

/**
 * Subscribes to changes in the `prefers-reduced-motion` media query.
 *
 * @param {(event: MediaQueryListEvent) => void} listener - Change handler.
 * @returns {() => void} Cleanup callback removing the listener.
 */
export const subscribeReducedMotion = (listener) => {
  if (typeof window === 'undefined') return () => {};
  const mediaQuery = window.matchMedia?.(REDUCED_MOTION_QUERY);
  if (!mediaQuery) return () => {};
  if (mediaQuery.addEventListener) {
    mediaQuery.addEventListener('change', listener);
    return () => mediaQuery.removeEventListener('change', listener);
  }
  mediaQuery.addListener?.(listener);
  return () => mediaQuery.removeListener?.(listener);
};
