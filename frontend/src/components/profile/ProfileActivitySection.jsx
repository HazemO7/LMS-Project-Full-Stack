/**
 * @file Lazy-loaded learning (student) or teaching (staff) activity snapshot inside Profile.
 */
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  ChalkboardTeacher,
  CheckCircle,
  Clock,
  GraduationCap,
  Plus,
  ShieldCheck,
  Users,
} from '@phosphor-icons/react';
import { coursesAPI, instructorAPI, progressAPI } from '@/services/api';
import { useLanguage } from '@/context/LanguageContext';
import { isAdminOrSuper } from '@/utils/roleUtils';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';

const StatCard = ({ label, value, icon }) => (
  <div className="rounded-sm border border-mountain bg-recessed/50 p-4">
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs font-medium text-ink-secondary">{label}</span>
      {icon}
    </div>
    <p className="mt-2 font-mono-tabular text-2xl font-bold text-ink">{value}</p>
  </div>
);

const ActivitySkeleton = ({ label }) => (
  <div
    role="status"
    aria-busy="true"
    aria-label={label}
    className="space-y-6 rounded-md border border-mountain bg-surface p-6 shadow-[var(--shadow-sheet-sm)] sm:p-7"
  >
    <div className="space-y-2">
      <Skeleton className="h-5 w-44" />
      <Skeleton className="h-3.5 w-72 max-w-full" />
    </div>
    <div className="grid gap-4 sm:grid-cols-3">
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
    <div className="space-y-3">
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-20 w-full" />
    </div>
  </div>
);

const ActivityErrorCard = ({ error, onRetry, t, tServer }) => (
  <section className="rounded-md border border-mountain bg-surface p-6 shadow-[var(--shadow-sheet-sm)] sm:p-7">
    <AlertBanner variant="error">{tServer(error)}</AlertBanner>
    <Button type="button" variant="outline" size="sm" onClick={onRetry} className="mt-4">
      {t('common.retry')}
    </Button>
  </section>
);

const useAsyncActivity = (loader, fallbackError) => {
  const [state, setState] = useState({ loading: true, error: '', data: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    loader()
      .then((data) => {
        if (active) setState({ loading: false, error: '', data });
      })
      .catch((err) => {
        if (active) {
          setState({ loading: false, error: err?.message || fallbackError, data: null });
        }
      });
    return () => {
      active = false;
    };
  }, [loader, fallbackError, attempt]);

  const retry = () => {
    setState({ loading: true, error: '', data: null });
    setAttempt((prev) => prev + 1);
  };

  return { ...state, retry };
};

const normalizeStudentProgressRow = (course, result) => {
  if (result.status !== 'fulfilled') {
    return {
      course,
      unavailable: true,
      completedCount: null,
      totalLessons: null,
      percentage: null,
    };
  }
  const progress = result.value;
  return {
    course,
    unavailable: false,
    completedCount: Number(progress?.completedCount || 0),
    totalLessons: Number(progress?.totalLessons || 0),
    percentage: Math.round(Number(progress?.percentage || 0)),
  };
};

const summarizeStudentRows = (rows) => {
  const availableRows = rows.filter((row) => !row.unavailable);
  const count = availableRows.length;
  const totalCompleted = count
    ? availableRows.reduce((sum, row) => sum + row.completedCount, 0)
    : null;
  const avgProgress = count
    ? Math.round(availableRows.reduce((sum, row) => sum + row.percentage, 0) / count)
    : null;
  return { rows, totalCompleted, avgProgress, hasUnavailable: count < rows.length };
};

const fetchStudentActivityData = async () => {
  const res = await coursesAPI.getMyCourses();
  const enrollments = Array.isArray(res?.data) ? res.data : [];
  const courses = enrollments.map((item) => item.course).filter(Boolean);
  const progressResults = await Promise.allSettled(
    courses.map((course) => progressAPI.getCourseProgress(course._id))
  );
  const rows = courses.map((course, idx) => normalizeStudentProgressRow(course, progressResults[idx]));
  return summarizeStudentRows(rows);
};

const fetchStaffActivityData = async () => {
  const res = await instructorAPI.getDashboard({ scope: 'mine', limit: 6 });
  return res?.data || res;
};

const StudentStatsGrid = ({ rowCount, totalCompleted, avgProgress, t }) => (
  <div className="mt-5 grid gap-4 sm:grid-cols-3">
    <StatCard
      label={t('profile.statEnrolledCourses')}
      value={rowCount}
      icon={<BookOpen size={17} weight="duotone" aria-hidden="true" className="shrink-0 text-cobalt-ink" />}
    />
    <StatCard
      label={t('profile.statCompletedLessons')}
      value={totalCompleted === null ? '—' : totalCompleted}
      icon={<CheckCircle size={17} weight="duotone" aria-hidden="true" className="shrink-0 text-cobalt-ink" />}
    />
    <StatCard
      label={t('profile.statAvgProgress')}
      value={avgProgress === null ? '—' : `${avgProgress}%`}
      icon={<GraduationCap size={17} weight="duotone" aria-hidden="true" className="shrink-0 text-cobalt-ink" />}
    />
  </div>
);

const StudentCourseRow = ({ row, t }) => {
  const { course, unavailable, completedCount, totalLessons, percentage } = row;
  return (
    <Link
      to={`/course/${course._id}`}
      className="block rounded-sm border border-mountain bg-recessed/40 p-4 transition-colors hover:border-valley-line hover:bg-recessed/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p dir="auto" className="text-sm font-semibold text-ink">
          {course.title}
        </p>
        <span className="font-mono-tabular text-xs font-semibold text-cobalt-ink">
          {unavailable ? t('profile.progressUnavailable') : t('profile.progressLabel', { pct: percentage })}
        </span>
      </div>
      {!unavailable && (
        <>
          <Progress
            value={percentage}
            aria-label={t('profile.progressLabel', { pct: percentage })}
            className="mt-3"
          />
          <p className="mt-2 text-xs text-ink-muted">
            {t('profile.lessonsCompletedLabel', { done: completedCount, total: totalLessons })}
          </p>
        </>
      )}
    </Link>
  );
};

const StudentCourseList = ({ rows, t }) => {
  if (rows.length === 0) {
    return (
      <div className="mt-6 rounded-sm border border-dashed border-strong bg-recessed/40 p-8 text-center">
        <GraduationCap size={32} weight="duotone" aria-hidden="true" className="mx-auto text-cobalt-ink" />
        <p className="mt-3 font-display text-base font-semibold text-ink">{t('profile.emptyEnrolledTitle')}</p>
        <p className="mt-1 text-xs text-ink-secondary">{t('profile.emptyEnrolledBody')}</p>
        <Button asChild className="mt-4">
          <Link to="/courses">{t('profile.browseCoursesCta')}</Link>
        </Button>
      </div>
    );
  }
  return (
    <div className="mt-6 space-y-3">
      {rows.map((row) => (
        <StudentCourseRow key={row.course._id} row={row} t={t} />
      ))}
    </div>
  );
};

const StudentActivityView = ({ t, tServer }) => {
  const state = useAsyncActivity(fetchStudentActivityData, t('profile.activityLoadError'));
  if (state.loading) return <ActivitySkeleton label={t('common.loading')} />;
  if (state.error) {
    return <ActivityErrorCard error={state.error} onRetry={state.retry} t={t} tServer={tServer} />;
  }

  const { rows, totalCompleted, avgProgress, hasUnavailable } = state.data;
  return (
    <section
      aria-labelledby="profile-activity-heading"
      className="rounded-md border border-mountain bg-surface p-6 shadow-[var(--shadow-sheet-sm)] sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="profile-activity-heading" className="font-display text-lg font-semibold text-ink">
            {t('profile.activityStudentTitle')}
          </h2>
          <p className="mt-1 text-xs text-ink-secondary">{t('profile.activityStudentSubtitle')}</p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to="/courses">
            {t('profile.browseCoursesCta')}
            <ArrowRight size={14} aria-hidden="true" className="rtl:rotate-180" />
          </Link>
        </Button>
      </div>
      {hasUnavailable && (
        <AlertBanner variant="warning" className="mt-4">
          {t('profile.progressPartialNote')}
        </AlertBanner>
      )}
      <StudentStatsGrid
        rowCount={rows.length}
        totalCompleted={totalCompleted}
        avgProgress={avgProgress}
        t={t}
      />
      <StudentCourseList rows={rows} t={t} />
    </section>
  );
};

const STATUS_BADGE_VARIANTS = { published: 'success', draft: 'warning' };

const StaffStatusBadge = ({ status, t }) => {
  const normalized = status || 'published';
  return (
    <Badge variant={STATUS_BADGE_VARIANTS[normalized] || 'default'}>
      {t(`courseStatus.${normalized}`)}
    </Badge>
  );
};

const formatAvgPercent = (value) =>
  value === null || value === undefined ? '—' : `${Math.round(Number(value))}%`;

const extractStaffMetrics = (data) => {
  const kpis = data?.kpis || {};
  const courses = Array.isArray(data?.courses) ? data.courses : [];
  return {
    courses,
    totalCourses: Number(kpis.totalCourses ?? courses.length),
    totalLearners: Number(kpis.totalEnrolledStudents ?? 0),
    pendingCount: Number(kpis.pendingGradingCount ?? 0),
    avgProgressDisplay: formatAvgPercent(kpis.averageProgressPercentage),
  };
};

const StaffHeaderActions = ({ isAdmin, t }) => (
  <div className="flex flex-wrap gap-2">
    <Button asChild variant="outline" size="sm">
      <Link to="/instructor">
        <ChalkboardTeacher size={15} weight="duotone" aria-hidden="true" />
        {t('profile.openStudioCta')}
      </Link>
    </Button>
    {isAdmin && (
      <Button asChild variant="outline" size="sm">
        <Link to="/admin">
          <ShieldCheck size={15} weight="duotone" aria-hidden="true" />
          {t('profile.openAdminCta')}
        </Link>
      </Button>
    )}
    <Button asChild size="sm">
      <Link to="/course/new">
        <Plus size={15} weight="bold" aria-hidden="true" />
        {t('profile.createCourseCta')}
      </Link>
    </Button>
  </div>
);

const StaffStatsGrid = ({ metrics, t }) => (
  <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
    <StatCard
      label={t('profile.statAuthoredCourses')}
      value={metrics.totalCourses}
      icon={<BookOpen size={17} weight="duotone" aria-hidden="true" className="shrink-0 text-cobalt-ink" />}
    />
    <StatCard
      label={t('profile.statTotalLearners')}
      value={metrics.totalLearners}
      icon={<Users size={17} weight="duotone" aria-hidden="true" className="shrink-0 text-cobalt-ink" />}
    />
    <StatCard
      label={t('profile.statPendingReviews')}
      value={metrics.pendingCount}
      icon={<Clock size={17} weight="duotone" aria-hidden="true" className="shrink-0 text-cobalt-ink" />}
    />
    <StatCard
      label={t('profile.statAvgProgress')}
      value={metrics.avgProgressDisplay}
      icon={<GraduationCap size={17} weight="duotone" aria-hidden="true" className="shrink-0 text-cobalt-ink" />}
    />
  </div>
);

const StaffCourseList = ({ courses, t }) => {
  if (courses.length === 0) {
    return (
      <div className="mt-6 rounded-sm border border-dashed border-strong bg-recessed/40 p-8 text-center">
        <ChalkboardTeacher size={32} weight="duotone" aria-hidden="true" className="mx-auto text-cobalt-ink" />
        <p className="mt-3 font-display text-base font-semibold text-ink">{t('profile.emptyAuthoredTitle')}</p>
        <p className="mt-1 text-xs text-ink-secondary">{t('profile.emptyAuthoredBody')}</p>
        <Button asChild className="mt-4">
          <Link to="/course/new">{t('profile.createCourseCta')}</Link>
        </Button>
      </div>
    );
  }
  return (
    <div className="mt-6 space-y-3">
      {courses.map((course) => (
        <Link
          key={course._id}
          to={`/course/${course._id}`}
          className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-mountain bg-recessed/40 p-4 transition-colors hover:border-valley-line hover:bg-recessed/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
        >
          <div className="min-w-0">
            <p dir="auto" className="truncate text-sm font-semibold text-ink">
              {course.title}
            </p>
            <p className="mt-1 font-mono-tabular text-xs text-ink-muted">
              {t('profile.learnersCountLabel', {
                count: Number(course.enrolledCount ?? course.studentCount ?? 0),
              })}
            </p>
          </div>
          <StaffStatusBadge status={course.status} t={t} />
        </Link>
      ))}
    </div>
  );
};

const StaffActivityView = ({ currentUser, t, tServer }) => {
  const state = useAsyncActivity(fetchStaffActivityData, t('profile.activityLoadError'));
  if (state.loading) return <ActivitySkeleton label={t('common.loading')} />;
  if (state.error) {
    return <ActivityErrorCard error={state.error} onRetry={state.retry} t={t} tServer={tServer} />;
  }

  const metrics = extractStaffMetrics(state.data);
  return (
    <section
      aria-labelledby="profile-activity-heading"
      className="rounded-md border border-mountain bg-surface p-6 shadow-[var(--shadow-sheet-sm)] sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="profile-activity-heading" className="font-display text-lg font-semibold text-ink">
            {t('profile.activityStaffTitle')}
          </h2>
          <p className="mt-1 text-xs text-ink-secondary">{t('profile.activityStaffSubtitle')}</p>
        </div>
        <StaffHeaderActions isAdmin={isAdminOrSuper(currentUser)} t={t} />
      </div>
      <StaffStatsGrid metrics={metrics} t={t} />
      <StaffCourseList courses={metrics.courses} t={t} />
    </section>
  );
};

/**
 * Renders an activity overview tailored to the authenticated user's role.
 * @param {{ currentUser: object|null }} props
 * @returns {React.ReactElement|null}
 */
export const ProfileActivitySection = ({ currentUser }) => {
  const { t, tServer } = useLanguage();
  if (!currentUser) return null;
  if (currentUser.role === 'student') {
    return <StudentActivityView t={t} tServer={tServer} />;
  }
  return <StaffActivityView currentUser={currentUser} t={t} tServer={tServer} />;
};
