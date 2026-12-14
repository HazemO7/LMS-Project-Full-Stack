import { useCallback, useEffect, useRef, useState } from 'react';
import { quizzesAPI } from '../../services/api';
import {
  buildAnswersPayload,
  clearQuizDraft,
  computeClockOffsetMs,
  computeRemainingSeconds,
  findCrossedMilestone,
  loadQuizDraft,
  pruneDraftToQuestions,
  saveQuizDraft,
  toggleOptionSelection,
} from './quizHelpers';

const MILESTONE_KEY_MAP = {
  300: 'quiz.announce5m',
  60: 'quiz.announce1m',
  30: 'quiz.announce30s',
  0: 'quiz.announce0s',
};

const countAnsweredQuestions = (questions, answers) =>
  questions.filter((q) => {
    const qId = String(q._id || q.id);
    const selected = answers[qId];
    return Array.isArray(selected) && selected.length > 0;
  }).length;

const canTriggerAutoSubmit = ({ nextSec, autoSubmitted, submitting }) => {
  if (nextSec > 0 || autoSubmitted) return false;
  return !submitting;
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
  const [remainingSeconds, setRemainingSeconds] = useState(() =>
    computeRemainingSeconds(expiresAt, clockOffsetMs)
  );
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState('');

  const answersRef = useRef(initialDraft);
  const prevRemainingRef = useRef(remainingSeconds);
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

  const handleSubmitFailure = useCallback(
    (err, wasAutoSubmit) => {
      if (err.status === 409) {
        clearQuizDraft(attemptId);
        if (mountedRef.current) onError(err, { alreadyFinalized: true });
        return;
      }
      submittingRef.current = false;
      if (wasAutoSubmit && autoRetriesLeftRef.current > 0) {
        autoRetriesLeftRef.current -= 1;
        autoSubmittedRef.current = false;
      }
      if (!mountedRef.current) return;
      setSubmitting(false);
      setError(err.message || 'Failed to submit quiz attempt');
    },
    [attemptId, onError]
  );

  const executeSubmit = useCallback(
    async (wasAutoSubmit) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setSubmitting(true);
      setShowConfirm(false);
      setError('');

      try {
        const payload = buildAnswersPayload(questions, answersRef.current);
        const res = await quizzesAPI.submitAttempt(attemptId, payload);
        clearQuizDraft(attemptId);
        if (mountedRef.current) onSubmitted(res.data || res, { wasAutoSubmit });
      } catch (err) {
        handleSubmitFailure(err, wasAutoSubmit);
      }
    },
    [attemptId, questions, onSubmitted, handleSubmitFailure]
  );

  useEffect(() => {
    if (!expiresAt) return undefined;

    const announceIfCrossed = (prevSec, nextSec) => {
      const crossed = findCrossedMilestone(prevSec, nextSec);
      const key = crossed === null ? null : MILESTONE_KEY_MAP[crossed];
      if (key) setLiveAnnouncement(t(key));
    };

    const handleTick = () => {
      if (!mountedRef.current) return;
      const nextSec = computeRemainingSeconds(expiresAt, clockOffsetMs);
      announceIfCrossed(prevRemainingRef.current, nextSec);
      prevRemainingRef.current = nextSec;
      setRemainingSeconds(nextSec);

      const ready = canTriggerAutoSubmit({
        nextSec,
        autoSubmitted: autoSubmittedRef.current,
        submitting: submittingRef.current,
      });
      if (!ready) return;
      autoSubmittedRef.current = true;
      setLiveAnnouncement(t('quiz.announce0s'));
      executeSubmit(true);
    };

    const immediateTimer =
      computeRemainingSeconds(expiresAt, clockOffsetMs) <= 0
        ? window.setTimeout(handleTick, 0)
        : null;
    const intervalId = window.setInterval(handleTick, 500);

    return () => {
      if (immediateTimer !== null) window.clearTimeout(immediateTimer);
      window.clearInterval(intervalId);
    };
  }, [expiresAt, clockOffsetMs, executeSubmit, t]);

  const selectOption = useCallback(
    (questionId, optionId, questionType) => {
      if (submittingRef.current) return;
      const current = answersRef.current[questionId];
      const nextAnswers = {
        ...answersRef.current,
        [questionId]: toggleOptionSelection(current, optionId, questionType),
      };
      answersRef.current = nextAnswers;
      setAnswers(nextAnswers);
      saveQuizDraft(attemptId, nextAnswers);
    },
    [attemptId]
  );

  const answeredCount = countAnsweredQuestions(questions, answers);

  return {
    answers,
    remainingSeconds,
    liveAnnouncement,
    submitting,
    showConfirm,
    setShowConfirm,
    error,
    setError,
    answeredCount,
    unansweredCount: Math.max(0, questions.length - answeredCount),
    draftRestored: Object.keys(initialDraft).length > 0,
    selectOption,
    executeSubmit,
  };
};
