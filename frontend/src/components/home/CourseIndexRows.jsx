/**
 * @file Published course index cards and loading/error/empty states for Home (`/`).
 */
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowClockwise, ArrowRight } from '@phosphor-icons/react';
import { filesAPI } from '@/services/api';
import { getAssetId } from '@/components/media/mediaFormatters';
import { CourseCoverArt } from '@/components/course/CourseCoverArt';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { SmoothImage } from '@/components/ui/SmoothImage';
import { getPrefetchProps } from '@/routes/routeLoaders';

const CourseIndexSkeleton = () => (
  <div aria-busy="true" className="mt-6 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
    {[1, 2, 3].map((card) => (
      <div
        key={card}
        className="flex flex-col overflow-hidden rounded-md border border-mountain bg-surface shadow-[var(--shadow-sheet-sm)]"
      >
        <Skeleton className="h-40 w-full rounded-none" />
        <div className="flex-1 space-y-2.5 p-5">
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
        </div>
        <div className="flex items-center justify-between gap-2.5 border-t border-mountain bg-surface px-5 py-3.5">
          <Skeleton className="h-9 flex-1" />
          <Skeleton className="h-9 flex-1" />
        </div>
      </div>
    ))}
  </div>
);

const CourseIndexError = ({ onRetry, t }) => (
  <div
    role="alert"
    className="mt-6 rounded-md border border-danger-border bg-danger-bg p-6 shadow-[var(--shadow-sheet-sm)] sm:flex sm:items-center sm:justify-between sm:gap-6"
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
  <div className="mt-6 rounded-md border border-mountain bg-surface p-8 text-center shadow-[var(--shadow-sheet-sm)]">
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

const CourseIndexCard = ({ course, userToken, formatCount, onPreviewCourse, t }) => {
  const meta = getCourseRowMeta(course, userToken, t);
  const thumbId = getAssetId(course.thumbnail);
  const [failedThumbId, setFailedThumbId] = useState(null);
  const showThumb = Boolean(thumbId) && failedThumbId !== thumbId;

  const moduleBadge = (
    <Badge
      variant="default"
      className="relative z-10 border-white/70 bg-surface/95 font-mono-tabular text-ink shadow-xs backdrop-blur-xs"
    >
      <span className="tabular-nums">{formatCount(meta.moduleCount, 'module')}</span>
    </Badge>
  );

  return (
    <article className="group card-lift flex flex-col justify-between overflow-hidden rounded-md border border-mountain bg-surface shadow-[var(--shadow-sheet-sm)]">
      {showThumb ? (
        <div className="relative h-40 w-full overflow-hidden border-b border-mountain/60 bg-recessed">
          <SmoothImage
            src={filesAPI.getFileUrl(thumbId)}
            alt={meta.title}
            loading="lazy"
            onError={() => setFailedThumbId(thumbId)}
            wrapperClassName="h-full w-full"
            className="cover-art-motion h-full w-full object-cover"
          />
          <div className="absolute top-3 end-3 z-10">{moduleBadge}</div>
        </div>
      ) : (
        <CourseCoverArt seed={meta.id || meta.title} title={meta.title} heightClass="h-40">
          {moduleBadge}
        </CourseCoverArt>
      )}

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <h3
          dir="auto"
          className="break-words text-start font-display text-lg font-bold leading-snug text-ink"
        >
          {meta.title}
        </h3>
        {meta.moduleCount === 0 && (
          <p className="mt-1 text-xs font-medium text-ink-muted">{t('home.upcomingSyllabus')}</p>
        )}
        {course.description && (
          <p
            dir="auto"
            className="mt-2 line-clamp-3 break-words text-start text-sm leading-relaxed text-ink-secondary"
          >
            {course.description}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-mountain/70 bg-surface px-4 py-3.5 sm:px-5 sm:py-4">
        <Button
          asChild
          variant="default"
          size="sm"
          className="group/cta min-h-11 min-w-[8.5rem] flex-1 justify-center sm:min-h-9"
        >
          <Link to={meta.actionTo} state={meta.actionState} {...getPrefetchProps(meta.actionTo)}>
            {meta.actionLabel}
            <ArrowRight size={14} weight="bold" aria-hidden="true" className="cta-arrow-glide rtl:rotate-180" />
          </Link>
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => onPreviewCourse(course)}
          className="min-h-11 flex-1 justify-center sm:min-h-9"
        >
          {t('home.previewSyllabus')}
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
    <div className="content-reveal mt-6 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
      {courses.map((course) => {
        const key = course._id || course.id;
        return (
          <CourseIndexCard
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
