/**
 * @file Hook that coordinates course detail, quiz, assignment, and student progress loading.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { coursesAPI } from '../../services/api';
import {
  useCourseAssignmentState,
  useCourseProgressState,
  useCourseQuizState,
} from './useCourseQuizzesProgress';

const isDeniedMessage = (msg) => msg.includes('enrolled') || msg.includes('access denied');

const isAccessDeniedError = (err) => {
  if (err?.status === 403) return true;
  return isDeniedMessage(String(err?.message || '').toLowerCase());
};

const extractCoursePayload = (res) => res?.course || res?.data || res;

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

const handleCourseLoadFailure = async ({
  err,
  id,
  scopeGen,
  scopeGenRef,
  coreActions,
  quizActions,
  assignmentActions,
  progressActions,
}) => {
  if (!isAccessDeniedError(err)) {
    coreActions.setError(err.message || 'Failed to fetch course details.');
    return;
  }
  coreActions.setAccessDenied(true);
  quizActions.clearOnDenied();
  assignmentActions.clearOnDenied();
  progressActions.clearOnDenied();
  // Fall back to the public overview endpoint so the enrollment gate can still display course metadata.
  await loadCourseOverviewFallback({ id, scopeGen, scopeGenRef, coreActions });
};

const executeCourseFetch = async ({
  id,
  scopeGenRef,
  activeCourseIdRef,
  coreActions,
  quizActions,
  assignmentActions,
  progressActions,
}) => {
  activeCourseIdRef.current = id;
  // Increment the generation token so responses from superseded course fetches are ignored.
  const scopeGen = ++scopeGenRef.current;
  coreActions.beginFetch();
  quizActions.resetForFetch();
  assignmentActions.resetForFetch();
  progressActions.bumpReqId();

  try {
    const courseData = await coursesAPI.getByIdFull(id);
    if (scopeGenRef.current !== scopeGen) return;
    coreActions.setCourse(extractCoursePayload(courseData));
    coreActions.setAccessDenied(false);
    quizActions.loadSafely(scopeGen);
    assignmentActions.loadSafely(scopeGen);
    await progressActions.refresh(scopeGen);
  } catch (err) {
    if (scopeGenRef.current !== scopeGen) return;
    await handleCourseLoadFailure({
      err,
      id,
      scopeGen,
      scopeGenRef,
      coreActions,
      quizActions,
      assignmentActions,
      progressActions,
    });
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

/**
 * Loads course detail, quizzes, assignments, and student progress with per-course ordering.
 *
 * @param {object} options Hook options.
 * @param {string} options.id Route course identifier.
 * @param {string|undefined} options.currentUserRole Authenticated user's role (`'student'` triggers progress loading).
 * @param {boolean} options.userLoading Delays fetching until auth identity resolves to avoid wrong-role access errors.
 * @returns {object} Course state, assessments, progress payload, load/error flags, and refresh/mutation callbacks.
 */
export const useCourseData = ({ id, currentUserRole, userLoading }) => {
  const scopeGenRef = useRef(0);
  const activeCourseIdRef = useRef(id);
  const core = useCourseCoreState();
  const quizState = useCourseQuizState(id, scopeGenRef, activeCourseIdRef);
  const assignmentState = useCourseAssignmentState(id, scopeGenRef, activeCourseIdRef);
  const progressState = useCourseProgressState(id, currentUserRole, scopeGenRef, activeCourseIdRef);

  useEffect(() => {
    activeCourseIdRef.current = id;
  }, [id]);

  const fetchCourseData = useCallback(
    () =>
      executeCourseFetch({
        id,
        scopeGenRef,
        activeCourseIdRef,
        coreActions: core.actions,
        quizActions: quizState.actions,
        assignmentActions: assignmentState.actions,
        progressActions: progressState.actions,
      }),
    [id, core.actions, quizState.actions, assignmentState.actions, progressState.actions]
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
    quizzesLoadFailed: quizState.quizzesLoadFailed,
    setQuizzesError: quizState.setQuizzesError,
    assignments: assignmentState.assignments,
    assignmentsLoaded: assignmentState.assignmentsLoaded,
    assignmentsError: assignmentState.assignmentsError,
    assignmentsLoadFailed: assignmentState.assignmentsLoadFailed,
    setAssignmentsError: assignmentState.setAssignmentsError,
    progressData: progressState.progressData,
    progressLoadFailed: progressState.progressLoadFailed,
    loading: core.loading,
    error: core.error,
    setError: core.setError,
    accessDenied: core.accessDenied,
    fetchCourseData,
    refreshQuizzes: quizState.refreshQuizzes,
    removeQuizById: quizState.removeQuizById,
    refreshAssignments: assignmentState.refreshAssignments,
    removeAssignmentById: assignmentState.removeAssignmentById,
    refreshProgress: progressState.refreshProgress,
  };
};
