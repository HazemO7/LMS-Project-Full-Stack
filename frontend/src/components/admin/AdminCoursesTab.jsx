/**
 * @file Admin courses tab with search bar, active filter chips, and enrollment/transfer actions.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowsLeftRight, MagnifyingGlass, UsersThree, X } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { AdminPaginationBar } from './AdminPaginationBar';

const CourseActionButtons = ({ course, isSuperAdmin, onOpenEnrollments, onOpenTransfer, mobile = false, t }) => {
  const size = mobile ? 'default' : 'sm';
  const flexClass = mobile ? 'flex-1 justify-center' : '';
  return (
    <div className={`flex flex-wrap items-center gap-2 ${mobile ? 'w-full' : 'justify-end'}`}>
      <Button
        type="button"
        variant="outline"
        size={size}
        onClick={() => onOpenEnrollments(course)}
        className={flexClass}
      >
        <UsersThree size={15} aria-hidden="true" />
        {t('admin.enrollmentsBtn')}
      </Button>
      {isSuperAdmin && (
        <Button
          type="button"
          variant="outline"
          size={size}
          onClick={() => onOpenTransfer(course)}
          className={`border-warning-border bg-warning-bg text-warning hover:brightness-95 dark:hover:brightness-110 ${flexClass}`}
        >
          <ArrowsLeftRight size={15} aria-hidden="true" />
          {t('admin.transferBtn')}
        </Button>
      )}
    </div>
  );
};

const CourseMetrics = ({ course, formatCount }) => (
  <span className="tabular-nums text-xs text-ink-secondary">
    {formatCount(course.moduleCount ?? 0, 'module')} ·{' '}
    {formatCount(course.enrollmentCount ?? 0, 'student')}
  </span>
);

const CourseRow = ({ course, isSuperAdmin, onOpenEnrollments, onOpenTransfer, formatCount, t }) => (
  <tr className="transition-colors hover:bg-elevated/65">
    <td className="px-4 py-3 text-start">
      <Link
        to={`/course/${course._id}`}
        dir="auto"
        className="font-semibold text-ink transition-colors hover:text-valley-ink ltr:text-left rtl:text-right"
      >
        {course.title}
      </Link>
    </td>
    <td className="px-4 py-3 text-start">
      {course.instructor ? (
        <div>
          <p dir="auto" className="font-medium text-ink ltr:text-left rtl:text-right">{course.instructor.name}</p>
          <p className="text-xs text-ink-muted">
            <bdi dir="ltr" className="font-mono-tabular">{course.instructor.email}</bdi>
          </p>
        </div>
      ) : (
        <span className="text-xs text-ink-muted">—</span>
      )}
    </td>
    <td className="px-4 py-3">
      <CourseMetrics course={course} formatCount={formatCount} />
    </td>
    <td className="px-4 py-3 text-end">
      <CourseActionButtons
        course={course}
        isSuperAdmin={isSuperAdmin}
        onOpenEnrollments={onOpenEnrollments}
        onOpenTransfer={onOpenTransfer}
        t={t}
      />
    </td>
  </tr>
);

const CourseCard = ({ course, isSuperAdmin, onOpenEnrollments, onOpenTransfer, formatCount, t }) => (
  <li className="space-y-3 p-4">
    <div className="text-start">
      <Link
        to={`/course/${course._id}`}
        dir="auto"
        className="font-semibold text-ink transition-colors hover:text-valley-ink ltr:text-left rtl:text-right"
      >
        {course.title}
      </Link>
      {course.instructor && (
        <p className="mt-1 text-xs text-ink-muted">
          <bdi>{course.instructor.name}</bdi> · <bdi dir="ltr" className="font-mono-tabular">{course.instructor.email}</bdi>
        </p>
      )}
      <p className="mt-1.5">
        <CourseMetrics course={course} formatCount={formatCount} />
      </p>
    </div>
    <CourseActionButtons
      course={course}
      isSuperAdmin={isSuperAdmin}
      onOpenEnrollments={onOpenEnrollments}
      onOpenTransfer={onOpenTransfer}
      mobile
      t={t}
    />
  </li>
);

const CoursesTableSkeleton = () =>
  [1, 2, 3, 4, 5].map((i) => (
    <tr key={i}>
      <td className="px-4 py-3.5"><Skeleton className="h-4 w-48" /></td>
      <td className="px-4 py-3.5">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="mt-1.5 h-3 w-36" />
      </td>
      <td className="px-4 py-3.5"><Skeleton className="h-4 w-24" /></td>
      <td className="px-4 py-3.5 text-end"><Skeleton className="ms-auto h-8 w-32" /></td>
    </tr>
  ));

const CoursesTableBody = ({ courses, loading, isSuperAdmin, onOpenEnrollments, onOpenTransfer, formatCount, t }) => {
  if (loading) return <CoursesTableSkeleton />;
  if (courses.length === 0) {
    return (
      <tr>
        <td colSpan={4} className="px-4 py-8 text-center text-ink-muted">{t('courses.emptyAllTitle')}</td>
      </tr>
    );
  }
  return courses.map((c) => (
    <CourseRow
      key={c._id}
      course={c}
      isSuperAdmin={isSuperAdmin}
      onOpenEnrollments={onOpenEnrollments}
      onOpenTransfer={onOpenTransfer}
      formatCount={formatCount}
      t={t}
    />
  ));
};

/**
 * Renders the searchable, paginated course management view for admins and super-admins.
 * Only `super_admin` callers see the ownership transfer action.
 *
 * @param {object} props - Component props.
 * @param {object[]} props.courses - Course rows for the current page.
 * @param {boolean} props.loading - Shows skeleton placeholders while fetching.
 * @param {number} props.page - Current 1-based page number.
 * @param {number} props.totalPages - Total number of pages.
 * @param {string} props.searchInput - Controlled search field value.
 * @param {string} props.activeSearch - Applied debounced/submitted search query.
 * @param {boolean} props.isSuperAdmin - Enables the ownership transfer button when true.
 * @param {(value: string) => void} props.onSearchInputChange - Updates the search input value.
 * @param {(e: React.FormEvent) => void} props.onSearchSubmit - Submits the search immediately.
 * @param {() => void} props.onClearSearch - Clears the active search filter.
 * @param {(page: number) => void} props.onPageChange - Page change handler.
 * @param {(course: object) => void} props.onOpenEnrollments - Opens enrollment management for a course.
 * @param {(course: object) => void} props.onOpenTransfer - Opens ownership transfer for a course.
 * @param {(key: string, params?: object) => string} props.t - Translation helper.
 * @returns {React.ReactElement} Courses tab panel.
 */
export const AdminCoursesTab = ({
  courses,
  loading,
  page,
  totalPages,
  searchInput,
  activeSearch,
  isSuperAdmin,
  onSearchInputChange,
  onSearchSubmit,
  onClearSearch,
  onPageChange,
  onOpenEnrollments,
  onOpenTransfer,
  formatCount,
  t,
}) => (
  <div className="space-y-4">
    <div className="rounded-md border border-mountain bg-surface p-4 shadow-[var(--shadow-sheet-sm)]">
      <div className="flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <form onSubmit={onSearchSubmit} className="flex flex-1 flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative min-w-0 flex-1 sm:min-w-[200px] sm:max-w-md">
            <MagnifyingGlass
              size={16}
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 start-3 -translate-y-1/2 text-ink-muted"
            />
            <Input
              id="admin-courses-search"
              name="search"
              type="text"
              aria-label={t('admin.searchCoursesAria')}
              value={searchInput}
              onChange={(e) => onSearchInputChange(e.target.value)}
              placeholder={t('courses.searchPlaceholder')}
              className="ps-9"
            />
          </div>
          <Button type="submit" variant="secondary">
            {t('courses.searchBtn')}
          </Button>
        </form>

        <Button asChild variant="default">
          <Link to="/course/new">{t('nav.createCourse')}</Link>
        </Button>
      </div>

      {activeSearch && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-mountain pt-3">
          <span className="text-xs font-medium text-ink-muted">{t('admin.activeFiltersLabel')}</span>
          <button
            type="button"
            onClick={onClearSearch}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xs border border-valley-line bg-valley px-2.5 py-1 text-xs font-semibold text-valley-ink transition-colors hover:brightness-95 dark:hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-valley-ink"
          >
            <span dir="auto">{t('common.activeSearch', { query: activeSearch })}</span>
            <X size={12} weight="bold" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>

    <div className="overflow-hidden rounded-md border border-mountain bg-surface shadow-[var(--shadow-sheet-sm)]">
      <div className="hidden overflow-x-auto md:block" aria-busy={loading}>
        <table className="w-full border-collapse text-start text-sm">
          <thead className="border-b border-mountain bg-recessed/60 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            <tr>
              <th className="px-4 py-3 text-start">{t('admin.colCourse')}</th>
              <th className="px-4 py-3 text-start">{t('admin.colInstructor')}</th>
              <th className="px-4 py-3 text-start">{t('admin.colMetrics')}</th>
              <th className="px-4 py-3 text-end">{t('admin.colActions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-mountain">
            <CoursesTableBody
              courses={courses}
              loading={loading}
              isSuperAdmin={isSuperAdmin}
              onOpenEnrollments={onOpenEnrollments}
              onOpenTransfer={onOpenTransfer}
              formatCount={formatCount}
              t={t}
            />
          </tbody>
        </table>
      </div>

      {loading ? (
        <ul role="status" aria-busy="true" aria-label={t('common.loading')} className="divide-y divide-mountain md:hidden">
          {[1, 2, 3].map((i) => (
            <li key={i} className="space-y-3 p-4">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-3 w-36" />
              <Skeleton className="h-11 w-full" />
            </li>
          ))}
        </ul>
      ) : courses.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-ink-muted md:hidden">{t('courses.emptyAllTitle')}</p>
      ) : (
        <ul className="divide-y divide-mountain md:hidden">
          {courses.map((c) => (
            <CourseCard
              key={c._id}
              course={c}
              isSuperAdmin={isSuperAdmin}
              onOpenEnrollments={onOpenEnrollments}
              onOpenTransfer={onOpenTransfer}
              formatCount={formatCount}
              t={t}
            />
          ))}
        </ul>
      )}

      <AdminPaginationBar page={page} totalPages={totalPages} onPageChange={onPageChange} t={t} />
    </div>
  </div>
);
