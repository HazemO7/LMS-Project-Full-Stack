import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { progressAPI, quizzesAPI } from '../../services/api';

const normalizeQuizList = (res) => {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data)) return res.data;
  return [];
};

const isCurrentScopedReq = (scopeGenRef, reqIdRef, scopeGen, reqId) => {
  if (scopeGenRef.current !== scopeGen) return false;
  return reqIdRef.current === reqId;
};

/**
 * Manages course quiz list fetching, error state, and optimistic quiz deletion guards.
 */
export const useCourseQuizState = (id, scopeGenRef) => {
  const [quizzes, setQuizzes] = useState([]);
  const [quizzesLoaded, setQuizzesLoaded] = useState(false);
  const [quizzesError, setQuizzesError] = useState('');
  const quizReqIdRef = useRef(0);

  const loadSafely = useCallback(
    async (scopeGen = scopeGenRef.current) => {
      const reqId = ++quizReqIdRef.current;
      try {
        const qRes = await quizzesAPI.listByCourse(id);
        if (!isCurrentScopedReq(scopeGenRef, quizReqIdRef, scopeGen, reqId)) return false;
        setQuizzes(normalizeQuizList(qRes));
        setQuizzesError('');
        setQuizzesLoaded(true);
        return true;
      } catch (err) {
        if (!isCurrentScopedReq(scopeGenRef, quizReqIdRef, scopeGen, reqId)) return false;
        setQuizzesError(err?.message || 'Failed to load course quizzes');
        setQuizzesLoaded(true);
        return false;
      }
    },
    [id, scopeGenRef]
  );

  const resetForFetch = useCallback(() => {
    quizReqIdRef.current += 1;
    setQuizzes([]);
    setQuizzesLoaded(false);
    setQuizzesError('');
  }, []);

  const clearOnDenied = useCallback(() => {
    setQuizzes([]);
    setQuizzesLoaded(true);
    setQuizzesError('');
  }, []);

  const removeQuizById = useCallback((quizId) => {
    quizReqIdRef.current += 1;
    setQuizzes((prev) => prev.filter((q) => (q._id || q.id) !== quizId));
  }, []);

  const refreshQuizzes = useCallback(() => loadSafely(), [loadSafely]);

  const actions = useMemo(
    () => ({ loadSafely, resetForFetch, clearOnDenied }),
    [loadSafely, resetForFetch, clearOnDenied]
  );

  return { quizzes, quizzesLoaded, quizzesError, setQuizzesError, removeQuizById, refreshQuizzes, actions };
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
