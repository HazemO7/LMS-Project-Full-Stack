/**
 * @file Student "My Grades" summary view displaying KPI cards, progress bar, and
 * clickable quiz and assignment rows derived from loaded course payloads.
 */

import React, { useMemo } from 'react';
import {
  ArrowRight,
  ClipboardText,
  GraduationCap,
  ListChecks,
  TrendUp,
} from '@phosphor-icons/react';
import { AlertBanner } from '../ui/AlertBanner';
import { Button } from '../ui/button';
import { Progress } from '../ui/progress';
import { Skeleton } from '../ui/skeleton';
import {
  GRADEBOOK_TONE_CLASSES,
  clampProgressWidth,
  deriveStudentGradesSummary,
  formatGradePercentage,
  formatPointsValue,
} from './gradebookHelpers';

const AttemptsMeta = ({ count, formatCount }) => (
  <span className="mt-0.5 block text-xs tabular-nums text-ink-muted">
    {formatCount(count ?? 0, 'attempt')}
  </span>
);

const StudentGradesSkeleton = ({ t }) => (
  <div role="status" aria-busy="true" aria-label={t('common.loading')} className="space-y-5">
    <div className="grid gap-4 sm:grid-cols-3">
      {[1, 2, 3].map((idx) => (
        <div
          key={idx}
          className="rounded-md border border-mountain bg-surface p-5 shadow-[var(--shadow-sheet-sm)]"
        >
          <Skeleton className="h-20 w-full" />
        </div>
      ))}
    </div>
    <div className="space-y-2 rounded-md border border-mountain bg-surface p-4 shadow-[var(--shadow-sheet-sm)]">
      {[1, 2, 3, 4].map((idx) => (
        <Skeleton key={idx} className="h-12 w-full" />
      ))}
    </div>
  </div>
);

const invokeIfError = (hasError, callback) => {
  if (hasError && typeof callback === 'function') callback();
};

const hasQuizFailure = (state) => Boolean(state.quizzesError || state.quizzesLoadFailed);
const hasAssignmentFailure = (state) =>
  Boolean(state.assignmentsError || state.assignmentsLoadFailed);

const StudentGradesError = ({ assessmentState, t }) => {
  const state = assessmentState || {};
  const handleRetry = () => {
    invokeIfError(hasQuizFailure(state), state.onRetryQuizzes);
    invokeIfError(hasAssignmentFailure(state), state.onRetryAssignments);
    invokeIfError(Boolean(state.progressLoadFailed), state.onRetryProgress);
  };

  return (
    <AlertBanner variant="error">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>{t('gradebook.studentLoadError')}</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleRetry}
          className="border-danger-border bg-surface text-danger hover:bg-danger-bg"
        >
          {t('common.retry')}
        </Button>
      </div>
    </AlertBanner>
  );
};

const StudentKpiCard = ({ label, value, valueClass, icon, iconBoxClass, children }) => (
  <article className="card-lift flex flex-col justify-between rounded-md border border-mountain bg-surface p-5 shadow-[var(--shadow-sheet-sm)]">
    <div className="flex items-start justify-between gap-3">
      <p className="text-start text-xs font-semibold text-ink-secondary">{label}</p>
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border ${iconBoxClass}`}>
        {icon}
      </span>
    </div>
    <p dir="ltr" className={`mt-2 w-fit font-mono-tabular text-3xl font-bold ${valueClass}`}>
      {value}
    </p>
    {children}
  </article>
);

const ProgressBarTrack = ({ value, label }) => {
  const width = clampProgressWidth(value);
  if (value === null || value === undefined) {
    return (
      <div
        aria-hidden="true"
        className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-recessed"
      />
    );
  }
  return <Progress value={width} aria-label={label} indicatorClassName="bg-success" className="mt-2.5 w-full" />;
};

const ProgressStaleNotice = ({ assessmentState, t }) => {
  if (!assessmentState?.progressLoadFailed) return null;
  return (
    <AlertBanner variant="warning">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>{t('gradebook.progressLoadError')}</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={assessmentState.onRetryProgress}
          className="border-warning-border bg-surface text-warning hover:bg-warning-bg"
        >
          {t('common.retry')}
        </Button>
      </div>
    </AlertBanner>
  );
};

const StudentKpiStrip = ({ summary, progressLoadFailed, t }) => {
  const progressValue = progressLoadFailed ? null : summary.progressPercentage;
  const hasPending = (summary.pendingGradingCount ?? 0) > 0;
  const displayedOverallPct = hasPending
    ? summary.gradedOverallPercentage
    : summary.overallGradePercentage;
  const gradeLabel = formatGradePercentage(displayedOverallPct);
  const progressLabel = formatGradePercentage(progressValue);
  const pointsLabel = `${formatPointsValue(summary.earnedPoints)} / ${formatPointsValue(summary.totalPoints)}`;
  const pendingPointsLabel = formatPointsValue(summary.pendingPoints);

  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <StudentKpiCard
        label={t('gradebook.studentKpiOverallGrade')}
        value={gradeLabel}
        valueClass="text-cobalt-ink"
        icon={<GraduationCap size={18} weight="duotone" aria-hidden="true" />}
        iconBoxClass="border-valley-line bg-cobalt-soft text-cobalt-ink"
      >
        {hasPending && (
          <p className="mt-1.5 text-xs text-ink-muted">
            {t('gradebook.studentPendingExcludeNote', {
              count: summary.pendingGradingCount,
              points: pendingPointsLabel,
            })}
          </p>
        )}
      </StudentKpiCard>
      <StudentKpiCard
        label={t('gradebook.studentKpiEarnedPoints')}
        value={pointsLabel}
        valueClass="text-ink"
        icon={<ClipboardText size={18} weight="duotone" aria-hidden="true" />}
        iconBoxClass="border-gold/40 bg-gold-soft text-gold-ink"
      >
        {hasPending && (
          <p className="mt-1.5 text-xs text-ink-muted">
            {t('gradebook.studentPendingPointsNote', { points: pendingPointsLabel })}
          </p>
        )}
      </StudentKpiCard>
      <StudentKpiCard
        label={t('gradebook.studentKpiCourseProgress')}
        value={progressLabel}
        valueClass="text-success"
        icon={<TrendUp size={18} weight="duotone" aria-hidden="true" />}
        iconBoxClass="border-success-border bg-success-bg text-success"
      >
        <ProgressBarTrack value={progressValue} label={progressLabel} />
      </StudentKpiCard>
    </div>
  );
};

const AssessmentRowBadges = ({ row, showLate, t }) => (
  <div className="flex flex-wrap items-center gap-1.5">
    <span
      className={`inline-block rounded-xs px-2 py-0.5 text-xs font-semibold ${GRADEBOOK_TONE_CLASSES[row.tone]}`}
    >
      {t(row.badgeKey)}
    </span>
    {showLate && row.isLate && (
      <span
        className={`inline-block rounded-xs px-2 py-0.5 text-xs font-semibold ${GRADEBOOK_TONE_CLASSES.warning}`}
      >
        {t('submission.lateBadge')}
      </span>
    )}
  </div>
);

const AssessmentRowButton = ({ row, isQuiz, onSelect, formatCount, t }) => (
  <li>
    <button
      type="button"
      onClick={() => onSelect(row.id)}
      className="grid min-h-[58px] w-full grid-cols-1 items-center gap-2 bg-surface px-4 py-3 text-start transition-colors hover:bg-elevated/70 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-valley-ink sm:grid-cols-[minmax(0,1fr)_auto_auto_auto]"
    >
      <div className="min-w-0 text-start">
        <span
          dir="auto"
          className="block truncate text-sm font-semibold text-ink ltr:text-left rtl:text-right"
        >
          {row.title}
        </span>
        {isQuiz && <AttemptsMeta count={row.attemptsUsed} formatCount={formatCount} />}
      </div>
      <div className="sm:w-44">
        <AssessmentRowBadges row={row} showLate={!isQuiz} t={t} />
      </div>
      <span
        dir="ltr"
        className="inline-block w-fit font-mono-tabular text-sm font-semibold text-ink sm:min-w-[84px] sm:text-end"
      >
        {row.scoreText}
      </span>
      <ArrowRight
        size={16}
        weight="bold"
        aria-hidden="true"
        className="hidden shrink-0 text-valley-ink sm:block rtl:rotate-180"
      />
    </button>
  </li>
);

const AssessmentGroupList = ({ heading, rows, isQuiz, onSelect, formatCount, t }) => {
  if (rows.length === 0) return null;
  const Icon = isQuiz ? ListChecks : ClipboardText;
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2 text-start">
        <Icon size={18} weight="duotone" aria-hidden="true" className="text-valley-ink" />
        <h3 className="font-display text-base font-bold text-ink">{heading}</h3>
      </div>
      <div className="overflow-hidden rounded-md border border-mountain bg-surface shadow-[var(--shadow-sheet-sm)]">
        <div
          aria-hidden="true"
          className="hidden grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-2 border-b border-mountain bg-recessed/60 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted sm:grid"
        >
          <span className="text-start">{t('gradebook.studentColAssessment')}</span>
          <span className="w-44 text-start">{t('gradebook.studentColStatus')}</span>
          <span className="min-w-[84px] text-end">{t('gradebook.studentColScore')}</span>
          <span className="w-4" />
        </div>
        <ul className="divide-y divide-mountain/70">
          {rows.map((row) => (
            <AssessmentRowButton
              key={row.id}
              row={row}
              isQuiz={isQuiz}
              onSelect={onSelect}
              formatCount={formatCount}
              t={t}
            />
          ))}
        </ul>
      </div>
    </div>
  );
};

const StudentNoAssessments = ({ t }) => (
  <div className="rounded-sm border border-mountain bg-recessed p-10 text-center">
    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-sm border border-valley-line bg-valley text-valley-ink">
      <GraduationCap size={24} weight="duotone" aria-hidden="true" />
    </div>
    <h3 className="mt-4 font-display text-lg font-semibold text-ink">
      {t('gradebook.studentNoAssessmentsTitle')}
    </h3>
    <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-secondary">
      {t('gradebook.studentNoAssessmentsBody')}
    </p>
  </div>
);

// Quiz/assignment failures block the whole summary, whereas progressLoadFailed only degrades
// the progress card to a warning banner so students can still inspect their grades.
const getAssessmentGateState = (assessmentState) => {
  const state = assessmentState || {};
  if (hasQuizFailure(state) || hasAssignmentFailure(state)) return 'error';
  if (!state.quizzesLoaded || !state.assignmentsLoaded) return 'loading';
  return 'ready';
};

const StudentGradesContent = ({ summary, onSelectQuiz, onSelectAssignment, formatCount, t }) => {
  if (summary.totalAssessments === 0) return <StudentNoAssessments t={t} />;
  return (
    <div className="space-y-6">
      <AssessmentGroupList
        heading={t('gradebook.studentQuizzesHeading')}
        rows={summary.quizRows}
        isQuiz
        onSelect={onSelectQuiz}
        formatCount={formatCount}
        t={t}
      />
      <AssessmentGroupList
        heading={t('gradebook.studentAssignmentsHeading')}
        rows={summary.assignmentRows}
        isQuiz={false}
        onSelect={onSelectAssignment}
        formatCount={formatCount}
        t={t}
      />
    </div>
  );
};

/**
 * Renders a student's personal grade summary derived purely from already-loaded quiz,
 * assignment, and progress payloads without calling the instructor gradebook endpoint.
 *
 * @param {object} props
 * @param {Array<object>} props.quizzes - Loaded course quizzes with student attempt summaries.
 * @param {Array<object>} props.assignments - Loaded course assignments with mySubmission metadata.
 * @param {object} [props.progressData] - Unified course progress payload.
 * @param {object} [props.assessmentState] - Loading/failure flags and retry callbacks for each payload.
 * @param {(quizId: string) => void} props.onSelectQuiz - Opens the clicked quiz in CourseDetails.
 * @param {(assignmentId: string) => void} props.onSelectAssignment - Opens the clicked assignment in CourseDetails.
 * @param {(count: number, unit: string) => string} props.formatCount - Pluralized count formatter.
 * @param {(key: string, params?: object) => string} props.t - Translation function.
 * @returns {JSX.Element}
 */
export const StudentGradesSummary = ({
  quizzes,
  assignments,
  progressData,
  assessmentState,
  onSelectQuiz,
  onSelectAssignment,
  formatCount,
  t,
}) => {
  const summary = useMemo(
    () => deriveStudentGradesSummary({ quizzes, assignments, progressData }),
    [quizzes, assignments, progressData]
  );

  const gate = getAssessmentGateState(assessmentState);
  if (gate === 'error') {
    return <StudentGradesError assessmentState={assessmentState} t={t} />;
  }
  if (gate === 'loading') {
    return <StudentGradesSkeleton t={t} />;
  }

  return (
    <div className="space-y-6">
      <ProgressStaleNotice assessmentState={assessmentState} t={t} />
      <StudentKpiStrip
        summary={summary}
        progressLoadFailed={Boolean(assessmentState?.progressLoadFailed)}
        t={t}
      />
      <StudentGradesContent
        summary={summary}
        onSelectQuiz={onSelectQuiz}
        onSelectAssignment={onSelectAssignment}
        formatCount={formatCount}
        t={t}
      />
    </div>
  );
};
