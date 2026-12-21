/**
 * @file Quiz player state hook coordinating server-calibrated countdown,
 * `sessionStorage` draft persistence, bounded auto-submit retries, and 409 finalization handling.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { quizzesAPI } from '../../services/api';
import {
  buildAnswersPayload,
  clearQuizDraft,
  computeClockOffsetMs,
  loadQuizDraft,
  pruneDraftToQuestions,
  saveQuizDraft,
  toggleOptionSelection,
} from './quizHelpers';
import { useQuizCountdown } from './useQuizCountdown';

const countAnsweredQuestions = (questions, answers) =>
  questions.filter((q) => {
    const qId = String(q._id || q.id);
    const selected = answers[qId];
    return Array.isArray(selected) && selected.length > 0;
  }).length;

const applySubmitFailure = ({ err, wasAutoSubmit, attemptId, state }) => {
  // HTTP 409 means the attempt was already finalized/expired on the server; clear draft and reconcile.
  if (err.status === 409) {
    clearQuizDraft(attemptId);
    if (state.mountedRef.current) state.onError(err, { alreadyFinalized: true });
    return;
  }
  state.submittingRef.current = false;
  // Cap automatic expiry retries to avoid hammering the API during prolonged network outages.
  if (wasAutoSubmit && state.autoRetriesLeftRef.current > 0) {
    state.autoRetriesLeftRef.current -= 1;
    state.autoSubmittedRef.current = false;
  }
  if (!state.mountedRef.current) return;
  state.setSubmitting(false);
  state.setError(err.message || 'Failed to submit quiz attempt');
};

const useQuizSubmission = ({ attemptId, questions, answersRef, onSubmitted, onError }) => {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const submittingRef = useRef(false);
  const autoSubmittedRef = useRef(false);
  const autoRetriesLeftRef = useRef(2);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const executeSubmit = useCallback(
    async (wasAutoSubmit) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setSubmitting(true);
      setError('');

      try {
        const payload = buildAnswersPayload(questions, answersRef.current);
        const res = await quizzesAPI.submitAttempt(attemptId, payload);
        clearQuizDraft(attemptId);
        if (mountedRef.current) onSubmitted(res.data || res, { wasAutoSubmit });
      } catch (err) {
        applySubmitFailure({
          err,
          wasAutoSubmit,
          attemptId,
          state: { mountedRef, onError, submittingRef, autoRetriesLeftRef, autoSubmittedRef, setSubmitting, setError },
        });
      }
    },
    [attemptId, questions, answersRef, onSubmitted, onError]
  );

  const timerControls = useMemo(
    () => ({ submittingRef, autoSubmittedRef, executeSubmit }),
    [executeSubmit]
  );

  return { submitting, error, setError, submittingRef, executeSubmit, timerControls };
};

/**
 * Manages calibrated quiz countdown, sessionStorage draft persistence, and single-shot submission.
 * @param {object} params - Hook parameters.
 * @param {object} params.attempt - Active quiz attempt (`_id`/`id`, `expiresAt`).
 * @param {Array<object>} params.questions - Server-ordered attempt question snapshot.
 * @param {string} [params.serverNow] - Server timestamp used once to compute clock offset.
 * @param {Function} params.onSubmitted - Invoked with `(result, { wasAutoSubmit })` on success.
 * @param {Function} params.onError - Invoked with `(err, { alreadyFinalized })` on 409 conflict.
 * @param {Function} params.t - Translation function.
 * @returns {object} Answers map, timer state, announcement, counts, draft notice flag, and actions.
 */
export const useQuizPlayer = ({ attempt, questions, serverNow, onSubmitted, onError, t }) => {
  const attemptId = attempt._id || attempt.id;
  const expiresAt = attempt.expiresAt || null;

  // Snapshot clock offset once per attempt mount so subsequent renders do not re-drift against Date.now().
  const [clockOffsetMs] = useState(() => computeClockOffsetMs(serverNow));
  const [initialDraft] = useState(() => pruneDraftToQuestions(loadQuizDraft(attemptId), questions));
  const [answers, setAnswers] = useState(initialDraft);
  const [showConfirm, setShowConfirm] = useState(false);
  // Mirror answers in a ref so timer-driven auto-submit and rapid clicks never read stale closures.
  const answersRef = useRef(initialDraft);

  const submission = useQuizSubmission({ attemptId, questions, answersRef, onSubmitted, onError });
  const countdown = useQuizCountdown({
    expiresAt,
    clockOffsetMs,
    submission: submission.timerControls,
    t,
  });

  const { executeSubmit } = submission;
  const submitAttempt = useCallback(
    (wasAutoSubmit) => {
      setShowConfirm(false);
      return executeSubmit(wasAutoSubmit);
    },
    [executeSubmit]
  );

  const selectOption = useCallback(
    (questionId, optionId, questionType) => {
      if (submission.submittingRef.current) return;
      const nextAnswers = {
        ...answersRef.current,
        [questionId]: toggleOptionSelection(answersRef.current[questionId], optionId, questionType),
      };
      answersRef.current = nextAnswers;
      setAnswers(nextAnswers);
      saveQuizDraft(attemptId, nextAnswers);
    },
    [attemptId, submission.submittingRef]
  );

  const answeredCount = countAnsweredQuestions(questions, answers);

  return {
    answers,
    remainingSeconds: countdown.remainingSeconds,
    liveAnnouncement: countdown.liveAnnouncement,
    submitting: submission.submitting,
    showConfirm,
    setShowConfirm,
    error: submission.error,
    setError: submission.setError,
    answeredCount,
    unansweredCount: Math.max(0, questions.length - answeredCount),
    draftRestored: Object.keys(initialDraft).length > 0,
    selectOption,
    executeSubmit: submitAttempt,
  };
};
