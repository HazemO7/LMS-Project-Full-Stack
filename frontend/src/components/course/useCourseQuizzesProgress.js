/**
 * @file Scoped state hooks for course quizzes, assignments, and student progress with stale-response guards.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { assignmentsAPI, progressAPI, quizzesAPI } from '../../services/api';

const normalizeArrayResponse = (res) => {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data)) return res.data;
  return [];
};

const getItemId = (item) => item._id || item.id;

const filterDeletedItems = (list, deletedIds) => {
  if (deletedIds.size === 0) return list;
  return list.filter((item) => !deletedIds.has(getItemId(item)));
};

const isActiveCourseScope = (activeCourseIdRef, id) => {
  if (!activeCourseIdRef) return true;
  return activeCourseIdRef.current === id;
};

// Reject responses if the user switched courses, started a new course scope, or issued a newer list request.
const isCurrentScopedReq = ({ scopeGenRef, reqIdRef, activeCourseIdRef, scopeGen, reqId, id }) => {
  if (!isActiveCourseScope(activeCourseIdRef, id)) return false;
  if (scopeGenRef.current !== scopeGen) return false;
  return reqIdRef.current === reqId;
};

const formatLoadError = (err, fallbackError) =>
  (err && err.message) || fallbackError;

const runScopedListFetch = async ({
  id,
  scopeGen,
  scopeGenRef,
  activeCourseIdRef,
  reqIdRef,
  deletedIdsRef,
  fetchFn,
  fallbackError,
  setters,
}) => {
  if (!isActiveCourseScope(activeCourseIdRef, id)) return false;
  const reqId = ++reqIdRef.current;
  const scopeCheck = { scopeGenRef, reqIdRef, activeCourseIdRef, scopeGen, reqId, id };
  try {
    const res = await fetchFn(id);
    if (!isCurrentScopedReq(scopeCheck)) return false;
    setters.setItems(filterDeletedItems(normalizeArrayResponse(res), deletedIdsRef.current));
    setters.setError('');
    setters.setLoadFailed(false);
    setters.setLoaded(true);
    return true;
  } catch (err) {
    if (!isCurrentScopedReq(scopeCheck)) return false;
    setters.setError(formatLoadError(err, fallbackError));
    setters.setLoadFailed(true);
    setters.setLoaded(true);
    return false;
  }
};

const useScopedListState = ({ id, scopeGenRef, activeCourseIdRef, fetchFn, fallbackError }) => {
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  const reqIdRef = useRef(0);
  const deletedIdsRef = useRef(new Set());

  const loadSafely = useCallback(
    (scopeGen = scopeGenRef.current) =>
      runScopedListFetch({
        id,
        scopeGen,
        scopeGenRef,
        activeCourseIdRef,
        reqIdRef,
        deletedIdsRef,
        fetchFn,
        fallbackError,
        setters: { setItems, setError, setLoadFailed, setLoaded },
      }),
    [id, scopeGenRef, activeCourseIdRef, fetchFn, fallbackError]
  );

  const resetForFetch = useCallback(() => {
    deletedIdsRef.current.clear();
    reqIdRef.current += 1;
    setItems([]);
    setLoaded(false);
    setError('');
    setLoadFailed(false);
  }, []);

  const clearOnDenied = useCallback(() => {
    deletedIdsRef.current.clear();
    setItems([]);
    setLoaded(true);
    setError('');
    setLoadFailed(false);
  }, []);

  // Remember optimistically removed IDs so an in-flight refetch cannot resurrect deleted items.
  const removeById = useCallback((targetId) => {
    deletedIdsRef.current.add(targetId);
    setItems((prev) => prev.filter((item) => getItemId(item) !== targetId));
  }, []);

  const refresh = useCallback(() => loadSafely(), [loadSafely]);

  const actions = useMemo(
    () => ({ loadSafely, resetForFetch, clearOnDenied }),
    [loadSafely, resetForFetch, clearOnDenied]
  );

  return { items, loaded, error, loadFailed, setError, removeById, refresh, actions };
};

/**
 * Manages course quiz list fetching, error state, and optimistic quiz deletion guards.
 *
 * @param {string} id Course identifier.
 * @param {{ current: number }} scopeGenRef Shared course-fetch generation counter.
 * @param {{ current: string }|null} [activeCourseIdRef=null] Ref tracking the currently mounted course ID.
 * @returns {object} Quiz list state, error helpers, optimistic removal, refresh callback, and internal actions.
 */
export const useCourseQuizState = (id, scopeGenRef, activeCourseIdRef = null) => {
  const state = useScopedListState({
    id,
    scopeGenRef,
    activeCourseIdRef,
    fetchFn: quizzesAPI.listByCourse,
    fallbackError: 'Failed to load course quizzes',
  });

  return {
    quizzes: state.items,
    quizzesLoaded: state.loaded,
    quizzesError: state.error,
    quizzesLoadFailed: state.loadFailed,
    setQuizzesError: state.setError,
    removeQuizById: state.removeById,
    refreshQuizzes: state.refresh,
    actions: state.actions,
  };
};

/**
 * Manages course assignment list fetching, error state, and optimistic deletion guards.
 *
 * @param {string} id Course identifier.
 * @param {{ current: number }} scopeGenRef Shared course-fetch generation counter.
 * @param {{ current: string }|null} [activeCourseIdRef=null] Ref tracking the currently mounted course ID.
 * @returns {object} Assignment list state, error helpers, optimistic removal, refresh callback, and internal actions.
 */
export const useCourseAssignmentState = (id, scopeGenRef, activeCourseIdRef = null) => {
  const state = useScopedListState({
    id,
    scopeGenRef,
    activeCourseIdRef,
    fetchFn: assignmentsAPI.listByCourse,
    fallbackError: 'Failed to load course assignments',
  });

  return {
    assignments: state.items,
    assignmentsLoaded: state.loaded,
    assignmentsError: state.error,
    assignmentsLoadFailed: state.loadFailed,
    setAssignmentsError: state.setError,
    removeAssignmentById: state.removeById,
    refreshAssignments: state.refresh,
    actions: state.actions,
  };
};

const applyProgressResult = (pData, setters) => {
  if (pData) {
    setters.setProgressData(pData);
    setters.setProgressLoadFailed(false);
    return;
  }
  setters.setProgressLoadFailed(true);
};

const runProgressFetch = async ({
  id,
  currentUserRole,
  scopeGen,
  scopeGenRef,
  activeCourseIdRef,
  progressReqIdRef,
  setProgressData,
  setProgressLoadFailed,
}) => {
  if (!isActiveCourseScope(activeCourseIdRef, id)) return null;
  const reqId = ++progressReqIdRef.current;
  const scopeCheck = { scopeGenRef, reqIdRef: progressReqIdRef, activeCourseIdRef, scopeGen, reqId, id };
  if (currentUserRole !== 'student') {
    if (isCurrentScopedReq(scopeCheck)) {
      setProgressData(null);
      setProgressLoadFailed(false);
    }
    return null;
  }
  const pData = await progressAPI.getCourseProgress(id).catch(() => null);
  if (!isCurrentScopedReq(scopeCheck)) return null;
  applyProgressResult(pData, { setProgressData, setProgressLoadFailed });
  return pData;
};

/**
 * Manages serialized student progress fetches per course scope.
 *
 * @param {string} id Course identifier.
 * @param {string|undefined} currentUserRole Current user's role; non-students clear progress without requesting it.
 * @param {{ current: number }} scopeGenRef Shared course-fetch generation counter.
 * @param {{ current: string }|null} [activeCourseIdRef=null] Ref tracking the currently mounted course ID.
 * @returns {object} Progress payload, failure flag, refresh callback, and internal actions.
 */
export const useCourseProgressState = (
  id,
  currentUserRole,
  scopeGenRef,
  activeCourseIdRef = null
) => {
  const [progressData, setProgressData] = useState(null);
  const [progressLoadFailed, setProgressLoadFailed] = useState(false);
  const progressReqIdRef = useRef(0);

  useEffect(() => {
    setProgressData(null);
    setProgressLoadFailed(false);
  }, [id]);

  const bumpReqId = useCallback(() => {
    progressReqIdRef.current += 1;
  }, []);

  const clearOnDenied = useCallback(() => {
    setProgressData(null);
    setProgressLoadFailed(false);
  }, []);

  const refresh = useCallback(
    (scopeGen = scopeGenRef.current) =>
      runProgressFetch({
        id,
        currentUserRole,
        scopeGen,
        scopeGenRef,
        activeCourseIdRef,
        progressReqIdRef,
        setProgressData,
        setProgressLoadFailed,
      }),
    [id, currentUserRole, scopeGenRef, activeCourseIdRef]
  );

  const actions = useMemo(() => ({ bumpReqId, clearOnDenied, refresh }), [bumpReqId, clearOnDenied, refresh]);
  return { progressData, progressLoadFailed, refreshProgress: refresh, actions };
};
