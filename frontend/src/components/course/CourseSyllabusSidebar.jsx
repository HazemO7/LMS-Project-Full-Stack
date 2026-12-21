/**
 * @file Course curriculum sidebar combining module lessons, per-module assessments, and course-final assessments.
 */

import React from 'react';
import { PencilSimple, Plus, Trash } from '@phosphor-icons/react';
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
  <div className="flex shrink-0 items-center gap-2">
    <button
      type="button"
      onClick={() => onEditModule(mod)}
      aria-label={t('player.editModuleAria', { title: mod.title })}
      title={t('modal.editModuleTitle')}
      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-2 text-[#335C5D] hover:bg-white hover:text-[#0B3B3C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488] lg:min-h-[36px] lg:min-w-[36px]"
    >
      <PencilSimple size={16} aria-hidden="true" />
    </button>
    <button
      type="button"
      onClick={() => onDeleteModule(mId, mod.title)}
      aria-label={t('player.deleteModuleAria', { title: mod.title })}
      title={t('player.deleteModuleTitle')}
      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-2 text-[#335C5D] hover:bg-[#FEF2F2] hover:text-[#DC2626] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626] lg:min-h-[36px] lg:min-w-[36px]"
    >
      <Trash size={16} aria-hidden="true" />
    </button>
  </div>
);

const ModuleProgressBar = ({ doneInMod, total }) => {
  const modPct = Math.round((doneInMod / total) * 100);
  const barColor = doneInMod === total ? 'bg-[#059669]' : 'bg-[#0F766E]';

  return (
    <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/90">
      <div
        className={`h-full rounded-full transition-all duration-300 ${barColor}`}
        style={{ width: `${modPct}%` }}
      />
    </div>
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
}) => (
  <div className="flex items-start justify-between gap-2">
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-block rounded bg-[#FEF3C7] px-2 py-0.5 font-mono-tabular text-[11px] font-semibold text-[#92400E]">
          {t('player.moduleLabel', { num: String(mIdx + 1).padStart(2, '0') })}
        </span>
        {showProgress && (
          <span dir="ltr" className="font-mono-tabular text-[11px] font-semibold text-[#0F766E]">
            {doneInMod}/{totalItems}
          </span>
        )}
      </div>
      <h3 className="mt-1.5 font-display text-sm font-semibold text-[#0D2E2F]">
        <bdi>{mod.title}</bdi>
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
      <p className="mt-1.5 text-xs leading-relaxed text-[#335C5D]">
        <bdi>{description}</bdi>
      </p>
    )}
    {canManage && (
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => onAddLesson(mId)}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[#0F766E] hover:bg-white/70 hover:text-[#D97706] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
        >
          <Plus size={14} weight="bold" aria-hidden="true" />
          {t('player.addLesson')}
        </button>
        <button
          type="button"
          onClick={() => onAddQuiz?.(mId)}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[#0F766E] hover:bg-white/70 hover:text-[#D97706] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
        >
          <Plus size={14} weight="bold" aria-hidden="true" />
          {t('quiz.addQuizBtn')}
        </button>
        <button
          type="button"
          onClick={() => onAddAssignment?.(mId)}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[#0F766E] hover:bg-white/70 hover:text-[#D97706] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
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
        <div className="bg-[#F0FDFA] px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#0F766E]">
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
      <div className="rounded-xl border border-[#99F6E4] bg-white p-3 text-xs text-[#335C5D]">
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
    <div className="overflow-hidden rounded-xl border border-[#99F6E4] bg-white shadow-xs">
      <div className="border-b border-[#CCFBF1] bg-[#E6F7F5] px-4 py-3 text-start">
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
  <div className="rounded-xl border border-dashed border-[#5EEAD4] bg-white p-5 text-center">
    <p className="text-sm font-medium text-[#0D2E2F]">{t('player.noModulesTitle')}</p>
    <p className="mt-1 text-xs text-[#335C5D]">
      {canManage ? t('player.noModulesAdmin') : t('player.noModulesStudent')}
    </p>
    {canManage && (
      <button
        type="button"
        onClick={onAddModule}
        className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#115E59] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
      >
        <Plus size={14} weight="bold" aria-hidden="true" />
        {t('player.addModule')}
      </button>
    )}
  </div>
);

const buildSidebarSummary = ({ modulesCount, flattenedCount, quizzesCount, assignmentsCount, formatCount }) => {
  const parts = [formatCount(modulesCount, 'module'), formatCount(flattenedCount, 'lesson')];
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
    modulesCount: modules.length,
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
      <div className="mb-3 hidden items-center justify-between gap-2 lg:flex">
        <h2 className="font-display text-sm font-semibold text-[#0D2E2F]">
          {t('player.curriculum')}
        </h2>
        <span className="font-mono-tabular text-xs font-medium text-[#0F766E]">
          {summaryText}
        </span>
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
