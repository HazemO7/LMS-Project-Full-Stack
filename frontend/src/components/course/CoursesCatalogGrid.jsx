/**
 * @file Course catalog card grid, skeleton loading state, and contextual empty states.
 */

import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, CheckCircle, Plus, Trash } from '@phosphor-icons/react';
import { filesAPI } from '../../services/api';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Skeleton } from '../ui/skeleton';
import { getAssetId, getCourseStatusMeta } from '../media/mediaFormatters';

const getCourseCtaLabel = ({ userToken, isEnrolled, manageable, t }) => {
  if (!userToken) return t('home.signInToView');
  if (isEnrolled) return t('courses.continueLearning');
  if (manageable) return t('courses.manageCurriculum');
  return t('courses.openCourse');
};

const InstructorCredit = ({ instructor, t }) => {
  if (!instructor?.name) return null;
  return (
    <p className="mt-1 text-xs font-medium text-valley-ink">
      {t('courses.byInstructor', { name: instructor.name })}
    </p>
  );
};

const EmptyStateAction = ({ actionType, onBrowseAll, onClearSearch, t }) => {
  if (actionType === 'browseAll') {
    return (
      <Button type="button" onClick={onBrowseAll}>
        {t('courses.browseAll')}
      </Button>
    );
  }
  if (actionType === 'clearSearch') {
    return (
      <Button type="button" variant="outline" onClick={onClearSearch}>
        {t('courses.clearSearch')}
      </Button>
    );
  }
  if (actionType === 'createCourse') {
    return (
      <Button asChild>
        <Link to="/course/new">
          <Plus size={15} weight="bold" aria-hidden="true" />
          {t('nav.createCourse')}
        </Link>
      </Button>
    );
  }
  return null;
};

const CoursesEmptyState = ({ content, onBrowseAll, onClearSearch, t }) => (
  <div className="mt-8 rounded-sm border border-mountain bg-surface p-12 text-center shadow-[var(--shadow-sheet-sm)]">
    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-sm border border-mountain bg-recessed text-ink-secondary">
      <BookOpen size={24} weight="duotone" aria-hidden="true" />
    </div>
    <h2 className="mt-4 font-display text-lg font-semibold text-ink">
      {content.title}
    </h2>
    <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-secondary">
      {content.body}
    </p>
    <div className="mt-6 flex justify-center gap-3">
      <EmptyStateAction
        actionType={content.actionType}
        onBrowseAll={onBrowseAll}
        onClearSearch={onClearSearch}
        t={t}
      />
    </div>
  </div>
);

const CourseCardCover = ({ course, thumbId, failedThumbId, onThumbError }) => {
  if (!thumbId || failedThumbId === thumbId) {
    return (
      <div className="relative flex h-36 w-full items-center justify-center overflow-hidden border-b border-mountain bg-recessed text-ink-muted">
        <svg
          aria-hidden="true"
          viewBox="0 0 360 144"
          fill="none"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-70 rtl:-scale-x-100"
        >
          <path d="M0 144L140 0L248 144" stroke="var(--border-mountain)" strokeWidth="1" />
          <path d="M140 0L360 112" stroke="var(--border-mountain)" strokeWidth="1" />
          <path d="M248 144L332 0" stroke="var(--accent-gold)" strokeOpacity="0.45" strokeWidth="1" />
        </svg>
        <BookOpen size={30} weight="duotone" aria-hidden="true" className="relative z-10" />
      </div>
    );
  }
  // Uses the file endpoint directly; course thumbnails are served as public/session-accessible images.
  return (
    <div className="h-36 w-full overflow-hidden border-b border-mountain bg-recessed">
      <img
        src={filesAPI.getFileUrl(thumbId)}
        alt={course.title}
        loading="lazy"
        onError={() => onThumbError(thumbId)}
        className="h-full w-full object-cover"
      />
    </div>
  );
};

const CourseCatalogCard = ({
  course,
  userToken,
  isEnrolled,
  manageable,
  onDelete,
  formatCount,
  t,
}) => {
  // Track the specific failed asset ID so changing a course thumbnail retries automatically.
  const [failedThumbId, setFailedThumbId] = useState('');
  const id = course._id || course.id;
  const thumbId = getAssetId(course.thumbnail);
  const moduleCount = Array.isArray(course.modules) ? course.modules.length : 0;
  const ctaLabel = getCourseCtaLabel({ userToken, isEnrolled, manageable, t });
  const statusMeta = manageable && course.status ? getCourseStatusMeta(course.status) : null;

  return (
    <article className="flex flex-col justify-between overflow-hidden rounded-sm border border-mountain bg-surface shadow-[var(--shadow-sheet-sm)] transition-colors hover:border-strong">
      <div>
        <CourseCardCover
          course={course}
          thumbId={thumbId}
          failedThumbId={failedThumbId}
          onThumbError={setFailedThumbId}
        />
        <div className="min-w-0 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge variant="gold" className="tabular-nums">
              {formatCount(moduleCount, 'module')}
            </Badge>

            <div className="flex items-center gap-1.5">
              {statusMeta && (
                <span className={`inline-flex items-center rounded-xs px-2 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}>
                  {t(statusMeta.key)}
                </span>
              )}
              {isEnrolled && (
                <Badge variant="success">
                  <CheckCircle size={13} weight="fill" aria-hidden="true" />
                  {t('courses.enrolledBadge')}
                </Badge>
              )}
            </div>
          </div>

          <h2
            dir="auto"
            className="mt-3 line-clamp-2 break-words font-display text-lg font-semibold leading-snug text-ink ltr:text-left rtl:text-right"
          >
            {course.title}
          </h2>
          <InstructorCredit instructor={course.instructor} t={t} />
          <p
            dir="auto"
            className="mt-2 line-clamp-3 break-words text-sm leading-relaxed text-ink-secondary ltr:text-left rtl:text-right"
          >
            {course.description}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-mountain bg-recessed/50 px-6 py-3">
        <Link
          to={`/course/${id}`}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xs py-1.5 text-sm font-semibold text-valley-ink transition-colors hover:text-gold-ink focus-visible:outline-2 focus-visible:outline-valley-ink"
        >
          {ctaLabel}
          <ArrowRight size={15} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
        </Link>

        {manageable && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => onDelete(course)}
            aria-label={t('courses.deleteLabel', { title: course.title })}
            title={t('courses.deleteTitle')}
            className="text-ink-muted hover:bg-danger-bg hover:text-danger"
          >
            <Trash size={17} aria-hidden="true" />
          </Button>
        )}
      </div>
    </article>
  );
};

const CourseSkeletonCard = () => (
  <div className="flex flex-col justify-between overflow-hidden rounded-sm border border-mountain bg-surface">
    <div>
      <Skeleton className="h-36 w-full rounded-none border-b border-mountain" />
      <div className="p-6">
        <Skeleton className="h-5 w-20 rounded-xs" />
        <Skeleton className="mt-3 h-5 w-4/5" />
        <Skeleton className="mt-2 h-4 w-1/3" />
        <Skeleton className="mt-3 h-4 w-full" />
        <Skeleton className="mt-2 h-4 w-5/6" />
      </div>
    </div>
    <div className="border-t border-mountain bg-recessed/50 px-6 py-3">
      <Skeleton className="h-6 w-28 rounded-xs" />
    </div>
  </div>
);

/**
 * Renders the responsive course catalog grid, loading skeletons, or an empty state card.
 *
 * @param {object} props Component props.
 * @param {boolean} props.loading Whether catalog courses are currently loading.
 * @param {Array<object>} props.displayedCourses Courses to render in the active tab.
 * @param {{ title: string, body: string, actionType: string }} props.emptyContent Empty-state copy descriptor.
 * @param {string|null} props.userToken Auth token used to determine sign-in vs. open-course CTA copy.
 * @param {Function} props.canManageFn Predicate returning whether the user can manage a given course.
 * @param {Array<string>} props.enrolledIds Course IDs the current student is enrolled in.
 * @param {Function} props.onBrowseAll Handler to switch from enrolled tab back to all courses.
 * @param {Function} props.onClearSearch Handler to reset active search filters.
 * @param {Function} props.onDelete Handler invoked when deleting a manageable course.
 * @param {Function} props.formatCount Count formatter callback receiving `(count, unit)`.
 * @param {Function} props.t Translation function.
 * @returns {JSX.Element} Grid of course cards, loading skeleton grid, or empty state.
 */
export const CoursesGrid = ({
  loading,
  displayedCourses,
  emptyContent,
  userToken,
  canManageFn,
  enrolledIds,
  onBrowseAll,
  onClearSearch,
  onDelete,
  formatCount,
  t,
}) => {
  if (loading && displayedCourses.length === 0) {
    return (
      <div className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {[1, 2, 3, 4, 5, 6].map((item) => (
          <CourseSkeletonCard key={item} />
        ))}
      </div>
    );
  }

  if (displayedCourses.length === 0) {
    return (
      <CoursesEmptyState
        content={emptyContent}
        onBrowseAll={onBrowseAll}
        onClearSearch={onClearSearch}
        t={t}
      />
    );
  }

  return (
    <div className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
      {displayedCourses.map((course) => {
        const id = course._id || course.id;
        return (
          <CourseCatalogCard
            key={id}
            course={course}
            userToken={userToken}
            isEnrolled={enrolledIds.includes(id)}
            manageable={canManageFn(course)}
            onDelete={onDelete}
            formatCount={formatCount}
            t={t}
          />
        );
      })}
    </div>
  );
};
