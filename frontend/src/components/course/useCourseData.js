import { useCallback, useEffect, useRef, useState } from 'react';
import { coursesAPI, progressAPI, quizzesAPI } from '../../services/api';

const isDeniedMessage = (msg) => msg.includes('enrolled') || msg.includes('access denied');

const isAccessDeniedError = (err) => {
  if (err?.status === 403) return true;
  return isDeniedMessage(String(err?.message || '').toLowerCase());
};

const normalizeQuizList = (res) => {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data)) return res.data;
  return [];
};

const extractCoursePayload = (res) => res?.course || res?.data || res;

const isCurrentScopedReq = (scopeGenRef, reqIdRef, scopeGen, reqId) => {
  if (scopeGenRef.current !== scopeGen) return false;
  return reqIdRef.current === reqId;
};

/**
 * Loads course detail, quizzes, and student progress with per-course and per-request ordering.
 */
export const useCourseData = ({ id, currentUserRole, userLoading }) => {
  const [course, setCourse] = useState(null);
  const [quizzes, setQuizzes] = useState([]);
  const [quizzesLoaded, setQuizzesLoaded] = useState(false);
  const [quizzesError, setQuizzesError] = useState('');
  const [progressData, setProgressData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [accessDenied, setAccessDenied] = useState(false);

  const scopeGenRef = useRef(0);
  const quizReqIdRef = useRef(0);
  const progressReqIdRef = useRef(0);

  const loadOverviewFallback = useCallback(
    async (scopeGen) => {
      try {
        const basicData = await coursesAPI.getById(id);
        if (scopeGenRef.current !== scopeGen) return;
        setCourse(basicData?.data || basicData);
      } catch {
        if (scopeGenRef.current === scopeGen) setError('Failed to load course overview.');
      }
    },
    [id]
  );

  const loadQuizzesSafely = useCallback(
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
    [id]
  );

  const refreshQuizzes = useCallback(() => loadQuizzesSafely(), [loadQuizzesSafely]);

  const removeQuizById = useCallback((quizId) => {
    quizReqIdRef.current += 1;
    setQuizzes((prev) => prev.filter((q) => (q._id || q.id) !== quizId));
  }, []);

  const refreshProgress = useCallback(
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
    [id, currentUserRole]
  );

  const handleFetchFailure = useCallback(
    async (err, scopeGen) => {
      if (scopeGenRef.current !== scopeGen) return;
      if (!isAccessDeniedError(err)) {
        setError(err.message || 'Failed to fetch course details.');
        return;
      }
      setAccessDenied(true);
      setQuizzes([]);
      setQuizzesLoaded(true);
      setQuizzesError('');
      await loadOverviewFallback(scopeGen);
    },
    [loadOverviewFallback]
  );

  const fetchCourseData = useCallback(async () => {
    const scopeGen = ++scopeGenRef.current;
    quizReqIdRef.current += 1;
    progressReqIdRef.current += 1;

    setLoading(true);
    setError('');
    setQuizzes([]);
    setQuizzesLoaded(false);
    setQuizzesError('');

    try {
      const courseData = await coursesAPI.getByIdFull(id);
      if (scopeGenRef.current !== scopeGen) return;
      setCourse(extractCoursePayload(courseData));
      setAccessDenied(false);
      loadQuizzesSafely(scopeGen);
      await refreshProgress(scopeGen);
    } catch (err) {
      await handleFetchFailure(err, scopeGen);
    } finally {
      if (scopeGenRef.current === scopeGen) setLoading(false);
    }
  }, [id, loadQuizzesSafely, refreshProgress, handleFetchFailure]);

  useEffect(() => {
    if (!userLoading) fetchCourseData();
  }, [userLoading, fetchCourseData]);

  return {
    course,
    setCourse,
    quizzes,
    quizzesLoaded,
    quizzesError,
    setQuizzesError,
    progressData,
    loading,
    error,
    setError,
    accessDenied,
    fetchCourseData,
    refreshQuizzes,
    removeQuizById,
    refreshProgress,
  };
};
