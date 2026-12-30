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

const ActivitySkeleton = () => (
  <div className="space-y-6 rounded-md border border-mountain bg-surface p-6 shadow-[var(--shadow-sheet-sm)] sm:p-7">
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

const fetchStudentActivityData = async () => {
  const res = await coursesAPI.getMyCourses();
  const enrollments = Array.isArray(res?.data) ? res.data : [];
  const courses = enrollments.map((item) => item.course).filter(Boolean);

  const progressResults = await Promise.allSettled(
    courses.map((course) => progressAPI.getCourseProgress(course._id))
  );

  const rows = courses.map((course, idx) => {
    const result = progressResults[idx];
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
  });

  const availableRows = rows.filter((row) => !row.unavailable);
  const hasUnavailable = availableRows.length < rows.length;
  const totalCompleted = availableRows.length
    ? availableRows.reduce((sum, row) => sum + row.completedCount, 0)
    : null;
  const avgProgress = availableRows.length
    ? Math.round(availableRows.reduce((sum, row) => sum + row.percentage, 0) / availableRows.length)
    : null;

  return { rows, totalCompleted, avgProgress, hasUnavailable };
};

const StudentActivityView = ({ t, tServer }) => {
  const [state, setState] = useState({ loading: true, error: '', data: null });

  useEffect(() => {
    let active = true;
    fetchStudentActivityData()
      .then((data) => {
        if (active) setState({ loading: false, error: '', data });
      })
      .catch((err) => {
        if (active) {
          setState({ loading: false, error: err?.message || t('profile.activityLoadError'), data: null });
        }
      });
    return () => {
      active = false;
    };
  }, [t]);

  if (state.loading) return <ActivitySkeleton />;

  if (state.error) {
    return (
      <section className="rounded-md border border-mountain bg-surface p-6 shadow-[var(--shadow-sheet-sm)] sm:p-7">
        <AlertBanner variant="error">{tServer(state.error)}</AlertBanner>
      </section>
    );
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

      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        <StatCard
          label={t('profile.statEnrolledCourses')}
          value={rows.length}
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

      {rows.length === 0 ? (
        <div className="mt-6 rounded-sm border border-dashed border-strong bg-recessed/40 p-8 text-center">
          <GraduationCap size={32} weight="duotone" aria-hidden="true" className="mx-auto text-cobalt-ink" />
          <p className="mt-3 font-display text-base font-semibold text-ink">{t('profile.emptyEnrolledTitle')}</p>
          <p className="mt-1 text-xs text-ink-secondary">{t('profile.emptyEnrolledBody')}</p>
          <Button asChild className="mt-4">
            <Link to="/courses">{t('profile.browseCoursesCta')}</Link>
          </Button>
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          {rows.map(({ course, unavailable, completedCount, totalLessons, percentage }) => (
            <Link
              key={course._id}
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
                  <Progress value={percentage} className="mt-3" />
                  <p className="mt-2 text-xs text-ink-muted">
                    {t('profile.lessonsCompletedLabel', { done: completedCount, total: totalLessons })}
                  </p>
                </>
              )}
            </Link>
          ))}
        </div>
      )}
    </section>
  );
};

const StaffStatusBadge = ({ status, t }) => {
  const normalized = status || 'published';
  const variant =
    normalized === 'published' ? 'success' : normalized === 'draft' ? 'warning' : 'default';
  return <Badge variant={variant}>{t(`courseStatus.${normalized}`)}</Badge>;
};

const StaffActivityView = ({ currentUser, t, tServer }) => {
  const [state, setState] = useState({ loading: true, error: '', data: null });
  const isAdmin = isAdminOrSuper(currentUser);

  useEffect(() => {
    let active = true;
    instructorAPI
      .getDashboard({ scope: 'mine', limit: 6 })
      .then((res) => {
        if (active) setState({ loading: false, error: '', data: res?.data || res });
      })
      .catch((err) => {
        if (active) {
          setState({ loading: false, error: err?.message || t('profile.activityLoadError'), data: null });
        }
      });
    return () => {
      active = false;
    };
  }, [t]);

  if (state.loading) return <ActivitySkeleton />;

  if (state.error) {
    return (
      <section className="rounded-md border border-mountain bg-surface p-6 shadow-[var(--shadow-sheet-sm)] sm:p-7">
        <AlertBanner variant="error">{tServer(state.error)}</AlertBanner>
      </section>
    );
  }

  const kpis = state.data?.kpis || {};
  const courses = Array.isArray(state.data?.courses) ? state.data.courses : [];
  const totalCourses = Number(kpis.totalCourses ?? courses.length);
  const totalLearners = Number(kpis.totalEnrolledStudents ?? 0);
  const pendingCount = Number(kpis.pendingGradingCount ?? 0);
  const avgProgressDisplay =
    kpis.averageProgressPercentage === null || kpis.averageProgressPercentage === undefined
      ? '—'
      : `${Math.round(Number(kpis.averageProgressPercentage))}%`;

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
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={t('profile.statAuthoredCourses')}
          value={totalCourses}
          icon={<BookOpen size={17} weight="duotone" aria-hidden="true" className="shrink-0 text-cobalt-ink" />}
        />
        <StatCard
          label={t('profile.statTotalLearners')}
          value={totalLearners}
          icon={<Users size={17} weight="duotone" aria-hidden="true" className="shrink-0 text-cobalt-ink" />}
        />
        <StatCard
          label={t('profile.statPendingReviews')}
          value={pendingCount}
          icon={<Clock size={17} weight="duotone" aria-hidden="true" className="shrink-0 text-cobalt-ink" />}
        />
        <StatCard
          label={t('profile.statAvgProgress')}
          value={avgProgressDisplay}
          icon={<GraduationCap size={17} weight="duotone" aria-hidden="true" className="shrink-0 text-cobalt-ink" />}
        />
      </div>

      {courses.length === 0 ? (
        <div className="mt-6 rounded-sm border border-dashed border-strong bg-recessed/40 p-8 text-center">
          <ChalkboardTeacher size={32} weight="duotone" aria-hidden="true" className="mx-auto text-cobalt-ink" />
          <p className="mt-3 font-display text-base font-semibold text-ink">{t('profile.emptyAuthoredTitle')}</p>
          <p className="mt-1 text-xs text-ink-secondary">{t('profile.emptyAuthoredBody')}</p>
          <Button asChild className="mt-4">
            <Link to="/course/new">{t('profile.createCourseCta')}</Link>
          </Button>
        </div>
      ) : (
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
      )}
    </section>
  );
};

/**
 * Renders an activity overview tailored to the authenticated user's role.
 * @param {{ currentUser: object|null }} props
 * @returns {React.ReactElement}
 */
export const ProfileActivitySection = ({ currentUser }) => {
  const { t, tServer } = useLanguage();
  if (!currentUser) return null;
  if (currentUser.role === 'student') {
    return <StudentActivityView t={t} tServer={tServer} />;
  }
  return <StaffActivityView currentUser={currentUser} t={t} tServer={tServer} />;
};
