import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

const loadCourseOverviewFallback = async ({ id, scopeGen, scopeGenRef, coreActions }) => {
  try {
    const basicData = await coursesAPI.getById(id);
    if (scopeGenRef.current !== scopeGen) return;
    coreActions.setCourse(basicData?.data || basicData);
  } catch {
    if (scopeGenRef.current === scopeGen) {
      coreActions.setError('Failed to load course overview.');
    }
  }
};

const executeCourseFetch = async ({ id, scopeGenRef, coreActions, quizActions, progressActions }) => {
  const scopeGen = ++scopeGenRef.current;
  coreActions.beginFetch();
  quizActions.resetForFetch();
  progressActions.bumpReqId();

  try {
    const courseData = await coursesAPI.getByIdFull(id);
    if (scopeGenRef.current !== scopeGen) return;
    coreActions.setCourse(extractCoursePayload(courseData));
    coreActions.setAccessDenied(false);
    quizActions.loadSafely(scopeGen);
    await progressActions.refresh(scopeGen);
  } catch (err) {
    if (scopeGenRef.current !== scopeGen) return;
    if (!isAccessDeniedError(err)) {
      coreActions.setError(err.message || 'Failed to fetch course details.');
    } else {
      coreActions.setAccessDenied(true);
      quizActions.clearOnDenied();
      await loadCourseOverviewFallback({ id, scopeGen, scopeGenRef, coreActions });
    }
  } finally {
    if (scopeGenRef.current === scopeGen) coreActions.setLoading(false);
  }
};

const useCourseCoreState = () => {
  const [course, setCourse] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [accessDenied, setAccessDenied] = useState(false);

  const beginFetch = useCallback(() => {
    setLoading(true);
    setError('');
  }, []);

  const actions = useMemo(
    () => ({ setCourse, setLoading, setError, setAccessDenied, beginFetch }),
    [beginFetch]
  );

  return { course, loading, error, accessDenied, setCourse, setError, actions };
};

const useCourseQuizState = (id, scopeGenRef) => {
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

const useCourseProgressState = (id, currentUserRole, scopeGenRef) => {
  const [progressData, setProgressData] = useState(null);
  const progressReqIdRef = useRef(0);

  const bumpReqId = useCallback(() => {
    progressReqIdRef.current += 1;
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

  const actions = useMemo(() => ({ bumpReqId, refresh }), [bumpReqId, refresh]);
  return { progressData, refreshProgress: refresh, actions };
};

/**
 * Loads course detail, quizzes, and student progress with per-course and per-request ordering.
 */
export const useCourseData = ({ id, currentUserRole, userLoading }) => {
  const scopeGenRef = useRef(0);
  const core = useCourseCoreState();
  const quizState = useCourseQuizState(id, scopeGenRef);
  const progressState = useCourseProgressState(id, currentUserRole, scopeGenRef);

  const fetchCourseData = useCallback(
    () =>
      executeCourseFetch({
        id,
        scopeGenRef,
        coreActions: core.actions,
        quizActions: quizState.actions,
        progressActions: progressState.actions,
      }),
    [id, core.actions, quizState.actions, progressState.actions]
  );

  useEffect(() => {
    if (!userLoading) fetchCourseData();
  }, [userLoading, fetchCourseData]);

  return {
    course: core.course,
    setCourse: core.setCourse,
    quizzes: quizState.quizzes,
    quizzesLoaded: quizState.quizzesLoaded,
    quizzesError: quizState.quizzesError,
    setQuizzesError: quizState.setQuizzesError,
    progressData: progressState.progressData,
    loading: core.loading,
    error: core.error,
    setError: core.setError,
    accessDenied: core.accessDenied,
    fetchCourseData,
    refreshQuizzes: quizState.refreshQuizzes,
    removeQuizById: quizState.removeQuizById,
    refreshProgress: progressState.refreshProgress,
  };
};
