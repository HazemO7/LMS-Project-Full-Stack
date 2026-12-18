import { useCallback, useEffect, useRef, useState } from 'react';
import { instructorAPI } from '../../services/api';
import {
  mergeCourseOptions,
  normalizeDashboardPayload,
  normalizePendingPayload,
} from './instructorHelpers';

const COURSES_PAGE_LIMIT = 12;
const PENDING_PAGE_LIMIT = 10;

const isActiveRequest = (mountedRef, reqIdRef, reqId) =>
  mountedRef.current && reqIdRef.current === reqId;

const mergeOptionsForScope = (prev, scope, courses, pendingItems) => {
  const base = prev.scope === scope ? prev.options : [];
  return { scope, options: mergeCourseOptions(base, courses, pendingItems) };
};

const clampPageIfNeeded = (currentPage, totalPages, setPage) => {
  if (currentPage > totalPages) {
    setPage(totalPages);
    return true;
  }
  return false;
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

const runDashboardRequest = async (params, refs, setters) => {
  const reqId = ++refs.dashboardReqIdRef.current;
  setters.setLoading(true);
  setters.setError('');
  try {
    const res = await instructorAPI.getDashboard({
      scope: params.scope,
      status: params.status,
      page: params.page,
      limit: COURSES_PAGE_LIMIT,
    });
    if (!isActiveRequest(refs.mountedRef, refs.dashboardReqIdRef, reqId)) return;
    const normalized = normalizeDashboardPayload(res);
    setters.setData(normalized);
    setters.setOptions((prev) => mergeOptionsForScope(prev, params.scope, normalized.courses, []));
    clampPageIfNeeded(params.page, normalized.pagination.totalPages, setters.setPage);
  } catch (err) {
    if (isActiveRequest(refs.mountedRef, refs.dashboardReqIdRef, reqId)) {
      setters.setError(err.message || 'Failed to load instructor dashboard');
    }
  } finally {
    if (isActiveRequest(refs.mountedRef, refs.dashboardReqIdRef, reqId)) {
      setters.setLoading(false);
    }
  }
};

const runPendingRequest = async (params, refs, setters) => {
  const reqId = ++refs.pendingReqIdRef.current;
  setters.setLoading(true);
  setters.setError('');
  try {
    const res = await instructorAPI.getPendingSubmissions({
      scope: params.scope,
      courseId: params.courseId,
      page: params.page,
      limit: PENDING_PAGE_LIMIT,
    });
    if (!isActiveRequest(refs.mountedRef, refs.pendingReqIdRef, reqId)) return;
    const normalized = normalizePendingPayload(res);
    setters.setData(normalized);
    setters.setOptions((prev) => mergeOptionsForScope(prev, params.scope, [], normalized.items));
    clampPageIfNeeded(params.page, normalized.pagination.totalPages, setters.setPage);
  } catch (err) {
    if (isActiveRequest(refs.mountedRef, refs.pendingReqIdRef, reqId)) {
      setters.setError(err.message || 'Failed to load pending submissions');
    }
  } finally {
    if (isActiveRequest(refs.mountedRef, refs.pendingReqIdRef, reqId)) {
      setters.setLoading(false);
    }
  }
};

const useDashboardSlice = ({ effectiveScope, mountedRef, setCourseOptionsState }) => {
  const [statusFilter, setStatusFilterState] = useState('all');
  const [coursesPage, setCoursesPage] = useState(1);
  const [dashboard, setDashboard] = useState(null);
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [dashboardError, setDashboardError] = useState('');
  const dashboardReqIdRef = useRef(0);

  const fetchDashboard = useCallback(
    () =>
      runDashboardRequest(
        { scope: effectiveScope, status: statusFilter, page: coursesPage },
        { mountedRef, dashboardReqIdRef },
        {
          setLoading: setDashboardLoading,
          setError: setDashboardError,
          setData: setDashboard,
          setOptions: setCourseOptionsState,
          setPage: setCoursesPage,
        }
      ),
    [effectiveScope, statusFilter, coursesPage, mountedRef, setCourseOptionsState]
  );

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const setStatusFilter = useCallback((nextStatus) => {
    setStatusFilterState(nextStatus);
    setCoursesPage(1);
  }, []);

  const resetForScopeChange = useCallback(() => {
    setStatusFilterState('all');
    setCoursesPage(1);
    setDashboard(null);
    setDashboardError('');
  }, []);

  return {
    statusFilter,
    setStatusFilter,
    coursesPage,
    setCoursesPage,
    dashboard,
    dashboardLoading,
    dashboardError,
    fetchDashboard,
    resetForScopeChange,
  };
};

const usePendingSlice = ({ effectiveScope, mountedRef, setCourseOptionsState }) => {
  const [courseFilter, setCourseFilterState] = useState('');
  const [pendingPage, setPendingPage] = useState(1);
  const [pendingData, setPendingData] = useState(null);
  const [pendingLoading, setPendingLoading] = useState(true);
  const [pendingError, setPendingError] = useState('');
  const pendingReqIdRef = useRef(0);

  const fetchPending = useCallback(
    () =>
      runPendingRequest(
        { scope: effectiveScope, courseId: courseFilter, page: pendingPage },
        { mountedRef, pendingReqIdRef },
        {
          setLoading: setPendingLoading,
          setError: setPendingError,
          setData: setPendingData,
          setOptions: setCourseOptionsState,
          setPage: setPendingPage,
        }
      ),
    [effectiveScope, courseFilter, pendingPage, mountedRef, setCourseOptionsState]
  );

  useEffect(() => {
    fetchPending();
  }, [fetchPending]);

  const setCourseFilter = useCallback((nextCourseId) => {
    setCourseFilterState(nextCourseId);
    setPendingPage(1);
  }, []);

  const resetForScopeChange = useCallback(() => {
    setCourseFilterState('');
    setPendingPage(1);
    setPendingData(null);
    setPendingError('');
  }, []);

  return {
    courseFilter,
    setCourseFilter,
    pendingPage,
    setPendingPage,
    pendingData,
    pendingLoading,
    pendingError,
    fetchPending,
    resetForScopeChange,
  };
};

const useInstructorDashboardCore = (canUseAllScope) => {
  const [scope, setScopeState] = useState('mine');
  const [courseOptionsState, setCourseOptionsState] = useState({ scope: 'mine', options: [] });
  const mountedRef = useMountedRef();
  const effectiveScope = canUseAllScope ? scope : 'mine';
  const courseOptions =
    courseOptionsState.scope === effectiveScope ? courseOptionsState.options : [];

  const dash = useDashboardSlice({ effectiveScope, mountedRef, setCourseOptionsState });
  const pending = usePendingSlice({ effectiveScope, mountedRef, setCourseOptionsState });
  const { resetForScopeChange: resetDashboard, fetchDashboard } = dash;
  const { resetForScopeChange: resetPending, fetchPending } = pending;

  const setScope = useCallback(
    (nextScope) => {
      if (!canUseAllScope) return;
      const resolved = nextScope === 'all' ? 'all' : 'mine';
      if (resolved === effectiveScope) return;
      setScopeState(resolved);
      resetDashboard();
      resetPending();
      setCourseOptionsState({ scope: resolved, options: [] });
    },
    [canUseAllScope, effectiveScope, resetDashboard, resetPending]
  );

  const refreshAll = useCallback(() => {
    fetchDashboard();
    fetchPending();
  }, [fetchDashboard, fetchPending]);

  return { effectiveScope, setScope, courseOptions, dash, pending, refreshAll };
};

export const useInstructorDashboard = ({ canUseAllScope = false } = {}) => {
  const { effectiveScope, setScope, courseOptions, dash, pending, refreshAll } =
    useInstructorDashboardCore(canUseAllScope);

  return {
    scope: effectiveScope,
    setScope,
    statusFilter: dash.statusFilter,
    setStatusFilter: dash.setStatusFilter,
    coursesPage: dash.coursesPage,
    setCoursesPage: dash.setCoursesPage,
    dashboard: dash.dashboard,
    dashboardLoading: dash.dashboardLoading,
    dashboardError: dash.dashboardError,
    courseFilter: pending.courseFilter,
    setCourseFilter: pending.setCourseFilter,
    pendingPage: pending.pendingPage,
    setPendingPage: pending.setPendingPage,
    pendingData: pending.pendingData,
    pendingLoading: pending.pendingLoading,
    pendingError: pending.pendingError,
    courseOptions,
    retryDashboard: dash.fetchDashboard,
    retryPending: pending.fetchPending,
    refreshAll,
  };
};
