/**
 * @file Quiz and assignment list items, subsections, and course-final assessment card for the curriculum sidebar.
 */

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
  <span
    dir={dir}
    className={`inline-flex items-center rounded-xs border px-1.5 py-0.5 text-xs font-semibold leading-none ${toneClass}`}
  >
    {children}
  </span>
);

const CompletedCheckIcon = () => (
  <CheckCircle
    size={17}
    weight="fill"
    aria-hidden="true"
    className="mt-0.5 shrink-0 text-success"
  />
);

const DraftStatusBadge = ({ isPublished, canManage, t }) => {
  if (!canManage || isPublished) return null;
  return (
    <StatusPill toneClass="border-warning-border bg-warning-bg text-warning">
      {t('courseStatus.draft')}
    </StatusPill>
  );
};

const AssessmentRowButton = ({ active, onClick, icon, title, meta }) => {
  const buttonStyle = active
    ? 'bg-valley text-valley-ink ring-1 ring-inset ring-valley-line'
    : 'bg-surface text-ink-secondary hover:bg-recessed hover:text-ink';
  const titleStyle = active ? 'font-semibold text-valley-ink' : 'font-medium text-ink';
  const metaStyle = active ? 'text-valley-ink/85' : 'text-ink-muted';

  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className={`flex min-h-12 w-full items-start gap-2.5 px-4 py-3 text-start transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-valley-ink ${buttonStyle}`}
      >
        {icon}
        <div className="min-w-0 flex-1 text-start">
          <p dir="auto" className={`text-sm leading-snug ltr:text-left rtl:text-right ${titleStyle}`}>
            {title}
          </p>
          <div className={`mt-1 flex flex-wrap items-center gap-1.5 text-xs tabular-nums ${metaStyle}`}>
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
  <div className="border-t border-mountain">
    <div className="flex items-center justify-between border-b border-mountain bg-recessed/50 px-4 py-2">
      <span className="text-xs font-semibold text-ink-secondary">
        {label}
      </span>
      {canManage && (
        <button
          type="button"
          onClick={onAdd}
          className="inline-flex min-h-9 items-center gap-1 rounded-xs px-2 py-0.5 text-xs font-semibold text-valley-ink transition-colors hover:bg-elevated hover:text-gold-ink focus-visible:outline-2 focus-visible:outline-valley-ink"
        >
          <Plus size={12} weight="bold" aria-hidden="true" />
          {addLabel}
        </button>
      )}
    </div>

    {isEmpty ? (
      <p className="px-4 py-2.5 text-xs text-ink-muted">{emptyLabel}</p>
    ) : (
      <ul className="divide-y divide-mountain">{children}</ul>
    )}
  </div>
);

const QuizStatusIcon = ({ passed, inProgress, active }) => {
  if (passed) return <CompletedCheckIcon />;
  if (inProgress) {
    return (
      <Clock size={16} weight="fill" aria-hidden="true" className="mt-0.5 shrink-0 text-warning" />
    );
  }
  return (
    <ListChecks
      size={16}
      weight={active ? 'fill' : 'regular'}
      aria-hidden="true"
      className={`mt-0.5 shrink-0 ${active ? 'text-valley-ink' : 'text-ink-muted'}`}
    />
  );
};

const hasBestPercentage = (quiz) =>
  quiz.bestPercentage !== null && quiz.bestPercentage !== undefined;

const StudentQuizBadge = ({ quiz, isStudent, t }) => {
  if (!isStudent) return null;
  if (quiz.hasInProgressAttempt) {
    return (
      <StatusPill toneClass="border-warning-border bg-warning-bg text-warning">
        {t('quiz.inProgressBadge')}
      </StatusPill>
    );
  }
  if (hasBestPercentage(quiz)) {
    return (
      <StatusPill dir="ltr" toneClass="border-valley-line bg-valley font-mono-tabular text-valley-ink">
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

/**
 * Renders a single quiz row with status icon, question/duration metadata, draft indicator, and student score badge.
 *
 * @param {object} props Component props.
 * @param {object} props.quiz Quiz summary object.
 * @param {string|null} props.selectedQuizId Currently selected quiz ID.
 * @param {boolean} props.passed Whether the student has passed this quiz.
 * @param {boolean} props.canManage Whether draft badges are visible.
 * @param {boolean} props.isStudent Whether student attempt badges are visible.
 * @param {Function} props.onSelectQuiz Callback invoked with the quiz ID.
 * @param {Function} props.formatCount Count formatter callback receiving `(count, unit)`.
 * @param {Function} props.t Translation function.
 * @returns {JSX.Element} Quiz list item.
 */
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
      <Warning size={16} weight="fill" aria-hidden="true" className="mt-0.5 shrink-0 text-warning" />
    );
  }
  if (completed) return <CompletedCheckIcon />;
  return (
    <FileText
      size={16}
      weight={active ? 'fill' : 'regular'}
      aria-hidden="true"
      className={`mt-0.5 shrink-0 ${active ? 'text-valley-ink' : 'text-ink-muted'}`}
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
    <StatusPill dir="ltr" toneClass="border-success-border bg-success-bg font-mono-tabular text-success">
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
      <StatusPill toneClass="border-warning-border bg-warning-bg text-warning">
        {t('submission.statusResubmitRequested')}
      </StatusPill>
    );
  }
  if (subStatus === 'graded') {
    return <StudentGradedAssignmentBadge sub={assignment.mySubmission} maxPoints={assignment.maxPoints} />;
  }
  if (subStatus === 'submitted') {
    return (
      <StatusPill toneClass="border-info-border bg-info-bg text-info">
        {t('submission.statusSubmitted')}
      </StatusPill>
    );
  }
  return null;
};

const PendingGradingCountBadge = ({ pendingCount, canManage, t }) => {
  if (!canManage || pendingCount <= 0) return null;
  return (
    <>
      <span aria-hidden="true">·</span>
      <StatusPill toneClass="border-warning-border bg-warning-bg text-warning">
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

/**
 * Renders a single assignment row with status icon, points, pending-grading count, draft badge, and student status pill.
 *
 * @param {object} props Component props.
 * @param {object} props.assignment Assignment summary object.
 * @param {string|null} props.selectedAssignmentId Currently selected assignment ID.
 * @param {boolean} props.completed Whether the assignment counts as completed.
 * @param {boolean} props.resubmitRequested Whether resubmission has been requested.
 * @param {boolean} props.canManage Whether staff badges (draft, pending grading) are visible.
 * @param {boolean} props.isStudent Whether student submission badges are visible.
 * @param {Function} props.onSelectAssignment Callback invoked with the assignment ID.
 * @param {Function} props.formatCount Count formatter callback receiving `(count, unit)`.
 * @param {Function} props.t Translation function.
 * @returns {JSX.Element} Assignment list item.
 */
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

/**
 * Renders the sidebar quizzes subsection for a module or course finals, hiding when empty for non-managers.
 *
 * @param {object} props Component props.
 * @param {Array<object>} props.quizzes Ordered quizzes in this section.
 * @param {string|null} props.selectedQuizId Active quiz ID.
 * @param {Function} props.isQuizPassed Predicate checking pass state by quiz ID.
 * @param {boolean} props.canManage Whether add controls and empty sections are shown.
 * @param {boolean} props.isStudent Whether student status badges are shown.
 * @param {Function} props.onSelectQuiz Quiz selection handler.
 * @param {Function} props.onAddQuiz Add-quiz handler receiving `moduleId`.
 * @param {string|null} props.moduleId Owning module ID, or `null` for course-final quizzes.
 * @param {Function} props.formatCount Count formatter callback receiving `(count, unit)`.
 * @param {Function} props.t Translation function.
 * @returns {JSX.Element|null} Quizzes subsection, or `null` when hidden.
 */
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

// Merge cached progress flags with embedded submission status, letting resubmit_requested take precedence.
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

/**
 * Renders the sidebar assignments subsection for a module or course finals, hiding when empty for non-managers.
 *
 * @param {object} props Component props.
 * @param {Array<object>} props.assignments Ordered assignments in this section.
 * @param {string|null} props.selectedAssignmentId Active assignment ID.
 * @param {Function} props.isAssignmentCompleted Predicate checking completion state by assignment ID.
 * @param {Function} props.isAssignmentResubmitRequested Predicate checking pending resubmission by assignment ID.
 * @param {boolean} props.canManage Whether add controls and empty sections are shown.
 * @param {boolean} props.isStudent Whether student submission badges are shown.
 * @param {Function} props.onSelectAssignment Assignment selection handler.
 * @param {Function} props.onAddAssignment Add-assignment handler receiving `moduleId`.
 * @param {string|null} props.moduleId Owning module ID, or `null` for course-final assignments.
 * @param {Function} props.formatCount Count formatter callback receiving `(count, unit)`.
 * @param {Function} props.t Translation function.
 * @returns {JSX.Element|null} Assignments subsection, or `null` when hidden.
 */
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
    className="inline-flex min-h-9 items-center gap-1 rounded-xs border border-mountain bg-surface px-2.5 py-1 text-xs font-semibold text-valley-ink transition-colors hover:bg-elevated hover:text-gold-ink focus-visible:outline-2 focus-visible:outline-valley-ink"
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
    return <p className="px-4 py-3 text-xs text-ink-muted">{t('quiz.noFinalAssessments')}</p>;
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

/**
 * Renders the course-final assessments card grouping quizzes and assignments with `module === null`.
 *
 * @param {object} props Component props.
 * @param {Array<object>} props.quizzes Course-final quizzes.
 * @param {Array<object>} props.assignments Course-final assignments.
 * @param {string|null} props.selectedQuizId Active quiz ID.
 * @param {string|null} props.selectedAssignmentId Active assignment ID.
 * @param {Function} props.isQuizPassed Predicate checking quiz pass state by ID.
 * @param {Function} props.isAssignmentCompleted Predicate checking assignment completion by ID.
 * @param {Function} props.isAssignmentResubmitRequested Predicate checking pending resubmission by ID.
 * @param {boolean} props.canManage Whether add buttons and an empty card placeholder are shown.
 * @param {boolean} props.isStudent Whether student status badges are shown.
 * @param {Function} props.onSelectQuiz Quiz selection handler.
 * @param {Function} props.onSelectAssignment Assignment selection handler.
 * @param {Function} props.onAddQuiz Add-quiz handler called with `null` for course-final placement.
 * @param {Function} props.onAddAssignment Add-assignment handler called with `null` for course-final placement.
 * @param {Function} props.formatCount Count formatter callback receiving `(count, unit)`.
 * @param {Function} props.t Translation function.
 * @returns {JSX.Element|null} Course-final card, or `null` when empty and user cannot manage.
 */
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
    <div className="overflow-hidden rounded-sm border border-mountain bg-surface shadow-[var(--shadow-sheet-sm)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-mountain bg-recessed px-4 py-3 text-start">
        <div className="flex items-center gap-2">
          <GraduationCap size={17} weight="duotone" aria-hidden="true" className="text-gold-ink" />
          <h3 className="font-display text-sm font-semibold text-ink">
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
