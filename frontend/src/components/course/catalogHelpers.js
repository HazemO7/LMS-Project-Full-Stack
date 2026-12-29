/**
 * @file Pure URL, response-normalization, tab-keyboard, and empty-state helpers for the courses catalog.
 */

// Home/End stay fixed while Left/Right flip in RTL to match visual tab order.
const KEY_TARGET_LTR = {
  Home: 'all',
  End: 'enrolled',
  ArrowLeft: 'all',
  ArrowRight: 'enrolled',
};

const KEY_TARGET_RTL = {
  Home: 'all',
  End: 'enrolled',
  ArrowLeft: 'enrolled',
  ArrowRight: 'all',
};

const getCourseId = (course) => course._id ?? course.id;

const parsePageParam = (raw) => {
  const parsed = parseInt(raw, 10);
  return parsed > 0 ? parsed : 1;
};

const extractCourseList = (data) => {
  if (Array.isArray(data)) return data;
  if (data.courses) return data.courses;
  return data.data ?? [];
};

const formatAllTabCount = (searchQuery, catalogCountLabel, t) => {
  if (!searchQuery) return catalogCountLabel;
  return t('courses.catalogCountMatching', { label: catalogCountLabel, query: searchQuery });
};

const getAllTabEmptyState = (canCreate, t) => ({
  title: t('courses.emptyAllTitle'),
  body: canCreate ? t('courses.emptyAllBodyAdmin') : t('courses.emptyAllBodyStudent'),
  actionType: canCreate ? 'createCourse' : 'none',
});

/**
 * Serializes catalog state into minimal URL query parameters.
 * Enrolled view drops page and search because it renders the full client-side enrollment list.
 *
 * @param {'all'|'enrolled'} nextTab Active catalog tab.
 * @param {number} nextPage 1-based catalog page number.
 * @param {string} nextQuery Trimmed search query.
 * @returns {Record<string, string>} Query parameter object for `setSearchParams`.
 */
export const buildCatalogParams = (nextTab, nextPage, nextQuery) => {
  if (nextTab === 'enrolled') return { tab: 'enrolled' };
  const params = {};
  if (nextPage > 1) params.page = String(nextPage);
  if (nextQuery) params.q = nextQuery;
  return params;
};

/**
 * Parses initial tab, page, and search state from URL search parameters.
 *
 * @param {URLSearchParams} searchParams Current route query parameters.
 * @returns {{ page: number, query: string, tab: 'all'|'enrolled' }} Normalized initial catalog state.
 */
export const parseInitialCatalogState = (searchParams) => ({
  page: parsePageParam(searchParams.get('page')),
  query: searchParams.get('q') ?? '',
  tab: searchParams.get('tab') === 'enrolled' ? 'enrolled' : 'all',
});

/**
 * Normalizes paginated catalog responses that may wrap courses as an array, `.courses`, or `.data`.
 *
 * @param {Array<object>|object} data Raw catalog API payload.
 * @returns {{ list: Array<object>, totalPages: number, totalCourses: number }} Normalized catalog page.
 */
export const normalizeCatalogResponse = (data) => {
  const list = extractCourseList(data);
  return {
    list,
    totalPages: data.totalPages ?? 1,
    totalCourses: data.totalCourses ?? list.length,
  };
};

/**
 * Extracts populated course objects and their IDs from an enrollment API response.
 *
 * @param {{ data?: Array<{ course?: object }> }} res Raw enrollment list response.
 * @returns {{ enrolledList: Array<object>, enrolledIds: Array<string> }} Enrolled courses and ID list.
 */
export const extractEnrolledCourses = (res) => {
  const enrollments = Array.isArray(res?.data) ? res.data : [];
  const enrolledList = enrollments.map((item) => item.course).filter(Boolean);
  return {
    enrolledList,
    enrolledIds: enrolledList.map(getCourseId),
  };
};

/**
 * Removes a course matching `id` (`_id` or `id`) without mutating the input list.
 *
 * @param {Array<object>} list Existing course array.
 * @param {string} id Course identifier to omit.
 * @returns {Array<object>} Filtered course array.
 */
export const withoutCourseId = (list, id) => list.filter((c) => getCourseId(c) !== id);

/**
 * Maps a tablist navigation key to the next tab, returning `null` when focus should not move.
 *
 * @param {string} key KeyboardEvent key name.
 * @param {'all'|'enrolled'} activeTab Currently selected tab.
 * @param {boolean} isRtl Whether document direction is RTL.
 * @returns {'all'|'enrolled'|null} Target tab ID, or `null` if unchanged or unhandled.
 */
export const resolveTabFromKey = (key, activeTab, isRtl) => {
  const target = (isRtl ? KEY_TARGET_RTL : KEY_TARGET_LTR)[key] ?? null;
  return target === activeTab ? null : target;
};

/**
 * Produces the localized summary pill text for the current catalog tab and loading state.
 *
 * @param {object} options Summary inputs.
 * @param {boolean} options.loading Whether the catalog request is in flight.
 * @param {boolean} options.hasDisplayed Whether at least one course is already rendered.
 * @param {'all'|'enrolled'} options.activeTab Active catalog tab.
 * @param {number} options.enrolledCount Number of enrolled courses.
 * @param {string} options.searchQuery Active trimmed search query.
 * @param {string} options.catalogCountLabel Pre-formatted total catalog count label.
 * @param {Function} options.t Translation function.
 * @returns {string} Localized summary label.
 */
export const getCatalogSummaryText = ({
  loading,
  hasDisplayed,
  activeTab,
  enrolledCount,
  searchQuery,
  catalogCountLabel,
  t,
}) => {
  if (loading && !hasDisplayed) return t('courses.loadingCount');
  if (activeTab === 'enrolled') return t('courses.enrolledCount', { count: enrolledCount });
  return formatAllTabCount(searchQuery, catalogCountLabel, t);
};

/**
 * Selects the localized heading, body copy, and call-to-action key for an empty catalog view.
 *
 * @param {object} options Empty-state inputs.
 * @param {'all'|'enrolled'} options.activeTab Active catalog tab.
 * @param {string} options.searchQuery Active trimmed search query.
 * @param {boolean} options.canCreate Whether the user may create courses.
 * @param {Function} options.t Translation function.
 * @returns {{ title: string, body: string, actionType: 'browseAll'|'clearSearch'|'createCourse'|'none' }} Empty-state descriptor.
 */
export const getEmptyStateContent = ({ activeTab, searchQuery, canCreate, t }) => {
  if (activeTab === 'enrolled') {
    return {
      title: t('courses.emptyEnrolledTitle'),
      body: t('courses.emptyEnrolledBody'),
      actionType: 'browseAll',
    };
  }
  if (searchQuery) {
    return {
      title: t('courses.emptySearchTitle'),
      body: t('courses.emptySearchBody'),
      actionType: 'clearSearch',
    };
  }
  return getAllTabEmptyState(canCreate, t);
};

/**
 * Returns a sorted copy of catalog courses without mutating the input array.
 *
 * @param {Array<object>} courses Courses to order.
 * @param {'default'|'most_modules'|'title_asc'} [sortBy='default'] Selected sort key.
 * @returns {Array<object>} Sorted course list.
 */
export const sortCatalogCourses = (courses, sortBy = 'default') => {
  if (!Array.isArray(courses)) return [];
  if (courses.length <= 1 || sortBy === 'default') return courses;
  const copy = [...courses];
  if (sortBy === 'most_modules') {
    return copy.sort((a, b) => {
      const aLen = Array.isArray(a?.modules) ? a.modules.length : 0;
      const bLen = Array.isArray(b?.modules) ? b.modules.length : 0;
      return bLen - aLen;
    });
  }
  if (sortBy === 'title_asc') {
    return copy.sort((a, b) =>
      String(a?.title || '').localeCompare(String(b?.title || ''), undefined, {
        sensitivity: 'base',
      })
    );
  }
  return copy;
};
