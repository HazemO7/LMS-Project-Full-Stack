/**
 * @file Course catalog card grid, skeleton loading state, and contextual empty states.
 */

import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, CheckCircle, Plus, Trash } from '@phosphor-icons/react';
import { filesAPI } from '../../services/api';
import { getAssetId, getCourseStatusMeta } from '../media/mediaFormatters';

const CARD_ACCENTS = [
  { topBar: 'bg-[#0D9488]', pill: 'bg-[#CCFBF1] text-[#0F766E]' },
  { topBar: 'bg-[#D97706]', pill: 'bg-[#FEF3C7] text-[#92400E]' },
  { topBar: 'bg-[#0284C7]', pill: 'bg-[#E0F2FE] text-[#0369A1]' },
  { topBar: 'bg-[#059669]', pill: 'bg-[#D1FAE5] text-[#065F46]' },
];

const getCourseCtaLabel = ({ userToken, isEnrolled, manageable, t }) => {
  if (!userToken) return t('home.signInToView');
  if (isEnrolled) return t('courses.continueLearning');
  if (manageable) return t('courses.manageCurriculum');
  return t('courses.openCourse');
};

const InstructorCredit = ({ instructor, t }) => {
  if (!instructor?.name) return null;
  return (
    <p className="mt-1 text-xs font-medium text-[#0F766E]">
      {t('courses.byInstructor', { name: instructor.name })}
    </p>
  );
};

const EmptyStateAction = ({ actionType, onBrowseAll, onClearSearch, t }) => {
  if (actionType === 'browseAll') {
    return (
      <button
        type="button"
        onClick={onBrowseAll}
        className="rounded-lg bg-[#0D9488] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0F766E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
      >
        {t('courses.browseAll')}
      </button>
    );
  }
  if (actionType === 'clearSearch') {
    return (
      <button
        type="button"
        onClick={onClearSearch}
        className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-4 py-2 text-sm font-medium text-[#0D2E2F] hover:bg-[#CCFBF1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
      >
        {t('courses.clearSearch')}
      </button>
    );
  }
  if (actionType === 'createCourse') {
    return (
      <Link
        to="/course/new"
        className="inline-flex items-center gap-1.5 rounded-lg bg-[#0D9488] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0F766E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
      >
        <Plus size={15} weight="bold" aria-hidden="true" />
        {t('nav.createCourse')}
      </Link>
    );
  }
  return null;
};

const CoursesEmptyState = ({ content, onBrowseAll, onClearSearch, t }) => (
  <div className="mt-8 rounded-2xl border border-[#99F6E4] bg-white p-12 text-center shadow-xs">
    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#CCFBF1] text-[#0D9488]">
      <BookOpen size={24} weight="duotone" aria-hidden="true" />
    </div>
    <h2 className="mt-4 font-display text-lg font-semibold text-[#0D2E2F]">
      {content.title}
    </h2>
    <p className="mx-auto mt-1.5 max-w-md text-sm text-[#335C5D]">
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
      <div className="flex h-36 w-full items-center justify-center border-b border-[#CCFBF1] bg-[#E6F7F5] text-[#0F766E]">
        <BookOpen size={30} weight="duotone" aria-hidden="true" />
      </div>
    );
  }
  // Uses the file endpoint directly; course thumbnails are served as public/session-accessible images.
  return (
    <div className="h-36 w-full overflow-hidden border-b border-[#CCFBF1] bg-[#E6F7F5]">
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
  idx,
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
  const accent = CARD_ACCENTS[idx % CARD_ACCENTS.length];
  const ctaLabel = getCourseCtaLabel({ userToken, isEnrolled, manageable, t });
  const statusMeta = manageable && course.status ? getCourseStatusMeta(course.status) : null;

  return (
    <article className="flex flex-col justify-between overflow-hidden rounded-xl border border-[#99F6E4] bg-white shadow-xs transition-all hover:-translate-y-0.5 hover:border-[#0D9488] hover:shadow-md">
      <div>
        <div className={`h-1.5 w-full ${accent.topBar}`} />
        <CourseCardCover
          course={course}
          thumbId={thumbId}
          failedThumbId={failedThumbId}
          onThumbError={setFailedThumbId}
        />
        <div className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={`rounded-md px-2.5 py-1 font-mono-tabular text-xs font-semibold ${accent.pill}`}>
              {formatCount(moduleCount, 'module')}
            </span>

            <div className="flex items-center gap-1.5">
              {statusMeta && (
                <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}>
                  {t(statusMeta.key)}
                </span>
              )}
              {isEnrolled && (
                <span className="inline-flex items-center gap-1 rounded-md bg-[#D1FAE5] px-2.5 py-1 text-xs font-semibold text-[#065F46] ring-1 ring-[#A7F3D0]">
                  <CheckCircle size={13} weight="fill" aria-hidden="true" />
                  {t('courses.enrolledBadge')}
                </span>
              )}
            </div>
          </div>

          <h2 className="mt-3 line-clamp-2 text-start font-display text-lg font-semibold leading-snug text-[#0D2E2F]">
            <bdi>{course.title}</bdi>
          </h2>
          <InstructorCredit instructor={course.instructor} t={t} />
          <p className="mt-2 line-clamp-3 text-start text-sm leading-relaxed text-[#335C5D]">
            <bdi>{course.description}</bdi>
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-[#CCFBF1] bg-[#F0FDFA]/55 px-6 py-3">
        <Link
          to={`/course/${id}`}
          className="inline-flex min-h-[40px] items-center gap-1.5 py-1.5 text-sm font-semibold text-[#0F766E] hover:text-[#D97706] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
        >
          {ctaLabel}
          <ArrowRight size={15} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
        </Link>

        {manageable && (
          <button
            type="button"
            onClick={() => onDelete(course)}
            aria-label={t('courses.deleteLabel', { title: course.title })}
            title={t('courses.deleteTitle')}
            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg p-2 text-[#4A6F70] transition-colors hover:bg-[#FEF2F2] hover:text-[#DC2626] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626]"
          >
            <Trash size={17} aria-hidden="true" />
          </button>
        )}
      </div>
    </article>
  );
};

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
          <div key={item} className="h-52 animate-pulse rounded-xl border border-[#99F6E4] bg-white p-6" />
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
      {displayedCourses.map((course, idx) => {
        const id = course._id || course.id;
        return (
          <CourseCatalogCard
            key={id}
            course={course}
            idx={idx}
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
