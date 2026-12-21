/**
 * @file Orchestration hook for the quiz workspace: loads quiz details, resumes or reconciles
 * in-progress/expired attempts, manages history inspection, and synchronizes parent progress.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { quizzesAPI } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { clearQuizDraft } from './quizHelpers';

const TOAST_BY_OUTCOME = {
  expired: { key: 'quiz.toastExpired', variant: 'warning' },
  auto: { key: 'quiz.toastAutoSubmitted', variant: 'info' },
  passed: { key: 'quiz.toastPassed', variant: 'success' },
  submitted: { key: 'quiz.toastSubmitted', variant: 'info' },
};

const getSubmissionToast = (attempt, wasAutoSubmit) => {
  if (attempt.status === 'expired') return TOAST_BY_OUTCOME.expired;
  if (wasAutoSubmit) return TOAST_BY_OUTCOME.auto;
  if (attempt.passed) return TOAST_BY_OUTCOME.passed;
  return TOAST_BY_OUTCOME.submitted;
};

const isSubmittedRevealable = (latest, canReveal) => {
  if (!latest || !canReveal) return false;
  return latest.status === 'submitted';
};

// If an in-progress attempt lazily transitioned to expired on fetch, clear its local draft
// and reload the quiz detail so attemptsUsed, badges, and parent progress reflect finalization.
const resolveExpiredResumeState = async ({ detail, quizId, attemptData }) => {
  clearQuizDraft(detail.inProgressAttemptId);
  const refreshedRes = await quizzesAPI.getById(quizId);
  const refreshed = refreshedRes.data || refreshedRes;
  return {
    detail: refreshed,
    activeSession: null,
    selectedAttempt: attemptData.attempt || refreshed.attempts?.[0] || null,
    canRevealAnswers: Boolean(attemptData.canRevealAnswers ?? refreshed.canRevealAnswers),
    shouldRefreshParent: true,
  };
};

const consumeExpiredLatest = (latest) => {
  if (latest?.status !== 'expired') return false;
  clearQuizDraft(latest._id || latest.id);
  return true;
};

const resolveFinalizedState = async (detail) => {
  const latest = Array.isArray(detail.attempts) ? detail.attempts[0] : null;
  const expired = consumeExpiredLatest(latest);

  if (!isSubmittedRevealable(latest, detail.canRevealAnswers)) {
    return {
      detail,
      activeSession: null,
      selectedAttempt: latest,
      canRevealAnswers: Boolean(detail.canRevealAnswers),
      shouldRefreshParent: expired,
    };
  }
  const fullAttemptRes = await quizzesAPI.getAttempt(latest._id || latest.id);
  const fullData = fullAttemptRes.data || fullAttemptRes;
  return {
    detail,
    activeSession: null,
    selectedAttempt: fullData.attempt || latest,
    canRevealAnswers: Boolean(fullData.canRevealAnswers ?? detail.canRevealAnswers),
    shouldRefreshParent: expired,
  };
};

const resolveInitialStudentState = async ({ detail, quizId }) => {
  if (!detail.inProgressAttemptId) {
    return resolveFinalizedState(detail);
  }
  const attemptRes = await quizzesAPI.getAttempt(detail.inProgressAttemptId);
  const attemptData = attemptRes.data || attemptRes;
  if (attemptData.attempt?.status !== 'in_progress') {
    return resolveExpiredResumeState({ detail, quizId, attemptData });
  }
  return {
    detail,
    activeSession: {
      attempt: attemptData.attempt,
      questions: attemptData.questions || [],
      serverNow: attemptData.serverNow,
    },
    selectedAttempt: null,
    canRevealAnswers: false,
    shouldRefreshParent: false,
  };
};

/**
 * Orchestrates quiz detail loading, active-attempt auto-resume, history inspection, and submission.
 * @param {object} params - Hook parameters.
 * @param {string} params.quizId - Quiz identifier to load.
 * @param {boolean} params.isStudent - Enables attempt auto-resume and submission flows when true.
 * @param {number} params.refreshVersion - External reload counter bumped after modal edits.
 * @param {{onQuizStateChanged: Function, onRefreshProgress: Function}} params.actions - Parent callbacks.
 * @param {Function} params.t - Translation function.
 * @returns {object} Quiz workspace state, active session, selected attempt, and action handlers.
 */
export const useQuizWorkspace = ({ quizId, isStudent, refreshVersion, actions, t }) => {
  const { addToast } = useToast();
  const [quiz, setQuiz] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadError, setReloadError] = useState('');
  const [needsReconcile, setNeedsReconcile] = useState(false);
  const [activeSession, setActiveSession] = useState(null);
  const [selectedAttempt, setSelectedAttempt] = useState(null);
  const [canRevealAnswers, setCanRevealAnswers] = useState(false);
  const [loadingAttempt, setLoadingAttempt] = useState(false);
  const [startingAttempt, setStartingAttempt] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  const actionsRef = useRef(actions);
  const mountedRef = useRef(true);
  const detailReqIdRef = useRef(0);
  const selectReqIdRef = useRef(0);

  useEffect(() => {
    actionsRef.current = actions;
  }, [actions]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Separate request counters keep detail reloads and attempt-history switches from clobbering each other.
  const isCurrentDetailReq = (reqId) => mountedRef.current && detailReqIdRef.current === reqId;
  const isCurrentSelectReq = (reqId) => mountedRef.current && selectReqIdRef.current === reqId;

  const invalidateHistorySelection = useCallback(() => {
    selectReqIdRef.current += 1;
    setLoadingAttempt(false);
  }, []);

  const applyResolvedStudentState = (resolved) => {
    setQuiz(resolved.detail);
    setActiveSession(resolved.activeSession);
    setSelectedAttempt(resolved.selectedAttempt);
    setCanRevealAnswers(resolved.canRevealAnswers);
    setNeedsReconcile(false);
    if (resolved.shouldRefreshParent) {
      actionsRef.current.onQuizStateChanged();
      actionsRef.current.onRefreshProgress();
    }
  };

  const applyStaffDetailState = (detail) => {
    setQuiz(detail);
    setActiveSession(null);
    setSelectedAttempt(null);
    setNeedsReconcile(false);
  };

  const refreshQuizDetailSilently = useCallback(async () => {
    const reqId = ++detailReqIdRef.current;
    try {
      const res = await quizzesAPI.getById(quizId);
      if (!isCurrentDetailReq(reqId)) return;
      const detail = res.data || res;
      setQuiz(detail);
      if (detail.canRevealAnswers !== undefined) {
        setCanRevealAnswers(Boolean(detail.canRevealAnswers));
      }
    } catch {
      // Keep current attempt result visible if background refresh fails
    }
  }, [quizId]);

  const loadQuizWorkspace = useCallback(
    async (isCancelled) => {
      const reqId = ++detailReqIdRef.current;
      invalidateHistorySelection();
      setStartingAttempt(false);
      setLoading(true);
      setError('');
      setReloadError('');
      try {
        const res = await quizzesAPI.getById(quizId);
        const detail = res.data || res;
        if (isCancelled() || !isCurrentDetailReq(reqId)) return;
        if (!isStudent) {
          applyStaffDetailState(detail);
          return;
        }
        const resolved = await resolveInitialStudentState({ detail, quizId });
        if (!isCancelled() && isCurrentDetailReq(reqId)) applyResolvedStudentState(resolved);
      } catch (err) {
        if (!isCancelled() && isCurrentDetailReq(reqId)) {
          setReloadError(err.message || 'Failed to load quiz');
        }
      } finally {
        if (!isCancelled() && isCurrentDetailReq(reqId)) setLoading(false);
      }
    },
    [quizId, isStudent, invalidateHistorySelection]
  );

  useEffect(() => {
    let cancelled = false;
    loadQuizWorkspace(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [loadQuizWorkspace, refreshVersion, reloadTick]);

  const handleStartAttempt = async () => {
    const reqId = ++detailReqIdRef.current;
    invalidateHistorySelection();
    setStartingAttempt(true);
    setError('');
    setReloadError('');
    try {
      const res = await quizzesAPI.startAttempt(quizId);
      if (!isCurrentDetailReq(reqId)) return;
      const session = res.data || res;
      setActiveSession({
        attempt: session.attempt,
        questions: session.questions || [],
        serverNow: session.serverNow,
      });
      actionsRef.current.onQuizStateChanged();
    } catch (err) {
      if (isCurrentDetailReq(reqId)) setError(err.message || 'Failed to start quiz attempt');
    } finally {
      if (isCurrentDetailReq(reqId)) setStartingAttempt(false);
    }
  };

  const handleSelectAttempt = async (attemptId) => {
    const reqId = ++selectReqIdRef.current;
    setLoadingAttempt(true);
    setError('');
    try {
      const res = await quizzesAPI.getAttempt(attemptId);
      if (!isCurrentSelectReq(reqId)) return;
      const data = res.data || res;
      setSelectedAttempt(data.attempt);
      if (data.canRevealAnswers !== undefined) setCanRevealAnswers(Boolean(data.canRevealAnswers));
    } catch (err) {
      if (isCurrentSelectReq(reqId)) setError(err.message || 'Failed to load quiz attempt');
    } finally {
      if (isCurrentSelectReq(reqId)) setLoadingAttempt(false);
    }
  };

  const handleSubmitted = (result, { wasAutoSubmit }) => {
    // Bump request IDs so any earlier in-flight detail/history fetch cannot revert the newly submitted result.
    detailReqIdRef.current += 1;
    invalidateHistorySelection();
    setLoading(false);
    setStartingAttempt(false);
    const attempt = result.attempt || result;
    setActiveSession(null);
    setSelectedAttempt(attempt);
    setCanRevealAnswers(Boolean(result.canRevealAnswers));
    setNeedsReconcile(false);

    const toastMeta = getSubmissionToast(attempt, wasAutoSubmit);
    addToast(t(toastMeta.key, { pct: attempt.percentage ?? 0 }), toastMeta.variant);
    actionsRef.current.onQuizStateChanged();
    actionsRef.current.onRefreshProgress();
    refreshQuizDetailSilently();
  };

  const handlePlayerError = (err, { alreadyFinalized } = {}) => {
    setError(err.message || 'Failed to submit quiz attempt');
    if (!alreadyFinalized) return;
    detailReqIdRef.current += 1;
    invalidateHistorySelection();
    setActiveSession(null);
    setNeedsReconcile(true);
    actionsRef.current.onQuizStateChanged();
    actionsRef.current.onRefreshProgress();
    setReloadTick((prev) => prev + 1);
  };

  return {
    quiz,
    loading,
    error,
    setError,
    reloadError,
    needsReconcile,
    activeSession,
    selectedAttempt,
    canRevealAnswers,
    loadingAttempt,
    startingAttempt,
    retryLoad: () => setReloadTick((prev) => prev + 1),
    handleStartAttempt,
    handleSelectAttempt,
    handleSubmitted,
    handlePlayerError,
  };
};
