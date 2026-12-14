import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Clock, PaperPlaneTilt } from '@phosphor-icons/react';
import { quizzesAPI } from '../../services/api';
import { AlertBanner } from '../ui/AlertBanner';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import {
  buildAnswersPayload,
  clearQuizDraft,
  computeClockOffsetMs,
  computeRemainingSeconds,
  findCrossedMilestone,
  formatCountdown,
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

const QuestionPromptCard = ({
  question,
  qIndex,
  selectedIds,
  disabled,
  onSelectOption,
  formatCount,
  t,
}) => {
  const qId = String(question._id || question.id);
  const inputType = question.type === 'multiple_choice' ? 'checkbox' : 'radio';
  const selectedSet = new Set((selectedIds || []).map(String));

  return (
    <fieldset className="rounded-xl border border-[#99F6E4] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CCFBF1] pb-3">
        <legend className="font-display text-sm font-semibold text-[#0D2E2F]">
          <span className="me-2 font-mono-tabular text-[#0F766E]">
            {t('quiz.questionNum', { num: qIndex + 1 })}
          </span>
          <bdi>{question.prompt}</bdi>
        </legend>
        <div className="flex items-center gap-2 text-xs">
          <span className="rounded bg-[#E6F7F5] px-2 py-0.5 font-medium text-[#0F766E]">
            {question.type === 'multiple_choice'
              ? t('quiz.selectMultipleHint')
              : t('quiz.selectOneHint')}
          </span>
          <span dir="ltr" className="font-mono-tabular font-semibold text-[#0D2E2F]">
            {formatCount(question.points ?? 1, 'point')}
          </span>
        </div>
      </div>

      <div className="mt-3 space-y-2">
        {(question.options || []).map((opt) => {
          const optId = String(opt._id || opt.id);
          const checked = selectedSet.has(optId);
          return (
            <label
              key={optId}
              className={`flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-2.5 text-sm transition-colors ${
                checked
                  ? 'border-[#0F766E] bg-[#CCFBF1]/60 font-medium text-[#0B3B3C]'
                  : 'border-[#CCFBF1] bg-[#F0FDFA] text-[#335C5D] hover:bg-[#E6F7F5]'
              }`}
            >
              <input
                type={inputType}
                name={`attempt-question-${qId}`}
                checked={checked}
                disabled={disabled}
                onChange={() => onSelectOption(qId, optId, question.type)}
                className="h-4 w-4 shrink-0 accent-[#0F766E]"
              />
              <span className="flex-1 text-start">
                <bdi>{opt.text}</bdi>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
};

const PlayerHeaderBar = ({ quiz, attempt, remainingSeconds, answeredCount, totalQuestions, t }) => {
  const isLowTime = typeof remainingSeconds === 'number' && remainingSeconds <= 60;

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#CCFBF1] pb-5">
      <div className="min-w-0 flex-1 text-start">
        <span className="inline-block rounded-md bg-[#CCFBF1] px-2.5 py-0.5 font-mono-tabular text-xs font-semibold text-[#0F766E]">
          {t('quiz.attemptBadge', { num: attempt.attemptNumber })}
        </span>
        <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-[#0D2E2F]">
          <bdi>{quiz.title}</bdi>
        </h2>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3 py-2 text-xs">
          <span className="text-[#4A6F70]">{t('quiz.answeredLabel')}: </span>
          <span dir="ltr" className="font-mono-tabular font-semibold text-[#0D2E2F]">
            {answeredCount}/{totalQuestions}
          </span>
        </div>

        {attempt.expiresAt ? (
          <div
            className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-semibold ${
              isLowTime
                ? 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'
                : 'border-[#99F6E4] bg-[#E6F7F5] text-[#0D2E2F]'
            }`}
          >
            <Clock size={16} weight="bold" aria-hidden="true" />
            <span dir="ltr" className="font-mono-tabular">
              {formatCountdown(remainingSeconds)}
            </span>
          </div>
        ) : (
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3 py-2 text-xs font-medium text-[#335C5D]">
            <Clock size={15} aria-hidden="true" />
            {t('quiz.untimedShort')}
          </div>
        )}
      </div>
    </div>
  );
};

export const QuizPlayer = ({
  quiz,
  attempt,
  questions = [],
  serverNow,
  onSubmitted,
  onError,
  t,
  formatCount,
  tServer,
}) => {
  const attemptId = attempt._id || attempt.id;
  const [clockOffsetMs] = useState(() => computeClockOffsetMs(serverNow));
  const [initialDraft] = useState(() => pruneDraftToQuestions(loadQuizDraft(attemptId), questions));
  const [answers, setAnswers] = useState(initialDraft);
  const [remainingSeconds, setRemainingSeconds] = useState(() =>
    computeRemainingSeconds(attempt.expiresAt, clockOffsetMs)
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
        if (mountedRef.current) {
          onSubmitted(res.data || res, { wasAutoSubmit });
        }
      } catch (err) {
        if (err.status === 409) {
          clearQuizDraft(attemptId);
          if (mountedRef.current) {
            onError(err, { alreadyFinalized: true });
          }
          return;
        }
        submittingRef.current = false;
        if (wasAutoSubmit && autoRetriesLeftRef.current > 0) {
          autoRetriesLeftRef.current -= 1;
          autoSubmittedRef.current = false;
        }
        if (mountedRef.current) {
          setSubmitting(false);
          setError(err.message || 'Failed to submit quiz attempt');
        }
      }
    },
    [attemptId, questions, onSubmitted, onError]
  );

  useEffect(() => {
    if (!attempt.expiresAt) return undefined;

    const handleTick = () => {
      const nextSec = computeRemainingSeconds(attempt.expiresAt, clockOffsetMs);
      const crossed = findCrossedMilestone(prevRemainingRef.current, nextSec);
      prevRemainingRef.current = nextSec;
      setRemainingSeconds(nextSec);

      if (crossed !== null && MILESTONE_KEY_MAP[crossed]) {
        setLiveAnnouncement(t(MILESTONE_KEY_MAP[crossed]));
      }
      if (nextSec <= 0 && !autoSubmittedRef.current && !submittingRef.current) {
        autoSubmittedRef.current = true;
        setLiveAnnouncement(t('quiz.announce0s'));
        executeSubmit(true);
      }
    };

    if (computeRemainingSeconds(attempt.expiresAt, clockOffsetMs) <= 0 && !autoSubmittedRef.current) {
      const immediateTimer = window.setTimeout(() => {
        if (!mountedRef.current || autoSubmittedRef.current || submittingRef.current) return;
        autoSubmittedRef.current = true;
        setLiveAnnouncement(t('quiz.announce0s'));
        executeSubmit(true);
      }, 0);
      return () => window.clearTimeout(immediateTimer);
    }

    const intervalId = window.setInterval(handleTick, 500);
    return () => window.clearInterval(intervalId);
  }, [attempt.expiresAt, clockOffsetMs, executeSubmit, t]);

  const handleSelectOption = (questionId, optionId, questionType) => {
    if (submitting || submittingRef.current) return;
    const nextAnswers = {
      ...answersRef.current,
      [questionId]: toggleOptionSelection(answersRef.current[questionId], optionId, questionType),
    };
    answersRef.current = nextAnswers;
    setAnswers(nextAnswers);
    saveQuizDraft(attemptId, nextAnswers);
  };

  const answeredCount = questions.filter((q) => {
    const qId = String(q._id || q.id);
    return Array.isArray(answers[qId]) && answers[qId].length > 0;
  }).length;
  const unansweredCount = Math.max(0, questions.length - answeredCount);
  const draftRestored = Object.keys(initialDraft).length > 0;

  return (
    <div className="space-y-6">
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      <PlayerHeaderBar
        quiz={quiz}
        attempt={attempt}
        remainingSeconds={remainingSeconds}
        answeredCount={answeredCount}
        totalQuestions={questions.length}
        t={t}
      />

      {draftRestored && (
        <AlertBanner variant="info">{t('quiz.draftRestoredNotice')}</AlertBanner>
      )}

      {error && (
        <AlertBanner variant="error" onDismiss={() => setError('')}>
          {tServer(error)}
        </AlertBanner>
      )}

      <div className="space-y-4">
        {questions.map((question, qIndex) => {
          const qId = String(question._id || question.id);
          return (
            <QuestionPromptCard
              key={qId}
              question={question}
              qIndex={qIndex}
              selectedIds={answers[qId]}
              disabled={submitting}
              onSelectOption={handleSelectOption}
              formatCount={formatCount}
              t={t}
            />
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#CCFBF1] pt-5">
        <p className="text-xs text-[#4A6F70]">
          <span dir="ltr" className="font-mono-tabular font-semibold text-[#0D2E2F]">
            {answeredCount}/{questions.length}
          </span>{' '}
          {t('quiz.questionsAnsweredSummary')}
        </p>

        <button
          type="button"
          disabled={submitting}
          onClick={() => setShowConfirm(true)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0F766E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#115E59] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488] disabled:opacity-60"
        >
          <PaperPlaneTilt size={16} weight="bold" aria-hidden="true" />
          {submitting ? t('quiz.submittingAttempt') : t('quiz.submitAttemptBtn')}
        </button>
      </div>

      <ConfirmDialog
        open={showConfirm}
        onClose={() => !submitting && setShowConfirm(false)}
        onConfirm={() => executeSubmit(false)}
        loading={submitting}
        danger={false}
        title={t('quiz.confirmSubmitTitle')}
        message={
          unansweredCount > 0
            ? t('quiz.confirmSubmitUnansweredMsg', { count: unansweredCount })
            : t('quiz.confirmSubmitMsg')
        }
        confirmLabel={t('quiz.submitAttemptBtn')}
      />
    </div>
  );
};
