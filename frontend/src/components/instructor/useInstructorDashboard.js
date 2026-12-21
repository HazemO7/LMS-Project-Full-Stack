/**
 * @file Stateful data hook coordinating Instructor Studio scope switching ('mine' vs 'all'),
 * paginated dashboard and pending-submission slices, course-filter catalog fetching,
 * and stale-request cancellation.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { instructorAPI } from '../../services/api';
import {
  mergeCourseOptions,
  normalizeDashboardPayload,
  normalizePendingPayload,
} from './instructorHelpers';

const COURSES_PAGE_LIMIT = 12;
const PENDING_PAGE_LIMIT = 10;
const CATALOG_PAGE_LIMIT = 100;
const MAX_CATALOG_PAGES = 10;

const DASHBOARD_SLICE_CONFIG = {
  initialFilter: 'all',
  fetchPage: (scope, status, page) =>
    instructorAPI.getDashboard({ scope, status, page, limit: COURSES_PAGE_LIMIT }),
  normalize: normalizeDashboardPayload,
  fallbackError: 'Failed to load instructor dashboard',
};

const PENDING_SLICE_CONFIG = {
  initialFilter: '',
  fetchPage: (scope, courseId, page) =>
    instructorAPI.getPendingSubmissions({ scope, courseId, page, limit: PENDING_PAGE_LIMIT }),
  normalize: normalizePendingPayload,
  fallbackError: 'Failed to load pending submissions',
};

// Monotonic request ID + mounted ref discard superseded responses and post-unmount updates.
const isActiveRequest = (mountedRef, reqIdRef, reqId) =>
  mountedRef.current && reqIdRef.current === reqId;

// Snap back when status/course changes or newly graded items shrink totalPages below the current page.
const clampPageIfNeeded = (currentPage, totalPages, setPage) => {
  if (currentPage > totalPages) setPage(totalPages);
};

const useMountedRef = () => {
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  return mountedRef;
};

const runSliceRequest = async (config, params, refs, setters) => {
  const reqId = ++refs.reqIdRef.current;
  setters.setLoading(true);
  setters.setError('');
  try {
    const res = await config.fetchPage(params.scope, params.filter, params.page);
    if (!isActiveRequest(refs.mountedRef, refs.reqIdRef, reqId)) return;
    const normalized = config.normalize(res);
    setters.setData(normalized);
    clampPageIfNeeded(params.page, normalized.pagination.totalPages, setters.setPage);
  } catch (err) {
    if (isActiveRequest(refs.mountedRef, refs.reqIdRef, reqId)) {
      setters.setError(err.message || config.fallbackError);
    }
  } finally {
    if (isActiveRequest(refs.mountedRef, refs.reqIdRef, reqId)) {
      setters.setLoading(false);
    }
  }
};

const useInstructorSlice = ({ effectiveScope, mountedRef, config }) => {
  const [filter, setFilterState] = useState(config.initialFilter);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const reqIdRef = useRef(0);

  const fetchSlice = useCallback(
    () =>
      runSliceRequest(
        config,
        { scope: effectiveScope, filter, page },
        { mountedRef, reqIdRef },
        { setLoading, setError, setData, setPage }
      ),
    [config, effectiveScope, filter, page, mountedRef]
  );

  useEffect(() => {
    fetchSlice();
  }, [fetchSlice]);

  const setFilter = useCallback((nextFilter) => {
    setFilterState(nextFilter);
    setPage(1);
  }, []);

  const resetForScopeChange = useCallback(() => {
    setFilterState(config.initialFilter);
    setPage(1);
    setData(null);
    setError('');
  }, [config]);

  return { filter, setFilter, page, setPage, data, loading, error, fetchSlice, resetForScopeChange };
};

// Cap catalog hydration at MAX_CATALOG_PAGES * CATALOG_PAGE_LIMIT (1000 courses) to bound background requests.
const fetchCatalogPages = async (scope, refs, reqId) => {
  const allCourses = [];
  let page = 1;
  let totalPages = 1;

  while (page <= Math.min(totalPages, MAX_CATALOG_PAGES)) {
    const res = await instructorAPI.getDashboard({
      scope,
      status: 'all',
      page,
      limit: CATALOG_PAGE_LIMIT,
    });
    if (!isActiveRequest(refs.mountedRef, refs.reqIdRef, reqId)) return null;
    const normalized = normalizeDashboardPayload(res);
    allCourses.push(...normalized.courses);
    totalPages = normalized.pagination.totalPages;
    page += 1;
  }
  return allCourses;
};

const useScopeCourseCatalog = (effectiveScope, mountedRef) => {
  const [catalogState, setCatalogState] = useState({ scope: 'mine', options: [] });
  const reqIdRef = useRef(0);

  const refresh = useCallback(async () => {
    const reqId = ++reqIdRef.current;
    try {
      const courses = await fetchCatalogPages(effectiveScope, { mountedRef, reqIdRef }, reqId);
      if (courses === null) return;
      setCatalogState({ scope: effectiveScope, options: mergeCourseOptions([], courses, []) });
    } catch {
      // Preserve last loaded options; dashboard/pending slices surface request errors.
    }
  }, [effectiveScope, mountedRef]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const resetForScope = useCallback((nextScope) => {
    setCatalogState({ scope: nextScope, options: [] });
  }, []);

  // Scope-key the options so courses from the prior scope cannot linger in the dropdown while refetching.
  const options = catalogState.scope === effectiveScope ? catalogState.options : [];
  return { options, refresh, resetForScope };
};

const useInstructorDashboardCore = (canUseAllScope) => {
  const [scope, setScopeState] = useState('mine');
  const mountedRef = useMountedRef();
  // Enforce least-privilege scope='mine' client-side whenever the user lacks admin all-scope permission.
  const effectiveScope = canUseAllScope ? scope : 'mine';

  const dash = useInstructorSlice({ effectiveScope, mountedRef, config: DASHBOARD_SLICE_CONFIG });
  const pending = useInstructorSlice({ effectiveScope, mountedRef, config: PENDING_SLICE_CONFIG });
  const catalog = useScopeCourseCatalog(effectiveScope, mountedRef);
  const { resetForScopeChange: resetDashboard, fetchSlice: fetchDashboard } = dash;
  const { resetForScopeChange: resetPending, fetchSlice: fetchPending } = pending;
  const { resetForScope: resetCatalog, refresh: refreshCatalog } = catalog;

  // Reset both slices and the catalog together when toggling scope so filters/data never cross scopes.
  const setScope = useCallback(
    (nextScope) => {
      if (!canUseAllScope) return;
      const resolved = nextScope === 'all' ? 'all' : 'mine';
      if (resolved === effectiveScope) return;
      setScopeState(resolved);
      resetDashboard();
      resetPending();
      resetCatalog(resolved);
    },
    [canUseAllScope, effectiveScope, resetDashboard, resetPending, resetCatalog]
  );

  const refreshAll = useCallback(() => {
    fetchDashboard();
    fetchPending();
    refreshCatalog();
  }, [fetchDashboard, fetchPending, refreshCatalog]);

  const courseOptions = useMemo(
    () => mergeCourseOptions(catalog.options, dash.data?.courses, pending.data?.items),
    [catalog.options, dash.data, pending.data]
  );

  return { effectiveScope, setScope, courseOptions, dash, pending, refreshAll };
};

/**
 * Orchestrates Instructor Studio state across dashboard courses/KPIs, the pending-grading
 * inbox, and the full course filter catalog with independent pagination and scope gating.
 *
 * @param {object} [options={}]
 * @param {boolean} [options.canUseAllScope=false] - Enables switching to platform-wide scope='all' (admins only).
 * @returns {{ scope: 'mine'|'all', setScope: Function, statusFilter: string, setStatusFilter: Function, coursesPage: number, setCoursesPage: Function, dashboard: object|null, dashboardLoading: boolean, dashboardError: string, courseFilter: string, setCourseFilter: Function, pendingPage: number, setPendingPage: Function, pendingData: object|null, pendingLoading: boolean, pendingError: string, courseOptions: Array<{ id: string, title: string }>, retryDashboard: Function, retryPending: Function, refreshAll: Function }}
 */
export const useInstructorDashboard = ({ canUseAllScope = false } = {}) => {
  const { effectiveScope, setScope, courseOptions, dash, pending, refreshAll } =
    useInstructorDashboardCore(canUseAllScope);

  return {
    scope: effectiveScope,
    setScope,
    statusFilter: dash.filter,
    setStatusFilter: dash.setFilter,
    coursesPage: dash.page,
    setCoursesPage: dash.setPage,
    dashboard: dash.data,
    dashboardLoading: dash.loading,
    dashboardError: dash.error,
    courseFilter: pending.filter,
    setCourseFilter: pending.setFilter,
    pendingPage: pending.page,
    setPendingPage: pending.setPage,
    pendingData: pending.data,
    pendingLoading: pending.loading,
    pendingError: pending.error,
    courseOptions,
    retryDashboard: dash.fetchSlice,
    retryPending: pending.fetchSlice,
    refreshAll,
  };
};
