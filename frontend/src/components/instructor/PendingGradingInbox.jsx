/**
 * @file Paginated pending-grading inbox for Instructor Studio with course filtering,
 * responsive table/card layouts, and deep-links into CourseDetails grading views.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle, Funnel } from '@phosphor-icons/react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { AlertBanner } from '../ui/AlertBanner';
import { Pagination } from '../ui/Pagination';
import { buildSubmissionDeepLink, formatStudioDate } from './instructorHelpers';

// Placeholder token keeps translated copy intact around the LTR tabular revision count.
const TOKEN_SENTINEL = '__TOKEN__';

const splitTemplate = (template) => {
  const [prefix = '', suffix = ''] = template.split(TOKEN_SENTINEL);
  return { prefix, suffix };
};

const RevisionLabel = ({ count, t }) => {
  const { prefix, suffix } = splitTemplate(t('submission.revisionCount', { count: TOKEN_SENTINEL }));
  return (
    <span className="text-xs text-ink-muted">
      {prefix}
      <span dir="ltr" className="font-mono-tabular font-medium text-ink-secondary">
        {count}
      </span>
      {suffix}
    </span>
  );
};

const getStudentName = (student, t) => (student?.name ? student.name : t('grading.unknownStudent'));

const isStudentSuspended = (student) => student?.isActive === false;

const StudentEmail = ({ email }) => {
  if (!email) return null;
  return (
    <p className="mt-0.5 text-xs text-ink-muted">
      <bdi dir="ltr" className="font-mono-tabular">
        {email}
      </bdi>
    </p>
  );
};

const StudentIdentity = ({ student, t }) => (
  <div className="text-start">
    <div className="flex flex-wrap items-center gap-1.5">
      <span dir="auto" className="font-semibold text-ink ltr:text-left rtl:text-right">
        {getStudentName(student, t)}
      </span>
      {isStudentSuspended(student) && (
        <Badge variant="destructive">{t('grading.suspendedBadge')}</Badge>
      )}
    </div>
    <StudentEmail email={student?.email} />
  </div>
);

const CourseAssignmentInfo = ({ item, t }) => (
  <div className="text-start">
    <p dir="auto" className="text-xs font-medium text-cobalt-ink ltr:text-left rtl:text-right">
      {item.course?.title}
    </p>
    <p dir="auto" className="mt-0.5 font-medium text-ink ltr:text-left rtl:text-right">
      {item.assignment?.title}
    </p>
    <p className="mt-0.5 text-xs text-ink-muted">
      <span dir="ltr" className="font-mono-tabular font-medium text-ink-secondary">
        {item.assignment?.maxPoints ?? 0}
      </span>{' '}
      {t('quiz.pointsUnit')}
    </p>
  </div>
);

const SubmittedInfo = ({ item, lang, t }) => (
  <div className="space-y-1 text-start">
    <p dir="auto" className="w-fit text-xs font-medium text-ink tabular-nums">
      {formatStudioDate(item.submittedAt, lang)}
    </p>
    <div className="flex flex-wrap items-center gap-1.5">
      <RevisionLabel count={item.submissionCount ?? 1} t={t} />
      {item.isLate === true && (
        <Badge variant="warning">{t('submission.lateBadge')}</Badge>
      )}
    </div>
  </div>
);

// Links into /course/:courseId?assignment=...&submission=... so CourseDetails opens directly to this submission.
const GradeDeepLink = ({ item, mobile = false, t }) => {
  const to = buildSubmissionDeepLink({
    courseId: item.course?._id,
    assignmentId: item.assignment?._id,
    submissionId: item.submissionId,
  });

  return (
    <Button
      asChild
      variant="accent"
      size={mobile ? 'default' : 'sm'}
      className={mobile ? 'w-full justify-center' : ''}
    >
      <Link to={to}>
        {t('instructor.gradeNowCta')}
        <ArrowRight size={14} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
      </Link>
    </Button>
  );
};

const InboxSkeleton = ({ t }) => (
  <div role="status" aria-busy="true" aria-label={t('common.loading')} className="min-h-[188px]">
    <div className="hidden overflow-x-auto md:block">
      <table className="w-full border-collapse text-start text-sm">
        <thead className="border-b border-mountain bg-recessed/60 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
          <tr>
            <th className="py-3 ps-5 pe-3 text-start">{t('instructor.colStudent')}</th>
            <th className="px-3 py-3 text-start">{t('instructor.colCourseAssignment')}</th>
            <th className="px-3 py-3 text-start">{t('instructor.colSubmitted')}</th>
            <th className="py-3 ps-3 pe-5 text-end">{t('instructor.colAction')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-mountain">
          {[1, 2].map((row) => (
            <tr key={row}>
              <td className="py-3.5 ps-4 pe-3">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="mt-1.5 h-3 w-44" />
              </td>
              <td className="px-3 py-3.5">
                <Skeleton className="h-3 w-28" />
                <Skeleton className="mt-1.5 h-4 w-44" />
              </td>
              <td className="px-3 py-3.5">
                <Skeleton className="h-4 w-32" />
              </td>
              <td className="py-3.5 ps-3 pe-4 text-end">
                <Skeleton className="ms-auto h-9 w-24" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    <ul className="divide-y divide-mountain md:hidden">
      {[1, 2].map((row) => (
        <li key={row} className="space-y-2.5 p-4">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-3 w-48" />
          <Skeleton className="h-11 w-full" />
        </li>
      ))}
    </ul>
  </div>
);

const InboxEmptyState = ({ hasCourseFilter, onClearFilter, t }) => (
  <div className="flex min-h-[188px] flex-col items-center justify-center p-8 text-center">
    <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-sm border border-success-border bg-success-bg text-success">
      <CheckCircle size={22} weight="duotone" aria-hidden="true" />
    </div>
    <h3 className="mt-3 font-display text-base font-semibold text-ink">
      {t('instructor.inboxEmptyTitle')}
    </h3>
    <p className="mx-auto mt-1 max-w-md text-sm text-ink-secondary">
      {hasCourseFilter ? t('instructor.inboxFilteredEmptyBody') : t('instructor.inboxEmptyBody')}
    </p>
    {hasCourseFilter && (
      <Button
        type="button"
        variant="outline"
        onClick={onClearFilter}
        className="mt-4"
      >
        {t('instructor.inboxClearCourseFilter')}
      </Button>
    )}
  </div>
);

const InboxContent = ({ loading, error, items, hasCourseFilter, onRetry, onClearFilter, lang, t, tServer }) => {
  if (error) {
    return (
      <div className="p-4">
        <AlertBanner variant="error">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{tServer(error)}</span>
            <Button type="button" variant="outline" size="sm" onClick={onRetry} className="border-danger-border text-danger hover:bg-danger-bg">
              {t('common.retry')}
            </Button>
          </div>
        </AlertBanner>
      </div>
    );
  }
  if (loading) return <InboxSkeleton t={t} />;
  if (items.length === 0) {
    return <InboxEmptyState hasCourseFilter={hasCourseFilter} onClearFilter={onClearFilter} t={t} />;
  }

  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-start text-sm">
          <thead className="border-b border-mountain bg-recessed/60 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            <tr>
              <th className="py-3 ps-5 pe-3 text-start">{t('instructor.colStudent')}</th>
              <th className="px-3 py-3 text-start">{t('instructor.colCourseAssignment')}</th>
              <th className="px-3 py-3 text-start">{t('instructor.colSubmitted')}</th>
              <th className="py-3 ps-3 pe-5 text-end">{t('instructor.colAction')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-mountain">
            {items.map((item) => (
              <tr key={item.submissionId} className="transition-colors hover:bg-recessed/40 dark:hover:bg-elevated/60">
                <td className="py-4 ps-5 pe-3 align-top">
                  <StudentIdentity student={item.student} t={t} />
                </td>
                <td className="px-3 py-4 align-top">
                  <CourseAssignmentInfo item={item} t={t} />
                </td>
                <td className="px-3 py-4 align-top">
                  <SubmittedInfo item={item} lang={lang} t={t} />
                </td>
                <td className="py-4 ps-3 pe-5 text-end align-middle">
                  <GradeDeepLink item={item} t={t} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-mountain md:hidden">
        {items.map((item) => (
          <li key={item.submissionId} className="space-y-3 p-4">
            <StudentIdentity student={item.student} t={t} />
            <CourseAssignmentInfo item={item} t={t} />
            <SubmittedInfo item={item} lang={lang} t={t} />
            <GradeDeepLink item={item} mobile t={t} />
          </li>
        ))}
      </ul>
    </>
  );
};

const getPaginationBounds = (pagination) => ({
  page: pagination?.page || 1,
  totalPages: pagination?.totalPages || 1,
});

/**
 * Renders the pending assignment submissions inbox with a course filter dropdown,
 * responsive desktop table / mobile card list, empty/error states, and pagination.
 *
 * @param {object} props
 * @param {string} props.courseFilter - Selected course ID filter ('' for all courses).
 * @param {(courseId: string) => void} props.onCourseFilterChange - Updates the course filter and resets pagination.
 * @param {Array<{ id: string, title: string }>} props.courseOptions - Available courses for the filter dropdown.
 * @param {Array<object>} props.items - Pending submission rows for the current page.
 * @param {object|null} props.pagination - Normalized pagination metadata.
 * @param {boolean} props.loading - Whether the current inbox page is loading.
 * @param {string} props.error - Error message if the pending-submissions fetch failed.
 * @param {() => void} props.onRetry - Retries the failed pending-submissions request.
 * @param {(page: number) => void} props.onPageChange - Changes the active inbox page.
 * @param {string} props.lang - Active UI locale code.
 * @param {(key: string, params?: object) => string} props.t - Translation function.
 * @param {(msg: string) => string} props.tServer - Server error message translator.
 * @returns {JSX.Element}
 */
export const PendingGradingInbox = ({
  courseFilter,
  onCourseFilterChange,
  courseOptions,
  items,
  pagination,
  loading,
  error,
  onRetry,
  onPageChange,
  lang,
  t,
  tServer,
}) => {
  const { page, totalPages } = getPaginationBounds(pagination);

  return (
    <section aria-labelledby="studio-inbox-heading" className="space-y-4">
      <div className="overflow-hidden rounded-md border border-mountain bg-surface shadow-[var(--shadow-sheet-sm)]">
        <div className="flex flex-col justify-between gap-4 border-b border-mountain px-5 py-4 sm:flex-row sm:items-center">
          <div className="text-start">
            <h2 id="studio-inbox-heading" className="font-display text-lg font-bold text-ink">
              {t('instructor.inboxHeading')}
            </h2>
            <p className="mt-0.5 text-sm text-ink-secondary">{t('instructor.inboxSubtitle')}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="studio-inbox-course-filter"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-secondary"
            >
              <Funnel size={14} weight="duotone" aria-hidden="true" className="text-ink-muted" />
              <span>{t('instructor.inboxCourseFilterLabel')}</span>
            </label>
            <select
              id="studio-inbox-course-filter"
              value={courseFilter}
              onChange={(e) => onCourseFilterChange(e.target.value)}
              className="min-h-11 w-full rounded-sm border border-strong bg-surface py-1.5 ps-3 pe-8 text-xs font-medium text-ink transition-colors focus-visible:border-cobalt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cobalt/20 sm:w-auto sm:max-w-[16rem] sm:min-h-9"
            >
              <option value="">{t('instructor.inboxAllCourses')}</option>
              {courseOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        <InboxContent
          loading={loading}
          error={error}
          items={items}
          hasCourseFilter={Boolean(courseFilter)}
          onRetry={onRetry}
          onClearFilter={() => onCourseFilterChange('')}
          lang={lang}
          t={t}
          tServer={tServer}
        />
      </div>

      {!error && !loading && (
        <Pagination
          page={page}
          totalPages={totalPages}
          onPageChange={onPageChange}
          ariaLabel={t('instructor.inboxPaginationAria')}
          prevLabel={t('instructor.prevPage')}
          nextLabel={t('instructor.nextPage')}
          pageOfLabel={t('instructor.pageOf', { page, total: totalPages })}
          className="pt-2"
        />
      )}
    </section>
  );
};
