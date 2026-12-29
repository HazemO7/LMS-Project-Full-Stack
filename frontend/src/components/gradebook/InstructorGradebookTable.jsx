/**
 * @file Instructor/admin gradebook matrix table with search, sort, pagination,
 * summary KPIs, assessment status cells, and CSV export controls.
 */

import React from 'react';
import {
  ArrowsClockwise,
  ClipboardText,
  DownloadSimple,
  ListChecks,
  MagnifyingGlass,
  Table,
  UsersThree,
  X,
} from '@phosphor-icons/react';
import { AlertBanner } from '../ui/AlertBanner';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Select } from '../ui/select';
import { Pagination } from '../ui/Pagination';
import { Progress } from '../ui/progress';
import { Skeleton } from '../ui/skeleton';
import {
  GRADEBOOK_SORT_OPTIONS,
  GRADEBOOK_TONE_CLASSES,
  clampProgressWidth,
  formatGradePercentage,
  formatGradebookDate,
  formatPointsValue,
  getAssignmentCellDisplay,
  getQuizCellDisplay,
} from './gradebookHelpers';

const SORT_LABEL_KEYS = {
  enrolled_desc: 'gradebook.sortEnrolledDesc',
  enrolled_asc: 'gradebook.sortEnrolledAsc',
  name_asc: 'gradebook.sortNameAsc',
  name_desc: 'gradebook.sortNameDesc',
};

const getEntityId = (entity) => entity?._id || entity?.id || '';

const getStudentName = (student, t) =>
  student?.name ? student.name : t('grading.unknownStudent');

const SearchControl = ({ searchInput, onSearchChange, onClearSearch, t }) => (
  <div className="w-full min-w-0 flex-1 sm:min-w-[220px] sm:max-w-sm">
    <Label htmlFor="gradebook-search-input" className="mb-1 text-start text-xs font-semibold text-ink-secondary">
      {t('gradebook.searchLabel')}
    </Label>
    <div className="relative">
      <MagnifyingGlass
        size={15}
        aria-hidden="true"
        className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-ink-muted"
      />
      <Input
        id="gradebook-search-input"
        type="text"
        role="searchbox"
        value={searchInput}
        onChange={(e) => onSearchChange(e.target.value)}
        placeholder={t('gradebook.searchPlaceholder')}
        className="ps-9 pe-10"
      />
      {searchInput && (
        <button
          type="button"
          onClick={onClearSearch}
          aria-label={t('gradebook.clearSearch')}
          className="absolute end-1 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xs text-ink-muted transition-colors hover:bg-recessed hover:text-ink focus-visible:outline-2 focus-visible:outline-valley-ink"
        >
          <X size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  </div>
);

const SortControl = ({ sort, onSortChange, t }) => (
  <div className="w-full sm:w-auto">
    <Label htmlFor="gradebook-sort-select" className="mb-1 text-start text-xs font-semibold text-ink-secondary">
      {t('gradebook.sortLabel')}
    </Label>
    <Select
      size="sm"
      id="gradebook-sort-select"
      value={sort}
      onChange={(e) => onSortChange(e.target.value)}
      className="ps-3 pe-8 sm:w-auto"
    >
      {GRADEBOOK_SORT_OPTIONS.map((option) => (
        <option key={option} value={option}>
          {t(SORT_LABEL_KEYS[option])}
        </option>
      ))}
    </Select>
  </div>
);

const GradebookToolbar = ({ gradebook, courseTitle, t }) => (
  <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
    <SearchControl
      searchInput={gradebook.searchInput}
      onSearchChange={gradebook.setSearchInput}
      onClearSearch={gradebook.clearSearch}
      t={t}
    />
    <div className="flex flex-wrap items-end gap-2">
      <SortControl sort={gradebook.sort} onSortChange={gradebook.setSort} t={t} />
      <Button
        type="button"
        variant="outline"
        onClick={gradebook.retry}
        disabled={gradebook.loading}
        className="text-xs font-semibold"
      >
        <ArrowsClockwise
          size={15}
          aria-hidden="true"
          className={gradebook.loading ? 'animate-spin' : ''}
        />
        <span>{t('gradebook.refreshBtn')}</span>
      </Button>
      <Button
        type="button"
        variant="default"
        onClick={() => gradebook.exportCsv(courseTitle)}
        disabled={gradebook.exporting}
        className="text-xs font-semibold"
      >
        <DownloadSimple size={15} weight="bold" aria-hidden="true" />
        <span>{gradebook.exporting ? t('gradebook.exportingCsv') : t('gradebook.exportCsvBtn')}</span>
      </Button>
    </div>
  </div>
);

const SummaryMetricCard = ({ label, value, icon, iconBoxClass }) => (
  <div className="flex items-center gap-3.5 rounded-md border border-mountain bg-surface px-4 py-4 shadow-[var(--shadow-sheet-sm)]">
    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border ${iconBoxClass}`}>
      {icon}
    </span>
    <div className="min-w-0 text-start">
      <p className="text-xs font-medium text-ink-secondary">{label}</p>
      <p dir="ltr" className="w-fit font-mono-tabular text-xl font-bold text-ink">
        {value}
      </p>
    </div>
  </div>
);

const GradebookSummaryStrip = ({ data, t }) => {
  if (!data) return null;
  const quizCount = data.assessments.quizzes.length;
  const assignmentCount = data.assessments.assignments.length;
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <SummaryMetricCard
        label={t('gradebook.summaryStudents')}
        value={data.pagination.total}
        icon={<UsersThree size={18} weight="duotone" aria-hidden="true" />}
        iconBoxClass="border-valley-line bg-cobalt-soft text-cobalt-ink"
      />
      <SummaryMetricCard
        label={t('gradebook.summaryAssessments')}
        value={quizCount + assignmentCount}
        icon={<ListChecks size={18} weight="duotone" aria-hidden="true" />}
        iconBoxClass="border-indigo/25 bg-indigo-soft text-indigo-ink"
      />
      <SummaryMetricCard
        label={t('gradebook.summaryPossiblePoints')}
        value={formatPointsValue(data.assessments.totalPossiblePoints)}
        icon={<ClipboardText size={18} weight="duotone" aria-hidden="true" />}
        iconBoxClass="border-gold/40 bg-gold-soft text-gold-ink"
      />
    </div>
  );
};

const GradebookSkeleton = ({ t }) => (
  <div
    role="status"
    aria-busy="true"
    aria-label={t('common.loading')}
    className="overflow-hidden rounded-sm border border-mountain bg-surface"
  >
    <div className="h-12 border-b border-mountain bg-recessed" />
    <div className="divide-y divide-mountain p-4">
      {[1, 2, 3, 4, 5].map((row) => (
        <div key={row} className="flex items-center gap-4 py-3">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="h-4 w-16" />
        </div>
      ))}
    </div>
  </div>
);

const GradebookEmptyState = ({ committedSearch, onClearSearch, t }) => {
  const isSearchEmpty = Boolean(committedSearch);
  return (
    <div className="rounded-sm border border-mountain bg-surface p-10 text-center shadow-[var(--shadow-sheet-sm)]">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-sm border border-valley-line bg-valley text-valley-ink">
        <Table size={24} weight="duotone" aria-hidden="true" />
      </div>
      <h3 className="mt-4 font-display text-lg font-semibold text-ink">
        {isSearchEmpty ? t('gradebook.searchEmptyTitle') : t('gradebook.emptyRosterTitle')}
      </h3>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-secondary">
        {isSearchEmpty
          ? t('gradebook.searchEmptyBody', { query: committedSearch })
          : t('gradebook.emptyRosterBody')}
      </p>
      {isSearchEmpty && (
        <Button type="button" variant="outline" onClick={onClearSearch} className="mt-5">
          {t('gradebook.clearSearch')}
        </Button>
      )}
    </div>
  );
};

const AssessmentColumnHeader = ({ item, typeLabel, typeVariant, maxPoints }) => (
  <th className="min-w-[144px] max-w-[184px] px-3 py-3 text-start align-bottom">
    <Badge variant={typeVariant} className="px-1.5 py-0.5">
      {typeLabel}
    </Badge>
    <span
      dir="auto"
      className="mt-1 block truncate text-xs font-semibold text-ink ltr:text-left rtl:text-right"
      title={item.title}
    >
      {item.title}
    </span>
    <span dir="ltr" className="mt-0.5 block w-fit font-mono-tabular text-xs font-medium text-ink-muted">
      /{formatPointsValue(maxPoints)}
    </span>
  </th>
);

// Sticky logical start-0 column keeps student identity pinned during horizontal matrix scroll in LTR and RTL.
const StudentStickyCell = ({ student, t }) => {
  const studentName = getStudentName(student, t);
  return (
    <td className="sticky start-0 z-10 min-w-[140px] max-w-[165px] border-e border-mountain bg-surface px-3 py-3 text-start align-top transition-colors group-hover:bg-elevated sm:min-w-[220px] sm:max-w-[260px] sm:px-4">
      <div className="max-w-[140px] sm:max-w-[228px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            dir="auto"
            className="min-w-0 max-w-full truncate font-semibold text-ink ltr:text-left rtl:text-right"
            title={studentName}
          >
            {studentName}
          </span>
          {student?.isActive === false && (
            <Badge variant="destructive" className="shrink-0 px-1.5 py-0.5">
              {t('grading.suspendedBadge')}
            </Badge>
          )}
        </div>
        {student?.email && (
          <p className="mt-0.5 truncate text-xs text-ink-muted" title={student.email}>
            <span dir="ltr" className="font-mono-tabular">
              {student.email}
            </span>
          </p>
        )}
      </div>
    </td>
  );
};

const RowProgressCell = ({ value }) => {
  const pctLabel = formatGradePercentage(value);
  const width = clampProgressWidth(value);
  return (
    <td className="whitespace-nowrap px-3 py-3 text-start align-top">
      <span dir="ltr" className="inline-block font-mono-tabular text-xs font-semibold text-ink">
        {pctLabel}
      </span>
      <Progress value={width} aria-label={pctLabel} className="mt-1.5 w-24" />
    </td>
  );
};

const QuizMatrixCell = ({ cell, totalPoints, t }) => {
  const display = getQuizCellDisplay(cell, totalPoints);
  return (
    <td className="px-3 py-3 text-start align-top">
      <span dir="ltr" className="block w-fit font-mono-tabular text-xs font-semibold text-ink">
        {display.scoreText}
      </span>
      <span
        className={`mt-1 inline-block rounded-xs px-1.5 py-0.5 text-xs font-semibold ${GRADEBOOK_TONE_CLASSES[display.tone]}`}
      >
        {t(display.badgeKey)}
      </span>
    </td>
  );
};

const AssignmentMatrixCell = ({ cell, maxPoints, t }) => {
  const display = getAssignmentCellDisplay(cell, maxPoints);
  return (
    <td className="px-3 py-3 text-start align-top">
      <span dir="ltr" className="block w-fit font-mono-tabular text-xs font-semibold text-ink">
        {display.scoreText}
      </span>
      <div className="mt-1 flex flex-wrap items-center gap-1">
        <span
          className={`inline-block rounded-xs px-1.5 py-0.5 text-xs font-semibold ${GRADEBOOK_TONE_CLASSES[display.tone]}`}
        >
          {t(display.badgeKey)}
        </span>
        {display.isLate && (
          <span
            className={`inline-block rounded-xs px-1.5 py-0.5 text-xs font-semibold ${GRADEBOOK_TONE_CLASSES.warning}`}
          >
            {t('submission.lateBadge')}
          </span>
        )}
      </div>
    </td>
  );
};

const GradebookMatrixRow = ({ row, quizzes, assignments, totalPossiblePoints, lang, t }) => {
  const quizCells = row.quizzes || {};
  const assignmentCells = row.assignments || {};
  // Prefer per-row denominator when provided by the API, falling back to the course header aggregate.
  const possible = row.totalPossiblePoints ?? totalPossiblePoints;

  return (
    <tr className="group transition-colors hover:bg-elevated/70">
      <StudentStickyCell student={row.student} t={t} />
      <td className="whitespace-nowrap px-3 py-3 text-start align-top">
        <span className="inline-block text-xs tabular-nums text-ink-secondary">
          {formatGradebookDate(row.enrolledAt, lang)}
        </span>
      </td>
      <RowProgressCell value={row.progressPercentage} />
      {quizzes.map((quiz) => {
        const quizId = getEntityId(quiz);
        return (
          <QuizMatrixCell
            key={quizId}
            cell={quizCells[quizId]}
            totalPoints={quiz.totalPoints}
            t={t}
          />
        );
      })}
      {assignments.map((assignment) => {
        const assignmentId = getEntityId(assignment);
        return (
          <AssignmentMatrixCell
            key={assignmentId}
            cell={assignmentCells[assignmentId]}
            maxPoints={assignment.maxPoints}
            t={t}
          />
        );
      })}
      <td className="whitespace-nowrap px-3 py-3 text-start align-top">
        <span dir="ltr" className="inline-block font-mono-tabular text-xs font-semibold text-ink">
          {formatPointsValue(row.earnedPoints)} / {formatPointsValue(possible)}
        </span>
      </td>
      <td className="whitespace-nowrap py-3 ps-3 pe-4 text-start align-top">
        <span dir="ltr" className="inline-block font-mono-tabular text-sm font-bold text-valley-ink">
          {formatGradePercentage(row.overallGradePercentage)}
        </span>
      </td>
    </tr>
  );
};

const GradebookMatrixTable = ({ data, lang, t }) => {
  const { quizzes, assignments, totalPossiblePoints } = data.assessments;
  return (
    <div
      role="region"
      aria-label={t('gradebook.tableRegionAria')}
      tabIndex={0}
      className="overflow-x-auto rounded-md border border-mountain bg-surface shadow-[var(--shadow-sheet-sm)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
    >
      <table className="w-full min-w-max border-collapse text-start text-sm text-ink">
        <thead className="border-b border-mountain bg-recessed/60 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
          <tr>
            <th className="sticky start-0 z-20 min-w-[140px] max-w-[165px] border-e border-mountain bg-recessed px-3 py-3 text-start align-bottom sm:min-w-[220px] sm:max-w-[260px] sm:px-4">
              {t('gradebook.colStudent')}
            </th>
            <th className="whitespace-nowrap px-3 py-3 text-start align-bottom">
              {t('gradebook.colEnrolledAt')}
            </th>
            <th className="min-w-[130px] whitespace-nowrap px-3 py-3 text-start align-bottom">
              {t('gradebook.colProgress')}
            </th>
            {quizzes.map((quiz) => (
              <AssessmentColumnHeader
                key={getEntityId(quiz)}
                item={quiz}
                typeLabel={t('gradebook.colTypeQuiz')}
                typeVariant="valley"
                maxPoints={quiz.totalPoints}
              />
            ))}
            {assignments.map((assignment) => (
              <AssessmentColumnHeader
                key={getEntityId(assignment)}
                item={assignment}
                typeLabel={t('gradebook.colTypeAssignment')}
                typeVariant="gold"
                maxPoints={assignment.maxPoints}
              />
            ))}
            <th className="whitespace-nowrap px-3 py-3 text-start align-bottom">
              {t('gradebook.colPoints')}
            </th>
            <th className="whitespace-nowrap py-3 ps-3 pe-4 text-start align-bottom">
              {t('gradebook.colOverallGrade')}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-mountain/70">
          {data.students.map((row, index) => (
            <GradebookMatrixRow
              key={getEntityId(row.student) || `${row.enrolledAt || 'row'}-${index}`}
              row={row}
              quizzes={quizzes}
              assignments={assignments}
              totalPossiblePoints={totalPossiblePoints}
              lang={lang}
              t={t}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
};

const GradebookBody = ({ gradebook, lang, t, tServer }) => {
  if (gradebook.error) {
    return (
      <AlertBanner variant="error">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span>{tServer(gradebook.error)}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={gradebook.retry}
            className="border-danger-border bg-surface text-danger hover:bg-danger-bg"
          >
            {t('common.retry')}
          </Button>
        </div>
      </AlertBanner>
    );
  }
  if (gradebook.loading || !gradebook.data) return <GradebookSkeleton t={t} />;
  if (gradebook.data.students.length === 0) {
    return (
      <GradebookEmptyState
        committedSearch={gradebook.committedSearch}
        onClearSearch={gradebook.clearSearch}
        t={t}
      />
    );
  }
  return <GradebookMatrixTable data={gradebook.data} lang={lang} t={t} />;
};

const hasNoPublishedAssessments = (data) => {
  if (!data) return false;
  return data.assessments.quizzes.length + data.assessments.assignments.length === 0;
};

const isReadyWithoutError = (loading, error) => !loading && !error;

const GradebookExportError = ({ exportError, onDismiss, tServer }) => {
  if (!exportError) return null;
  return (
    <AlertBanner variant="error" onDismiss={onDismiss}>
      {tServer(exportError)}
    </AlertBanner>
  );
};

const GradebookZeroAssessmentNote = ({ data, loading, error, t }) => {
  if (!isReadyWithoutError(loading, error)) return null;
  if (!hasNoPublishedAssessments(data)) return null;
  return <AlertBanner variant="info">{t('gradebook.noPublishedAssessmentsNote')}</AlertBanner>;
};

const GradebookPaginationBar = ({ pagination, loading, error, setPage, t }) => {
  if (!isReadyWithoutError(loading, error)) return null;
  if (!pagination) return null;
  return (
    <Pagination
      page={pagination.page}
      totalPages={pagination.totalPages}
      onPageChange={setPage}
      ariaLabel={t('gradebook.paginationAria')}
      prevLabel={t('instructor.prevPage')}
      nextLabel={t('instructor.nextPage')}
      pageOfLabel={t('instructor.pageOf', { page: pagination.page, total: pagination.totalPages })}
      className="pt-2"
    />
  );
};

/**
 * Renders the full instructor/admin gradebook management workspace including toolbar,
 * summary metrics, paginated student-by-assessment matrix, empty/error states, and CSV export errors.
 *
 * @param {object} props
 * @param {object} props.gradebook - State and actions returned by useCourseGradebook.
 * @param {string} props.courseTitle - Course title used to build the fallback CSV filename.
 * @param {string} props.lang - Active UI locale code.
 * @param {(key: string, params?: object) => string} props.t - Translation function.
 * @param {(msg: string) => string} props.tServer - Server error message translator.
 * @returns {JSX.Element}
 */
export const InstructorGradebookTable = ({ gradebook, courseTitle, lang, t, tServer }) => {
  const { data, loading, error, setPage } = gradebook;

  return (
    <div className="space-y-4">
      <GradebookToolbar gradebook={gradebook} courseTitle={courseTitle} t={t} />
      <GradebookExportError
        exportError={gradebook.exportError}
        onDismiss={gradebook.clearExportError}
        tServer={tServer}
      />
      {!error && <GradebookSummaryStrip data={data} t={t} />}
      <GradebookZeroAssessmentNote data={data} loading={loading} error={error} t={t} />
      <GradebookBody gradebook={gradebook} lang={lang} t={t} tServer={tServer} />
      <GradebookPaginationBar
        pagination={data?.pagination}
        loading={loading}
        error={error}
        setPage={setPage}
        t={t}
      />
    </div>
  );
};
