/**
 * @file URL-synced filter/tab state and catalog/enrollment data hooks for the courses page.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { coursesAPI } from '../../services/api';
import {
  buildCatalogParams,
  extractEnrolledCourses,
  normalizeCatalogResponse,
  parseInitialCatalogState,
  withoutCourseId,
} from './catalogHelpers';

const EMPTY_LIST = [];

const useEnrolledUrlGuard = (isStudent, searchParams, onReset) => {
  useEffect(() => {
    if (!isStudent && searchParams.get('tab') === 'enrolled') {
      onReset();
    }
  }, [isStudent, searchParams, onReset]);
};

// Debounce typing by 300ms and cancel pending timers on unmount, tab switch, or manual submit.
const useDebouncedSearchSync = ({ activeTab, searchInput, searchQuery, onCommit }) => {
  useEffect(() => {
    if (activeTab !== 'all') return undefined;
    const trimmed = searchInput.trim();
    if (trimmed === searchQuery) return undefined;
    const timer = window.setTimeout(() => onCommit(trimmed), 300);
    return () => window.clearTimeout(timer);
  }, [activeTab, searchInput, searchQuery, onCommit]);
};

const useCatalogList = (page, searchQuery, includeManageable, userLoading) => {
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [totalPages, setTotalPages] = useState(1);
  const [totalCourses, setTotalCourses] = useState(0);
  const requestIdRef = useRef(0);

  const fetchCatalog = useCallback(async () => {
    // Sequence ID discards out-of-order responses when search/page changes rapidly.
    const requestId = ++requestIdRef.current;
    const isLatest = () => requestId === requestIdRef.current;
    setLoading(true);
    setError('');
    try {
      const data = await coursesAPI.getAll(page, 6, searchQuery, { includeManageable });
      if (!isLatest()) return;
      const parsed = normalizeCatalogResponse(data);
      setCourses(parsed.list);
      setTotalPages(parsed.totalPages);
      setTotalCourses(parsed.totalCourses);
    } catch (err) {
      if (!isLatest()) return;
      setCourses(EMPTY_LIST);
      setTotalPages(1);
      setTotalCourses(0);
      setError(err.message || 'Failed to fetch courses');
    } finally {
      if (isLatest()) setLoading(false);
    }
  }, [page, searchQuery, includeManageable]);

  useEffect(() => {
    if (!userLoading) {
      fetchCatalog();
    }
  }, [userLoading, fetchCatalog]);

  return { courses, setCourses, loading, error, setError, totalPages, totalCourses, setTotalCourses };
};

const useEnrolledCourses = (userToken, isStudent) => {
  const [enrolledIds, setEnrolledIds] = useState(EMPTY_LIST);
  const [myCourses, setMyCourses] = useState(EMPTY_LIST);
  const enabled = Boolean(userToken && isStudent);

  useEffect(() => {
    if (!enabled) return undefined;
    // Guard against updating state after logout, role change, or unmount.
    let active = true;
    coursesAPI
      .getMyCourses()
      .then((res) => {
        if (!active) return;
        const parsed = extractEnrolledCourses(res);
        setMyCourses(parsed.enrolledList);
        setEnrolledIds(parsed.enrolledIds);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [enabled]);

  return {
    enrolledIds: enabled ? enrolledIds : EMPTY_LIST,
    myCourses: enabled ? myCourses : EMPTY_LIST,
    setMyCourses,
  };
};

/**
 * Manages URL-synchronized catalog tab, pagination, and debounced search state.
 *
 * @param {boolean} isStudent Whether the viewer is allowed to use the `enrolled` tab.
 * @returns {object} Active catalog controls and event handlers for tab, search, and pagination UI.
 */
export const useCatalogState = (isStudent) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initial = parseInitialCatalogState(searchParams);

  const [tab, setTab] = useState(initial.tab);
  const [page, setPage] = useState(initial.page);
  const [searchInput, setSearchInput] = useState(initial.query);
  const [searchQuery, setSearchQuery] = useState(initial.query);
  const activeTab = isStudent ? tab : 'all';

  const syncUrlParams = useCallback(
    (nextTab, nextPage, nextQuery) => {
      setSearchParams(buildCatalogParams(nextTab, nextPage, nextQuery), { replace: true });
    },
    [setSearchParams]
  );

  const applySearch = useCallback(
    (query) => {
      setPage(1);
      setSearchQuery(query);
      syncUrlParams('all', 1, query);
    },
    [syncUrlParams]
  );

  const resetEnrolledTab = useCallback(
    () => syncUrlParams('all', page, searchQuery),
    [syncUrlParams, page, searchQuery]
  );

  useEnrolledUrlGuard(isStudent, searchParams, resetEnrolledTab);
  useDebouncedSearchSync({ activeTab, searchInput, searchQuery, onCommit: applySearch });

  const handleTabChange = (nextTab) => {
    setTab(nextTab);
    syncUrlParams(nextTab, page, searchQuery);
  };

  const handleSearch = (e) => {
    e.preventDefault();
    applySearch(searchInput.trim());
  };

  const clearSearch = () => {
    setSearchInput('');
    applySearch('');
  };

  const handlePageChange = (nextPage) => {
    setPage(nextPage);
    syncUrlParams(activeTab, nextPage, searchQuery);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return {
    activeTab,
    page,
    searchInput,
    setSearchInput,
    searchQuery,
    handleTabChange,
    handleSearch,
    clearSearch,
    handlePageChange,
  };
};

/**
 * Fetches paginated catalog courses and (for students) enrolled courses with optimistic local deletion.
 *
 * @param {object} options Hook options.
 * @param {string|null} options.userToken Auth token enabling the student enrollments request.
 * @param {boolean} options.isStudent Whether to load the viewer's enrolled courses.
 * @param {boolean} [options.userLoading=false] Delays catalog fetch until auth state finishes loading.
 * @param {boolean} [options.includeManageable=false] Requests draft/unlisted courses manageable by the user.
 * @param {number} options.page 1-based page number to fetch.
 * @param {string} options.searchQuery Committed trimmed search query.
 * @returns {object} Catalog list, enrollment data, loading/error state, pagination totals, and local removal helper.
 */
export const useCatalogData = ({
  userToken,
  isStudent,
  userLoading = false,
  includeManageable = false,
  page,
  searchQuery,
}) => {
  const listState = useCatalogList(page, searchQuery, includeManageable, userLoading);
  const enrolledState = useEnrolledCourses(userToken, isStudent);

  const removeCourseFromState = (id) => {
    listState.setCourses((prev) => withoutCourseId(prev, id));
    enrolledState.setMyCourses((prev) => withoutCourseId(prev, id));
    listState.setTotalCourses((prev) => Math.max(0, prev - 1));
  };

  return {
    courses: listState.courses,
    enrolledIds: enrolledState.enrolledIds,
    myCourses: enrolledState.myCourses,
    loading: listState.loading,
    error: listState.error,
    setError: listState.setError,
    totalPages: listState.totalPages,
    totalCourses: listState.totalCourses,
    removeCourseFromState,
  };
};
