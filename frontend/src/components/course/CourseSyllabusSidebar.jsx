/**
 * @file Course curriculum sidebar combining module lessons, per-module assessments, and course-final assessments.
 */

import React from 'react';
import { PencilSimple, Plus, Trash } from '@phosphor-icons/react';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Progress } from '../ui/progress';
import { ModuleLessonsList } from './SyllabusLessonList';
import {
  CourseFinalAssessmentsCard,
  SidebarAssignmentsSubsection,
  SidebarQuizzesSubsection,
} from './SidebarAssessments';
import { groupAssignmentsByModule, groupQuizzesByModule } from './useCurriculumNavigation';

const getVisibilityClass = (focusMode, mobileSyllabusOpen) => {
  const mobileDisplay = mobileSyllabusOpen ? 'block' : 'hidden';
  if (focusMode) {
    return `${mobileDisplay} lg:hidden`;
  }
  return `${mobileDisplay} lg:sticky lg:top-20 lg:col-span-4 lg:block`;
};

const getEntityId = (entity, fallback) => entity._id || entity.id || fallback;

const isCompletedSubmissionStatus = (status) => status === 'submitted' || status === 'graded';

// Server-requested resubmissions override any previously cached completion flag.
const isAssignmentDone = (assignment, isAssignmentCompleted, isAssignmentResubmitRequested) => {
  const aId = assignment._id || assignment.id;
  const subStatus = assignment.mySubmission?.status;
  if (isAssignmentResubmitRequested(aId) || subStatus === 'resubmit_requested') return false;
  return isAssignmentCompleted(aId) || isCompletedSubmissionStatus(subStatus);
};

const countCompletedInModule = ({
  lessons,
  moduleQuizzes,
  moduleAssignments,
  isLessonCompleted,
  isQuizPassed,
  isAssignmentCompleted,
  isAssignmentResubmitRequested,
}) => {
  const doneLessons = lessons.filter(
    (l) => typeof l === 'object' && isLessonCompleted(l._id || l.id)
  ).length;
  const doneQuizzes = moduleQuizzes.filter((q) => isQuizPassed(q._id || q.id) || q.passed).length;
  const doneAssignments = moduleAssignments.filter((a) =>
    isAssignmentDone(a, isAssignmentCompleted, isAssignmentResubmitRequested)
  ).length;
  return doneLessons + doneQuizzes + doneAssignments;
};

const ModuleActions = ({ mod, mId, onEditModule, onDeleteModule, t }) => (
  <div className="flex shrink-0 items-center gap-1">
    <button
      type="button"
      onClick={() => onEditModule(mod)}
      aria-label={t('player.editModuleAria', { title: mod.title })}
      title={t('modal.editModuleTitle')}
      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xs p-2 text-ink-secondary transition-colors hover:bg-elevated hover:text-ink focus-visible:outline-2 focus-visible:outline-cobalt lg:min-h-9 lg:min-w-9"
    >
      <PencilSimple size={16} aria-hidden="true" />
    </button>
    <button
      type="button"
      onClick={() => onDeleteModule(mId, mod.title)}
      aria-label={t('player.deleteModuleAria', { title: mod.title })}
      title={t('player.deleteModuleTitle')}
      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xs p-2 text-ink-secondary transition-colors hover:bg-danger-bg hover:text-danger focus-visible:outline-2 focus-visible:outline-danger lg:min-h-9 lg:min-w-9"
    >
      <Trash size={16} aria-hidden="true" />
    </button>
  </div>
);

const ModuleProgressBar = ({ doneInMod, total }) => {
  const modPct = Math.round((doneInMod / total) * 100);
  const isComplete = doneInMod === total;

  return (
    <Progress
      value={modPct}
      className="mt-2 h-1.5 bg-surface"
      indicatorClassName={isComplete ? 'bg-success' : 'bg-cobalt'}
    />
  );
};

const ModuleHeaderTop = ({
  mod,
  mIdx,
  mId,
  showProgress,
  doneInMod,
  totalItems,
  canManage,
  onEditModule,
  onDeleteModule,
  t,
}) => {
  const modComplete = showProgress && totalItems > 0 && doneInMod === totalItems;
  return (
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge variant="cobalt" className="tabular-nums">
            {t('player.moduleLabel', { num: String(mIdx + 1).padStart(2, '0') })}
          </Badge>
          {showProgress && (
            <span
              dir="ltr"
              className={`rounded-xs border px-2 py-0.5 font-mono-tabular text-xs font-semibold ${
                modComplete
                  ? 'border-success-border bg-success-bg text-success'
                  : 'border-valley-line bg-cobalt-soft text-cobalt-ink'
              }`}
            >
              {doneInMod}/{totalItems}
            </span>
          )}
        </div>
        <h3 dir="auto" className="mt-1.5 font-display text-sm font-semibold text-ink ltr:text-left rtl:text-right">
          {mod.title}
        </h3>
      </div>

      {canManage && (
        <ModuleActions
          mod={mod}
          mId={mId}
          onEditModule={onEditModule}
          onDeleteModule={onDeleteModule}
          t={t}
        />
      )}
    </div>
  );
};

const ModuleHeaderDetails = ({
  description,
  mId,
  canManage,
  onAddLesson,
  onAddQuiz,
  onAddAssignment,
  t,
}) => (
  <>
    {description && (
      <p dir="auto" className="mt-1.5 text-xs leading-relaxed text-ink-secondary ltr:text-left rtl:text-right">
        {description}
      </p>
    )}
    {canManage && (
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => onAddLesson(mId)}
          className="inline-flex min-h-11 items-center gap-1 rounded-xs px-2 py-1 text-xs font-semibold text-cobalt-ink transition-colors hover:bg-elevated hover:text-cobalt dark:hover:text-cobalt-ink focus-visible:outline-2 focus-visible:outline-cobalt sm:min-h-9"
        >
          <Plus size={14} weight="bold" aria-hidden="true" />
          {t('player.addLesson')}
        </button>
        <button
          type="button"
          onClick={() => onAddQuiz?.(mId)}
          className="inline-flex min-h-11 items-center gap-1 rounded-xs px-2 py-1 text-xs font-semibold text-cobalt-ink transition-colors hover:bg-elevated hover:text-cobalt dark:hover:text-cobalt-ink focus-visible:outline-2 focus-visible:outline-cobalt sm:min-h-9"
        >
          <Plus size={14} weight="bold" aria-hidden="true" />
          {t('quiz.addQuizBtn')}
        </button>
        <button
          type="button"
          onClick={() => onAddAssignment?.(mId)}
          className="inline-flex min-h-11 items-center gap-1 rounded-xs px-2 py-1 text-xs font-semibold text-cobalt-ink transition-colors hover:bg-elevated hover:text-cobalt dark:hover:text-cobalt-ink focus-visible:outline-2 focus-visible:outline-cobalt sm:min-h-9"
        >
          <Plus size={14} weight="bold" aria-hidden="true" />
          {t('assignment.addAssignmentBtn')}
        </button>
      </div>
    )}
  </>
);

const ModuleCardBody = ({
  mId,
  lessons,
  moduleQuizzes,
  moduleAssignments,
  canManage,
  isStudent,
  selectedLessonId,
  selectedQuizId,
  selectedAssignmentId,
  isLessonCompleted,
  isQuizPassed,
  isAssignmentCompleted,
  isAssignmentResubmitRequested,
  onSelectLesson,
  onSelectQuiz,
  onSelectAssignment,
  onAddQuiz,
  onAddAssignment,
  formatCount,
  t,
}) => {
  const showLessonsHeading =
    lessons.length > 0 && (moduleQuizzes.length > 0 || moduleAssignments.length > 0);

  return (
    <>
      {showLessonsHeading && (
        <div className="border-b border-mountain bg-recessed/50 px-4 py-1.5 text-xs font-semibold text-ink-secondary">
          {t('player.lessonsSection')}
        </div>
      )}

      <ModuleLessonsList
        lessons={lessons}
        selectedLessonId={selectedLessonId}
        isLessonCompleted={isLessonCompleted}
        onSelectLesson={onSelectLesson}
        t={t}
      />

      <SidebarQuizzesSubsection
        quizzes={moduleQuizzes}
        selectedQuizId={selectedQuizId}
        isQuizPassed={isQuizPassed}
        canManage={canManage}
        isStudent={isStudent}
        onSelectQuiz={onSelectQuiz}
        onAddQuiz={onAddQuiz}
        moduleId={mId}
        formatCount={formatCount}
        t={t}
      />

      <SidebarAssignmentsSubsection
        assignments={moduleAssignments}
        selectedAssignmentId={selectedAssignmentId}
        isAssignmentCompleted={isAssignmentCompleted}
        isAssignmentResubmitRequested={isAssignmentResubmitRequested}
        canManage={canManage}
        isStudent={isStudent}
        onSelectAssignment={onSelectAssignment}
        onAddAssignment={onAddAssignment}
        moduleId={mId}
        formatCount={formatCount}
        t={t}
      />
    </>
  );
};

const ModuleCard = ({
  mod,
  mIdx,
  moduleQuizzes,
  moduleAssignments,
  showModuleProgress,
  canManage,
  isStudent,
  selectedLessonId,
  selectedQuizId,
  selectedAssignmentId,
  isLessonCompleted,
  isQuizPassed,
  isAssignmentCompleted,
  isAssignmentResubmitRequested,
  onSelectLesson,
  onSelectQuiz,
  onSelectAssignment,
  onEditModule,
  onDeleteModule,
  onAddLesson,
  onAddQuiz,
  onAddAssignment,
  formatCount,
  t,
}) => {
  // Keep an unpopulated module ID visible rather than silently dropping curriculum entries.
  if (typeof mod === 'string') {
    return (
      <div className="rounded-md border border-mountain bg-surface p-3 text-xs text-ink-secondary shadow-[var(--shadow-sheet-sm)]">
        Module ID: {mod}
      </div>
    );
  }

  const mId = getEntityId(mod, mIdx);
  const lessons = Array.isArray(mod.lesson) ? mod.lesson : [];
  const totalItems = lessons.length + moduleQuizzes.length + moduleAssignments.length;
  const showProgress = showModuleProgress && totalItems > 0;
  const doneInMod = showProgress
    ? countCompletedInModule({
        lessons,
        moduleQuizzes,
        moduleAssignments,
        isLessonCompleted,
        isQuizPassed,
        isAssignmentCompleted,
        isAssignmentResubmitRequested,
      })
    : 0;

  return (
    <div className="overflow-hidden rounded-md border border-mountain bg-surface shadow-[var(--shadow-sheet-sm)]">
      <div className="border-b border-mountain bg-recessed px-4 py-3 text-start">
        <ModuleHeaderTop
          mod={mod}
          mIdx={mIdx}
          mId={mId}
          showProgress={showProgress}
          doneInMod={doneInMod}
          totalItems={totalItems}
          canManage={canManage}
          onEditModule={onEditModule}
          onDeleteModule={onDeleteModule}
          t={t}
        />
        {showProgress && <ModuleProgressBar doneInMod={doneInMod} total={totalItems} />}
        <ModuleHeaderDetails
          description={mod.description}
          mId={mId}
          canManage={canManage}
          onAddLesson={onAddLesson}
          onAddQuiz={onAddQuiz}
          onAddAssignment={onAddAssignment}
          t={t}
        />
      </div>

      <ModuleCardBody
        mId={mId}
        lessons={lessons}
        moduleQuizzes={moduleQuizzes}
        moduleAssignments={moduleAssignments}
        canManage={canManage}
        isStudent={isStudent}
        selectedLessonId={selectedLessonId}
        selectedQuizId={selectedQuizId}
        selectedAssignmentId={selectedAssignmentId}
        isLessonCompleted={isLessonCompleted}
        isQuizPassed={isQuizPassed}
        isAssignmentCompleted={isAssignmentCompleted}
        isAssignmentResubmitRequested={isAssignmentResubmitRequested}
        onSelectLesson={onSelectLesson}
        onSelectQuiz={onSelectQuiz}
        onSelectAssignment={onSelectAssignment}
        onAddQuiz={onAddQuiz}
        onAddAssignment={onAddAssignment}
        formatCount={formatCount}
        t={t}
      />
    </div>
  );
};

const EmptyModulesState = ({ canManage, onAddModule, t }) => (
  <div className="rounded-md border border-dashed border-strong bg-surface p-5 text-center shadow-[var(--shadow-sheet-sm)]">
    <p className="text-sm font-medium text-ink">{t('player.noModulesTitle')}</p>
    <p className="mt-1 text-xs text-ink-secondary">
      {canManage ? t('player.noModulesAdmin') : t('player.noModulesStudent')}
    </p>
    {canManage && (
      <Button type="button" size="sm" onClick={onAddModule} className="mt-3 min-h-11 sm:min-h-9">
        <Plus size={14} weight="bold" aria-hidden="true" />
        {t('player.addModule')}
      </Button>
    )}
  </div>
);

const buildSidebarSummary = ({ flattenedCount, quizzesCount, assignmentsCount, formatCount }) => {
  const parts = [formatCount(flattenedCount, 'lesson')];
  if (quizzesCount > 0) parts.push(formatCount(quizzesCount, 'quiz'));
  if (assignmentsCount > 0) parts.push(formatCount(assignmentsCount, 'assignment'));
  return parts.join(' · ');
};

const shouldShowEmptyModules = ({ modules, canManage, quizFinal, assignmentFinal }) => {
  if (modules.length > 0) return false;
  if (canManage) return true;
  return quizFinal.length === 0 && assignmentFinal.length === 0;
};

const SidebarModuleList = ({
  modules,
  quizGroups,
  assignmentGroups,
  showModuleProgress,
  canManage,
  isStudent,
  selectedLessonId,
  selectedQuizId,
  selectedAssignmentId,
  isLessonCompleted,
  isQuizPassed,
  isAssignmentCompleted,
  isAssignmentResubmitRequested,
  onSelectLesson,
  onSelectQuiz,
  onSelectAssignment,
  onEditModule,
  onDeleteModule,
  onAddLesson,
  onAddQuiz,
  onAddAssignment,
  formatCount,
  t,
}) => {
  if (modules.length === 0) return null;
  return modules.map((mod, mIdx) => {
    const mId = typeof mod === 'string' ? mod : getEntityId(mod, mIdx);
    return (
      <ModuleCard
        key={mId}
        mod={mod}
        mIdx={mIdx}
        moduleQuizzes={quizGroups.byModule.get(mId) || []}
        moduleAssignments={assignmentGroups.byModule.get(mId) || []}
        showModuleProgress={showModuleProgress}
        canManage={canManage}
        isStudent={isStudent}
        selectedLessonId={selectedLessonId}
        selectedQuizId={selectedQuizId}
        selectedAssignmentId={selectedAssignmentId}
        isLessonCompleted={isLessonCompleted}
        isQuizPassed={isQuizPassed}
        isAssignmentCompleted={isAssignmentCompleted}
        isAssignmentResubmitRequested={isAssignmentResubmitRequested}
        onSelectLesson={onSelectLesson}
        onSelectQuiz={onSelectQuiz}
        onSelectAssignment={onSelectAssignment}
        onEditModule={onEditModule}
        onDeleteModule={onDeleteModule}
        onAddLesson={onAddLesson}
        onAddQuiz={onAddQuiz}
        onAddAssignment={onAddAssignment}
        formatCount={formatCount}
        t={t}
      />
    );
  });
};

const noopFalse = () => false;

const DEFAULT_SIDEBAR_PROPS = {
  quizzes: [],
  assignments: [],
  focusMode: false,
  selectedQuizId: null,
  selectedAssignmentId: null,
  isQuizPassed: noopFalse,
  isAssignmentCompleted: noopFalse,
  isAssignmentResubmitRequested: noopFalse,
};

/**
 * Renders the course syllabus sidebar with ordered modules, nested lessons/quizzes/assignments,
 * per-module completion bars, and course-final assessments (`module === null`).
 *
 * @param {object} rawProps Component props merged with `DEFAULT_SIDEBAR_PROPS`.
 * @param {Array<object|string>} rawProps.modules Ordered course module records (or fallback ID strings).
 * @param {Array<object>} [rawProps.quizzes=[]] Course quizzes grouped into modules or course finals.
 * @param {Array<object>} [rawProps.assignments=[]] Course assignments grouped into modules or course finals.
 * @param {number} rawProps.flattenedCount Total lesson count shown in the curriculum summary.
 * @param {boolean} rawProps.canManage Whether management controls (edit/delete/add) are shown.
 * @param {boolean} rawProps.isStudent Whether student progress badges and bars are shown.
 * @param {boolean} rawProps.hasProgress Whether progress data has been loaded for the student.
 * @param {boolean} [rawProps.focusMode=false] Hides the sidebar on desktop viewports when enabled.
 * @param {string|null} rawProps.selectedLessonId Active lesson ID.
 * @param {string|null} [rawProps.selectedQuizId=null] Active quiz ID.
 * @param {string|null} [rawProps.selectedAssignmentId=null] Active assignment ID.
 * @param {Function} rawProps.isLessonCompleted Predicate checking lesson completion by ID.
 * @param {Function} [rawProps.isQuizPassed] Predicate checking quiz pass state by ID.
 * @param {Function} [rawProps.isAssignmentCompleted] Predicate checking assignment completion by ID.
 * @param {Function} [rawProps.isAssignmentResubmitRequested] Predicate checking pending resubmission by ID.
 * @param {boolean} rawProps.mobileSyllabusOpen Whether the collapsible sidebar is expanded on mobile.
 * @param {Function} rawProps.onSelectLesson Lesson selection handler.
 * @param {Function} rawProps.onSelectQuiz Quiz selection handler.
 * @param {Function} rawProps.onSelectAssignment Assignment selection handler.
 * @param {Function} rawProps.onAddModule Add-module handler.
 * @param {Function} rawProps.onEditModule Edit-module handler.
 * @param {Function} rawProps.onDeleteModule Delete-module handler.
 * @param {Function} rawProps.onAddLesson Add-lesson handler receiving `moduleId`.
 * @param {Function} rawProps.onAddQuiz Add-quiz handler receiving `moduleId` or `null` for course final.
 * @param {Function} rawProps.onAddAssignment Add-assignment handler receiving `moduleId` or `null` for course final.
 * @param {Function} rawProps.formatCount Count formatter callback receiving `(count, unit)`.
 * @param {Function} rawProps.t Translation function.
 * @returns {JSX.Element} Sidebar `<aside>` element.
 */
export const CourseSyllabusSidebar = (rawProps) => {
  const {
    modules,
    quizzes,
    assignments,
    flattenedCount,
    canManage,
    isStudent,
    hasProgress,
    focusMode,
    selectedLessonId,
    selectedQuizId,
    selectedAssignmentId,
    isLessonCompleted,
    isQuizPassed,
    isAssignmentCompleted,
    isAssignmentResubmitRequested,
    mobileSyllabusOpen,
    onSelectLesson,
    onSelectQuiz,
    onSelectAssignment,
    onAddModule,
    onEditModule,
    onDeleteModule,
    onAddLesson,
    onAddQuiz,
    onAddAssignment,
    formatCount,
    t,
  } = { ...DEFAULT_SIDEBAR_PROPS, ...rawProps };
  const showModuleProgress = Boolean(isStudent && hasProgress);
  const visibilityClass = getVisibilityClass(focusMode, mobileSyllabusOpen);
  // Reuse the same grouping/ordering rules as useCurriculumNavigation so sidebar order matches Prev/Next.
  const quizGroups = groupQuizzesByModule(quizzes);
  const assignmentGroups = groupAssignmentsByModule(assignments);
  const showEmpty = shouldShowEmptyModules({
    modules,
    canManage,
    quizFinal: quizGroups.courseFinal,
    assignmentFinal: assignmentGroups.courseFinal,
  });
  const summaryText = buildSidebarSummary({
    flattenedCount,
    quizzesCount: quizzes.length,
    assignmentsCount: assignments.length,
    formatCount,
  });

  return (
    <aside
      id="course-curriculum-sidebar"
      aria-label={t('player.curriculum')}
      className={visibilityClass}
    >
      <div className="mb-4 hidden rounded-md border border-mountain bg-surface px-4 py-3 shadow-[var(--shadow-sheet-sm)] lg:block">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-ink">
            {t('player.curriculum')}
          </h2>
          <Badge variant="cobalt" className="font-mono-tabular">
            {formatCount(modules.length, 'module')}
          </Badge>
        </div>
        <p className="mt-1 font-mono-tabular text-xs text-ink-muted">
          {summaryText}
        </p>
      </div>

      <div className="space-y-4">
        {showEmpty && <EmptyModulesState canManage={canManage} onAddModule={onAddModule} t={t} />}
        <SidebarModuleList
          modules={modules}
          quizGroups={quizGroups}
          assignmentGroups={assignmentGroups}
          showModuleProgress={showModuleProgress}
          canManage={canManage}
          isStudent={isStudent}
          selectedLessonId={selectedLessonId}
          selectedQuizId={selectedQuizId}
          selectedAssignmentId={selectedAssignmentId}
          isLessonCompleted={isLessonCompleted}
          isQuizPassed={isQuizPassed}
          isAssignmentCompleted={isAssignmentCompleted}
          isAssignmentResubmitRequested={isAssignmentResubmitRequested}
          onSelectLesson={onSelectLesson}
          onSelectQuiz={onSelectQuiz}
          onSelectAssignment={onSelectAssignment}
          onEditModule={onEditModule}
          onDeleteModule={onDeleteModule}
          onAddLesson={onAddLesson}
          onAddQuiz={onAddQuiz}
          onAddAssignment={onAddAssignment}
          formatCount={formatCount}
          t={t}
        />

        <CourseFinalAssessmentsCard
          quizzes={quizGroups.courseFinal}
          assignments={assignmentGroups.courseFinal}
          selectedQuizId={selectedQuizId}
          selectedAssignmentId={selectedAssignmentId}
          isQuizPassed={isQuizPassed}
          isAssignmentCompleted={isAssignmentCompleted}
          isAssignmentResubmitRequested={isAssignmentResubmitRequested}
          canManage={canManage}
          isStudent={isStudent}
          onSelectQuiz={onSelectQuiz}
          onSelectAssignment={onSelectAssignment}
          onAddQuiz={onAddQuiz}
          onAddAssignment={onAddAssignment}
          formatCount={formatCount}
          t={t}
        />
      </div>
    </aside>
  );
};
