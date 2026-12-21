/**
 * @file Course player hero header with breadcrumbs, actions, status badge, and progress summary.
 */

import React from 'react';
import {
  CornersIn,
  CornersOut,
  GraduationCap,
  PencilSimple,
  Plus,
  SealCheck,
  Table,
} from '@phosphor-icons/react';
import { Breadcrumb } from '../ui/Breadcrumb';
import { getCourseStatusMeta } from '../media/mediaFormatters';

const InstructorByline = ({ instructor, t }) => {
  if (!instructor?.name) return null;
  const specialtySuffix = instructor.specialty ? ` · ${instructor.specialty}` : '';
  return (
    <p className="mt-1.5 text-start text-xs font-semibold text-[#FBBF24]">
      {t('courses.byInstructor', { name: instructor.name })}
      {specialtySuffix}
    </p>
  );
};

// Prefer unified overall progress fields, falling back to legacy lesson-only counters.
const resolveProgressSummary = (progressData, legacy) => {
  const overall = progressData?.overall;
  return {
    completed: overall?.completed ?? progressData?.completedCount ?? legacy.completedCount ?? 0,
    total: overall?.total ?? progressData?.totalLessons ?? legacy.totalLessons ?? 0,
    percentage: overall?.percentage ?? progressData?.percentage ?? legacy.percentage ?? 0,
    lessons: progressData?.lessons || null,
    quizzes: progressData?.quizzes || null,
    assignments: progressData?.assignments || null,
  };
};

const buildBreakdownItems = (summary, t) => {
  const items = [];
  if (summary.lessons && summary.lessons.total > 0) {
    items.push({
      key: 'lessons',
      label: t('progress.lessonsCount', {
        done: summary.lessons.completed ?? 0,
        total: summary.lessons.total,
      }),
    });
  }
  if (summary.quizzes && summary.quizzes.total > 0) {
    items.push({
      key: 'quizzes',
      label: t('progress.quizzesCount', {
        done: summary.quizzes.passed ?? 0,
        total: summary.quizzes.total,
      }),
    });
  }
  if (summary.assignments && summary.assignments.total > 0) {
    items.push({
      key: 'assignments',
      label: t('progress.assignmentsCount', {
        done: summary.assignments.completed ?? 0,
        total: summary.assignments.total,
      }),
    });
  }
  return items;
};

const CourseProgressCard = ({ summary, t }) => {
  const breakdownItems = buildBreakdownItems(summary, t);

  return (
    <div className="rounded-xl border border-[#1E6466] bg-[#114B4D] p-4 lg:col-span-4">
      <div className="flex items-center justify-between gap-2 text-xs font-medium">
        <span className="text-[#99F6E4]">{t('player.progressLabel')}</span>
        <span dir="ltr" className="font-mono-tabular font-semibold text-[#FBBF24]">
          {summary.completed}/{summary.total} ({summary.percentage}%)
        </span>
      </div>

      <div
        role="progressbar"
        aria-label={t('player.progressLabel')}
        aria-valuenow={summary.percentage}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#0B3B3C]"
      >
        <div
          className="h-full rounded-full bg-[#2DD4BF] transition-all duration-300"
          style={{ width: `${summary.percentage}%` }}
        />
      </div>

      {breakdownItems.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {breakdownItems.map((item) => (
            <span
              key={item.key}
              className="rounded-md border border-[#1E6466] bg-[#0B3B3C]/80 px-2 py-0.5 font-mono-tabular text-[11px] font-medium text-[#CCFBF1]"
            >
              {item.label}
            </span>
          ))}
        </div>
      )}

      {summary.percentage === 100 && summary.total > 0 && (
        <p className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#6EE7B7]">
          <SealCheck size={15} weight="fill" aria-hidden="true" />
          {t('player.allCompleted')}
        </p>
      )}
    </div>
  );
};

const getGradebookButtonClass = (isGradebookView) =>
  isGradebookView
    ? 'border-[#2DD4BF] bg-[#0F766E] text-white ring-1 ring-[#2DD4BF]/60 hover:bg-[#115E59]'
    : 'border-[#2DD4BF]/50 bg-[#114B4D] text-[#CCFBF1] hover:bg-[#155E61] hover:text-white';

const canShowGradebookToggle = ({ accessDenied, canManage, isStudent, onToggleGradebook }) => {
  if (accessDenied || typeof onToggleGradebook !== 'function') return false;
  return Boolean(canManage || isStudent);
};

const GradebookToggleButton = ({ canManage, isGradebookView, onToggleGradebook, t }) => {
  const Icon = canManage ? Table : GraduationCap;
  const label = canManage ? t('gradebook.headerGradebookBtn') : t('gradebook.headerMyGradesBtn');
  return (
    <button
      type="button"
      aria-pressed={isGradebookView}
      onClick={onToggleGradebook}
      className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] ${getGradebookButtonClass(isGradebookView)}`}
    >
      <Icon size={15} aria-hidden="true" />
      {label}
    </button>
  );
};

const FocusModeButton = ({ focusMode, onToggleFocusMode, t }) => (
  <button
    type="button"
    aria-pressed={focusMode}
    onClick={onToggleFocusMode}
    className="hidden min-h-[40px] items-center gap-1.5 rounded-lg border border-[#2DD4BF]/50 bg-[#114B4D] px-3.5 py-2 text-xs font-semibold text-[#CCFBF1] hover:bg-[#155E61] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] lg:inline-flex"
  >
    {focusMode ? (
      <CornersIn size={15} aria-hidden="true" />
    ) : (
      <CornersOut size={15} aria-hidden="true" />
    )}
    {focusMode ? t('player.focusModeOff') : t('player.focusModeOn')}
  </button>
);

const ManageCourseButtons = ({ onEditCourse, onAddModule, t }) => (
  <>
    <button
      type="button"
      onClick={onEditCourse}
      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#2DD4BF]/50 bg-[#114B4D] px-3.5 py-2 text-xs font-semibold text-[#CCFBF1] hover:bg-[#155E61] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
    >
      <PencilSimple size={15} aria-hidden="true" />
      {t('player.editCourse')}
    </button>
    <button
      type="button"
      onClick={onAddModule}
      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#F59E0B] px-3.5 py-2 text-xs font-bold text-[#0B3B3C] hover:bg-[#FBBF24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
    >
      <Plus size={15} weight="bold" aria-hidden="true" />
      {t('player.addModule')}
    </button>
  </>
);

const CourseHeaderActions = ({
  accessDenied,
  canManage,
  isStudent,
  isGradebookView,
  onToggleGradebook,
  focusMode,
  onToggleFocusMode,
  onEditCourse,
  onAddModule,
  t,
}) => {
  const showGradebook = canShowGradebookToggle({
    accessDenied,
    canManage,
    isStudent,
    onToggleGradebook,
  });
  const showFocus = !accessDenied && !isGradebookView;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {showGradebook && (
        <GradebookToggleButton
          canManage={canManage}
          isGradebookView={isGradebookView}
          onToggleGradebook={onToggleGradebook}
          t={t}
        />
      )}

      {showFocus && (
        <FocusModeButton
          focusMode={focusMode}
          onToggleFocusMode={onToggleFocusMode}
          t={t}
        />
      )}

      {canManage && (
        <ManageCourseButtons
          onEditCourse={onEditCourse}
          onAddModule={onAddModule}
          t={t}
        />
      )}
    </div>
  );
};

const CourseStatusPill = ({ canManage, status, t }) => {
  if (!canManage || !status) return null;
  const meta = getCourseStatusMeta(status);
  return (
    <span className={`mb-2 inline-block rounded-md px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}`}>
      {t(meta.key)}
    </span>
  );
};

/**
 * Renders the top banner for the course player including breadcrumb, view toggles, management buttons, and progress card.
 *
 * @param {object} props Component props.
 * @param {object} props.course Course document with title, description, status, and optional instructor.
 * @param {boolean} props.canManage Whether the user can edit the course and manage modules.
 * @param {boolean} [props.isStudent=false] Whether the user is a student (shows "My Grades" toggle).
 * @param {boolean} props.accessDenied Whether curriculum access is currently gated.
 * @param {object|null} props.progressData Backend progress payload, if loaded.
 * @param {number} [props.completedCount] Legacy fallback completed lesson count.
 * @param {number} [props.totalLessons] Legacy fallback total lesson count.
 * @param {number} [props.percentage] Legacy fallback completion percentage.
 * @param {boolean} props.focusMode Whether desktop focus mode hides the sidebar.
 * @param {boolean} [props.isGradebookView=false] Whether the gradebook view is currently active.
 * @param {Function} [props.onToggleGradebook] Handler to toggle between curriculum and gradebook views.
 * @param {Function} props.onToggleFocusMode Handler to toggle desktop focus mode.
 * @param {Function} props.onEditCourse Handler to open the edit-course modal.
 * @param {Function} props.onAddModule Handler to open the add-module modal.
 * @param {Function} props.t Translation function.
 * @returns {JSX.Element} Course header section.
 */
export const CourseHeader = ({
  course,
  canManage,
  isStudent = false,
  accessDenied,
  progressData,
  completedCount,
  totalLessons,
  percentage,
  focusMode,
  isGradebookView = false,
  onToggleGradebook,
  onToggleFocusMode,
  onEditCourse,
  onAddModule,
  t,
}) => {
  const summary = resolveProgressSummary(progressData, {
    completedCount,
    totalLessons,
    percentage,
  });

  // Course titles/descriptions render inside <bdi> so mixed Arabic/English text does not scramble layout.
  return (
    <section className="ocean-grid-bg border-b border-[#1E6466] text-white">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Breadcrumb
            invert
            ariaLabel={t('nav.breadcrumbAria')}
            items={[
              { label: t('nav.home'), to: '/' },
              { label: t('nav.courses'), to: '/courses' },
              { label: course.title },
            ]}
          />

          <CourseHeaderActions
            accessDenied={accessDenied}
            canManage={canManage}
            isStudent={isStudent}
            isGradebookView={isGradebookView}
            onToggleGradebook={onToggleGradebook}
            focusMode={focusMode}
            onToggleFocusMode={onToggleFocusMode}
            onEditCourse={onEditCourse}
            onAddModule={onAddModule}
            t={t}
          />
        </div>

        <div className="mt-5 grid gap-6 lg:grid-cols-12 lg:items-end">
          <div className="text-start lg:col-span-8">
            <CourseStatusPill canManage={canManage} status={course.status} t={t} />
            <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              <bdi>{course.title}</bdi>
            </h1>
            <InstructorByline instructor={course.instructor} t={t} />
            <p className="mt-2 max-w-[68ch] text-sm leading-relaxed text-[#CCFBF1]/90 sm:text-base">
              <bdi>{course.description}</bdi>
            </p>
          </div>

          {!accessDenied && progressData && (
            <CourseProgressCard summary={summary} t={t} />
          )}
        </div>
      </div>
    </section>
  );
};
