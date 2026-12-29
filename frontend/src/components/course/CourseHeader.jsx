/**
 * @file Course player Operate-mode header with breadcrumbs, actions, status badge, and progress summary.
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
import { Button } from '../ui/button';
import { Progress } from '../ui/progress';
import { getCourseStatusMeta } from '../media/mediaFormatters';

const HEADER_ACTION_OUTLINE_CLASS = '';
const HEADER_ACTION_ACTIVE_CLASS =
  'border-valley-line bg-cobalt-soft text-cobalt-ink hover:bg-cobalt-soft hover:brightness-95 dark:hover:brightness-110';

const InstructorByline = ({ instructor, t }) => {
  if (!instructor?.name) return null;
  const specialtySuffix = instructor.specialty ? ` · ${instructor.specialty}` : '';
  return (
    <p className="mt-1.5 text-start text-xs font-semibold text-cobalt-ink">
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
      toneClass: 'border-mountain bg-surface text-ink-secondary',
      label: t('progress.lessonsCount', {
        done: summary.lessons.completed ?? 0,
        total: summary.lessons.total,
      }),
    });
  }
  if (summary.quizzes && summary.quizzes.total > 0) {
    items.push({
      key: 'quizzes',
      toneClass: 'border-success-border bg-success-bg text-success',
      label: t('progress.quizzesCount', {
        done: summary.quizzes.passed ?? 0,
        total: summary.quizzes.total,
      }),
    });
  }
  if (summary.assignments && summary.assignments.total > 0) {
    items.push({
      key: 'assignments',
      toneClass: 'border-indigo/25 bg-indigo-soft text-indigo-ink',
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
  const isComplete = summary.percentage === 100 && summary.total > 0;

  return (
    <div className="mt-6 flex flex-col gap-3.5 rounded-md border border-mountain bg-recessed/55 px-4 py-3.5 sm:px-5 lg:flex-row lg:items-center lg:gap-6">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
          <span className="text-ink">
            {t('player.progressLabel')}{' '}
            <span dir="ltr" className="font-mono-tabular text-ink-secondary">
              — {summary.completed}/{summary.total} ({summary.percentage}%)
            </span>
          </span>
          <span
            dir="ltr"
            className={`hidden font-mono-tabular font-semibold sm:inline ${isComplete ? 'text-success' : 'text-cobalt-ink'}`}
          >
            {summary.percentage}%
          </span>
        </div>

        <Progress
          value={summary.percentage}
          aria-label={t('player.progressLabel')}
          className="mt-2 h-2 bg-surface"
          indicatorClassName="bg-success"
        />
      </div>

      {breakdownItems.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
          {breakdownItems.map((item) => (
            <span
              key={item.key}
              className={`rounded-xs border px-2.5 py-1 text-xs font-semibold tabular-nums ${item.toneClass}`}
            >
              {item.label}
            </span>
          ))}
        </div>
      )}

      {isComplete && (
        <p className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-success">
          <SealCheck size={15} weight="fill" aria-hidden="true" />
          {t('player.allCompleted')}
        </p>
      )}
    </div>
  );
};

const canShowGradebookToggle = ({ accessDenied, canManage, isStudent, onToggleGradebook }) => {
  if (accessDenied || typeof onToggleGradebook !== 'function') return false;
  return Boolean(canManage || isStudent);
};

const GradebookToggleButton = ({ canManage, isGradebookView, onToggleGradebook, t }) => {
  const Icon = canManage ? Table : GraduationCap;
  const label = canManage ? t('gradebook.headerGradebookBtn') : t('gradebook.headerMyGradesBtn');
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-pressed={isGradebookView}
      onClick={onToggleGradebook}
      className={`min-h-11 sm:min-h-9 ${isGradebookView ? HEADER_ACTION_ACTIVE_CLASS : HEADER_ACTION_OUTLINE_CLASS}`}
    >
      <Icon size={15} aria-hidden="true" />
      {label}
    </Button>
  );
};

const FocusModeButton = ({ focusMode, onToggleFocusMode, t }) => (
  <Button
    type="button"
    variant="outline"
    size="sm"
    aria-pressed={focusMode}
    onClick={onToggleFocusMode}
    className={`hidden lg:inline-flex ${focusMode ? HEADER_ACTION_ACTIVE_CLASS : HEADER_ACTION_OUTLINE_CLASS}`}
  >
    {focusMode ? (
      <CornersIn size={15} aria-hidden="true" />
    ) : (
      <CornersOut size={15} aria-hidden="true" />
    )}
    {focusMode ? t('player.focusModeOff') : t('player.focusModeOn')}
  </Button>
);

const ManageCourseButtons = ({ onEditCourse, onAddModule, t }) => (
  <>
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={onEditCourse}
      className="min-h-11 sm:min-h-9"
    >
      <PencilSimple size={15} aria-hidden="true" />
      {t('player.editCourse')}
    </Button>
    <Button
      type="button"
      variant="default"
      size="sm"
      onClick={onAddModule}
      className="min-h-11 sm:min-h-9"
    >
      <Plus size={15} weight="bold" aria-hidden="true" />
      {t('player.addModule')}
    </Button>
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
    <span className={`mb-2 inline-flex items-center rounded-xs px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}`}>
      {t(meta.key)}
    </span>
  );
};

/**
 * Renders the top header for the course player including breadcrumb, view toggles, management buttons, and progress card.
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

  return (
    <section className="border-b border-mountain bg-surface">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
        <Breadcrumb
          ariaLabel={t('nav.breadcrumbAria')}
          items={[
            { label: t('nav.home'), to: '/' },
            { label: t('nav.courses'), to: '/courses' },
            { label: course.title },
          ]}
        />

        <div className="mt-4 flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
          <div className="min-w-0 flex-1 text-start">
            <CourseStatusPill canManage={canManage} status={course.status} t={t} />
            <h1 dir="auto" className="text-start font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {course.title}
            </h1>
            <InstructorByline instructor={course.instructor} t={t} />
            <p dir="auto" className="mt-2 max-w-[68ch] text-start text-sm leading-relaxed text-ink-secondary sm:text-base">
              {course.description}
            </p>
          </div>

          <div className="w-full shrink-0 lg:w-auto">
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
        </div>

        {!accessDenied && progressData && (
          <CourseProgressCard summary={summary} t={t} />
        )}
      </div>
    </section>
  );
};
