import { useCallback, useEffect, useRef, useState } from 'react';
import { gradebookAPI } from '../../services/api';
import {
  DEFAULT_GRADEBOOK_LIMIT,
  GRADEBOOK_SORT_OPTIONS,
  buildFallbackCsvFilename,
  normalizeGradebookPayload,
  triggerBlobDownload,
} from './gradebookHelpers';

const SEARCH_DEBOUNCE_MS = 300;
const SORT_OPTION_SET = new Set(GRADEBOOK_SORT_OPTIONS);
const DEFAULT_SORT = 'enrolled_desc';

const isActiveRequest = (mountedRef, reqIdRef, reqId) =>
  mountedRef.current && reqIdRef.current === reqId;

const resolveSortKey = (value) => (SORT_OPTION_SET.has(value) ? value : DEFAULT_SORT);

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

const useDebouncedSearch = (onCommit) => {
  const [searchInput, setSearchInputState] = useState('');
  const [committedSearch, setCommittedSearch] = useState('');
  const committedRef = useRef('');
  const timerRef = useRef(null);

  const cancelTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => cancelTimer, [cancelTimer]);

  const commitQuery = useCallback(
    (trimmed) => {
      if (trimmed === committedRef.current) return;
      committedRef.current = trimmed;
      setCommittedSearch(trimmed);
      onCommit();
    },
    [onCommit]
  );

  const setSearchInput = useCallback(
    (nextValue) => {
      setSearchInputState(nextValue);
      cancelTimer();
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        commitQuery(String(nextValue || '').trim());
      }, SEARCH_DEBOUNCE_MS);
    },
    [cancelTimer, commitQuery]
  );

  const clearSearch = useCallback(() => {
    cancelTimer();
    setSearchInputState('');
    commitQuery('');
  }, [cancelTimer, commitQuery]);

  return { searchInput, committedSearch, setSearchInput, clearSearch };
};

const reportFetchError = (err, refs, reqId, setError) => {
  if (!isActiveRequest(refs.mountedRef, refs.reqIdRef, reqId)) return;
  setError((err && err.message) || 'Failed to load course gradebook');
};

const finishGradebookFetch = (refs, reqId, setLoading) => {
  if (isActiveRequest(refs.mountedRef, refs.reqIdRef, reqId)) setLoading(false);
};

const runGradebookFetch = async (params, refs, setters) => {
  const reqId = ++refs.reqIdRef.current;
  setters.setLoading(true);
  setters.setError('');
  try {
    const res = await gradebookAPI.getCourseGradebook(params.courseId, {
      page: params.page,
      limit: DEFAULT_GRADEBOOK_LIMIT,
      search: params.search,
      sort: params.sort,
    });
    if (!isActiveRequest(refs.mountedRef, refs.reqIdRef, reqId)) return;
    const normalized = normalizeGradebookPayload(res);
    setters.setDataState({ courseId: params.courseId, payload: normalized });
    clampPageIfNeeded(params.page, normalized.pagination.totalPages, setters.setPage);
  } catch (err) {
    reportFetchError(err, refs, reqId, setters.setError);
  } finally {
    finishGradebookFetch(refs, reqId, setters.setLoading);
  }
};

const reportExportError = (err, mountedRef, setExportError) => {
  if (!mountedRef.current) return;
  setExportError((err && err.message) || 'Failed to export course gradebook');
};

const finalizeCsvExport = (refs, setExporting) => {
  refs.exportingRef.current = false;
  if (refs.mountedRef.current) setExporting(false);
};

const runCsvExport = async (courseId, courseTitle, refs, setters) => {
  if (refs.exportingRef.current) return;
  refs.exportingRef.current = true;
  setters.setExporting(true);
  setters.setExportError('');
  try {
    const fallback = buildFallbackCsvFilename(courseTitle);
    const { blob, filename } = await gradebookAPI.exportCourseGradebookCsv(courseId, fallback);
    if (refs.mountedRef.current) triggerBlobDownload(blob, filename);
  } catch (err) {
    reportExportError(err, refs.mountedRef, setters.setExportError);
  } finally {
    finalizeCsvExport(refs, setters.setExporting);
  }
};

const useGradebookExport = (courseId, isActive, mountedRef) => {
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const exportingRef = useRef(false);

  const exportCsv = useCallback(
    (courseTitle) => {
      if (!isActive) return;
      runCsvExport(courseId, courseTitle, { mountedRef, exportingRef }, { setExporting, setExportError });
    },
    [courseId, isActive, mountedRef]
  );

  const clearExportError = useCallback(() => setExportError(''), []);

  return { exportCsv, exporting, exportError, clearExportError };
};

const useGradebookFetchEffect = ({ isActive, courseId, page, search, sort, refreshKey, setPage, mountedRef }) => {
  const [dataState, setDataState] = useState({ courseId: '', payload: null });
  const [loading, setLoading] = useState(isActive);
  const [error, setError] = useState('');
  const reqIdRef = useRef(0);
  const [retryCount, setRetryCount] = useState(0);

  const fetchKey = `${courseId}:${page}:${search}:${sort}:${refreshKey}:${retryCount}`;

  useEffect(() => {
    if (!isActive) return;
    runGradebookFetch(
      { courseId, page, search, sort, fetchKey },
      { mountedRef, reqIdRef },
      { setLoading, setError, setDataState, setPage }
    );
  }, [isActive, courseId, page, search, sort, fetchKey, setPage, mountedRef]);

  const retry = useCallback(() => setRetryCount((prev) => prev + 1), []);
  const data = dataState.courseId === courseId ? dataState.payload : null;

  return { data, loading, error, retry };
};

const selectActiveQueryState = (isActive, query) => ({
  data: isActive ? query.data : null,
  loading: isActive ? query.loading : false,
  error: isActive ? query.error : '',
});

/**
 * Manages paginated instructor course gradebook fetches, debounced search, sorting, and CSV export.
 * Strictly inert (zero network requests) when enabled is false or courseId is empty.
 */
export const useCourseGradebook = ({ courseId, enabled = false, refreshVersion = '' }) => {
  const isActive = Boolean(enabled && courseId);
  const mountedRef = useMountedRef();
  const [page, setPage] = useState(1);
  const [sort, setSortState] = useState(DEFAULT_SORT);
  const resetToFirstPage = useCallback(() => setPage(1), []);
  const search = useDebouncedSearch(resetToFirstPage);
  const refreshKey = String(refreshVersion || '');

  const query = useGradebookFetchEffect({
    isActive,
    courseId,
    page,
    search: search.committedSearch,
    sort,
    refreshKey,
    setPage,
    mountedRef,
  });
  const exportState = useGradebookExport(courseId, isActive, mountedRef);
  const setSort = useCallback((nextSort) => {
    setSortState(resolveSortKey(nextSort));
    setPage(1);
  }, []);

  return {
    ...selectActiveQueryState(isActive, query),
    page,
    setPage,
    limit: DEFAULT_GRADEBOOK_LIMIT,
    searchInput: search.searchInput,
    setSearchInput: search.setSearchInput,
    committedSearch: search.committedSearch,
    clearSearch: search.clearSearch,
    sort,
    setSort,
    retry: query.retry,
    ...exportState,
  };
};
