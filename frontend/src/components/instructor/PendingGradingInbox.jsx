/**
 * @file Paginated pending-grading inbox for Instructor Studio with course filtering,
 * responsive table/card layouts, and deep-links into CourseDetails grading views.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle, Funnel } from '@phosphor-icons/react';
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
    <span className="text-xs text-[#4A6F70]">
      {prefix}
      <span dir="ltr" className="font-mono-tabular font-medium">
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
    <p className="mt-0.5 text-xs text-[#4A6F70]">
      <bdi dir="ltr" className="font-mono-tabular">
        {email}
      </bdi>
    </p>
  );
};

const StudentIdentity = ({ student, t }) => (
  <div className="text-start">
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="font-semibold text-[#0D2E2F]">
        <bdi>{getStudentName(student, t)}</bdi>
      </span>
      {isStudentSuspended(student) && (
        <span className="rounded bg-[#FEF2F2] px-1.5 py-0.5 text-[11px] font-semibold text-[#991B1B] ring-1 ring-[#FECACA]">
          {t('grading.suspendedBadge')}
        </span>
      )}
    </div>
    <StudentEmail email={student?.email} />
  </div>
);

const CourseAssignmentInfo = ({ item, t }) => (
  <div className="text-start">
    <p className="text-xs font-medium text-[#0F766E]">
      <bdi>{item.course?.title}</bdi>
    </p>
    <p className="mt-0.5 font-medium text-[#0D2E2F]">
      <bdi>{item.assignment?.title}</bdi>
    </p>
    <p className="mt-0.5 text-xs text-[#4A6F70]">
      <span dir="ltr" className="font-mono-tabular font-medium">
        {item.assignment?.maxPoints ?? 0}
      </span>{' '}
      {t('quiz.pointsUnit')}
    </p>
  </div>
);

const SubmittedInfo = ({ item, lang, t }) => (
  <div className="space-y-1 text-start">
    <p dir="ltr" className="w-fit font-mono-tabular text-xs font-medium text-[#0D2E2F]">
      {formatStudioDate(item.submittedAt, lang)}
    </p>
    <div className="flex flex-wrap items-center gap-1.5">
      <RevisionLabel count={item.submissionCount ?? 1} t={t} />
      {item.isLate === true && (
        <span className="rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[11px] font-semibold text-[#92400E] ring-1 ring-[#FDE68A]">
          {t('submission.lateBadge')}
        </span>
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
  const sizeClass = mobile ? 'min-h-[44px] w-full justify-center px-4 py-2' : 'min-h-[38px] px-3.5 py-1.5';

  return (
    <Link
      to={to}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0F766E] text-xs font-semibold text-white transition-colors hover:bg-[#115E59] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488] ${sizeClass}`}
    >
      {t('instructor.gradeNowCta')}
      <ArrowRight size={14} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
    </Link>
  );
};

const InboxSkeleton = ({ t }) => (
  <div role="status" aria-busy="true" aria-label={t('common.loading')}>
    <div className="hidden overflow-x-auto md:block">
      <table className="w-full border-collapse text-start text-sm">
        <thead className="border-b border-[#CCFBF1] bg-[#F0FDFA] text-xs font-semibold text-[#0F766E]">
          <tr>
            <th className="py-3 ps-4 pe-3 text-start">{t('instructor.colStudent')}</th>
            <th className="px-3 py-3 text-start">{t('instructor.colCourseAssignment')}</th>
            <th className="px-3 py-3 text-start">{t('instructor.colSubmitted')}</th>
            <th className="py-3 ps-3 pe-4 text-end">{t('instructor.colAction')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#CCFBF1]">
          {[1, 2, 3].map((row) => (
            <tr key={row} className="animate-pulse">
              <td className="py-3.5 ps-4 pe-3">
                <div className="h-4 w-32 rounded bg-[#CCFBF1]" />
                <div className="mt-1.5 h-3 w-44 rounded bg-[#E6F7F5]" />
              </td>
              <td className="px-3 py-3.5">
                <div className="h-3 w-28 rounded bg-[#E6F7F5]" />
                <div className="mt-1.5 h-4 w-44 rounded bg-[#CCFBF1]" />
              </td>
              <td className="px-3 py-3.5">
                <div className="h-4 w-32 rounded bg-[#CCFBF1]" />
              </td>
              <td className="py-3.5 ps-3 pe-4 text-end">
                <div className="ms-auto h-9 w-24 rounded-lg bg-[#CCFBF1]" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    <ul className="divide-y divide-[#CCFBF1] md:hidden">
      {[1, 2, 3].map((row) => (
        <li key={row} className="animate-pulse space-y-2.5 p-4">
          <div className="h-4 w-36 rounded bg-[#CCFBF1]" />
          <div className="h-3 w-48 rounded bg-[#E6F7F5]" />
          <div className="h-10 w-full rounded-lg bg-[#CCFBF1]" />
        </li>
      ))}
    </ul>
  </div>
);

const InboxEmptyState = ({ hasCourseFilter, onClearFilter, t }) => (
  <div className="p-8 text-center">
    <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#D1FAE5] text-[#065F46]">
      <CheckCircle size={22} weight="duotone" aria-hidden="true" />
    </div>
    <h3 className="mt-3 font-display text-base font-semibold text-[#0D2E2F]">
      {t('instructor.inboxEmptyTitle')}
    </h3>
    <p className="mx-auto mt-1 max-w-md text-sm text-[#335C5D]">
      {hasCourseFilter ? t('instructor.inboxFilteredEmptyBody') : t('instructor.inboxEmptyBody')}
    </p>
    {hasCourseFilter && (
      <button
        type="button"
        onClick={onClearFilter}
        className="mt-4 inline-flex min-h-[40px] items-center rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-4 py-2 text-xs font-semibold text-[#0D2E2F] hover:bg-[#0D9488]/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
      >
        {t('instructor.inboxClearCourseFilter')}
      </button>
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
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex min-h-[36px] items-center rounded-lg border border-[#FECACA] bg-white px-3 py-1.5 text-xs font-semibold text-[#991B1B] hover:bg-[#FEF2F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626]"
            >
              {t('common.retry')}
            </button>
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
          <thead className="border-b border-[#CCFBF1] bg-[#F0FDFA] text-xs font-semibold text-[#0F766E]">
            <tr>
              <th className="py-3 ps-4 pe-3 text-start">{t('instructor.colStudent')}</th>
              <th className="px-3 py-3 text-start">{t('instructor.colCourseAssignment')}</th>
              <th className="px-3 py-3 text-start">{t('instructor.colSubmitted')}</th>
              <th className="py-3 ps-3 pe-4 text-end">{t('instructor.colAction')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#CCFBF1]">
            {items.map((item) => (
              <tr key={item.submissionId} className="transition-colors hover:bg-[#0D9488]/10">
                <td className="py-3.5 ps-4 pe-3 align-top">
                  <StudentIdentity student={item.student} t={t} />
                </td>
                <td className="px-3 py-3.5 align-top">
                  <CourseAssignmentInfo item={item} t={t} />
                </td>
                <td className="px-3 py-3.5 align-top">
                  <SubmittedInfo item={item} lang={lang} t={t} />
                </td>
                <td className="py-3.5 ps-3 pe-4 text-end align-middle">
                  <GradeDeepLink item={item} t={t} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-[#CCFBF1] md:hidden">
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
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="text-start">
          <h2 id="studio-inbox-heading" className="font-display text-xl font-bold text-[#0D2E2F]">
            {t('instructor.inboxHeading')}
          </h2>
          <p className="mt-0.5 text-sm text-[#335C5D]">{t('instructor.inboxSubtitle')}</p>
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="studio-inbox-course-filter"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#335C5D]"
          >
            <Funnel size={14} weight="duotone" aria-hidden="true" className="text-[#0D9488]" />
            <span>{t('instructor.inboxCourseFilterLabel')}</span>
          </label>
          <select
            id="studio-inbox-course-filter"
            value={courseFilter}
            onChange={(e) => onCourseFilterChange(e.target.value)}
            className="min-h-[40px] max-w-[16rem] rounded-lg border border-[#99F6E4] bg-white py-1.5 ps-3 pe-8 text-xs font-medium text-[#0D2E2F] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/25"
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

      <div className="overflow-hidden rounded-xl border border-[#99F6E4] bg-white shadow-xs">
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
