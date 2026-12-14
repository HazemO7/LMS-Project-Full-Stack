import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Lock,
  PencilSimple,
  Play,
  Trash,
} from '@phosphor-icons/react';
import { AlertBanner } from '../ui/AlertBanner';
import { QuizPlayer } from './QuizPlayer';
import { QuizResultsPanel } from './QuizResultsPanel';
import { useQuizWorkspace } from './useQuizWorkspace';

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
              quiz.isPublished ? 'bg-[#D1FAE5] text-[#065F46]' : 'bg-[#FEF3C7] text-[#92400E]'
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

const QuizWorkspaceLoading = ({ t }) => (
  <div className="space-y-4 py-8" role="status" aria-busy="true">
    <span className="sr-only">{t('common.loading')}</span>
    <div className="h-8 w-48 animate-pulse rounded-lg bg-[#E6F7F5]" />
    <div className="h-32 animate-pulse rounded-xl bg-[#F0FDFA]" />
  </div>
);

const QuizWorkspaceError = ({ message, onRetry, t, tServer }) => (
  <div className="space-y-4">
    <AlertBanner variant="error">{tServer(message)}</AlertBanner>
    <button
      type="button"
      onClick={onRetry}
      className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-4 py-2 text-xs font-semibold text-[#0F766E] hover:bg-[#CCFBF1]"
    >
      {t('common.retry')}
    </button>
  </div>
);

const canStudentRetake = (quiz, isStudent) => {
  if (!isStudent) return false;
  const attemptsUsed = quiz.attemptsUsed ?? quiz.attempts?.length ?? 0;
  const maxAttempts = quiz.maxAttempts ?? 0;
  return maxAttempts === 0 || attemptsUsed < maxAttempts;
};

const shouldShowStudentIntro = ({ isStudent, selectedAttempt, needsReconcile }) => {
  if (!isStudent || selectedAttempt) return false;
  return !needsReconcile;
};

const QuizWorkspaceOverview = ({
  state,
  moduleTitle,
  canManage,
  isStudent,
  navigation,
  actions,
  t,
  formatCount,
}) => {
  const { quiz } = state;
  const showIntro = shouldShowStudentIntro({
    isStudent,
    selectedAttempt: state.selectedAttempt,
    needsReconcile: state.needsReconcile,
  });
  const showResults = Boolean(isStudent) && Boolean(state.selectedAttempt);

  return (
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
      {showIntro && (
        <StudentIntroCard
          quiz={quiz}
          startingAttempt={state.startingAttempt}
          onStartAttempt={state.handleStartAttempt}
          formatCount={formatCount}
          t={t}
        />
      )}
      {showResults && (
        <QuizResultsPanel
          quiz={quiz}
          activeAttempt={state.selectedAttempt}
          attempts={quiz.attempts || []}
          canRevealAnswers={state.canRevealAnswers}
          canRetake={canStudentRetake(quiz, isStudent)}
          loadingAttempt={state.loadingAttempt}
          startingAttempt={state.startingAttempt}
          onSelectAttempt={state.handleSelectAttempt}
          onStartAttempt={state.handleStartAttempt}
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
  );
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
  const state = useQuizWorkspace({ quizId, isStudent, refreshVersion, actions, t });

  if (state.loading) return <QuizWorkspaceLoading t={t} />;
  if (!state.quiz || state.reloadError) {
    return (
      <QuizWorkspaceError
        message={state.reloadError || state.error || 'Quiz not found'}
        onRetry={state.retryLoad}
        t={t}
        tServer={tServer}
      />
    );
  }

  return (
    <div className="space-y-6">
      {state.error && (
        <AlertBanner variant="error" onDismiss={() => state.setError('')}>
          {tServer(state.error)}
        </AlertBanner>
      )}
      {state.activeSession ? (
        <QuizPlayer
          key={state.activeSession.attempt._id || state.activeSession.attempt.id}
          quiz={state.quiz}
          attempt={state.activeSession.attempt}
          questions={state.activeSession.questions}
          serverNow={state.activeSession.serverNow}
          onSubmitted={state.handleSubmitted}
          onError={state.handlePlayerError}
          t={t}
          formatCount={formatCount}
          tServer={tServer}
        />
      ) : (
        <QuizWorkspaceOverview
          state={state}
          moduleTitle={moduleTitle}
          canManage={canManage}
          isStudent={isStudent}
          navigation={navigation}
          actions={actions}
          t={t}
          formatCount={formatCount}
        />
      )}
    </div>
  );
};
