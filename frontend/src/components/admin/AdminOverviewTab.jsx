/**
 * @file Admin overview tab displaying KPI cards, distribution bars, and quick-action shortcuts.
 */
import React from 'react';
import {
  BookOpen,
  ChalkboardTeacher,
  ClipboardText,
  GraduationCap,
  UserPlus,
  UsersThree,
} from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useLanguage } from '../../context/LanguageContext';

const KpiCard = ({ label, value, valueClass = 'text-ink', sublabel, icon, iconClass }) => (
  <article className="flex flex-col rounded-md border border-mountain bg-surface p-5 shadow-[var(--shadow-sheet-sm)] card-lift">
    <div className="flex items-start justify-between gap-3">
      <p className="text-start text-xs font-medium text-ink-secondary">{label}</p>
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border ${iconClass}`}>
        {icon}
      </span>
    </div>
    <p dir="ltr" className={`mt-2 w-fit font-mono-tabular text-3xl font-bold tracking-tight ${valueClass}`}>
      {value}
    </p>
    <p className="mt-auto pt-2 text-start text-xs text-ink-muted tabular-nums">{sublabel}</p>
  </article>
);

const StatsSkeletonGrid = ({ t }) => (
  <div
    role="status"
    aria-busy="true"
    aria-label={t('common.loading')}
    className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
  >
    {[1, 2, 3, 4].map((i) => (
      <div
        key={i}
        className="flex flex-col space-y-2.5 rounded-md border border-mountain bg-surface p-5 shadow-[var(--shadow-sheet-sm)]"
      >
        <div className="flex items-start justify-between gap-3">
          <Skeleton className="h-3.5 w-20" />
          <Skeleton className="h-9 w-9 rounded-sm" />
        </div>
        <Skeleton className="h-8 w-16" />
        <Skeleton className="h-3 w-28" />
      </div>
    ))}
  </div>
);

/**
 * Computes a rounded integer percentage, returning 0 when the denominator is empty.
 *
 * @param {number} part - Subset count.
 * @param {number} total - Total count.
 * @returns {number} Rounded percentage between 0 and 100.
 */
const pct = (part, total) => (total > 0 ? Math.round((part / total) * 100) : 0);

const DistributionBar = ({ title, segments, ariaLabel }) => (
  <div className="space-y-2.5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs font-semibold text-ink">{title}</p>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-secondary">
        {segments.map((seg) => (
          <span key={seg.key} className="inline-flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-full ${seg.barClass}`} aria-hidden="true" />
            <span>{seg.label}:</span>
            <strong dir="ltr" className="font-mono-tabular font-semibold text-ink">
              {seg.count} ({seg.pct}%)
            </strong>
          </span>
        ))}
      </div>
    </div>
    <div
      role="img"
      aria-label={ariaLabel}
      className="flex h-2.5 w-full overflow-hidden rounded-full bg-recessed"
    >
      {segments.map((seg) =>
        seg.pct > 0 ? (
          <div
            key={seg.key}
            className={`h-full transition-[width] duration-300 ${seg.barClass}`}
            style={{ width: `${seg.pct}%` }}
          />
        ) : null
      )}
    </div>
  </div>
);

const PlatformDistributionCard = ({ stats, t }) => {
  const totalUsers = stats.users.total || 0;
  const activeCount = stats.users.active || 0;
  const suspendedCount = stats.users.suspended || 0;
  const studentsCount = stats.users.students || 0;
  const instructorsCount = stats.users.instructors || 0;
  const adminsCount = (stats.users.admins || 0) + (stats.users.superAdmins || 0);

  const healthSegments = [
    { key: 'active', label: t('admin.statusActive'), count: activeCount, pct: pct(activeCount, totalUsers), barClass: 'bg-success' },
    { key: 'suspended', label: t('admin.statusSuspended'), count: suspendedCount, pct: pct(suspendedCount, totalUsers), barClass: 'bg-danger' },
  ];

  const roleSegments = [
    { key: 'students', label: t('admin.kpiStudents'), count: studentsCount, pct: pct(studentsCount, totalUsers), barClass: 'bg-cobalt' },
    { key: 'instructors', label: t('admin.kpiInstructors'), count: instructorsCount, pct: pct(instructorsCount, totalUsers), barClass: 'bg-gold' },
    { key: 'admins', label: t('role.admin'), count: adminsCount, pct: pct(adminsCount, totalUsers), barClass: 'bg-indigo' },
  ];

  return (
    <div className="flex flex-col justify-between rounded-md border border-mountain bg-surface p-6 shadow-[var(--shadow-sheet-sm)] lg:col-span-7">
      <h2 className="font-display text-lg font-bold text-ink">{t('admin.distributionTitle')}</h2>
      <div className="mt-6 space-y-6">
        <DistributionBar
          title={t('admin.accountHealth')}
          segments={healthSegments}
          ariaLabel={`${t('admin.accountHealth')}: ${activeCount}/${totalUsers}`}
        />
        <DistributionBar
          title={t('admin.roleDistribution')}
          segments={roleSegments}
          ariaLabel={`${t('admin.roleDistribution')}: ${studentsCount}/${instructorsCount}/${adminsCount}`}
        />
      </div>
    </div>
  );
};

/**
 * Renders platform KPIs, account health and role distribution charts, and quick-action buttons.
 *
 * @param {object} props - Component props.
 * @param {object|null} props.stats - Aggregated stats response from the admin API.
 * @param {boolean} props.statsLoading - Shows skeleton placeholders while true.
 * @param {boolean} props.isSuperAdmin - Reveals the Audit Logs shortcut when true.
 * @param {() => void} props.onOpenCreateStaff - Opens the staff creation modal.
 * @param {(tabId: string) => void} props.onSelectTab - Switches the active admin console tab.
 * @returns {React.ReactElement|null} Overview tab panel, skeleton grid, or null before stats exist.
 */
export const AdminOverviewTab = ({ stats, statsLoading, isSuperAdmin, onOpenCreateStaff, onSelectTab }) => {
  const { t } = useLanguage();
  if (statsLoading) return <StatsSkeletonGrid t={t} />;
  if (!stats) return null;

  return (
    <div className="content-reveal space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label={t('admin.kpiUsers')}
          value={stats.users.total}
          sublabel={t('admin.kpiActiveSuspended', { active: stats.users.active, suspended: stats.users.suspended })}
          icon={<UsersThree size={18} weight="duotone" aria-hidden="true" />}
          iconClass="border-valley-line bg-cobalt-soft text-cobalt-ink"
        />
        <KpiCard
          label={t('admin.kpiInstructors')}
          value={stats.users.instructors}
          sublabel={t('admin.kpiAdminsCount', { count: stats.users.admins + stats.users.superAdmins })}
          icon={<ChalkboardTeacher size={18} weight="duotone" aria-hidden="true" />}
          iconClass="border-gold/40 bg-gold-soft text-gold-ink"
        />
        <KpiCard
          label={t('admin.kpiStudents')}
          value={stats.users.students}
          sublabel={t('admin.kpiEnrollments', { count: stats.enrollments.total })}
          icon={<GraduationCap size={18} weight="duotone" aria-hidden="true" />}
          iconClass="border-indigo/25 bg-indigo-soft text-indigo-ink"
        />
        <KpiCard
          label={t('admin.kpiCourses')}
          value={stats.courses.total}
          sublabel={t('admin.kpiLessons', { count: stats.lessons.total })}
          icon={<BookOpen size={18} weight="duotone" aria-hidden="true" />}
          iconClass="border-success-border bg-success-bg text-success"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <PlatformDistributionCard stats={stats} t={t} />

        <div className="flex flex-col rounded-md border border-mountain bg-surface p-6 shadow-[var(--shadow-sheet-sm)] lg:col-span-5">
          <h2 className="font-display text-lg font-bold text-ink">{t('admin.quickActionsTitle')}</h2>
          <p className="mt-1 text-sm text-ink-secondary">{t('admin.quickActionsDesc')}</p>
          <div className="mt-5 flex flex-col gap-2.5">
            <Button type="button" onClick={onOpenCreateStaff} className="w-full justify-center">
              <UserPlus size={16} weight="bold" aria-hidden="true" />
              {t('admin.addInstructorCta')}
            </Button>
            <Button type="button" variant="outline" onClick={() => onSelectTab('courses')} className="w-full justify-center">
              <BookOpen size={16} weight="duotone" aria-hidden="true" />
              {t('admin.tabCourses')}
            </Button>
            {isSuperAdmin && (
              <Button type="button" variant="outline" onClick={() => onSelectTab('audit')} className="w-full justify-center">
                <ClipboardText size={16} weight="duotone" aria-hidden="true" />
                {t('admin.tabAudit')}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
