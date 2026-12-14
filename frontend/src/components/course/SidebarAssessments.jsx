import React from 'react';
import {
  CheckCircle,
  Clock,
  FileText,
  GraduationCap,
  ListChecks,
  Plus,
  Warning,
} from '@phosphor-icons/react';

const StatusPill = ({ toneClass, dir, children }) => (
  <span dir={dir} className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${toneClass}`}>
    {children}
  </span>
);

const CompletedCheckIcon = () => (
  <CheckCircle
    size={17}
    weight="fill"
    aria-hidden="true"
    className="mt-0.5 shrink-0 text-[#059669]"
  />
);

const DraftStatusBadge = ({ isPublished, canManage, t }) => {
  if (!canManage || isPublished) return null;
  return (
    <StatusPill toneClass="bg-[#FEF3C7] text-[#92400E]">{t('courseStatus.draft')}</StatusPill>
  );
};

const AssessmentRowButton = ({ active, onClick, icon, title, meta }) => {
  const buttonStyle = active
    ? 'border-s-4 border-s-[#0F766E] bg-[#CCFBF1]/60 text-[#0B3B3C]'
    : 'bg-white text-[#335C5D] hover:bg-[#F0FDFA]';
  const titleWeight = active ? 'font-semibold text-[#0B3B3C]' : 'font-medium';

  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className={`flex min-h-[48px] w-full items-start gap-2.5 px-4 py-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0D9488] ${buttonStyle}`}
      >
        {icon}
        <div className="min-w-0 flex-1 text-start">
          <p className={`text-sm leading-snug ${titleWeight}`}>
            <bdi>{title}</bdi>
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#4A6F70]">
            {meta}
          </div>
        </div>
      </button>
    </li>
  );
};

const AssessmentSubsectionShell = ({
  label,
  addLabel,
  onAdd,
  canManage,
  isEmpty,
  emptyLabel,
  children,
}) => (
  <div className="border-t border-[#CCFBF1]">
    <div className="flex items-center justify-between bg-[#F0FDFA] px-4 py-2">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-[#0F766E]">
        {label}
      </span>
      {canManage && (
        <button
          type="button"
          onClick={onAdd}
          className="inline-flex min-h-[32px] items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold text-[#0F766E] hover:bg-white hover:text-[#D97706] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
        >
          <Plus size={12} weight="bold" aria-hidden="true" />
          {addLabel}
        </button>
      )}
    </div>

    {isEmpty ? (
      <p className="px-4 py-2.5 text-xs text-[#4A6F70]">{emptyLabel}</p>
    ) : (
      <ul className="divide-y divide-[#CCFBF1]">{children}</ul>
    )}
  </div>
);

const QuizStatusIcon = ({ passed, inProgress, active }) => {
  if (passed) return <CompletedCheckIcon />;
  if (inProgress) {
    return (
      <Clock size={16} weight="fill" aria-hidden="true" className="mt-0.5 shrink-0 text-[#D97706]" />
    );
  }
  return (
    <ListChecks
      size={16}
      weight={active ? 'fill' : 'regular'}
      aria-hidden="true"
      className={`mt-0.5 shrink-0 ${active ? 'text-[#D97706]' : 'text-[#0D9488]'}`}
    />
  );
};

const hasBestPercentage = (quiz) =>
  quiz.bestPercentage !== null && quiz.bestPercentage !== undefined;

const StudentQuizBadge = ({ quiz, isStudent, t }) => {
  if (!isStudent) return null;
  if (quiz.hasInProgressAttempt) {
    return (
      <StatusPill toneClass="bg-[#FEF3C7] text-[#92400E]">{t('quiz.inProgressBadge')}</StatusPill>
    );
  }
  if (hasBestPercentage(quiz)) {
    return (
      <StatusPill dir="ltr" toneClass="font-mono-tabular bg-[#CCFBF1] text-[#0F766E]">
        {quiz.bestPercentage}%
      </StatusPill>
    );
  }
  return null;
};

const QuizMetaLine = ({ quiz, canManage, isStudent, formatCount, t }) => {
  const questionLabel = formatCount(quiz.questionCount ?? 0, 'question');
  const timeLabel = quiz.timeLimitMinutes
    ? formatCount(quiz.timeLimitMinutes, 'minute')
    : t('quiz.untimedShort');

  return (
    <>
      <span>{questionLabel}</span>
      <span aria-hidden="true">·</span>
      <span>{timeLabel}</span>
      <DraftStatusBadge isPublished={quiz.isPublished} canManage={canManage} t={t} />
      <StudentQuizBadge quiz={quiz} isStudent={isStudent} t={t} />
    </>
  );
};

export const QuizListItem = ({
  quiz,
  selectedQuizId,
  passed,
  canManage,
  isStudent,
  onSelectQuiz,
  formatCount,
  t,
}) => {
  const qId = quiz._id || quiz.id;
  const active = qId === selectedQuizId;

  return (
    <AssessmentRowButton
      active={active}
      onClick={() => onSelectQuiz?.(qId)}
      title={quiz.title}
      icon={
        <QuizStatusIcon
          passed={passed}
          inProgress={Boolean(isStudent && quiz.hasInProgressAttempt)}
          active={active}
        />
      }
      meta={
        <QuizMetaLine
          quiz={quiz}
          canManage={canManage}
          isStudent={isStudent}
          formatCount={formatCount}
          t={t}
        />
      }
    />
  );
};

const AssignmentStatusIcon = ({ completed, resubmitRequested, active }) => {
  if (resubmitRequested) {
    return (
      <Warning size={16} weight="fill" aria-hidden="true" className="mt-0.5 shrink-0 text-[#D97706]" />
    );
  }
  if (completed) return <CompletedCheckIcon />;
  return (
    <FileText
      size={16}
      weight={active ? 'fill' : 'regular'}
      aria-hidden="true"
      className={`mt-0.5 shrink-0 ${active ? 'text-[#D97706]' : 'text-[#0D9488]'}`}
    />
  );
};

const hasSubmissionScore = (sub) => {
  if (sub?.status !== 'graded') return false;
  return sub.score !== null && sub.score !== undefined;
};

const StudentGradedAssignmentBadge = ({ sub, maxPoints }) => {
  if (!hasSubmissionScore(sub)) return null;
  return (
    <StatusPill dir="ltr" toneClass="font-mono-tabular bg-[#D1FAE5] text-[#065F46]">
      {sub.score}/{maxPoints ?? 100}
    </StatusPill>
  );
};

const getSubStatus = (assignment) =>
  (assignment.mySubmission && assignment.mySubmission.status) || '';

const StudentAssignmentBadge = ({ assignment, resubmitRequested, isStudent, t }) => {
  if (!isStudent) return null;
  const subStatus = getSubStatus(assignment);
  if (resubmitRequested || subStatus === 'resubmit_requested') {
    return (
      <StatusPill toneClass="bg-[#FEF3C7] text-[#92400E]">
        {t('submission.statusResubmitRequested')}
      </StatusPill>
    );
  }
  if (subStatus === 'graded') {
    return <StudentGradedAssignmentBadge sub={assignment.mySubmission} maxPoints={assignment.maxPoints} />;
  }
  if (subStatus === 'submitted') {
    return (
      <StatusPill toneClass="bg-[#CCFBF1] text-[#0F766E]">{t('submission.statusSubmitted')}</StatusPill>
    );
  }
  return null;
};

const PendingGradingCountBadge = ({ pendingCount, canManage, t }) => {
  if (!canManage || pendingCount <= 0) return null;
  return (
    <>
      <span aria-hidden="true">·</span>
      <StatusPill toneClass="bg-[#FEF3C7] text-[#92400E]">
        {t('assignment.pendingShortBadge', { count: pendingCount })}
      </StatusPill>
    </>
  );
};

const AssignmentMetaLine = ({
  assignment,
  resubmitRequested,
  canManage,
  isStudent,
  formatCount,
  t,
}) => (
  <>
    <span>{formatCount(assignment.maxPoints ?? 100, 'point')}</span>
    <PendingGradingCountBadge
      pendingCount={assignment.pendingGradingCount ?? 0}
      canManage={canManage}
      t={t}
    />
    <DraftStatusBadge isPublished={assignment.isPublished} canManage={canManage} t={t} />
    <StudentAssignmentBadge
      assignment={assignment}
      resubmitRequested={resubmitRequested}
      isStudent={isStudent}
      t={t}
    />
  </>
);

export const AssignmentListItem = ({
  assignment,
  selectedAssignmentId,
  completed,
  resubmitRequested,
  canManage,
  isStudent,
  onSelectAssignment,
  formatCount,
  t,
}) => {
  const aId = assignment._id || assignment.id;
  const active = aId === selectedAssignmentId;

  return (
    <AssessmentRowButton
      active={active}
      onClick={() => onSelectAssignment?.(aId)}
      title={assignment.title}
      icon={
        <AssignmentStatusIcon
          completed={completed}
          resubmitRequested={resubmitRequested}
          active={active}
        />
      }
      meta={
        <AssignmentMetaLine
          assignment={assignment}
          resubmitRequested={resubmitRequested}
          canManage={canManage}
          isStudent={isStudent}
          formatCount={formatCount}
          t={t}
        />
      }
    />
  );
};

export const SidebarQuizzesSubsection = ({
  quizzes,
  selectedQuizId,
  isQuizPassed,
  canManage,
  isStudent,
  onSelectQuiz,
  onAddQuiz,
  moduleId,
  formatCount,
  t,
}) => {
  if (quizzes.length === 0 && !canManage) return null;

  return (
    <AssessmentSubsectionShell
      label={t('quiz.sectionLabel')}
      addLabel={t('quiz.addQuizShort')}
      onAdd={() => onAddQuiz?.(moduleId)}
      canManage={canManage}
      isEmpty={quizzes.length === 0}
      emptyLabel={t('quiz.noneInSection')}
    >
      {quizzes.map((quiz) => {
        const qId = quiz._id || quiz.id;
        return (
          <QuizListItem
            key={qId}
            quiz={quiz}
            selectedQuizId={selectedQuizId}
            passed={Boolean(isQuizPassed(qId) || quiz.passed)}
            canManage={canManage}
            isStudent={isStudent}
            onSelectQuiz={onSelectQuiz}
            formatCount={formatCount}
            t={t}
          />
        );
      })}
    </AssessmentSubsectionShell>
  );
};

const isCompletedSubStatus = (status) => status === 'submitted' || status === 'graded';

const resolveAssignmentFlags = ({
  assignment,
  isAssignmentCompleted,
  isAssignmentResubmitRequested,
}) => {
  const aId = assignment._id || assignment.id;
  const subStatus = getSubStatus(assignment);
  const resubmitRequested = Boolean(
    isAssignmentResubmitRequested(aId) || subStatus === 'resubmit_requested'
  );
  const completed =
    !resubmitRequested && Boolean(isAssignmentCompleted(aId) || isCompletedSubStatus(subStatus));
  return { aId, resubmitRequested, completed };
};

export const SidebarAssignmentsSubsection = ({
  assignments,
  selectedAssignmentId,
  isAssignmentCompleted,
  isAssignmentResubmitRequested,
  canManage,
  isStudent,
  onSelectAssignment,
  onAddAssignment,
  moduleId,
  formatCount,
  t,
}) => {
  if (assignments.length === 0 && !canManage) return null;

  return (
    <AssessmentSubsectionShell
      label={t('assignment.sectionLabel')}
      addLabel={t('assignment.addAssignmentShort')}
      onAdd={() => onAddAssignment?.(moduleId)}
      canManage={canManage}
      isEmpty={assignments.length === 0}
      emptyLabel={t('assignment.noneInSection')}
    >
      {assignments.map((assignment) => {
        const flags = resolveAssignmentFlags({
          assignment,
          isAssignmentCompleted,
          isAssignmentResubmitRequested,
        });
        return (
          <AssignmentListItem
            key={flags.aId}
            assignment={assignment}
            selectedAssignmentId={selectedAssignmentId}
            completed={flags.completed}
            resubmitRequested={flags.resubmitRequested}
            canManage={canManage}
            isStudent={isStudent}
            onSelectAssignment={onSelectAssignment}
            formatCount={formatCount}
            t={t}
          />
        );
      })}
    </AssessmentSubsectionShell>
  );
};

const FinalHeaderButton = ({ label, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-white/80 px-2.5 py-1 text-xs font-semibold text-[#0F766E] hover:bg-white hover:text-[#D97706] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
  >
    <Plus size={13} weight="bold" aria-hidden="true" />
    {label}
  </button>
);

const CourseFinalHeaderActions = ({ canManage, onAddQuiz, onAddAssignment, t }) => {
  if (!canManage) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <FinalHeaderButton
        label={t('quiz.addQuizShort')}
        onClick={() => onAddQuiz && onAddQuiz(null)}
      />
      <FinalHeaderButton
        label={t('assignment.addAssignmentShort')}
        onClick={() => onAddAssignment && onAddAssignment(null)}
      />
    </div>
  );
};

const CourseFinalBody = ({
  hasAny,
  quizzes,
  assignments,
  selectedQuizId,
  selectedAssignmentId,
  isQuizPassed,
  isAssignmentCompleted,
  isAssignmentResubmitRequested,
  canManage,
  isStudent,
  onSelectQuiz,
  onSelectAssignment,
  onAddQuiz,
  onAddAssignment,
  formatCount,
  t,
}) => {
  if (!hasAny) {
    return <p className="px-4 py-3 text-xs text-[#4A6F70]">{t('quiz.noFinalAssessments')}</p>;
  }
  return (
    <>
      <SidebarQuizzesSubsection
        quizzes={quizzes}
        selectedQuizId={selectedQuizId}
        isQuizPassed={isQuizPassed}
        canManage={canManage}
        isStudent={isStudent}
        onSelectQuiz={onSelectQuiz}
        onAddQuiz={onAddQuiz}
        moduleId={null}
        formatCount={formatCount}
        t={t}
      />
      <SidebarAssignmentsSubsection
        assignments={assignments}
        selectedAssignmentId={selectedAssignmentId}
        isAssignmentCompleted={isAssignmentCompleted}
        isAssignmentResubmitRequested={isAssignmentResubmitRequested}
        canManage={canManage}
        isStudent={isStudent}
        onSelectAssignment={onSelectAssignment}
        onAddAssignment={onAddAssignment}
        moduleId={null}
        formatCount={formatCount}
        t={t}
      />
    </>
  );
};

export const CourseFinalAssessmentsCard = ({
  quizzes,
  assignments,
  selectedQuizId,
  selectedAssignmentId,
  isQuizPassed,
  isAssignmentCompleted,
  isAssignmentResubmitRequested,
  canManage,
  isStudent,
  onSelectQuiz,
  onSelectAssignment,
  onAddQuiz,
  onAddAssignment,
  formatCount,
  t,
}) => {
  const hasAny = quizzes.length > 0 || assignments.length > 0;
  if (!hasAny && !canManage) return null;

  return (
    <div className="overflow-hidden rounded-xl border border-[#99F6E4] bg-white shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CCFBF1] bg-[#E6F7F5] px-4 py-3 text-start">
        <div className="flex items-center gap-2">
          <GraduationCap size={17} weight="duotone" aria-hidden="true" className="text-[#0F766E]" />
          <h3 className="font-display text-sm font-semibold text-[#0D2E2F]">
            {t('quiz.courseFinalTitle')}
          </h3>
        </div>
        <CourseFinalHeaderActions
          canManage={canManage}
          onAddQuiz={onAddQuiz}
          onAddAssignment={onAddAssignment}
          t={t}
        />
      </div>

      <CourseFinalBody
        hasAny={hasAny}
        quizzes={quizzes}
        assignments={assignments}
        selectedQuizId={selectedQuizId}
        selectedAssignmentId={selectedAssignmentId}
        isQuizPassed={isQuizPassed}
        isAssignmentCompleted={isAssignmentCompleted}
        isAssignmentResubmitRequested={isAssignmentResubmitRequested}
        canManage={canManage}
        isStudent={isStudent}
        onSelectQuiz={onSelectQuiz}
        onSelectAssignment={onSelectAssignment}
        onAddQuiz={onAddQuiz}
        onAddAssignment={onAddAssignment}
        formatCount={formatCount}
        t={t}
      />
    </div>
  );
};
