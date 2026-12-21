/**
 * @file Instructor Studio courses panel with RTL-aware status filter tabs,
 * protected course cover cards, KPI metrics, gradebook links, and pagination.
 */

import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  ClipboardText,
  ClockCountdown,
  ListChecks,
  Plus,
  Table,
  UsersThree,
} from '@phosphor-icons/react';
import { getAssetId, getCourseStatusMeta } from '../media/mediaFormatters';
import { AlertBanner } from '../ui/AlertBanner';
import { Pagination } from '../ui/Pagination';
import {
  COURSE_STATUS_FILTERS,
  clampProgressWidth,
  formatProgressDisplay,
  formatStudioDate,
} from './instructorHelpers';
import { useProtectedCoverUrl } from './useProtectedCoverUrl';

const STATUS_TAB_LABEL_KEYS = {
  all: 'instructor.filterAll',
  published: 'instructor.filterPublished',
  draft: 'instructor.filterDraft',
  archived: 'instructor.filterArchived',
};

// Placeholder token lets translated templates keep natural word order around bidi-isolated values.
const TOKEN_SENTINEL = '__TOKEN__';

const splitTemplate = (template) => {
  const [prefix = '', suffix = ''] = template.split(TOKEN_SENTINEL);
  return { prefix, suffix };
};

const getStatusCount = (status, kpis) => {
  if (!kpis) return null;
  if (status === 'all') return kpis.totalCourses;
  return kpis.statusCounts[status] ?? 0;
};

const isRtlDoc = () => typeof document !== 'undefined' && document.documentElement.dir === 'rtl';

// Mirror horizontal arrow-key navigation in RTL so focus follows visual tab order.
const getNextTabIndex = (key, idx, count) => {
  const rtl = isRtlDoc();
  const moves = {
    ArrowRight: rtl ? (idx - 1 + count) % count : (idx + 1) % count,
    ArrowLeft: rtl ? (idx + 1) % count : (idx - 1 + count) % count,
    Home: 0,
    End: count - 1,
  };
  return Object.hasOwn(moves, key) ? moves[key] : -1;
};

const StatusFilterTabs = ({ statusFilter, onStatusChange, kpis, t }) => {
  const handleKeyDown = (e, idx) => {
    const nextIdx = getNextTabIndex(e.key, idx, COURSE_STATUS_FILTERS.length);
    if (nextIdx < 0) return;
    e.preventDefault();
    const nextStatus = COURSE_STATUS_FILTERS[nextIdx];
    onStatusChange(nextStatus);
    document.getElementById(`studio-status-tab-${nextStatus}`)?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={t('instructor.filterStatusAria')}
      className="flex flex-wrap gap-1.5 rounded-xl border border-[#99F6E4] bg-white p-1.5 shadow-xs"
    >
      {COURSE_STATUS_FILTERS.map((status, idx) => {
        const active = statusFilter === status;
        const count = getStatusCount(status, kpis);
        const btnClass = active
          ? 'bg-[#0F766E] text-white'
          : 'text-[#335C5D] hover:bg-[#0D9488]/10 hover:text-[#0B3B3C]';
        const pillClass = active
          ? 'bg-white/20 text-white'
          : 'bg-[#E6F7F5] text-[#0F766E]';
        return (
          <button
            key={status}
            id={`studio-status-tab-${status}`}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls="studio-courses-panel"
            tabIndex={active ? 0 : -1}
            onClick={() => onStatusChange(status)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${btnClass}`}
          >
            <span>{t(STATUS_TAB_LABEL_KEYS[status])}</span>
            {count !== null && (
              <span dir="ltr" className={`rounded px-1.5 py-0.5 font-mono-tabular text-[11px] ${pillClass}`}>
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};

const CourseThumbnailPlaceholder = () => (
  <div className="flex h-32 w-full items-center justify-center border-b border-[#CCFBF1] bg-[#E6F7F5] text-[#0F766E]">
    <BookOpen size={28} weight="duotone" aria-hidden="true" />
  </div>
);

const shouldHideThumb = ({ thumbId, src, failed, failedThumbId }) =>
  !thumbId || !src || failed || failedThumbId === thumbId;

const CourseThumbnail = ({ courseId, title, thumbId, isProtected, failedThumbId, onError }) => {
  const { src, failed } = useProtectedCoverUrl({ courseId, thumbId, isProtected });
  if (shouldHideThumb({ thumbId, src, failed, failedThumbId })) {
    return <CourseThumbnailPlaceholder />;
  }
  return (
    <div className="h-32 w-full overflow-hidden border-b border-[#CCFBF1] bg-[#E6F7F5]">
      <img
        src={src}
        alt={title}
        loading="lazy"
        onError={() => onError(thumbId)}
        className="h-full w-full object-cover"
      />
    </div>
  );
};

const TokenizedText = ({ template, children }) => {
  const { prefix, suffix } = splitTemplate(template);
  return (
    <>
      {prefix}
      {children}
      {suffix}
    </>
  );
};

const CourseProgressSection = ({ value, t }) => {
  const pctLabel = formatProgressDisplay(value);
  const width = clampProgressWidth(value);
  const hasValue = value !== null && value !== undefined;

  return (
    <div className="mt-4">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-[#4A6F70]">{t('instructor.courseAvgProgress')}</span>
        <span dir="ltr" className="font-mono-tabular font-semibold text-[#0F766E]">
          {pctLabel}
        </span>
      </div>
      {hasValue ? (
        <div
          role="progressbar"
          aria-valuenow={width}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={t('instructor.progressBarAria', { pct: pctLabel })}
          className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#CCFBF1]"
        >
          <div
            className="h-full rounded-full bg-[#0D9488] transition-all duration-300"
            style={{ width: `${width}%` }}
          />
        </div>
      ) : (
        <div aria-hidden="true" className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#CCFBF1]" />
      )}
    </div>
  );
};

const CourseMetricsRow = ({ course, formatCount }) => (
  <div className="mt-3 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs text-[#335C5D]">
    <span className="inline-flex items-center gap-1">
      <UsersThree size={14} weight="duotone" aria-hidden="true" className="text-[#0D9488]" />
      <span>{formatCount(course.enrolledCount ?? 0, 'student')}</span>
    </span>
    <span className="inline-flex items-center gap-1">
      <ListChecks size={14} weight="duotone" aria-hidden="true" className="text-[#0D9488]" />
      <span>{formatCount(course.publishedQuizCount ?? 0, 'quiz')}</span>
    </span>
    <span className="inline-flex items-center gap-1">
      <ClipboardText size={14} weight="duotone" aria-hidden="true" className="text-[#0D9488]" />
      <span>{formatCount(course.publishedAssignmentCount ?? 0, 'assignment')}</span>
    </span>
  </div>
);

const getCourseCardMeta = (course) => ({
  id: course._id || course.id,
  thumbId: getAssetId(course.thumbnail),
  statusMeta: getCourseStatusMeta(course.status),
  pendingCount: course.pendingGradingCount ?? 0,
});

// Instructor attribution is redundant in scope='mine' and shown only in the platform-wide 'all' view.
const shouldShowInstructor = (scope, instructor) => scope === 'all' && Boolean(instructor?.name);

const InstructorCourseCard = ({ course, scope, lang, t, formatCount }) => {
  // Store the failing thumbnail ID rather than a boolean so switching assets retries automatically.
  const [failedThumbId, setFailedThumbId] = useState('');
  const meta = getCourseCardMeta(course);
  const updatedStr = formatStudioDate(course.updatedAt, lang);
  const showInstructor = shouldShowInstructor(scope, course.instructor);

  // Draft and archived course covers require a course-scoped media session cookie; published covers are public.
  const isProtectedThumb = Boolean(course.status && course.status !== 'published');

  return (
    <article className="flex flex-col justify-between overflow-hidden rounded-xl border border-[#99F6E4] bg-white shadow-xs transition-all hover:-translate-y-0.5 hover:border-[#0D9488] hover:shadow-md">
      <div>
        <CourseThumbnail
          courseId={meta.id}
          title={course.title}
          thumbId={meta.thumbId}
          isProtected={isProtectedThumb}
          failedThumbId={failedThumbId}
          onError={setFailedThumbId}
        />
        <div className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${meta.statusMeta.badgeClass}`}>
              {t(meta.statusMeta.key)}
            </span>
            {meta.pendingCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-md bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-semibold text-[#92400E] ring-1 ring-[#FDE68A]">
                <ClockCountdown size={12} weight="fill" aria-hidden="true" />
                <span>
                  <TokenizedText template={t('instructor.coursePendingBadge', { count: TOKEN_SENTINEL })}>
                    <span dir="ltr" className="font-mono-tabular">{meta.pendingCount}</span>
                  </TokenizedText>
                </span>
              </span>
            )}
          </div>

          <h3 className="mt-3 line-clamp-2 text-start font-display text-base font-semibold leading-snug text-[#0D2E2F]">
            <bdi>{course.title}</bdi>
          </h3>

          {showInstructor && (
            <p className="mt-1 text-start text-xs font-medium text-[#0F766E]">
              <TokenizedText template={t('instructor.courseInstructor', { name: TOKEN_SENTINEL })}>
                <bdi>{course.instructor.name}</bdi>
              </TokenizedText>
            </p>
          )}

          <CourseMetricsRow course={course} formatCount={formatCount} />
          <CourseProgressSection value={course.averageProgressPercentage} t={t} />

          <p className="mt-3 text-start text-xs text-[#4A6F70]">
            <TokenizedText template={t('instructor.courseUpdated', { date: TOKEN_SENTINEL })}>
              <span dir="ltr" className="font-mono-tabular">{updatedStr}</span>
            </TokenizedText>
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#CCFBF1] bg-[#F0FDFA]/55 px-5 py-3">
        <Link
          to={`/course/${encodeURIComponent(meta.id)}`}
          className="inline-flex min-h-[40px] items-center gap-1.5 py-1 text-sm font-semibold text-[#0F766E] transition-colors hover:text-[#D97706] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
        >
          {t('instructor.openCourseCta')}
          <ArrowRight size={15} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
        </Link>
        <Link
          to={`/course/${encodeURIComponent(meta.id)}?view=gradebook`}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F766E] transition-colors hover:border-[#0D9488] hover:bg-[#0D9488]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
        >
          <Table size={14} weight="duotone" aria-hidden="true" />
          {t('instructor.gradebookCta')}
        </Link>
      </div>
    </article>
  );
};

const CoursesSkeletonGrid = ({ t }) => (
  <div
    role="status"
    aria-busy="true"
    aria-label={t('common.loading')}
    className="grid gap-5 md:grid-cols-2 lg:grid-cols-3"
  >
    {[1, 2, 3, 4, 5, 6].map((item) => (
      <div
        key={item}
        className="h-72 animate-pulse rounded-xl border border-[#99F6E4] bg-white"
      />
    ))}
  </div>
);

const CoursesEmptyState = ({ isFiltered, onResetFilter, t }) => (
  <div className="rounded-2xl border border-[#99F6E4] bg-white p-10 text-center shadow-xs">
    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#CCFBF1] text-[#0D9488]">
      <BookOpen size={24} weight="duotone" aria-hidden="true" />
    </div>
    <h3 className="mt-4 font-display text-lg font-semibold text-[#0D2E2F]">
      {isFiltered ? t('instructor.coursesFilteredEmptyTitle') : t('instructor.coursesEmptyTitle')}
    </h3>
    <p className="mx-auto mt-1.5 max-w-md text-sm text-[#335C5D]">
      {isFiltered ? t('instructor.coursesFilteredEmptyBody') : t('instructor.coursesEmptyBody')}
    </p>
    <div className="mt-5 flex justify-center">
      {isFiltered ? (
        <button
          type="button"
          onClick={onResetFilter}
          className="inline-flex min-h-[44px] items-center rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-4 py-2 text-sm font-semibold text-[#0D2E2F] hover:bg-[#0D9488]/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
        >
          {t('instructor.showAllCoursesBtn')}
        </button>
      ) : (
        <Link
          to="/course/new"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#115E59] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
        >
          <Plus size={15} weight="bold" aria-hidden="true" />
          {t('nav.createCourse')}
        </Link>
      )}
    </div>
  </div>
);

const CoursesPanelBody = ({ loading, error, courses, statusFilter, scope, lang, onRetry, onResetFilter, t, formatCount, tServer }) => {
  if (error) {
    return (
      <AlertBanner variant="error">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span>{tServer(error)}</span>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-[36px] items-center rounded-lg border border-[#FECACA] bg-white px-3 py-1.5 text-xs font-semibold text-[#991B1B] hover:bg-[#FEF2F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626]"
          >
            {t('common.retry')}
          </button>
        </div>
      </AlertBanner>
    );
  }
  if (loading) return <CoursesSkeletonGrid t={t} />;
  if (courses.length === 0) {
    return <CoursesEmptyState isFiltered={statusFilter !== 'all'} onResetFilter={onResetFilter} t={t} />;
  }
  return (
    <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
      {courses.map((course) => (
        <InstructorCourseCard
          key={course._id || course.id}
          course={course}
          scope={scope}
          lang={lang}
          t={t}
          formatCount={formatCount}
        />
      ))}
    </div>
  );
};

const getCoursesSubtitle = (scope, t) =>
  scope === 'all' ? t('instructor.coursesSubtitleAll') : t('instructor.coursesSubtitleMine');

const getPaginationBounds = (pagination) => ({
  page: pagination?.page || 1,
  totalPages: pagination?.totalPages || 1,
});

/**
 * Renders the Instructor Studio courses section including status filter tabs, responsive
 * course cards linking to course content and gradebooks, empty/error states, and pagination.
 *
 * @param {object} props
 * @param {'mine'|'all'} props.scope - Active studio scope ('mine' vs admin 'all').
 * @param {string} props.statusFilter - Selected course status tab ('all'|'published'|'draft'|'archived').
 * @param {(status: string) => void} props.onStatusChange - Updates the status filter and resets pagination.
 * @param {object|null} props.kpis - Dashboard KPI summary supplying tab badge counts.
 * @param {Array<object>} props.courses - Paginated course rows for the current filter and scope.
 * @param {object|null} props.pagination - Normalized pagination metadata.
 * @param {boolean} props.loading - Whether the current courses page is loading.
 * @param {string} props.error - Error message if the dashboard slice fetch failed.
 * @param {() => void} props.onRetry - Retries the failed dashboard slice request.
 * @param {(page: number) => void} props.onPageChange - Changes the active courses page.
 * @param {string} props.lang - Active UI locale code.
 * @param {(key: string, params?: object) => string} props.t - Translation function.
 * @param {(count: number, unit: string) => string} props.formatCount - Pluralized count formatter.
 * @param {(msg: string) => string} props.tServer - Server error message translator.
 * @returns {JSX.Element}
 */
export const InstructorCoursesPanel = ({
  scope,
  statusFilter,
  onStatusChange,
  kpis,
  courses,
  pagination,
  loading,
  error,
  onRetry,
  onPageChange,
  lang,
  t,
  formatCount,
  tServer,
}) => {
  const { page, totalPages } = getPaginationBounds(pagination);

  return (
    <section aria-labelledby="studio-courses-heading" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="text-start">
          <h2 id="studio-courses-heading" className="font-display text-xl font-bold text-[#0D2E2F]">
            {t('instructor.coursesHeading')}
          </h2>
          <p className="mt-0.5 text-sm text-[#335C5D]">{getCoursesSubtitle(scope, t)}</p>
        </div>
        <StatusFilterTabs
          statusFilter={statusFilter}
          onStatusChange={onStatusChange}
          kpis={kpis}
          t={t}
        />
      </div>

      <div
        id="studio-courses-panel"
        role="tabpanel"
        aria-labelledby={`studio-status-tab-${statusFilter}`}
      >
        <CoursesPanelBody
          loading={loading}
          error={error}
          courses={courses}
          statusFilter={statusFilter}
          scope={scope}
          lang={lang}
          onRetry={onRetry}
          onResetFilter={() => onStatusChange('all')}
          t={t}
          formatCount={formatCount}
          tServer={tServer}
        />
      </div>

      {!error && !loading && (
        <Pagination
          page={page}
          totalPages={totalPages}
          onPageChange={onPageChange}
          ariaLabel={t('instructor.coursesPaginationAria')}
          prevLabel={t('instructor.prevPage')}
          nextLabel={t('instructor.nextPage')}
          pageOfLabel={t('instructor.pageOf', { page, total: totalPages })}
          className="pt-2"
        />
      )}
    </section>
  );
};
