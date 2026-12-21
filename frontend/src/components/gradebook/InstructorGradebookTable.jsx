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
import { Pagination } from '../ui/Pagination';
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
  <div className="min-w-[220px] flex-1 sm:max-w-sm">
    <label htmlFor="gradebook-search-input" className="mb-1 block text-start text-xs font-semibold text-[#335C5D]">
      {t('gradebook.searchLabel')}
    </label>
    <div className="relative">
      <MagnifyingGlass
        size={15}
        aria-hidden="true"
        className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[#4A6F70]"
      />
      <input
        id="gradebook-search-input"
        type="text"
        role="searchbox"
        value={searchInput}
        onChange={(e) => onSearchChange(e.target.value)}
        placeholder={t('gradebook.searchPlaceholder')}
        className="min-h-[42px] w-full rounded-lg border border-[#99F6E4] bg-white py-2 ps-9 pe-9 text-sm text-[#0D2E2F] placeholder:text-[#4A6F70] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/25"
      />
      {searchInput && (
        <button
          type="button"
          onClick={onClearSearch}
          aria-label={t('gradebook.clearSearch')}
          className="absolute end-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-[#4A6F70] transition-colors hover:bg-[#CCFBF1] hover:text-[#0D2E2F]"
        >
          <X size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  </div>
);

const SortControl = ({ sort, onSortChange, t }) => (
  <div>
    <label htmlFor="gradebook-sort-select" className="mb-1 block text-start text-xs font-semibold text-[#335C5D]">
      {t('gradebook.sortLabel')}
    </label>
    <select
      id="gradebook-sort-select"
      value={sort}
      onChange={(e) => onSortChange(e.target.value)}
      className="min-h-[42px] rounded-lg border border-[#99F6E4] bg-white py-2 ps-3 pe-8 text-xs font-semibold text-[#0D2E2F] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/25"
    >
      {GRADEBOOK_SORT_OPTIONS.map((option) => (
        <option key={option} value={option}>
          {t(SORT_LABEL_KEYS[option])}
        </option>
      ))}
    </select>
  </div>
);

const GradebookToolbar = ({ gradebook, courseTitle, t }) => (
  <div className="flex flex-wrap items-end justify-between gap-3">
    <SearchControl
      searchInput={gradebook.searchInput}
      onSearchChange={gradebook.setSearchInput}
      onClearSearch={gradebook.clearSearch}
      t={t}
    />
    <div className="flex flex-wrap items-end gap-2">
      <SortControl sort={gradebook.sort} onSortChange={gradebook.setSort} t={t} />
      <button
        type="button"
        onClick={gradebook.retry}
        disabled={gradebook.loading}
        className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3.5 py-2 text-xs font-semibold text-[#0D2E2F] transition-colors hover:bg-[#CCFBF1] disabled:cursor-not-allowed disabled:opacity-60"
      >
        <ArrowsClockwise
          size={15}
          aria-hidden="true"
          className={gradebook.loading ? 'animate-spin' : ''}
        />
        <span>{t('gradebook.refreshBtn')}</span>
      </button>
      <button
        type="button"
        onClick={() => gradebook.exportCsv(courseTitle)}
        disabled={gradebook.exporting}
        className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-60"
      >
        <DownloadSimple size={15} weight="bold" aria-hidden="true" />
        <span>{gradebook.exporting ? t('gradebook.exportingCsv') : t('gradebook.exportCsvBtn')}</span>
      </button>
    </div>
  </div>
);

const SummaryMetricCard = ({ label, value, icon, iconBoxClass }) => (
  <div className="flex items-center gap-3 rounded-xl border border-[#CCFBF1] bg-[#F0FDFA] px-4 py-3">
    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${iconBoxClass}`}>
      {icon}
    </span>
    <div className="min-w-0 text-start">
      <p className="text-xs font-medium text-[#4A6F70]">{label}</p>
      <p dir="ltr" className="w-fit font-mono-tabular text-xl font-bold text-[#0D2E2F]">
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
    <div className="grid gap-3 sm:grid-cols-3">
      <SummaryMetricCard
        label={t('gradebook.summaryStudents')}
        value={data.pagination.total}
        icon={<UsersThree size={18} weight="duotone" aria-hidden="true" />}
        iconBoxClass="bg-[#CCFBF1] text-[#0F766E]"
      />
      <SummaryMetricCard
        label={t('gradebook.summaryAssessments')}
        value={quizCount + assignmentCount}
        icon={<ListChecks size={18} weight="duotone" aria-hidden="true" />}
        iconBoxClass="bg-[#E6F7F5] text-[#0F766E]"
      />
      <SummaryMetricCard
        label={t('gradebook.summaryPossiblePoints')}
        value={formatPointsValue(data.assessments.totalPossiblePoints)}
        icon={<ClipboardText size={18} weight="duotone" aria-hidden="true" />}
        iconBoxClass="bg-[#FEF3C7] text-[#92400E]"
      />
    </div>
  );
};

const GradebookSkeleton = ({ t }) => (
  <div
    role="status"
    aria-busy="true"
    aria-label={t('common.loading')}
    className="overflow-hidden rounded-xl border border-[#99F6E4] bg-white"
  >
    <div className="h-12 border-b border-[#CCFBF1] bg-[#F0FDFA]" />
    <div className="divide-y divide-[#CCFBF1] p-4">
      {[1, 2, 3, 4, 5].map((row) => (
        <div key={row} className="flex animate-pulse items-center gap-4 py-3">
          <div className="h-4 w-40 rounded bg-[#CCFBF1]" />
          <div className="h-4 w-24 rounded bg-[#E6F7F5]" />
          <div className="h-4 flex-1 rounded bg-[#E6F7F5]" />
          <div className="h-4 w-16 rounded bg-[#CCFBF1]" />
        </div>
      ))}
    </div>
  </div>
);

const GradebookEmptyState = ({ committedSearch, onClearSearch, t }) => {
  const isSearchEmpty = Boolean(committedSearch);
  return (
    <div className="rounded-xl border border-[#99F6E4] bg-white p-10 text-center shadow-xs">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#CCFBF1] text-[#0D9488]">
        <Table size={24} weight="duotone" aria-hidden="true" />
      </div>
      <h3 className="mt-4 font-display text-lg font-semibold text-[#0D2E2F]">
        {isSearchEmpty ? t('gradebook.searchEmptyTitle') : t('gradebook.emptyRosterTitle')}
      </h3>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-[#335C5D]">
        {isSearchEmpty
          ? t('gradebook.searchEmptyBody', { query: committedSearch })
          : t('gradebook.emptyRosterBody')}
      </p>
      {isSearchEmpty && (
        <button
          type="button"
          onClick={onClearSearch}
          className="mt-5 inline-flex min-h-[42px] items-center rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-4 py-2 text-xs font-semibold text-[#0D2E2F] hover:bg-[#CCFBF1]"
        >
          {t('gradebook.clearSearch')}
        </button>
      )}
    </div>
  );
};

const AssessmentColumnHeader = ({ item, typeLabel, typeClass, maxPoints }) => (
  <th className="min-w-[144px] max-w-[184px] px-3 py-3 text-start align-bottom">
    <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${typeClass}`}>
      {typeLabel}
    </span>
    <span className="mt-1 block truncate text-xs font-semibold text-[#0D2E2F]" title={item.title}>
      <bdi>{item.title}</bdi>
    </span>
    <span dir="ltr" className="mt-0.5 block w-fit font-mono-tabular text-[11px] font-medium text-[#4A6F70]">
      /{formatPointsValue(maxPoints)}
    </span>
  </th>
);

// Sticky logical start-0 column keeps student identity pinned during horizontal matrix scroll in LTR and RTL.
const StudentStickyCell = ({ student, t }) => {
  const studentName = getStudentName(student, t);
  return (
    <td className="sticky start-0 z-10 min-w-[220px] max-w-[260px] border-e border-[#CCFBF1] bg-white px-4 py-3 text-start align-top">
      <div className="max-w-[228px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className="min-w-0 max-w-full truncate font-semibold text-[#0D2E2F]"
            title={studentName}
          >
            <bdi>{studentName}</bdi>
          </span>
          {student?.isActive === false && (
            <span className="shrink-0 rounded bg-[#FEF2F2] px-1.5 py-0.5 text-[11px] font-semibold text-[#991B1B] ring-1 ring-[#FECACA]">
              {t('grading.suspendedBadge')}
            </span>
          )}
        </div>
        {student?.email && (
          <p className="mt-0.5 truncate text-xs text-[#4A6F70]" title={student.email}>
            <bdi dir="ltr" className="font-mono-tabular">
              {student.email}
            </bdi>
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
      <span dir="ltr" className="inline-block font-mono-tabular text-xs font-semibold text-[#0F766E]">
        {pctLabel}
      </span>
      <div
        role="progressbar"
        aria-valuenow={width}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={pctLabel}
        className="mt-1.5 h-1.5 w-24 overflow-hidden rounded-full bg-[#CCFBF1]"
      >
        <div
          className="h-full rounded-full bg-[#0D9488] transition-all duration-300"
          style={{ width: `${width}%` }}
        />
      </div>
    </td>
  );
};

const QuizMatrixCell = ({ cell, totalPoints, t }) => {
  const display = getQuizCellDisplay(cell, totalPoints);
  return (
    <td className="px-3 py-3 text-start align-top">
      <span dir="ltr" className="block w-fit font-mono-tabular text-xs font-semibold text-[#0D2E2F]">
        {display.scoreText}
      </span>
      <span
        className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[11px] font-semibold ${GRADEBOOK_TONE_CLASSES[display.tone]}`}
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
      <span dir="ltr" className="block w-fit font-mono-tabular text-xs font-semibold text-[#0D2E2F]">
        {display.scoreText}
      </span>
      <div className="mt-1 flex flex-wrap items-center gap-1">
        <span
          className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-semibold ${GRADEBOOK_TONE_CLASSES[display.tone]}`}
        >
          {t(display.badgeKey)}
        </span>
        {display.isLate && (
          <span
            className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-semibold ${GRADEBOOK_TONE_CLASSES.warning} ring-1 ring-[#FDE68A]`}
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
    <tr>
      <StudentStickyCell student={row.student} t={t} />
      <td className="whitespace-nowrap px-3 py-3 text-start align-top">
        <span dir="ltr" className="inline-block font-mono-tabular text-xs text-[#335C5D]">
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
        <span dir="ltr" className="inline-block font-mono-tabular text-xs font-semibold text-[#0D2E2F]">
          {formatPointsValue(row.earnedPoints)} / {formatPointsValue(possible)}
        </span>
      </td>
      <td className="whitespace-nowrap py-3 ps-3 pe-4 text-start align-top">
        <span dir="ltr" className="inline-block font-mono-tabular text-sm font-bold text-[#0F766E]">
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
      className="overflow-x-auto rounded-xl border border-[#99F6E4] bg-white shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
    >
      <table className="w-full min-w-max border-collapse text-start text-sm">
        <thead className="border-b border-[#CCFBF1] bg-[#F0FDFA] text-xs font-semibold text-[#0F766E]">
          <tr>
            <th className="sticky start-0 z-10 min-w-[220px] max-w-[260px] border-e border-[#CCFBF1] bg-[#F0FDFA] px-4 py-3 text-start align-bottom">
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
                typeClass="bg-[#CCFBF1] text-[#0F766E]"
                maxPoints={quiz.totalPoints}
              />
            ))}
            {assignments.map((assignment) => (
              <AssessmentColumnHeader
                key={getEntityId(assignment)}
                item={assignment}
                typeLabel={t('gradebook.colTypeAssignment')}
                typeClass="bg-[#FEF3C7] text-[#92400E]"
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
        <tbody className="divide-y divide-[#CCFBF1]">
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
          <button
            type="button"
            onClick={gradebook.retry}
            className="inline-flex min-h-[36px] items-center rounded-lg border border-[#FECACA] bg-white px-3 py-1.5 text-xs font-semibold text-[#991B1B] hover:bg-[#FEF2F2]"
          >
            {t('common.retry')}
          </button>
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
