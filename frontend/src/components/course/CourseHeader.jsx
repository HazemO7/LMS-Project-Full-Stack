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

const BAND_OUTLINE_CLASS =
  'border-white/30 bg-white/10 text-white shadow-none hover:bg-white/20 hover:text-white focus-visible:outline-white';
const BAND_ACTIVE_CLASS =
  'border-white bg-white text-cobalt-deep shadow-none hover:bg-blue-50 hover:text-cobalt-deep focus-visible:outline-white';

const InstructorByline = ({ instructor, t }) => {
  if (!instructor?.name) return null;
  const specialtySuffix = instructor.specialty ? ` · ${instructor.specialty}` : '';
  return (
    <p className="mt-1.5 text-start text-xs font-semibold text-amber-200">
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
  const isComplete = summary.percentage === 100 && summary.total > 0;

  return (
    <div className="rounded-md border border-white/25 bg-surface p-4 text-ink shadow-[0_10px_28px_-8px_rgba(7,16,36,0.35)] lg:col-span-4">
      <div className="flex items-center justify-between gap-2 text-xs font-medium">
        <span className="text-ink-secondary">{t('player.progressLabel')}</span>
        <span
          dir="ltr"
          className={`font-mono-tabular font-semibold ${isComplete ? 'text-success' : 'text-cobalt-ink'}`}
        >
          {summary.completed}/{summary.total} ({summary.percentage}%)
        </span>
      </div>

      <Progress
        value={summary.percentage}
        aria-label={t('player.progressLabel')}
        className="mt-2 h-2.5 bg-recessed"
        indicatorClassName={isComplete ? 'bg-success' : 'bg-cobalt'}
      />

      {breakdownItems.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {breakdownItems.map((item) => (
            <span
              key={item.key}
              className="rounded-xs border border-mountain bg-recessed px-2 py-0.5 text-xs font-medium tabular-nums text-ink-secondary"
            >
              {item.label}
            </span>
          ))}
        </div>
      )}

      {isComplete && (
        <p className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-success">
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
      className={`min-h-11 sm:min-h-9 ${isGradebookView ? BAND_ACTIVE_CLASS : BAND_OUTLINE_CLASS}`}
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
    className={`hidden lg:inline-flex ${focusMode ? BAND_ACTIVE_CLASS : BAND_OUTLINE_CLASS}`}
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
      className={`min-h-11 sm:min-h-9 ${BAND_OUTLINE_CLASS}`}
    >
      <PencilSimple size={15} aria-hidden="true" />
      {t('player.editCourse')}
    </Button>
    <Button
      type="button"
      variant="accent"
      size="sm"
      onClick={onAddModule}
      className="min-h-11 focus-visible:outline-white sm:min-h-9"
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
    <section className="cobalt-band border-b border-cobalt-deep/30 text-white">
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
            <h1 dir="auto" className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl ltr:text-left rtl:text-right">
              {course.title}
            </h1>
            <InstructorByline instructor={course.instructor} t={t} />
            <p dir="auto" className="mt-2 max-w-[68ch] text-sm leading-relaxed text-blue-100 sm:text-base ltr:text-left rtl:text-right">
              {course.description}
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
