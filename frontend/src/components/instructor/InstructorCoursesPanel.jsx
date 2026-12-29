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
import { useLanguage } from '@/context/LanguageContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { SmoothImage } from '@/components/ui/SmoothImage';
import { getPrefetchProps } from '@/routes/routeLoaders';
import { CourseCoverArt } from '../course/CourseCoverArt';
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

const STATUS_BADGE_VARIANTS = {
  draft: 'warning',
  published: 'success',
  archived: 'default',
};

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

// Mirror horizontal arrow-key navigation in RTL so focus follows visual tab order.
const getNextTabIndex = (key, idx, count, isRtl) => {
  const moves = {
    ArrowRight: isRtl ? (idx - 1 + count) % count : (idx + 1) % count,
    ArrowLeft: isRtl ? (idx + 1) % count : (idx - 1 + count) % count,
    Home: 0,
    End: count - 1,
  };
  return Object.hasOwn(moves, key) ? moves[key] : -1;
};

const StatusFilterTabs = ({ statusFilter, onStatusChange, kpis, t }) => {
  const { isRtl } = useLanguage();
  const handleKeyDown = (e, idx) => {
    const nextIdx = getNextTabIndex(e.key, idx, COURSE_STATUS_FILTERS.length, isRtl);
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
      className="flex flex-wrap gap-2"
    >
      {COURSE_STATUS_FILTERS.map((status, idx) => {
        const active = statusFilter === status;
        const count = getStatusCount(status, kpis);
        const btnClass = active
          ? 'border-cobalt bg-cobalt text-on-cobalt shadow-[var(--shadow-cta)]'
          : 'border-mountain bg-surface text-ink-secondary hover:bg-recessed hover:text-ink';
        const pillClass = active
          ? 'bg-white/20 text-white'
          : 'bg-recessed text-ink-muted';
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
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-sm border px-3.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt sm:min-h-9 ${btnClass}`}
          >
            <span>{t(STATUS_TAB_LABEL_KEYS[status])}</span>
            {count !== null && (
              <span dir="ltr" className={`rounded-xs px-1.5 py-0.5 font-mono-tabular text-xs ${pillClass}`}>
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};

const CourseThumbnailPlaceholder = ({ seed, title, children }) => (
  <CourseCoverArt seed={seed} title={title} heightClass="h-40" className="items-start justify-start">
    {children}
  </CourseCoverArt>
);

const shouldHideThumb = ({ thumbId, src, failed, failedThumbId }) =>
  !thumbId || !src || failed || failedThumbId === thumbId;

const CourseThumbnail = ({ courseId, title, thumbId, isProtected, failedThumbId, onError, children }) => {
  const { src, failed } = useProtectedCoverUrl({ courseId, thumbId, isProtected });
  if (shouldHideThumb({ thumbId, src, failed, failedThumbId })) {
    return (
      <CourseThumbnailPlaceholder seed={courseId || title} title={title}>
        {children}
      </CourseThumbnailPlaceholder>
    );
  }
  return (
    <div className="relative h-40 w-full overflow-hidden border-b border-mountain bg-recessed">
      <SmoothImage
        src={src}
        alt={title}
        loading="lazy"
        onError={() => onError(thumbId)}
        wrapperClassName="h-full w-full"
        className="h-full w-full object-cover"
      />
      <div className="absolute inset-x-3 top-3 z-10 flex flex-wrap items-center gap-2">
        {children}
      </div>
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
        <span className="font-medium text-ink-secondary">{t('instructor.courseAvgProgress')}</span>
        <span dir="ltr" className="font-mono-tabular font-semibold text-ink">
          {pctLabel}
        </span>
      </div>
      {hasValue ? (
        <Progress
          value={width}
          aria-label={t('instructor.progressBarAria', { pct: pctLabel })}
          indicatorClassName="bg-success"
          className="mt-1.5"
        />
      ) : (
        <div aria-hidden="true" className="mt-1.5 h-2 w-full rounded-full bg-recessed" />
      )}
    </div>
  );
};

const CourseMetricsRow = ({ course, formatCount }) => (
  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-secondary">
    <span className="inline-flex items-center gap-1.5 tabular-nums">
      <UsersThree size={14} weight="duotone" aria-hidden="true" className="text-ink-muted" />
      <span>{formatCount(course.enrolledCount ?? 0, 'student')}</span>
    </span>
    <span className="inline-flex items-center gap-1.5 tabular-nums">
      <ListChecks size={14} weight="duotone" aria-hidden="true" className="text-ink-muted" />
      <span>{formatCount(course.publishedQuizCount ?? 0, 'quiz')}</span>
    </span>
    <span className="inline-flex items-center gap-1.5 tabular-nums">
      <ClipboardText size={14} weight="duotone" aria-hidden="true" className="text-ink-muted" />
      <span>{formatCount(course.publishedAssignmentCount ?? 0, 'assignment')}</span>
    </span>
  </div>
);

const getCourseCardMeta = (course) => ({
  id: course._id || course.id,
  thumbId: getAssetId(course.thumbnail),
  statusMeta: getCourseStatusMeta(course.status),
  statusVariant: STATUS_BADGE_VARIANTS[course.status] || 'success',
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
    <article className="flex flex-col justify-between overflow-hidden rounded-md border border-mountain bg-surface shadow-[var(--shadow-sheet-sm)] card-lift">
      <div>
        <CourseThumbnail
          courseId={meta.id}
          title={course.title}
          thumbId={meta.thumbId}
          isProtected={isProtectedThumb}
          failedThumbId={failedThumbId}
          onError={setFailedThumbId}
        >
          <div className="relative z-10 flex w-full flex-wrap items-center gap-2">
            <Badge variant={meta.statusVariant} className="shadow-xs">
              {t(meta.statusMeta.key)}
            </Badge>
            {meta.pendingCount > 0 && (
              <Badge
                variant="warning"
                className="border-gold-deep/30 bg-gold-bright font-bold text-on-gold shadow-xs"
              >
                <ClockCountdown size={12} weight="fill" aria-hidden="true" />
                <span>
                  <TokenizedText template={t('instructor.coursePendingBadge', { count: TOKEN_SENTINEL })}>
                    <span dir="ltr" className="font-mono-tabular">{meta.pendingCount}</span>
                  </TokenizedText>
                </span>
              </Badge>
            )}
          </div>
        </CourseThumbnail>
        <div className="p-5">
          <h3
            dir="auto"
            className="line-clamp-2 text-start font-display text-base font-bold leading-snug text-ink"
          >
            {course.title}
          </h3>

          {showInstructor && (
            <p className="mt-1 text-start text-xs font-medium text-cobalt-ink">
              <TokenizedText template={t('instructor.courseInstructor', { name: TOKEN_SENTINEL })}>
                <bdi>{course.instructor.name}</bdi>
              </TokenizedText>
            </p>
          )}

          <CourseMetricsRow course={course} formatCount={formatCount} />
          <CourseProgressSection value={course.averageProgressPercentage} t={t} />

          <p className="mt-3 text-start text-xs text-ink-muted">
            <TokenizedText template={t('instructor.courseUpdated', { date: TOKEN_SENTINEL })}>
              <bdi className="tabular-nums">{updatedStr}</bdi>
            </TokenizedText>
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 border-t border-mountain/70 bg-surface px-5 py-4">
        <Button asChild variant="default" size="sm" className="min-h-11 flex-1 justify-center sm:min-h-9">
          <Link to={`/course/${encodeURIComponent(meta.id)}`} {...getPrefetchProps(`/course/${encodeURIComponent(meta.id)}`)}>
            {t('instructor.openCourseCta')}
            <ArrowRight size={15} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
          </Link>
        </Button>
        <Button asChild variant="secondary" size="sm" className="min-h-11 flex-1 justify-center sm:min-h-9">
          <Link to={`/course/${encodeURIComponent(meta.id)}?view=gradebook`} {...getPrefetchProps(`/course/${encodeURIComponent(meta.id)}`)}>
            <Table size={14} weight="duotone" aria-hidden="true" />
            {t('instructor.gradebookCta')}
          </Link>
        </Button>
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
    {[1, 2, 3].map((item) => (
      <div key={item} className="min-h-[300px] overflow-hidden rounded-md border border-mountain bg-surface shadow-[var(--shadow-sheet-sm)]">
        <Skeleton className="h-40 w-full rounded-none" />
        <div className="space-y-3 p-5">
          <Skeleton className="h-5 w-20" />
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-3.5 w-1/2" />
          <Skeleton className="h-2 w-full" />
        </div>
      </div>
    ))}
  </div>
);

const CoursesEmptyState = ({ isFiltered, onResetFilter, t }) => (
  <div className="flex min-h-[300px] flex-col items-center justify-center rounded-md border border-mountain bg-surface p-10 text-center shadow-[var(--shadow-sheet-sm)]">
    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-sm border border-mountain bg-recessed text-ink-secondary">
      <BookOpen size={24} weight="duotone" aria-hidden="true" />
    </div>
    <h3 className="mt-4 font-display text-lg font-semibold text-ink">
      {isFiltered ? t('instructor.coursesFilteredEmptyTitle') : t('instructor.coursesEmptyTitle')}
    </h3>
    <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-secondary">
      {isFiltered ? t('instructor.coursesFilteredEmptyBody') : t('instructor.coursesEmptyBody')}
    </p>
    <div className="mt-5 flex justify-center">
      {isFiltered ? (
        <Button type="button" variant="outline" onClick={onResetFilter}>
          {t('instructor.showAllCoursesBtn')}
        </Button>
      ) : (
        <Button asChild>
          <Link to="/course/new">
            <Plus size={15} weight="bold" aria-hidden="true" />
            {t('nav.createCourse')}
          </Link>
        </Button>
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
          <Button type="button" variant="outline" size="sm" onClick={onRetry} className="border-danger-border text-danger hover:bg-danger-bg">
            {t('common.retry')}
          </Button>
        </div>
      </AlertBanner>
    );
  }
  if (loading) return <CoursesSkeletonGrid t={t} />;
  if (courses.length === 0) {
    return <CoursesEmptyState isFiltered={statusFilter !== 'all'} onResetFilter={onResetFilter} t={t} />;
  }
  return (
    <div className="content-reveal grid gap-5 md:grid-cols-2 lg:grid-cols-3">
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
          <h2 id="studio-courses-heading" className="font-display text-xl font-bold text-ink">
            {t('instructor.coursesHeading')}
          </h2>
          <p className="mt-0.5 text-sm text-ink-secondary">{getCoursesSubtitle(scope, t)}</p>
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
