/**
 * @file Course catalog card grid, skeleton loading state, and contextual empty states.
 */

import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, CheckCircle, ListBullets, Plus, Trash } from '@phosphor-icons/react';
import { filesAPI } from '../../services/api';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Skeleton } from '../ui/skeleton';
import { SmoothImage } from '../ui/SmoothImage';
import { getPrefetchProps } from '@/routes/routeLoaders';
import { getAssetId, getCourseStatusMeta } from '../media/mediaFormatters';
import { getInitials } from '../navbarHelpers';
import { CourseCoverArt } from './CourseCoverArt';

const getCourseCtaLabel = ({ userToken, isEnrolled, manageable, t }) => {
  if (!userToken) return t('home.signInToView');
  if (isEnrolled) return t('courses.continueLearning');
  if (manageable) return t('courses.manageCurriculum');
  return t('courses.openCourse');
};

const InstructorCredit = ({ instructor, t }) => {
  if (!instructor?.name) return null;
  const initials = getInitials(instructor.name);
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-ink-muted">
      {initials && (
        <span
          aria-hidden="true"
          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cobalt-soft font-display text-[10px] font-bold text-cobalt-ink"
        >
          {initials}
        </span>
      )}
      <span className="truncate">{t('courses.byInstructor', { name: instructor.name })}</span>
    </span>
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
  <div className="mt-8 rounded-md border border-mountain bg-surface p-6 text-center shadow-[var(--shadow-sheet-sm)] sm:p-12">
    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-sm border border-valley-line bg-cobalt-soft text-cobalt-ink">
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

const CourseCardCover = ({ course, thumbId, failedThumbId, onThumbError, overlayBadge }) => {
  if (!thumbId || failedThumbId === thumbId) {
    return (
      <CourseCoverArt
        seed={course._id || course.id || course.title}
        title={course.title}
        heightClass="h-40"
      >
        {overlayBadge}
      </CourseCoverArt>
    );
  }
  // Uses the file endpoint directly; course thumbnails are served as public/session-accessible images.
  return (
    <div className="relative h-40 w-full overflow-hidden border-b border-mountain bg-recessed">
      <SmoothImage
        src={filesAPI.getFileUrl(thumbId)}
        alt={course.title}
        loading="lazy"
        onError={() => onThumbError(thumbId)}
        wrapperClassName="h-full w-full"
        className="cover-art-motion h-full w-full object-cover"
      />
      <div className="absolute top-3 end-3 z-10">{overlayBadge}</div>
    </div>
  );
};

const CourseCardMetaRow = ({ instructor, statusMeta, isEnrolled, t }) => {
  const hasBadge = Boolean(statusMeta) || isEnrolled;
  if (!instructor?.name && !hasBadge) return null;

  return (
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0">
        <InstructorCredit instructor={instructor} t={t} />
      </div>

      {hasBadge && (
        <div className="flex shrink-0 items-center gap-1.5">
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
      )}
    </div>
  );
};

const CourseCardSecondaryControls = ({ course, manageable, onPreviewCourse, onDelete, t }) => {
  if (!onPreviewCourse && !manageable) return null;
  if (!manageable) {
    return (
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={() => onPreviewCourse(course)}
        className="min-h-11 flex-1 justify-center sm:min-h-9"
      >
        <ListBullets size={15} aria-hidden="true" />
        {t('home.previewSyllabus')}
      </Button>
    );
  }
  return (
    <div className="flex flex-1 items-center gap-2">
      {onPreviewCourse && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => onPreviewCourse(course)}
          className="min-h-11 flex-1 justify-center sm:min-h-9"
        >
          <ListBullets size={15} aria-hidden="true" />
          {t('home.previewSyllabus')}
        </Button>
      )}
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        onClick={() => onDelete(course)}
        aria-label={t('courses.deleteLabel', { title: course.title })}
        title={t('courses.deleteTitle')}
        className="h-11 w-11 shrink-0 border-strong text-ink-muted hover:border-danger-border hover:bg-danger-bg hover:text-danger sm:h-9 sm:w-9"
      >
        <Trash size={16} aria-hidden="true" />
      </Button>
    </div>
  );
};

const CourseCardFooter = ({ id, ctaLabel, manageable, onPreviewCourse, onDelete, course, t }) => (
  <div className="flex flex-wrap items-center gap-2 border-t border-mountain/70 bg-surface px-4 py-3.5 sm:px-5 sm:py-4">
    <Button
      asChild
      variant="default"
      size="sm"
      className="group/cta min-h-11 min-w-[8.5rem] flex-1 justify-center sm:min-h-9"
    >
      <Link to={`/course/${id}`} {...getPrefetchProps(`/course/${id}`)}>
        {ctaLabel}
        <ArrowRight size={14} weight="bold" aria-hidden="true" className="cta-arrow-glide rtl:rotate-180" />
      </Link>
    </Button>

    <CourseCardSecondaryControls
      course={course}
      manageable={manageable}
      onPreviewCourse={onPreviewCourse}
      onDelete={onDelete}
      t={t}
    />
  </div>
);

const CourseCatalogCard = ({
  course,
  userToken,
  isEnrolled,
  manageable,
  onPreviewCourse,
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
  const overlayBadge = (
    <Badge
      variant="default"
      className="relative z-10 border-white/70 bg-surface/95 font-mono-tabular text-ink shadow-xs backdrop-blur-xs"
    >
      {formatCount(moduleCount, 'module')}
    </Badge>
  );

  return (
    <article className="group card-lift flex flex-col justify-between overflow-hidden rounded-md border border-mountain bg-surface shadow-[var(--shadow-sheet-sm)]">
      <div>
        <CourseCardCover
          course={course}
          thumbId={thumbId}
          failedThumbId={failedThumbId}
          onThumbError={setFailedThumbId}
          overlayBadge={overlayBadge}
        />
        <div className="min-w-0 p-4 sm:p-5">
          <CourseCardMetaRow
            instructor={course.instructor}
            statusMeta={statusMeta}
            isEnrolled={isEnrolled}
            t={t}
          />

          <h2
            dir="auto"
            className="line-clamp-2 break-words text-start font-display text-lg font-bold leading-snug text-ink"
          >
            {course.title}
          </h2>
          <p
            dir="auto"
            className="mt-2 line-clamp-3 break-words text-start text-sm leading-relaxed text-ink-secondary"
          >
            {course.description}
          </p>
        </div>
      </div>

      <CourseCardFooter
        id={id}
        ctaLabel={ctaLabel}
        manageable={manageable}
        onPreviewCourse={onPreviewCourse}
        onDelete={onDelete}
        course={course}
        t={t}
      />
    </article>
  );
};

const CourseSkeletonCard = () => (
  <div className="flex flex-col justify-between overflow-hidden rounded-md border border-mountain bg-surface shadow-[var(--shadow-sheet-sm)]">
    <div>
      <Skeleton className="h-40 w-full rounded-none border-b border-mountain" />
      <div className="p-5">
        <Skeleton className="h-4 w-40 rounded-xs" />
        <Skeleton className="mt-2.5 h-5 w-4/5" />
        <Skeleton className="mt-3 h-4 w-full" />
        <Skeleton className="mt-2 h-4 w-5/6" />
      </div>
    </div>
    <div className="flex items-center gap-2 border-t border-mountain/70 bg-surface px-4 py-3.5 sm:px-5 sm:py-4">
      <Skeleton className="h-9 flex-1 rounded-sm" />
      <Skeleton className="h-9 flex-1 rounded-sm" />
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
  onPreviewCourse,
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
    <div className="content-reveal mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
      {displayedCourses.map((course) => {
        const id = course._id || course.id;
        return (
          <CourseCatalogCard
            key={id}
            course={course}
            userToken={userToken}
            isEnrolled={enrolledIds.includes(id)}
            manageable={canManageFn(course)}
            onPreviewCourse={onPreviewCourse}
            onDelete={onDelete}
            formatCount={formatCount}
            t={t}
          />
        );
      })}
    </div>
  );
};
