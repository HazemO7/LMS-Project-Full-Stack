/**
 * @file Course workspace switcher (gradebook, quiz, assignment, lesson), skeletons, mobile toggle, and error banners.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, List, X } from '@phosphor-icons/react';
import { AlertBanner } from '../ui/AlertBanner';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Skeleton } from '../ui/skeleton';
import { CourseLessonPanel } from './CourseLessonPanel';
import { getWorkspacePanelClass } from './courseStateHelpers';

const QuizWorkspace = React.lazy(() =>
  import('../quiz/QuizWorkspace').then((m) => ({ default: m.QuizWorkspace }))
);
const AssignmentWorkspace = React.lazy(() =>
  import('../assignment/AssignmentWorkspace').then((m) => ({ default: m.AssignmentWorkspace }))
);
const CourseGradebookView = React.lazy(() =>
  import('../gradebook/CourseGradebookView').then((m) => ({ default: m.CourseGradebookView }))
);

/**
 * Renders the loading skeleton placeholder while course and auth state hydrate.
 * @returns {JSX.Element} Skeleton layout.
 */
export const CourseDetailsSkeleton = () => (
  <div role="status" aria-busy="true" className="min-h-screen">
    <section className="border-b border-mountain bg-surface">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Skeleton className="h-5 w-56" />
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 w-28" />
            <Skeleton className="h-9 w-28" />
          </div>
        </div>
        <div className="mt-5 grid gap-6 lg:grid-cols-12 lg:items-end">
          <div className="space-y-2.5 lg:col-span-8">
            <Skeleton className="h-5 w-16" />
            <Skeleton className="h-9 w-2/3" />
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-5 w-5/6" />
          </div>
        </div>
      </div>
    </section>
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        <div className="hidden space-y-4 lg:col-span-4 lg:block">
          <div className="flex items-center justify-between">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 w-24" />
          </div>
          {[1, 2, 3].map((item) => (
            <div key={item} className="overflow-hidden rounded-sm border border-mountain bg-surface">
              <div className="space-y-2 border-b border-mountain bg-recessed px-4 py-3">
                <Skeleton className="h-5 w-20" />
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-3 w-52" />
              </div>
              <div className="divide-y divide-mountain">
                <Skeleton className="h-14 w-full rounded-none" />
                <Skeleton className="h-14 w-full rounded-none" />
              </div>
            </div>
          ))}
        </div>
        <div className="space-y-5 rounded-sm border border-mountain bg-surface p-6 shadow-[var(--shadow-sheet-sm)] sm:p-8 lg:col-span-8">
          <Skeleton className="aspect-video w-full" />
          <div className="space-y-2 border-b border-mountain pb-5">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
          </div>
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
        </div>
      </div>
    </div>
  </div>
);

/**
 * Renders the course-not-found error state with a link back to the catalog.
 * @param {Object} props
 * @returns {JSX.Element} Not-found alert view.
 */
export const CourseNotFound = ({ error, t, tServer }) => (
  <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
    <AlertBanner variant="error">
      {error ? tServer(error) : tServer('Course not found')}
    </AlertBanner>
    <Link
      to="/courses"
      className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-xs py-2 text-sm font-semibold text-valley-ink hover:text-gold-ink focus-visible:outline-2 focus-visible:outline-valley-ink"
    >
      <ArrowLeft size={15} aria-hidden="true" className="rtl:rotate-180" />
      {t('player.returnCatalog')}
    </Link>
  </div>
);

/**
 * Mobile-only bar for toggling the collapsible curriculum sidebar.
 * @param {Object} props
 * @returns {JSX.Element} Mobile syllabus toggle bar.
 */
export const MobileSyllabusBar = ({ mobileSyllabusOpen, onToggle, summaryLabel, t }) => (
  <div className="mb-4 flex items-center justify-between gap-2 lg:hidden">
    <Button
      type="button"
      variant="outline"
      aria-expanded={mobileSyllabusOpen}
      aria-controls="course-curriculum-sidebar"
      onClick={onToggle}
    >
      {mobileSyllabusOpen ? <X size={16} aria-hidden="true" /> : <List size={16} aria-hidden="true" />}
      {mobileSyllabusOpen ? t('player.hideCurriculum') : t('player.showCurriculum')}
    </Button>
    <Badge variant="default" className="px-2.5 py-1 tabular-nums">
      {summaryLabel}
    </Badge>
  </div>
);

/**
 * Displays retryable warning banners if quizzes or assignments fail to load.
 * @param {Object} props
 * @returns {JSX.Element} Assessment error banners fragment.
 */
export const AssessmentLoadErrors = ({ data, t }) => (
  <>
    {data.quizzesError && (
      <AlertBanner
        variant="warning"
        className="mb-6"
        onDismiss={() => data.setQuizzesError('')}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span>{t('quiz.loadError')}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={data.refreshQuizzes}
            className="border-warning-border bg-surface text-warning hover:bg-warning-bg"
          >
            {t('common.retry')}
          </Button>
        </div>
      </AlertBanner>
    )}
    {data.assignmentsError && (
      <AlertBanner
        variant="warning"
        className="mb-6"
        onDismiss={() => data.setAssignmentsError('')}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span>{t('assignment.loadError')}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={data.refreshAssignments}
            className="border-warning-border bg-surface text-warning hover:bg-warning-bg"
          >
            {t('common.retry')}
          </Button>
        </div>
      </AlertBanner>
    )}
  </>
);

const renderLessonWorkspace = ({
  courseId,
  modulesEmpty,
  focusMode,
  canManage,
  isStudent,
  mediaSession,
  nav,
  data,
  lessonProps,
  t,
}) => {
  const activeLessonEntry = nav.activeItem?.type === 'lesson' ? nav.activeItem : null;
  const completed = activeLessonEntry
    ? lessonProps.isLessonCompleted(activeLessonEntry.lessonId)
    : false;
  return (
    <CourseLessonPanel
      courseId={courseId}
      mediaSession={mediaSession}
      focusMode={focusMode}
      activeEntry={activeLessonEntry}
      prevItem={nav.prevItem}
      nextItem={nav.nextItem}
      modulesEmpty={modulesEmpty}
      canManage={canManage}
      showCompletion={Boolean(isStudent && data.progressData)}
      completed={completed}
      markingComplete={lessonProps.markingComplete}
      onSelectItem={nav.selectItem}
      onEditLesson={lessonProps.onEditLesson}
      onDeleteLesson={lessonProps.onDeleteLesson}
      onToggleComplete={lessonProps.onToggleComplete}
      t={t}
    />
  );
};

const WorkspaceSelectionLoading = ({ panelClass, t }) => (
  <section aria-label={t('common.loading')} className={panelClass}>
    <div className="space-y-4 p-6 sm:p-8" role="status" aria-busy="true">
      <span className="sr-only">{t('common.loading')}</span>
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-44 w-full" />
    </div>
  </section>
);

const shouldShowGradebook = (nav, data) => Boolean(nav.isGradebookView && !data.accessDenied);

const renderGradebookWorkspace = ({
  courseId,
  canManage,
  isStudent,
  nav,
  data,
  gradebookProps,
  lang,
  t,
  formatCount,
  tServer,
}) => (
  <React.Suspense fallback={<WorkspaceSelectionLoading panelClass={getWorkspacePanelClass(false)} t={t} />}>
    <div className={getWorkspacePanelClass(false)}>
      <CourseGradebookView
        courseId={courseId}
        course={data.course}
        canManage={canManage}
        isStudent={isStudent}
        quizzes={data.quizzes}
        assignments={data.assignments}
        progressData={data.progressData}
        assessmentState={{
          quizzesLoaded: data.quizzesLoaded,
          assignmentsLoaded: data.assignmentsLoaded,
          quizzesError: data.quizzesError,
          assignmentsError: data.assignmentsError,
          quizzesLoadFailed: data.quizzesLoadFailed,
          assignmentsLoadFailed: data.assignmentsLoadFailed,
          progressLoadFailed: data.progressLoadFailed,
          onRetryQuizzes: data.refreshQuizzes,
          onRetryAssignments: data.refreshAssignments,
          onRetryProgress: data.refreshProgress,
        }}
        refreshVersion={gradebookProps.refreshVersion}
        onSelectQuiz={gradebookProps.onSelectQuiz}
        onSelectAssignment={gradebookProps.onSelectAssignment}
        onBackToCurriculum={nav.closeGradebookView}
        lang={lang}
        t={t}
        formatCount={formatCount}
        tServer={tServer}
      />
    </div>
  </React.Suspense>
);

const AssignmentWorkspacePanel = ({
  courseId,
  canManage,
  isStudent,
  mediaSession,
  nav,
  data,
  assignmentProps,
  panelClass,
  t,
  formatCount,
  tServer,
}) => (
  <React.Suspense fallback={<WorkspaceSelectionLoading panelClass={panelClass} t={t} />}>
    <section aria-label={t('assignment.activeAssignmentAria')} className={panelClass}>
      <div className="p-6 sm:p-8">
        <AssignmentWorkspace
          key={`${courseId}-${nav.activeItem.id}`}
          assignmentId={nav.activeItem.id}
          courseId={courseId}
          moduleTitle={nav.activeItem.moduleTitle}
          canManage={canManage}
          isStudent={isStudent}
          mediaSession={mediaSession}
          refreshVersion={assignmentProps.refreshVersion}
          initialSubmissionId={nav.selectedSubmissionId || ''}
          onInvalidSubmission={assignmentProps.onInvalidSubmission}
          navigation={{
            prevItem: nav.prevItem,
            nextItem: nav.nextItem,
            onSelectItem: nav.selectItem,
          }}
          actions={{
            onAssignmentStateChanged: data.refreshAssignments,
            onRefreshProgress: data.refreshProgress,
            onEditAssignment: assignmentProps.onEditAssignment,
            onDeleteAssignment: assignmentProps.onDeleteAssignment,
          }}
          t={t}
          formatCount={formatCount}
          tServer={tServer}
        />
      </div>
    </section>
  </React.Suspense>
);

const QuizWorkspacePanel = ({
  courseId,
  canManage,
  isStudent,
  nav,
  data,
  quizProps,
  panelClass,
  t,
  formatCount,
  tServer,
}) => (
  <React.Suspense fallback={<WorkspaceSelectionLoading panelClass={panelClass} t={t} />}>
    <section aria-label={t('quiz.activeQuizAria')} className={panelClass}>
      <div className="p-6 sm:p-8">
        <QuizWorkspace
          key={`${courseId}-${nav.activeItem.id}`}
          quizId={nav.activeItem.id}
          moduleTitle={nav.activeItem.moduleTitle}
          canManage={canManage}
          isStudent={isStudent}
          refreshVersion={quizProps.refreshVersion}
          navigation={{
            prevItem: nav.prevItem,
            nextItem: nav.nextItem,
            onSelectItem: nav.selectItem,
          }}
          actions={{
            onQuizStateChanged: data.refreshQuizzes,
            onRefreshProgress: data.refreshProgress,
            onEditQuiz: quizProps.onEditQuiz,
            onDeleteQuiz: quizProps.onDeleteQuiz,
          }}
          t={t}
          formatCount={formatCount}
          tServer={tServer}
        />
      </div>
    </section>
  </React.Suspense>
);

const renderActiveItemWorkspace = (props) => {
  const itemType = props.nav.activeItem?.type;
  if (itemType === 'assignment') return <AssignmentWorkspacePanel {...props} />;
  if (itemType === 'quiz') return <QuizWorkspacePanel {...props} />;
  return renderLessonWorkspace(props);
};

/**
 * Chooses the main workspace view: gradebook, settling skeleton, or active curriculum item.
 * @param {Object} props
 * @returns {JSX.Element} Course workspace panel.
 */
export const CourseWorkspaceMain = (props) => {
  const { focusMode, nav, data, t } = props;
  const panelClass = getWorkspacePanelClass(focusMode);

  if (shouldShowGradebook(nav, data)) {
    return renderGradebookWorkspace(props);
  }

  if (!nav.isSelectionSettled) {
    return <WorkspaceSelectionLoading panelClass={panelClass} t={t} />;
  }

  return renderActiveItemWorkspace({ ...props, panelClass });
};
