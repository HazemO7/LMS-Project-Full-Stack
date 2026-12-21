/**
 * @file Pure formatting, payload normalization, deep-link builder, and course-option
 * merging helpers used by the Instructor Studio dashboard and panels.
 */

import { formatAssignmentDate } from '../assignment/assignmentHelpers';

export const COURSE_STATUS_FILTERS = ['all', 'published', 'draft', 'archived'];

const toFiniteNumber = (value) => {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
};

/**
 * Formats an average progress percentage for display, returning '—' for null or non-finite values.
 *
 * @param {number|string|null|undefined} value - Raw progress percentage.
 * @returns {string} Rounded percentage label (e.g. '72%') or '—'.
 */
export const formatProgressDisplay = (value) => {
  const num = toFiniteNumber(value);
  if (num === null) return '—';
  return `${Math.round(num)}%`;
};

/**
 * Clamps a progress percentage to an integer width in [0, 100].
 *
 * @param {number|string|null|undefined} value - Raw progress percentage.
 * @returns {number} Integer CSS width value between 0 and 100.
 */
export const clampProgressWidth = (value) => {
  const num = toFiniteNumber(value);
  if (num === null || num <= 0) return 0;
  return num >= 100 ? 100 : Math.round(num);
};

const hasRequiredDeepLinkIds = (ids) => ids.every(Boolean);

/**
 * Builds a CourseDetails URL that opens a specific assignment and pre-selects a target
 * submission in the instructor grading panel (parsed by useCurriculumNavigation).
 *
 * @param {object} params
 * @param {string} params.courseId - Owning course identifier.
 * @param {string} params.assignmentId - Target assignment identifier.
 * @param {string} params.submissionId - Submission identifier to highlight for grading.
 * @returns {string} Encoded route path with query params, or '' when any ID is missing.
 */
export const buildSubmissionDeepLink = ({ courseId, assignmentId, submissionId }) => {
  if (!hasRequiredDeepLinkIds([courseId, assignmentId, submissionId])) return '';
  return `/course/${encodeURIComponent(courseId)}?assignment=${encodeURIComponent(assignmentId)}&submission=${encodeURIComponent(submissionId)}`;
};

const normalizePagination = (raw, defaultLimit) => {
  const source = raw || {};
  return {
    page: Math.max(1, Number(source.page) || 1),
    limit: Math.max(1, Number(source.limit) || defaultLimit),
    total: Math.max(0, Number(source.total) || 0),
    totalPages: Math.max(1, Number(source.totalPages) || 1),
  };
};

const normalizeStatusCounts = (raw) => {
  const counts = raw || {};
  return {
    published: Number(counts.published) || 0,
    draft: Number(counts.draft) || 0,
    archived: Number(counts.archived) || 0,
  };
};

const normalizeKpis = (raw) => {
  const kpis = raw || {};
  return {
    totalCourses: Number(kpis.totalCourses) || 0,
    statusCounts: normalizeStatusCounts(kpis.statusCounts),
    totalEnrolledStudents: Number(kpis.totalEnrolledStudents) || 0,
    pendingGradingCount: Number(kpis.pendingGradingCount) || 0,
    averageProgressPercentage: toFiniteNumber(kpis.averageProgressPercentage),
  };
};

/**
 * Normalizes a GET /api/instructor/dashboard response envelope with safe defaults.
 * Any unrecognized scope falls back to least-privilege 'mine'.
 *
 * @param {object} res - Raw API response envelope or unwrapped payload.
 * @returns {{ scope: 'mine'|'all', kpis: object, courses: Array<object>, pagination: object }}
 */
export const normalizeDashboardPayload = (res) => {
  const data = res?.data || res || {};
  return {
    scope: data.scope === 'all' ? 'all' : 'mine',
    kpis: normalizeKpis(data.kpis),
    courses: Array.isArray(data.courses) ? data.courses : [],
    pagination: normalizePagination(data.pagination, 12),
  };
};

/**
 * Normalizes a GET /api/instructor/pending-submissions response envelope with safe defaults.
 * Any unrecognized scope falls back to least-privilege 'mine'.
 *
 * @param {object} res - Raw API response envelope or unwrapped payload.
 * @returns {{ scope: 'mine'|'all', items: Array<object>, pagination: object }}
 */
export const normalizePendingPayload = (res) => {
  const data = res?.data || res || {};
  return {
    scope: data.scope === 'all' ? 'all' : 'mine',
    items: Array.isArray(data.items) ? data.items : [],
    pagination: normalizePagination(data.pagination, 10),
  };
};

const resolveCourseId = (rawCourse) => {
  if (!rawCourse) return '';
  return rawCourse.id || rawCourse._id || '';
};

const resolveCourseTitle = (rawCourse, map, key) => {
  if (rawCourse.title) return rawCourse.title;
  const existing = map.get(key);
  return existing ? existing.title : '';
};

const upsertCourseOption = (map, rawCourse) => {
  const id = resolveCourseId(rawCourse);
  if (!id) return;
  const key = String(id);
  map.set(key, { id: key, title: resolveCourseTitle(rawCourse, map, key) });
};

const ensureArray = (value) => (Array.isArray(value) ? value : []);

/**
 * Merges course filter options from the catalog, visible dashboard cards, and pending inbox
 * rows into a deduplicated, title-sorted list so titles remain populated even on partial loads.
 *
 * @param {Array<object>} [prev=[]] - Previously collected course options.
 * @param {Array<object>} [courses=[]] - Dashboard course objects.
 * @param {Array<object>} [pendingItems=[]] - Pending submission rows carrying embedded course metadata.
 * @returns {Array<{ id: string, title: string }>} Sorted unique course filter options.
 */
export const mergeCourseOptions = (prev = [], courses = [], pendingItems = []) => {
  const optionMap = new Map();
  ensureArray(prev).forEach((opt) => upsertCourseOption(optionMap, opt));
  ensureArray(courses).forEach((course) => upsertCourseOption(optionMap, course));
  ensureArray(pendingItems).forEach((item) => upsertCourseOption(optionMap, item?.course));
  return Array.from(optionMap.values()).sort((a, b) => a.title.localeCompare(b.title));
};

/**
 * Formats an ISO timestamp for Instructor Studio UI metadata, falling back to '—'.
 *
 * @param {string|null|undefined} isoDate - ISO date string.
 * @param {string} lang - Active locale code.
 * @returns {string} Localized date string or '—'.
 */
export const formatStudioDate = (isoDate, lang) => formatAssignmentDate(isoDate, lang) || '—';
