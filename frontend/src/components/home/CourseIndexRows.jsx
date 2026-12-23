/**
 * @file Published course index rows and loading/error/empty states for Home (`/`).
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowClockwise } from '@phosphor-icons/react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

const CourseIndexSkeleton = () => (
  <div
    aria-busy="true"
    className="mt-6 divide-y divide-mountain border-y border-mountain bg-surface"
  >
    {[1, 2, 3].map((row) => (
      <div
        key={row}
        className="grid min-h-[124px] items-center gap-4 px-5 py-6 sm:px-6 lg:grid-cols-12"
      >
        <div className="space-y-2.5 lg:col-span-7">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-4 w-5/6" />
        </div>
        <div className="flex flex-wrap gap-2.5 lg:col-span-5 lg:justify-end">
          <Skeleton className="h-11 w-36" />
          <Skeleton className="h-11 w-36" />
        </div>
      </div>
    ))}
  </div>
);

const CourseIndexError = ({ onRetry, t }) => (
  <div
    role="alert"
    className="mt-6 rounded-sm border border-danger-border bg-danger-bg p-6 sm:flex sm:items-center sm:justify-between sm:gap-6"
  >
    <div>
      <h3 className="font-display text-base font-bold text-danger">
        {t('home.loadErrorTitle')}
      </h3>
      <p className="mt-1 text-sm text-ink-secondary">{t('home.loadErrorBody')}</p>
    </div>
    <div className="mt-4 flex flex-wrap gap-2.5 sm:mt-0 sm:shrink-0">
      <Button type="button" variant="outline" onClick={onRetry}>
        <ArrowClockwise size={15} aria-hidden="true" />
        {t('home.retryBtn')}
      </Button>
      <Button asChild variant="secondary">
        <Link to="/courses">{t('home.openCatalog')}</Link>
      </Button>
    </div>
  </div>
);

const CourseIndexEmpty = ({ t }) => (
  <div className="mt-6 rounded-sm border border-mountain bg-surface p-8 text-center">
    <p className="text-sm text-ink-secondary">{t('home.offlineNote')}</p>
    <Button asChild className="mt-4">
      <Link to="/courses">{t('home.openCatalog')}</Link>
    </Button>
  </div>
);

const getCourseRowMeta = (course, userToken, t) => {
  const id = course._id || course.id;
  const moduleCount = Array.isArray(course.modules) ? course.modules.length : 0;
  const isAuthed = Boolean(userToken);

  return {
    id,
    moduleCount,
    title: course.title || t('home.untitledCourse'),
    badgeVariant: moduleCount > 0 ? 'gold' : 'default',
    actionTo: isAuthed ? `/course/${id}` : '/login',
    actionState: isAuthed ? undefined : { from: { pathname: `/course/${id}` } },
    actionLabel: isAuthed ? t('home.openCourse') : t('home.signInToView'),
  };
};

const CourseIndexRow = ({ course, userToken, formatCount, onPreviewCourse, t }) => {
  const meta = getCourseRowMeta(course, userToken, t);

  return (
    <article className="grid items-center gap-5 px-5 py-6 transition-colors hover:bg-recessed/55 sm:px-6 lg:grid-cols-12">
      <div className="min-w-0 lg:col-span-7">
        <div className="flex flex-wrap items-center gap-2.5">
          <Badge variant={meta.badgeVariant}>
            <span className="tabular-nums">{formatCount(meta.moduleCount, 'module')}</span>
          </Badge>
          {meta.moduleCount === 0 && (
            <span className="text-xs text-ink-muted">{t('home.upcomingSyllabus')}</span>
          )}
        </div>
        <h3
          dir="auto"
          className="mt-2.5 break-words font-display text-xl font-bold leading-snug text-ink ltr:text-left rtl:text-right"
        >
          {meta.title}
        </h3>
        {course.description && (
          <p
            dir="auto"
            className="mt-1.5 line-clamp-2 max-w-[65ch] break-words text-sm leading-relaxed text-ink-secondary ltr:text-left rtl:text-right"
          >
            {course.description}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2.5 lg:col-span-5 lg:justify-end">
        <Button type="button" variant="outline" onClick={() => onPreviewCourse(course)}>
          {t('home.previewSyllabus')}
        </Button>
        <Button asChild variant="secondary">
          <Link to={meta.actionTo} state={meta.actionState}>
            {meta.actionLabel}
          </Link>
        </Button>
      </div>
    </article>
  );
};

export const CourseIndexRows = ({
  loading,
  loadError,
  onRetry,
  courses,
  userToken,
  formatCount,
  onPreviewCourse,
  t,
}) => {
  if (loading) return <CourseIndexSkeleton />;
  if (loadError) return <CourseIndexError onRetry={onRetry} t={t} />;
  if (courses.length === 0) return <CourseIndexEmpty t={t} />;

  return (
    <div className="mt-6 divide-y divide-mountain border-y border-mountain bg-surface">
      {courses.map((course) => {
        const key = course._id || course.id;
        return (
          <CourseIndexRow
            key={key}
            course={course}
            userToken={userToken}
            formatCount={formatCount}
            onPreviewCourse={onPreviewCourse}
            t={t}
          />
        );
      })}
    </div>
  );
};
