import { formatAssignmentDate } from '../assignment/assignmentHelpers';

export const COURSE_STATUS_FILTERS = ['all', 'published', 'draft', 'archived'];

const toFiniteNumber = (value) => {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
};

export const formatProgressDisplay = (value) => {
  const num = toFiniteNumber(value);
  if (num === null) return '—';
  return `${Math.round(num)}%`;
};

export const clampProgressWidth = (value) => {
  const num = toFiniteNumber(value);
  if (num === null || num <= 0) return 0;
  return num >= 100 ? 100 : Math.round(num);
};

const hasRequiredDeepLinkIds = (ids) => ids.every(Boolean);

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

export const normalizeDashboardPayload = (res) => {
  const data = res?.data || res || {};
  return {
    scope: data.scope === 'all' ? 'all' : 'mine',
    kpis: normalizeKpis(data.kpis),
    courses: Array.isArray(data.courses) ? data.courses : [],
    pagination: normalizePagination(data.pagination, 12),
  };
};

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

export const mergeCourseOptions = (prev = [], courses = [], pendingItems = []) => {
  const optionMap = new Map();
  ensureArray(prev).forEach((opt) => upsertCourseOption(optionMap, opt));
  ensureArray(courses).forEach((course) => upsertCourseOption(optionMap, course));
  ensureArray(pendingItems).forEach((item) => upsertCourseOption(optionMap, item?.course));
  return Array.from(optionMap.values()).sort((a, b) => a.title.localeCompare(b.title));
};

export const formatStudioDate = (isoDate, lang) => formatAssignmentDate(isoDate, lang) || '—';
