import React from 'react';
import { AlertBanner } from '../ui/AlertBanner';
import { QuizPlayer } from './QuizPlayer';
import { QuizResultsPanel } from './QuizResultsPanel';
import { useQuizWorkspace } from './useQuizWorkspace';
import {
  InstructorQuestionPreviewList,
  QuizHeaderSection,
  QuizMetadataStrip,
  QuizNavigationFooter,
  StudentIntroCard,
} from './QuizWorkspaceSections';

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
