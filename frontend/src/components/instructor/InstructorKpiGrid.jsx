/**
 * @file Four-card KPI summary strip for Instructor Studio displaying course counts,
 * enrolled students, pending grading backlog, and average learner progress.
 */

import React from 'react';
import { BookOpen, ClockCountdown, TrendUp, UsersThree } from '@phosphor-icons/react';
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
        className="h-32 animate-pulse rounded-xl border border-[#99F6E4] bg-white"
      />
    ))}
  </div>
);

const KpiCard = ({ label, value, valueClass, sublabel, icon, iconBoxClass, children }) => (
  <article className="flex flex-col justify-between rounded-xl border border-[#99F6E4] bg-white p-5 shadow-xs">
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
    <p className="mt-1.5 text-start text-xs text-[#335C5D]">{sublabel}</p>
  </article>
);

const ProgressBarTrack = ({ value, label, t }) => {
  const width = clampProgressWidth(value);
  if (value === null || value === undefined) {
    return (
      <div aria-hidden="true" className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#CCFBF1]" />
    );
  }
  return (
    <div
      role="progressbar"
      aria-valuenow={width}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={t('instructor.progressBarAria', { pct: label })}
      className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#CCFBF1]"
    >
      <div
        className="h-full rounded-full bg-[#0D9488] transition-all duration-300"
        style={{ width: `${width}%` }}
      />
    </div>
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
    pendingValueClass: hasPending ? 'text-[#D97706]' : 'text-[#059669]',
    pendingIconClass: hasPending ? 'bg-[#FEF3C7] text-[#92400E]' : 'bg-[#D1FAE5] text-[#065F46]',
    progressLabel,
    progressSub: hasProgress ? t('instructor.kpiProgressSub') : t('instructor.kpiProgressNoEnrollments'),
  };
};

/**
 * Renders the Instructor Studio KPI grid with a skeleton placeholder during initial load.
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
    <section aria-label={t('instructor.title')} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <KpiCard
        label={t('instructor.kpiTotalCourses')}
        value={kpis.totalCourses}
        valueClass="text-[#0D2E2F]"
        sublabel={t('instructor.kpiStatusBreakdown', kpis.statusCounts)}
        icon={<BookOpen size={18} weight="duotone" aria-hidden="true" />}
        iconBoxClass="bg-[#E6F7F5] text-[#0F766E]"
      />
      <KpiCard
        label={t('instructor.kpiEnrolledStudents')}
        value={kpis.totalEnrolledStudents}
        valueClass="text-[#0284C7]"
        sublabel={view.enrolledSub}
        icon={<UsersThree size={18} weight="duotone" aria-hidden="true" />}
        iconBoxClass="bg-[#E0F2FE] text-[#0369A1]"
      />
      <KpiCard
        label={t('instructor.kpiPendingGrading')}
        value={kpis.pendingGradingCount}
        valueClass={view.pendingValueClass}
        sublabel={view.pendingSub}
        icon={<ClockCountdown size={18} weight="duotone" aria-hidden="true" />}
        iconBoxClass={view.pendingIconClass}
      />
      <KpiCard
        label={t('instructor.kpiAvgProgress')}
        value={view.progressLabel}
        valueClass="text-[#0F766E]"
        sublabel={view.progressSub}
        icon={<TrendUp size={18} weight="duotone" aria-hidden="true" />}
        iconBoxClass="bg-[#CCFBF1] text-[#0F766E]"
      >
        <ProgressBarTrack value={kpis.averageProgressPercentage} label={view.progressLabel} t={t} />
      </KpiCard>
    </section>
  );
};
