/**
 * @file Centralized lazy route importers shared between `React.lazy` and hover/focus prefetching.
 */

const loadNamedExport = (importer, exportName) => () =>
  importer().then((module) => ({ default: module[exportName] }));

export const routeImporters = {
  about: () => import('../pages/About'),
  contact: () => import('../pages/Contact'),
  login: () => import('../pages/Login'),
  register: () => import('../pages/Register'),
  forgotPassword: () => import('../pages/ForgotPassword'),
  resetPassword: () => import('../pages/ResetPassword'),
  verifyEmail: () => import('../pages/VerifyEmail'),
  courseDetails: () => import('../pages/CourseDetails'),
  createCourse: () => import('../pages/CreateCourse'),
  profile: () => import('../pages/Profile'),
  adminDashboard: () => import('../pages/AdminDashboard'),
  instructorDashboard: () => import('../pages/InstructorDashboard'),
};

export const lazyRouteLoaders = {
  About: loadNamedExport(routeImporters.about, 'About'),
  Contact: loadNamedExport(routeImporters.contact, 'Contact'),
  Login: loadNamedExport(routeImporters.login, 'Login'),
  Register: loadNamedExport(routeImporters.register, 'Register'),
  ForgotPassword: loadNamedExport(routeImporters.forgotPassword, 'ForgotPassword'),
  ResetPassword: loadNamedExport(routeImporters.resetPassword, 'ResetPassword'),
  VerifyEmail: loadNamedExport(routeImporters.verifyEmail, 'VerifyEmail'),
  CourseDetails: loadNamedExport(routeImporters.courseDetails, 'CourseDetails'),
  CreateCourse: loadNamedExport(routeImporters.createCourse, 'CreateCourse'),
  Profile: loadNamedExport(routeImporters.profile, 'Profile'),
  AdminDashboard: loadNamedExport(routeImporters.adminDashboard, 'AdminDashboard'),
  InstructorDashboard: loadNamedExport(routeImporters.instructorDashboard, 'InstructorDashboard'),
};

const STATIC_ROUTE_KEYS = {
  '/about': 'about',
  '/contact': 'contact',
  '/login': 'login',
  '/register': 'register',
  '/forgot-password': 'forgotPassword',
  '/course/new': 'createCourse',
  '/profile': 'profile',
  '/admin': 'adminDashboard',
  '/instructor': 'instructorDashboard',
};

const DYNAMIC_ROUTE_PREFIXES = [
  { prefix: '/reset-password/', key: 'resetPassword' },
  { prefix: '/verify-email/', key: 'verifyEmail' },
  { prefix: '/course/', key: 'courseDetails' },
];

const normalizePathname = (rawPath) => {
  if (typeof rawPath !== 'string' || !rawPath) return '';
  const withoutHash = rawPath.split('#')[0];
  const withoutQuery = withoutHash.split('?')[0];
  const trimmed = withoutQuery.replace(/\/+$/, '');
  return trimmed || '/';
};

/**
 * Resolves a route path to its lazy route importer key, or `null` for eager/unknown paths.
 *
 * @param {string} rawPath - Route path (may include query string, hash, or trailing slash).
 * @returns {string|null} Matching key in `routeImporters`, or `null`.
 */
export const resolveRouteKey = (rawPath) => {
  const pathname = normalizePathname(rawPath);
  if (!pathname) return null;
  if (Object.hasOwn(STATIC_ROUTE_KEYS, pathname)) {
    return STATIC_ROUTE_KEYS[pathname];
  }
  const match = DYNAMIC_ROUTE_PREFIXES.find(({ prefix }) => pathname.startsWith(prefix));
  return match ? match.key : null;
};

const prefetchedKeys = new Set();

/**
 * Preloads the lazy chunk for `path` at most once while active, allowing retries after rejection.
 *
 * @param {string} path - Target application route path.
 * @param {Record<string, () => Promise<unknown>>} [importers=routeImporters] - Importer map.
 * @param {Set<string>} [cache=prefetchedKeys] - Tracks already initiated/completed route keys.
 * @returns {Promise<unknown>|null} Import promise when initiated, or `null` when skipped.
 */
export const prefetchRoute = (path, importers = routeImporters, cache = prefetchedKeys) => {
  const key = resolveRouteKey(path);
  if (!key || cache.has(key)) return null;
  const importer = importers[key];
  if (typeof importer !== 'function') return null;

  cache.add(key);
  return Promise.resolve()
    .then(() => importer())
    .catch(() => {
      cache.delete(key);
      return null;
    });
};

/**
 * Returns hover and focus event handlers that prefetch the lazy chunk for `path`.
 *
 * @param {string} path - Target application route path.
 * @returns {{ onMouseEnter: () => void, onFocus: () => void }}
 */
export const getPrefetchProps = (path) => ({
  onMouseEnter: () => {
    prefetchRoute(path);
  },
  onFocus: () => {
    prefetchRoute(path);
  },
});
