/**
 * @file Four-card KPI summary strip for Instructor Studio displaying course counts,
 * enrolled students, pending grading backlog, and average learner progress.
 */

import React from 'react';
import { BookOpen, ClockCountdown, TrendUp, UsersThree } from '@phosphor-icons/react';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { clampProgressWidth, formatProgressDisplay } from './instructorHelpers';

const KpiSkeletonGrid = ({ t }) => (
  <div
    role="status"
    aria-busy="true"
    aria-label={t('common.loading')}
    className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
  >
    {[1, 2, 3, 4].map((item) => (
      <div
        key={item}
        className="flex min-h-[154px] flex-col rounded-md border border-mountain bg-surface p-5 shadow-[var(--shadow-sheet-sm)]"
      >
        <div className="flex items-start justify-between gap-3">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-9 w-9 rounded-sm" />
        </div>
        <Skeleton className="mt-2 h-9 w-16" />
        <Skeleton className="mt-2.5 h-2 w-full rounded-full" />
        <Skeleton className="mt-auto h-3 w-36 pt-1.5" />
      </div>
    ))}
  </div>
);

const KpiCard = ({ label, value, valueClass, sublabel, icon, iconClass, borderClass = 'border-mountain', children }) => (
  <article className={`flex min-h-[154px] flex-col rounded-md border ${borderClass} bg-surface p-5 shadow-[var(--shadow-sheet-sm)] card-lift`}>
    <div className="flex items-start justify-between gap-3">
      <p className="text-start text-xs font-medium text-ink-secondary">{label}</p>
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border ${iconClass}`}>
        {icon}
      </span>
    </div>
    <p dir="ltr" className={`mt-2 w-fit font-mono-tabular text-3xl font-bold tracking-tight ${valueClass}`}>
      {value}
    </p>
    {children}
    <p className="mt-auto pt-2 text-start text-xs text-ink-muted">{sublabel}</p>
  </article>
);

const ProgressBarTrack = ({ value, label, t }) => {
  const width = clampProgressWidth(value);
  if (value === null || value === undefined) {
    return (
      <div aria-hidden="true" className="mt-2.5 h-2 w-full rounded-full bg-recessed" />
    );
  }
  return (
    <Progress
      value={width}
      aria-label={t('instructor.progressBarAria', { pct: label })}
      indicatorClassName="bg-success"
      className="mt-2.5"
    />
  );
};

// Tailor enrolled-student subcopy to scope ('all' vs 'mine') and highlight pending grading urgency.
const buildKpiPresentation = (kpis, scope, t) => {
  const hasPending = kpis.pendingGradingCount > 0;
  const hasProgress = kpis.averageProgressPercentage !== null;
  const progressLabel = formatProgressDisplay(kpis.averageProgressPercentage);
  return {
    enrolledSub: scope === 'all' ? t('instructor.kpiEnrolledAllSub') : t('instructor.kpiEnrolledMineSub'),
    pendingSub: hasPending ? t('instructor.kpiPendingSub') : t('instructor.kpiPendingClear'),
    pendingValueClass: hasPending ? 'text-ink' : 'text-success',
    pendingBorderClass: hasPending ? 'border-gold/55 dark:border-gold/45' : 'border-mountain',
    pendingIconClass: hasPending
      ? 'border-gold/40 bg-gold-soft text-gold-ink'
      : 'border-success-border bg-success-bg text-success',
    progressLabel,
    progressSub: hasProgress ? t('instructor.kpiProgressSub') : t('instructor.kpiProgressNoEnrollments'),
  };
};

/**
 * Renders the Instructor Studio KPI ledger grid with a skeleton placeholder during initial load.
 *
 * @param {object} props
 * @param {object|null} props.kpis - Normalized dashboard KPI metrics.
 * @param {'mine'|'all'} props.scope - Active studio scope used to select enrolled-student copy.
 * @param {boolean} props.loading - Shows skeleton cards only when no prior KPI payload is available.
 * @param {(key: string, params?: object) => string} props.t - Translation function.
 * @returns {JSX.Element|null}
 */
export const InstructorKpiGrid = ({ kpis, scope, loading, t }) => {
  if (loading && !kpis) return <KpiSkeletonGrid t={t} />;
  if (!kpis) return null;

  const view = buildKpiPresentation(kpis, scope, t);

  return (
    <section
      aria-label={t('instructor.title')}
      className="content-reveal grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      <KpiCard
        label={t('instructor.kpiTotalCourses')}
        value={kpis.totalCourses}
        valueClass="text-ink"
        sublabel={t('instructor.kpiStatusBreakdown', kpis.statusCounts)}
        icon={<BookOpen size={18} weight="duotone" aria-hidden="true" />}
        iconClass="border-valley-line bg-cobalt-soft text-cobalt-ink"
      />
      <KpiCard
        label={t('instructor.kpiEnrolledStudents')}
        value={kpis.totalEnrolledStudents}
        valueClass="text-ink"
        sublabel={view.enrolledSub}
        icon={<UsersThree size={18} weight="duotone" aria-hidden="true" />}
        iconClass="border-indigo/25 bg-indigo-soft text-indigo-ink"
      />
      <KpiCard
        label={t('instructor.kpiPendingGrading')}
        value={kpis.pendingGradingCount}
        valueClass={view.pendingValueClass}
        borderClass={view.pendingBorderClass}
        sublabel={view.pendingSub}
        icon={<ClockCountdown size={18} weight="duotone" aria-hidden="true" />}
        iconClass={view.pendingIconClass}
      />
      <KpiCard
        label={t('instructor.kpiAvgProgress')}
        value={view.progressLabel}
        valueClass="text-success"
        sublabel={view.progressSub}
        icon={<TrendUp size={18} weight="duotone" aria-hidden="true" />}
        iconClass="border-success-border bg-success-bg text-success"
      >
        <ProgressBarTrack value={kpis.averageProgressPercentage} label={view.progressLabel} t={t} />
      </KpiCard>
    </section>
  );
};
