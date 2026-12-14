import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Lock,
  PencilSimple,
  Play,
  Trash,
} from '@phosphor-icons/react';
import { quizzesAPI } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { AlertBanner } from '../ui/AlertBanner';
import { QuizPlayer } from './QuizPlayer';
import { QuizResultsPanel } from './QuizResultsPanel';
import { clearQuizDraft } from './quizHelpers';

const QuizMetadataStrip = ({ quiz, formatCount, t }) => {
  const timeText = quiz.timeLimitMinutes
    ? formatCount(quiz.timeLimitMinutes, 'minute')
    : t('quiz.untimedShort');
  const attemptsText =
    (quiz.maxAttempts ?? 0) > 0
      ? formatCount(quiz.maxAttempts, 'attempt')
      : t('quiz.unlimitedAttempts');

  return (
    <div className="flex flex-wrap gap-2 text-xs">
      <span className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3 py-1.5 font-medium text-[#0D2E2F]">
        {formatCount(quiz.questionCount ?? quiz.questions?.length ?? 0, 'question')}
      </span>
      <span className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3 py-1.5 font-medium text-[#0D2E2F]">
        {formatCount(quiz.totalPoints ?? 0, 'point')}
      </span>
      <span className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3 py-1.5 font-medium text-[#0D2E2F]">
        {timeText}
      </span>
      <span className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3 py-1.5 font-medium text-[#0D2E2F]">
        {t('quiz.passingThresholdLabel')}{' '}
        <span dir="ltr" className="font-mono-tabular font-semibold">
          {quiz.passingScore ?? 70}%
        </span>
      </span>
      <span className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3 py-1.5 font-medium text-[#0D2E2F]">
        {attemptsText}
      </span>
    </div>
  );
};

const QuizHeaderSection = ({ quiz, moduleTitle, canManage, onEdit, onDelete, t }) => (
  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#CCFBF1] pb-5">
    <div className="min-w-0 flex-1 text-start">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-block rounded-md bg-[#CCFBF1] px-2.5 py-0.5 text-xs font-semibold text-[#0F766E]">
          <bdi>{moduleTitle || t('quiz.courseFinalTitle')}</bdi>
        </span>
        {canManage && (
          <span
            className={`rounded-md px-2.5 py-0.5 text-xs font-semibold ${
              quiz.isPublished
                ? 'bg-[#D1FAE5] text-[#065F46]'
                : 'bg-[#FEF3C7] text-[#92400E]'
            }`}
          >
            {quiz.isPublished ? t('courseStatus.published') : t('courseStatus.draft')}
          </span>
        )}
        {canManage && quiz.hasAttempts && (
          <span className="inline-flex items-center gap-1 rounded-md bg-[#FEF3C7] px-2.5 py-0.5 text-xs font-semibold text-[#92400E]">
            <Lock size={12} aria-hidden="true" />
            {t('quiz.hasAttemptsBadge')}
          </span>
        )}
      </div>

      <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-[#0D2E2F]">
        <bdi>{quiz.title}</bdi>
      </h2>
      {quiz.description && (
        <p className="mt-1.5 text-sm text-[#335C5D]">
          <bdi>{quiz.description}</bdi>
        </p>
      )}
    </div>

    {canManage && (
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onEdit(quiz)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3.5 py-2 text-xs font-medium text-[#0D2E2F] hover:bg-[#CCFBF1]"
        >
          <PencilSimple size={14} aria-hidden="true" />
          {t('quiz.editBtn')}
        </button>
        <button
          type="button"
          onClick={() => onDelete(quiz)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2 text-xs font-medium text-[#DC2626] hover:bg-[#FEE2E2]"
        >
          <Trash size={14} aria-hidden="true" />
          {t('common.delete')}
        </button>
      </div>
    )}
  </div>
);

const InstructorQuestionPreviewList = ({ questions = [], formatCount, t }) => (
  <div className="space-y-3">
    <h3 className="font-display text-sm font-semibold text-[#0D2E2F]">
      {t('quiz.questionsPreviewHeading')}
    </h3>
    {questions.map((question, qIdx) => (
      <div key={question._id || qIdx} className="rounded-xl border border-[#99F6E4] bg-[#F0FDFA] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-[#0D2E2F]">
            <span className="me-2 font-mono-tabular text-[#0F766E]">
              {t('quiz.questionNum', { num: qIdx + 1 })}
            </span>
            <bdi>{question.prompt}</bdi>
          </p>
          <span dir="ltr" className="font-mono-tabular text-xs font-semibold text-[#0F766E]">
            {formatCount(question.points ?? 1, 'point')}
          </span>
        </div>
        <ul className="mt-2.5 space-y-1.5">
          {(question.options || []).map((opt, oIdx) => (
            <li
              key={opt._id || oIdx}
              className={`rounded-lg border px-3 py-1.5 text-xs ${
                opt.isCorrect
                  ? 'border-[#6EE7B7] bg-[#ECFDF5] font-semibold text-[#065F46]'
                  : 'border-[#CCFBF1] bg-white text-[#335C5D]'
              }`}
            >
              <bdi>{opt.text}</bdi>
              {opt.isCorrect && (
                <span className="ms-2 font-semibold">({t('quiz.correctAnswerTag')})</span>
              )}
            </li>
          ))}
        </ul>
        {question.explanation && (
          <p className="mt-2 text-xs text-[#4A6F70]">
            <span className="font-semibold text-[#0F766E]">{t('quiz.explanationLabel')}: </span>
            <bdi>{question.explanation}</bdi>
          </p>
        )}
      </div>
    ))}
  </div>
);

const QuizNavigationFooter = ({ prevItem, nextItem, onSelectItem, t }) => (
  <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-[#CCFBF1] pt-6">
    <div className="flex items-center gap-2">
      <button
        type="button"
        disabled={!prevItem}
        onClick={() => prevItem && onSelectItem(prevItem.type, prevItem.id, true)}
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-4 py-2 text-sm font-medium text-[#0D2E2F] hover:bg-[#CCFBF1] disabled:cursor-not-allowed disabled:opacity-40"
      >
        <ArrowLeft size={15} aria-hidden="true" className="rtl:rotate-180" />
        {t('player.prevLesson')}
      </button>
      <button
        type="button"
        disabled={!nextItem}
        onClick={() => nextItem && onSelectItem(nextItem.type, nextItem.id, true)}
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-4 py-2 text-sm font-medium text-[#0D2E2F] hover:bg-[#CCFBF1] disabled:cursor-not-allowed disabled:opacity-40"
      >
        {t('player.nextLesson')}
        <ArrowRight size={15} aria-hidden="true" className="rtl:rotate-180" />
      </button>
    </div>
  </div>
);

const StudentIntroCard = ({ quiz, startingAttempt, onStartAttempt, formatCount, t }) => (
  <div className="rounded-xl border border-[#99F6E4] bg-[#F0FDFA] p-6 text-center">
    <p className="text-sm text-[#335C5D]">
      {quiz.timeLimitMinutes
        ? t('quiz.readyTimedHint', { duration: formatCount(quiz.timeLimitMinutes, 'minute') })
        : t('quiz.readyUntimedHint')}
    </p>
    <button
      type="button"
      disabled={startingAttempt}
      onClick={onStartAttempt}
      className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0F766E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#115E59] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488] disabled:opacity-60"
    >
      <Play size={16} weight="fill" aria-hidden="true" />
      {startingAttempt ? t('quiz.startingAttempt') : t('quiz.startBtn')}
    </button>
  </div>
);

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

const resolveExpiredResumeState = async ({ detail, quizId, attemptData, actions }) => {
  clearQuizDraft(detail.inProgressAttemptId);
  const refreshedRes = await quizzesAPI.getById(quizId);
  const refreshed = refreshedRes.data || refreshedRes;
  actions.onQuizStateChanged();
  actions.onRefreshProgress();
  return {
    detail: refreshed,
    activeSession: null,
    selectedAttempt: attemptData.attempt || refreshed.attempts?.[0] || null,
    canRevealAnswers: Boolean(attemptData.canRevealAnswers ?? refreshed.canRevealAnswers),
  };
};

const resolveFinalizedState = async (detail) => {
  const latest = Array.isArray(detail.attempts) ? detail.attempts[0] : null;
  if (!latest || !detail.canRevealAnswers || latest.status !== 'submitted') {
    return {
      detail,
      activeSession: null,
      selectedAttempt: latest,
      canRevealAnswers: Boolean(detail.canRevealAnswers),
    };
  }
  const fullAttemptRes = await quizzesAPI.getAttempt(latest._id || latest.id);
  const fullData = fullAttemptRes.data || fullAttemptRes;
  return {
    detail,
    activeSession: null,
    selectedAttempt: fullData.attempt || latest,
    canRevealAnswers: Boolean(fullData.canRevealAnswers ?? detail.canRevealAnswers),
  };
};

const resolveInitialStudentState = async ({ detail, quizId, actions }) => {
  if (!detail.inProgressAttemptId) {
    return resolveFinalizedState(detail);
  }
  const attemptRes = await quizzesAPI.getAttempt(detail.inProgressAttemptId);
  const attemptData = attemptRes.data || attemptRes;
  if (attemptData.attempt?.status !== 'in_progress') {
    return resolveExpiredResumeState({ detail, quizId, attemptData, actions });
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
  };
};

export const QuizWorkspace = ({
  quizId,
  moduleTitle,
  canManage,
  isStudent,
  refreshVersion = 0,
  navigation,
  actions,
  t,
  formatCount,
  tServer,
}) => {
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
  const detailRequestIdRef = useRef(0);
  const selectRequestIdRef = useRef(0);

  useEffect(() => {
    actionsRef.current = actions;
  }, [actions]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshQuizDetailSilently = useCallback(async () => {
    const reqId = ++detailRequestIdRef.current;
    try {
      const res = await quizzesAPI.getById(quizId);
      if (!mountedRef.current || reqId !== detailRequestIdRef.current) return;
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
      const reqId = ++detailRequestIdRef.current;
      selectRequestIdRef.current += 1;
      setLoading(true);
      setLoadingAttempt(false);
      setError('');
      setReloadError('');
      try {
        const res = await quizzesAPI.getById(quizId);
        const detail = res.data || res;
        if (isCancelled() || reqId !== detailRequestIdRef.current) return;

        if (!isStudent) {
          setQuiz(detail);
          setActiveSession(null);
          setSelectedAttempt(null);
          setNeedsReconcile(false);
          return;
        }

        const resolved = await resolveInitialStudentState({
          detail,
          quizId,
          actions: actionsRef.current,
        });
        if (isCancelled() || reqId !== detailRequestIdRef.current) return;
        setQuiz(resolved.detail);
        setActiveSession(resolved.activeSession);
        setSelectedAttempt(resolved.selectedAttempt);
        setCanRevealAnswers(resolved.canRevealAnswers);
        setNeedsReconcile(false);
      } catch (err) {
        if (!isCancelled() && reqId === detailRequestIdRef.current) {
          setReloadError(err.message || 'Failed to load quiz');
        }
      } finally {
        if (!isCancelled() && reqId === detailRequestIdRef.current) setLoading(false);
      }
    },
    [quizId, isStudent]
  );

  useEffect(() => {
    let cancelled = false;
    loadQuizWorkspace(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [loadQuizWorkspace, refreshVersion, reloadTick]);

  const handleStartAttempt = async () => {
    const reqId = ++detailRequestIdRef.current;
    selectRequestIdRef.current += 1;
    setStartingAttempt(true);
    setError('');
    setReloadError('');
    try {
      const res = await quizzesAPI.startAttempt(quizId);
      if (!mountedRef.current || reqId !== detailRequestIdRef.current) return;
      const session = res.data || res;
      setActiveSession({
        attempt: session.attempt,
        questions: session.questions || [],
        serverNow: session.serverNow,
      });
      actionsRef.current.onQuizStateChanged();
    } catch (err) {
      if (mountedRef.current && reqId === detailRequestIdRef.current) {
        setError(err.message || 'Failed to start quiz attempt');
      }
    } finally {
      if (mountedRef.current && reqId === detailRequestIdRef.current) {
        setStartingAttempt(false);
      }
    }
  };

  const handleSelectAttempt = async (attemptId) => {
    const reqId = ++selectRequestIdRef.current;
    setLoadingAttempt(true);
    setError('');
    try {
      const res = await quizzesAPI.getAttempt(attemptId);
      if (!mountedRef.current || reqId !== selectRequestIdRef.current) return;
      const data = res.data || res;
      setSelectedAttempt(data.attempt);
      if (data.canRevealAnswers !== undefined) {
        setCanRevealAnswers(Boolean(data.canRevealAnswers));
      }
    } catch (err) {
      if (mountedRef.current && reqId === selectRequestIdRef.current) {
        setError(err.message || 'Failed to load quiz attempt');
      }
    } finally {
      if (mountedRef.current && reqId === selectRequestIdRef.current) {
        setLoadingAttempt(false);
      }
    }
  };

  const handleSubmitted = (result, { wasAutoSubmit }) => {
    detailRequestIdRef.current += 1;
    selectRequestIdRef.current += 1;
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
    if (alreadyFinalized) {
      detailRequestIdRef.current += 1;
      selectRequestIdRef.current += 1;
      setActiveSession(null);
      setNeedsReconcile(true);
      actionsRef.current.onQuizStateChanged();
      actionsRef.current.onRefreshProgress();
      setReloadTick((prev) => prev + 1);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4 py-8" role="status" aria-busy="true">
        <span className="sr-only">{t('common.loading')}</span>
        <div className="h-8 w-48 animate-pulse rounded-lg bg-[#E6F7F5]" />
        <div className="h-32 animate-pulse rounded-xl bg-[#F0FDFA]" />
      </div>
    );
  }

  if (!quiz || reloadError) {
    return (
      <div className="space-y-4">
        <AlertBanner variant="error">{tServer(reloadError || error || 'Quiz not found')}</AlertBanner>
        <button
          type="button"
          onClick={() => setReloadTick((prev) => prev + 1)}
          className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-4 py-2 text-xs font-semibold text-[#0F766E] hover:bg-[#CCFBF1]"
        >
          {t('common.retry')}
        </button>
      </div>
    );
  }

  const attemptsUsed = quiz.attemptsUsed ?? quiz.attempts?.length ?? 0;
  const maxAttempts = quiz.maxAttempts ?? 0;
  const canRetake = Boolean(isStudent && (maxAttempts === 0 || attemptsUsed < maxAttempts));

  return (
    <div className="space-y-6">
      {error && (
        <AlertBanner variant="error" onDismiss={() => setError('')}>
          {tServer(error)}
        </AlertBanner>
      )}

      {activeSession ? (
        <QuizPlayer
          key={activeSession.attempt._id || activeSession.attempt.id}
          quiz={quiz}
          attempt={activeSession.attempt}
          questions={activeSession.questions}
          serverNow={activeSession.serverNow}
          onSubmitted={handleSubmitted}
          onError={handlePlayerError}
          t={t}
          formatCount={formatCount}
          tServer={tServer}
        />
      ) : (
        <>
          <QuizHeaderSection
            quiz={quiz}
            moduleTitle={moduleTitle}
            canManage={canManage}
            onEdit={actions.onEditQuiz}
            onDelete={actions.onDeleteQuiz}
            t={t}
          />

          <QuizMetadataStrip quiz={quiz} formatCount={formatCount} t={t} />

          {canManage && (
            <InstructorQuestionPreviewList
              questions={quiz.questions || []}
              formatCount={formatCount}
              t={t}
            />
          )}

          {isStudent && !selectedAttempt && !needsReconcile && (
            <StudentIntroCard
              quiz={quiz}
              startingAttempt={startingAttempt}
              onStartAttempt={handleStartAttempt}
              formatCount={formatCount}
              t={t}
            />
          )}

          {isStudent && selectedAttempt && (
            <QuizResultsPanel
              quiz={quiz}
              activeAttempt={selectedAttempt}
              attempts={quiz.attempts || []}
              canRevealAnswers={canRevealAnswers}
              canRetake={canRetake}
              loadingAttempt={loadingAttempt}
              startingAttempt={startingAttempt}
              onSelectAttempt={handleSelectAttempt}
              onStartAttempt={handleStartAttempt}
              t={t}
            />
          )}

          <QuizNavigationFooter
            prevItem={navigation.prevItem}
            nextItem={navigation.nextItem}
            onSelectItem={navigation.onSelectItem}
            t={t}
          />
        </>
      )}
    </div>
  );
};
