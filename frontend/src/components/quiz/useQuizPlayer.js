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
  if (err.status === 409) {
    clearQuizDraft(attemptId);
    if (state.mountedRef.current) state.onError(err, { alreadyFinalized: true });
    return;
  }
  state.submittingRef.current = false;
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
 */
export const useQuizPlayer = ({ attempt, questions, serverNow, onSubmitted, onError, t }) => {
  const attemptId = attempt._id || attempt.id;
  const expiresAt = attempt.expiresAt || null;

  const [clockOffsetMs] = useState(() => computeClockOffsetMs(serverNow));
  const [initialDraft] = useState(() => pruneDraftToQuestions(loadQuizDraft(attemptId), questions));
  const [answers, setAnswers] = useState(initialDraft);
  const [showConfirm, setShowConfirm] = useState(false);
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
