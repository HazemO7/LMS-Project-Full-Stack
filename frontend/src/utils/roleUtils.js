/**
 * @file Role badge styling and client-side RBAC predicate helpers mirroring backend permissions.
 */
const AUTHOR_ROLES = new Set(['super_admin', 'admin', 'instructor']);
const ADMIN_ROLES = new Set(['super_admin', 'admin']);

/** Tailwind badge color tokens keyed by user role. */
export const ROLE_BADGE_CLASSES = {
  super_admin: 'bg-gold-soft text-gold-ink ring-gold/45',
  admin: 'bg-danger-bg text-danger ring-danger-border',
  instructor: 'bg-indigo-soft text-indigo-ink ring-indigo/30',
  student: 'bg-success-bg text-success ring-success-border',
};

/**
 * Returns Tailwind badge classes for `role`, defaulting to the `student` badge style.
 * @param {string} role
 * @returns {string}
 */
export const getRoleBadgeClass = (role) => ROLE_BADGE_CLASSES[role] || ROLE_BADGE_CLASSES.student;

/**
 * Returns true when `user` has the `super_admin` role.
 * @param {{ role?: string } | null | undefined} user
 * @returns {boolean}
 */
export const isSuperAdmin = (user) => user?.role === 'super_admin';

/**
 * Returns true when `user` is an `admin` or `super_admin`.
 * @param {{ role?: string } | null | undefined} user
 * @returns {boolean}
 */
export const isAdminOrSuper = (user) => Boolean(user && ADMIN_ROLES.has(user.role));

/**
 * Returns true when `user` is allowed to author courses (`super_admin`, `admin`, `instructor`).
 * @param {{ role?: string } | null | undefined} user
 * @returns {boolean}
 */
export const canAuthorCourses = (user) => Boolean(user && AUTHOR_ROLES.has(user.role));

/**
 * Returns true when `user` can manage `course` (any admin/super_admin, or the owning instructor).
 * Handles both populated `course.instructor._id` objects and raw ID strings.
 * @param {{ _id?: string, role?: string } | null | undefined} user
 * @param {{ instructor?: string | { _id?: string } } | null | undefined} course
 * @returns {boolean}
 */
export const canManageCourse = (user, course) => {
  if (!user || !course) return false;
  if (isAdminOrSuper(user)) return true;
  if (user.role !== 'instructor') return false;
  const ownerId = course.instructor?._id || course.instructor;
  return ownerId === user._id;
};
