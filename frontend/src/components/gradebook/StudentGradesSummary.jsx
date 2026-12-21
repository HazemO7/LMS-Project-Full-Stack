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
import {
  GRADEBOOK_TONE_CLASSES,
  clampProgressWidth,
  deriveStudentGradesSummary,
  formatGradePercentage,
  formatPointsValue,
} from './gradebookHelpers';

const AttemptsMeta = ({ count, formatCount }) => (
  <span className="mt-0.5 block text-xs text-[#4A6F70]">
    {formatCount(count ?? 0, 'attempt')}
  </span>
);

const StudentGradesSkeleton = ({ t }) => (
  <div role="status" aria-busy="true" aria-label={t('common.loading')} className="space-y-5">
    <div className="grid gap-4 sm:grid-cols-3">
      {[1, 2, 3].map((idx) => (
        <div key={idx} className="h-28 animate-pulse rounded-xl border border-[#99F6E4] bg-[#F0FDFA]" />
      ))}
    </div>
    <div className="space-y-2 rounded-xl border border-[#99F6E4] bg-white p-4">
      {[1, 2, 3, 4].map((idx) => (
        <div key={idx} className="h-12 animate-pulse rounded-lg bg-[#E6F7F5]" />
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
        <button
          type="button"
          onClick={handleRetry}
          className="inline-flex min-h-[36px] items-center rounded-lg border border-[#FECACA] bg-white px-3 py-1.5 text-xs font-semibold text-[#991B1B] hover:bg-[#FEF2F2]"
        >
          {t('common.retry')}
        </button>
      </div>
    </AlertBanner>
  );
};

const StudentKpiCard = ({ label, value, valueClass, icon, iconBoxClass, children }) => (
  <article className="flex flex-col justify-between rounded-xl border border-[#99F6E4] bg-[#F0FDFA] p-5">
    <div className="flex items-start justify-between gap-3">
      <p className="text-start text-xs font-semibold text-[#4A6F70]">{label}</p>
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${iconBoxClass}`}>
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
    return <div aria-hidden="true" className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#CCFBF1]" />;
  }
  return (
    <div
      role="progressbar"
      aria-valuenow={width}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#CCFBF1]"
    >
      <div
        className="h-full rounded-full bg-[#0D9488] transition-all duration-300"
        style={{ width: `${width}%` }}
      />
    </div>
  );
};

const ProgressStaleNotice = ({ assessmentState, t }) => {
  if (!assessmentState?.progressLoadFailed) return null;
  return (
    <AlertBanner variant="warning">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>{t('gradebook.progressLoadError')}</span>
        <button
          type="button"
          onClick={assessmentState.onRetryProgress}
          className="inline-flex min-h-[36px] items-center rounded-lg border border-[#F59E0B] bg-white px-3 py-1.5 text-xs font-semibold text-[#92400E] hover:bg-[#FFFBEB]"
        >
          {t('common.retry')}
        </button>
      </div>
    </AlertBanner>
  );
};

const StudentKpiStrip = ({ summary, progressLoadFailed, t }) => {
  const progressValue = progressLoadFailed ? null : summary.progressPercentage;
  const gradeLabel = formatGradePercentage(summary.overallGradePercentage);
  const progressLabel = formatGradePercentage(progressValue);
  const pointsLabel = `${formatPointsValue(summary.earnedPoints)} / ${formatPointsValue(summary.totalPoints)}`;

  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <StudentKpiCard
        label={t('gradebook.studentKpiOverallGrade')}
        value={gradeLabel}
        valueClass="text-[#0F766E]"
        icon={<GraduationCap size={18} weight="duotone" aria-hidden="true" />}
        iconBoxClass="bg-[#CCFBF1] text-[#0F766E]"
      />
      <StudentKpiCard
        label={t('gradebook.studentKpiEarnedPoints')}
        value={pointsLabel}
        valueClass="text-[#0D2E2F]"
        icon={<ClipboardText size={18} weight="duotone" aria-hidden="true" />}
        iconBoxClass="bg-[#E6F7F5] text-[#0F766E]"
      />
      <StudentKpiCard
        label={t('gradebook.studentKpiCourseProgress')}
        value={progressLabel}
        valueClass="text-[#0F766E]"
        icon={<TrendUp size={18} weight="duotone" aria-hidden="true" />}
        iconBoxClass="bg-[#CCFBF1] text-[#0F766E]"
      >
        <ProgressBarTrack value={progressValue} label={progressLabel} />
      </StudentKpiCard>
    </div>
  );
};

const AssessmentRowBadges = ({ row, showLate, t }) => (
  <div className="flex flex-wrap items-center gap-1.5">
    <span
      className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold ${GRADEBOOK_TONE_CLASSES[row.tone]}`}
    >
      {t(row.badgeKey)}
    </span>
    {showLate && row.isLate && (
      <span
        className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold ${GRADEBOOK_TONE_CLASSES.warning} ring-1 ring-[#FDE68A]`}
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
      className="grid min-h-[58px] w-full grid-cols-1 items-center gap-2 px-4 py-3 text-start transition-colors hover:bg-[#0D9488]/10 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto]"
    >
      <div className="min-w-0 text-start">
        <span className="block truncate text-sm font-semibold text-[#0D2E2F]">
          <bdi>{row.title}</bdi>
        </span>
        {isQuiz && <AttemptsMeta count={row.attemptsUsed} formatCount={formatCount} />}
      </div>
      <div className="sm:w-44">
        <AssessmentRowBadges row={row} showLate={!isQuiz} t={t} />
      </div>
      <span
        dir="ltr"
        className="inline-block w-fit font-mono-tabular text-sm font-semibold text-[#0D2E2F] sm:min-w-[84px] sm:text-end"
      >
        {row.scoreText}
      </span>
      <ArrowRight
        size={16}
        weight="bold"
        aria-hidden="true"
        className="hidden shrink-0 text-[#0F766E] sm:block rtl:rotate-180"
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
        <Icon size={18} weight="duotone" aria-hidden="true" className="text-[#0D9488]" />
        <h3 className="font-display text-base font-bold text-[#0D2E2F]">{heading}</h3>
      </div>
      <div className="overflow-hidden rounded-xl border border-[#99F6E4] bg-white">
        <div
          aria-hidden="true"
          className="hidden grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-2 border-b border-[#CCFBF1] bg-[#F0FDFA] px-4 py-2.5 text-xs font-semibold text-[#0F766E] sm:grid"
        >
          <span className="text-start">{t('gradebook.studentColAssessment')}</span>
          <span className="w-44 text-start">{t('gradebook.studentColStatus')}</span>
          <span className="min-w-[84px] text-end">{t('gradebook.studentColScore')}</span>
          <span className="w-4" />
        </div>
        <ul className="divide-y divide-[#CCFBF1]">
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
  <div className="rounded-xl border border-[#99F6E4] bg-[#F0FDFA] p-10 text-center">
    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#CCFBF1] text-[#0D9488]">
      <GraduationCap size={24} weight="duotone" aria-hidden="true" />
    </div>
    <h3 className="mt-4 font-display text-lg font-semibold text-[#0D2E2F]">
      {t('gradebook.studentNoAssessmentsTitle')}
    </h3>
    <p className="mx-auto mt-1.5 max-w-md text-sm text-[#335C5D]">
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
