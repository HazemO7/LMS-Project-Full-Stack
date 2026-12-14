import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { assignmentsAPI, progressAPI, quizzesAPI } from '../../services/api';

const normalizeArrayResponse = (res) => {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data)) return res.data;
  return [];
};

const isCurrentScopedReq = (scopeGenRef, reqIdRef, scopeGen, reqId) => {
  if (scopeGenRef.current !== scopeGen) return false;
  return reqIdRef.current === reqId;
};

const formatLoadError = (err, fallbackError) =>
  (err && err.message) || fallbackError;

const useScopedListState = ({ id, scopeGenRef, fetchFn, fallbackError }) => {
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const reqIdRef = useRef(0);

  const loadSafely = useCallback(
    async (scopeGen = scopeGenRef.current) => {
      const reqId = ++reqIdRef.current;
      try {
        const res = await fetchFn(id);
        if (!isCurrentScopedReq(scopeGenRef, reqIdRef, scopeGen, reqId)) return false;
        setItems(normalizeArrayResponse(res));
        setError('');
        setLoaded(true);
        return true;
      } catch (err) {
        if (!isCurrentScopedReq(scopeGenRef, reqIdRef, scopeGen, reqId)) return false;
        setError(formatLoadError(err, fallbackError));
        setLoaded(true);
        return false;
      }
    },
    [id, scopeGenRef, fetchFn, fallbackError]
  );

  const resetForFetch = useCallback(() => {
    reqIdRef.current += 1;
    setItems([]);
    setLoaded(false);
    setError('');
  }, []);

  const clearOnDenied = useCallback(() => {
    setItems([]);
    setLoaded(true);
    setError('');
  }, []);

  const removeById = useCallback((targetId) => {
    reqIdRef.current += 1;
    setItems((prev) => prev.filter((item) => (item._id || item.id) !== targetId));
  }, []);

  const refresh = useCallback(() => loadSafely(), [loadSafely]);

  const actions = useMemo(
    () => ({ loadSafely, resetForFetch, clearOnDenied }),
    [loadSafely, resetForFetch, clearOnDenied]
  );

  return { items, loaded, error, setError, removeById, refresh, actions };
};

/**
 * Manages course quiz list fetching, error state, and optimistic quiz deletion guards.
 */
export const useCourseQuizState = (id, scopeGenRef) => {
  const state = useScopedListState({
    id,
    scopeGenRef,
    fetchFn: quizzesAPI.listByCourse,
    fallbackError: 'Failed to load course quizzes',
  });

  return {
    quizzes: state.items,
    quizzesLoaded: state.loaded,
    quizzesError: state.error,
    setQuizzesError: state.setError,
    removeQuizById: state.removeById,
    refreshQuizzes: state.refresh,
    actions: state.actions,
  };
};

/**
 * Manages course assignment list fetching, error state, and optimistic deletion guards.
 */
export const useCourseAssignmentState = (id, scopeGenRef) => {
  const state = useScopedListState({
    id,
    scopeGenRef,
    fetchFn: assignmentsAPI.listByCourse,
    fallbackError: 'Failed to load course assignments',
  });

  return {
    assignments: state.items,
    assignmentsLoaded: state.loaded,
    assignmentsError: state.error,
    setAssignmentsError: state.setError,
    removeAssignmentById: state.removeById,
    refreshAssignments: state.refresh,
    actions: state.actions,
  };
};

/**
 * Manages serialized student progress fetches per course scope.
 */
export const useCourseProgressState = (id, currentUserRole, scopeGenRef) => {
  const [progressData, setProgressData] = useState(null);
  const progressReqIdRef = useRef(0);

  useEffect(() => {
    setProgressData(null);
  }, [id]);

  const bumpReqId = useCallback(() => {
    progressReqIdRef.current += 1;
  }, []);

  const clearOnDenied = useCallback(() => {
    setProgressData(null);
  }, []);

  const refresh = useCallback(
    async (scopeGen = scopeGenRef.current) => {
      const reqId = ++progressReqIdRef.current;
      if (currentUserRole !== 'student') {
        if (isCurrentScopedReq(scopeGenRef, progressReqIdRef, scopeGen, reqId)) {
          setProgressData(null);
        }
        return null;
      }
      const pData = await progressAPI.getCourseProgress(id).catch(() => null);
      if (!isCurrentScopedReq(scopeGenRef, progressReqIdRef, scopeGen, reqId)) return null;
      if (pData) setProgressData(pData);
      return pData;
    },
    [id, currentUserRole, scopeGenRef]
  );

  const actions = useMemo(() => ({ bumpReqId, clearOnDenied, refresh }), [bumpReqId, clearOnDenied, refresh]);
  return { progressData, refreshProgress: refresh, actions };
};
