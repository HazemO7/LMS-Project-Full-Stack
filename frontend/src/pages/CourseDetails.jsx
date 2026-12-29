/**
 * @file Course player and authoring workspace for route `/course/:id`.
 * Protected route; unenrolled students see an enrollment gate before media session or syllabus access.
 */

import React, { useCallback, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { coursesAPI, progressAPI } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { useMediaSession } from '../hooks/useMediaSession';
import { canManageCourse } from '../utils/roleUtils';
import { CourseHeader } from '../components/course/CourseHeader';
import { CourseEnrollmentGate } from '../components/course/CourseEnrollmentGate';
import { CourseSyllabusSidebar } from '../components/course/CourseSyllabusSidebar';
import {
  AssessmentLoadErrors,
  CourseDetailsSkeleton,
  CourseNotFound,
  CourseWorkspaceMain,
  MobileSyllabusBar,
} from '../components/course/CourseWorkspaceMain';
import { CourseModals } from '../components/course/CourseModals';
import {
  appendLessonToCourse,
  appendModuleToCourse,
  buildMobileSummary,
  executeTargetDelete,
  handleSavedAssessment,
  updateLessonInCourse,
  updateModuleInCourse,
} from '../components/course/courseStateHelpers';
import { useCourseData } from '../components/course/useCourseData';
import { useCurriculumNavigation } from '../components/course/useCurriculumNavigation';
import { AlertBanner } from '../components/ui/AlertBanner';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../components/ui/sheet';

const buildProgressCheckers = (progressData) => {
  const completedLessonIds =
    progressData?.lessons?.completedIds || progressData?.completedLessons || [];
  const passedQuizIds = progressData?.quizzes?.passedIds || [];
  const completedAssignmentIds = progressData?.assignments?.completedIds || [];
  const resubmitAssignmentIds = progressData?.assignments?.resubmitRequestedIds || [];

  return {
    isLessonCompleted: (lessonId) => completedLessonIds.includes(lessonId),
    isQuizPassed: (quizId) => passedQuizIds.includes(quizId),
    isAssignmentCompleted: (assignmentId) => completedAssignmentIds.includes(assignmentId),
    isAssignmentResubmitRequested: (assignmentId) => resubmitAssignmentIds.includes(assignmentId),
  };
};

const MobileCurriculumDrawer = ({
  open,
  onOpenChange,
  isRtl,
  mobileSummary,
  isGradebookView,
  sidebarProps,
  t,
}) => (
  <>
    {!isGradebookView && (
      <MobileSyllabusBar
        mobileSyllabusOpen={open}
        onToggle={() => onOpenChange((prev) => !prev)}
        summaryLabel={mobileSummary}
        t={t}
      />
    )}

    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isRtl ? 'start' : 'end'}
        closeLabel={t('player.closeCurriculum')}
        className="w-[min(24rem,92vw)] overflow-y-auto p-4 lg:hidden"
      >
        <SheetTitle className="sr-only">{t('player.curriculum')}</SheetTitle>
        <SheetDescription className="sr-only">{mobileSummary}</SheetDescription>
        <CourseSyllabusSidebar {...sidebarProps} focusMode={false} inDrawer />
      </SheetContent>
    </Sheet>
  </>
);

const buildSidebarProps = ({
  modules,
  data,
  nav,
  canManage,
  isStudent,
  checkers,
  setMobileSyllabusOpen,
  modalControls,
  formatCount,
  t,
}) => ({
  modules,
  quizzes: data.quizzes,
  assignments: data.assignments,
  flattenedCount: nav.lessonCount,
  canManage,
  isStudent,
  hasProgress: Boolean(data.progressData),
  selectedLessonId: nav.selectedLessonId,
  selectedQuizId: nav.selectedQuizId,
  selectedAssignmentId: nav.selectedAssignmentId,
  ...checkers,
  onSelectLesson: (lessonId) => {
    nav.selectLesson(lessonId);
    setMobileSyllabusOpen(false);
  },
  onSelectQuiz: (quizId) => {
    nav.selectQuiz(quizId);
    setMobileSyllabusOpen(false);
  },
  onSelectAssignment: (assignmentId) => {
    nav.selectAssignment(assignmentId);
    setMobileSyllabusOpen(false);
  },
  onAddModule: () => modalControls.setShowModuleModal(true),
  onEditModule: modalControls.setEditingModule,
  onDeleteModule: (moduleId, title) =>
    modalControls.setDeleteTarget({ type: 'module', id: moduleId, title }),
  onAddLesson: (moduleId) => {
    modalControls.setActiveModuleId(moduleId);
    modalControls.setShowLessonModal(true);
  },
  onAddQuiz: (moduleId) => {
    modalControls.setEditingQuiz(null);
    modalControls.setQuizModuleId(moduleId);
    modalControls.setShowQuizModal(true);
  },
  onAddAssignment: (moduleId) => {
    modalControls.setEditingAssignment(null);
    modalControls.setAssignmentModuleId(moduleId);
    modalControls.setShowAssignmentModal(true);
  },
  formatCount,
  t,
});

const buildWorkspaceActionProps = ({
  nav,
  versions,
  modalControls,
  isLessonCompleted,
  markingComplete,
  handleToggleComplete,
  handleInvalidSubmission,
  setMobileSyllabusOpen,
}) => ({
  quizProps: {
    refreshVersion: versions.quizRefreshVersion,
    onEditQuiz: (quizObj) => {
      modalControls.setQuizModuleId(quizObj.module || null);
      modalControls.setEditingQuiz(quizObj);
      modalControls.setShowQuizModal(true);
    },
    onDeleteQuiz: (quizObj) =>
      modalControls.setDeleteTarget({
        type: 'quiz',
        id: quizObj._id || quizObj.id,
        title: quizObj.title,
      }),
  },
  assignmentProps: {
    refreshVersion: versions.assignmentRefreshVersion,
    onInvalidSubmission: handleInvalidSubmission,
    onEditAssignment: (assignmentObj) => {
      modalControls.setAssignmentModuleId(assignmentObj.module || null);
      modalControls.setEditingAssignment(assignmentObj);
      modalControls.setShowAssignmentModal(true);
    },
    onDeleteAssignment: (assignmentObj) =>
      modalControls.setDeleteTarget({
        type: 'assignment',
        id: assignmentObj._id || assignmentObj.id,
        title: assignmentObj.title,
      }),
  },
  lessonProps: {
    isLessonCompleted,
    markingComplete,
    onEditLesson: modalControls.setEditingLesson,
    onDeleteLesson: (entry) =>
      modalControls.setDeleteTarget({
        type: 'lesson',
        id: entry.lessonId,
        moduleId: entry.moduleId,
        title: entry.lesson.title,
      }),
    onToggleComplete: handleToggleComplete,
  },
  gradebookProps: {
    refreshVersion: `${versions.quizRefreshVersion}:${versions.assignmentRefreshVersion}:${versions.structureVersion}`,
    onSelectQuiz: (quizId) => {
      nav.selectQuiz(quizId, true);
      setMobileSyllabusOpen(false);
    },
    onSelectAssignment: (assignmentId) => {
      nav.selectAssignment(assignmentId, true);
      setMobileSyllabusOpen(false);
    },
  },
});

const CourseUnlockedContent = ({
  courseId,
  modules,
  isPopulated,
  effectiveFocusMode,
  canManage,
  isStudent,
  mediaSession,
  nav,
  data,
  mobileSyllabusOpen,
  setMobileSyllabusOpen,
  isRtl,
  sidebarProps,
  workspaceProps,
  lang,
  t,
  formatCount,
  tServer,
}) => {
  const mobileSummary = buildMobileSummary(nav, formatCount);

  return (
    <div>
      {!isPopulated && modules.length > 0 && (
        <AlertBanner variant="warning" className="mb-6">
          {t('player.syncWarning')}
        </AlertBanner>
      )}

      <AssessmentLoadErrors data={data} t={t} />

      <MobileCurriculumDrawer
        open={mobileSyllabusOpen}
        onOpenChange={setMobileSyllabusOpen}
        isRtl={isRtl}
        mobileSummary={mobileSummary}
        isGradebookView={nav.isGradebookView}
        sidebarProps={sidebarProps}
        t={t}
      />

      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        <CourseSyllabusSidebar
          {...sidebarProps}
          focusMode={effectiveFocusMode || nav.isGradebookView}
        />

        <CourseWorkspaceMain
          courseId={courseId}
          modulesEmpty={modules.length === 0}
          focusMode={effectiveFocusMode}
          canManage={canManage}
          isStudent={isStudent}
          mediaSession={mediaSession}
          nav={nav}
          data={data}
          {...workspaceProps}
          lang={lang}
          t={t}
          formatCount={formatCount}
          tServer={tServer}
        />
      </div>
    </div>
  );
};

const useCourseModalState = () => {
  const [showModuleModal, setShowModuleModal] = useState(false);
  const [showLessonModal, setShowLessonModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showQuizModal, setShowQuizModal] = useState(false);
  const [showAssignmentModal, setShowAssignmentModal] = useState(false);
  const [activeModuleId, setActiveModuleId] = useState(null);
  const [quizModuleId, setQuizModuleId] = useState(null);
  const [assignmentModuleId, setAssignmentModuleId] = useState(null);
  const [editingModule, setEditingModule] = useState(null);
  const [editingLesson, setEditingLesson] = useState(null);
  const [editingQuiz, setEditingQuiz] = useState(null);
  const [editingAssignment, setEditingAssignment] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  return {
    modals: {
      showModule: showModuleModal,
      showLesson: showLessonModal,
      showEditCourse: showEditModal,
      showQuiz: showQuizModal,
      showAssignment: showAssignmentModal,
      activeModuleId,
      quizModuleId,
      assignmentModuleId,
      editingModule,
      editingLesson,
      editingQuiz,
      editingAssignment,
      deleteTarget,
    },
    controls: {
      setShowModuleModal,
      setShowLessonModal,
      setShowEditModal,
      setShowQuizModal,
      setShowAssignmentModal,
      setActiveModuleId,
      setQuizModuleId,
      setAssignmentModuleId,
      setEditingModule,
      setEditingLesson,
      setEditingQuiz,
      setEditingAssignment,
      setDeleteTarget,
    },
  };
};

const buildModalHandlers = ({
  controls,
  data,
  nav,
  deleting,
  setStructureVersion,
  setQuizRefreshVersion,
  setAssignmentRefreshVersion,
  handleDeleteConfirm,
  addToast,
  t,
}) => ({
  onCloseModule: () => controls.setShowModuleModal(false),
  onCloseLesson: () => {
    controls.setShowLessonModal(false);
    controls.setActiveModuleId(null);
  },
  onCloseEditCourse: () => controls.setShowEditModal(false),
  onCloseEditModule: () => controls.setEditingModule(null),
  onCloseEditLesson: () => controls.setEditingLesson(null),
  onCloseQuiz: () => {
    controls.setShowQuizModal(false);
    controls.setEditingQuiz(null);
    controls.setQuizModuleId(null);
  },
  onCloseAssignment: () => {
    controls.setShowAssignmentModal(false);
    controls.setEditingAssignment(null);
    controls.setAssignmentModuleId(null);
  },
  onCloseDelete: () => !deleting && controls.setDeleteTarget(null),
  onModuleCreated: (newMod) => {
    data.setCourse((prev) => appendModuleToCourse(prev, newMod));
    setStructureVersion((prev) => prev + 1);
  },
  onLessonCreated: (newLesson, moduleId) => {
    data.setCourse((prev) => appendLessonToCourse(prev, moduleId, newLesson));
    setStructureVersion((prev) => prev + 1);
    const newId = newLesson._id || newLesson.id;
    if (newId) nav.selectLesson(newId);
  },
  // Preserve populated modules because metadata update responses may omit or unpopulate them.
  onCourseUpdated: (updated) =>
    data.setCourse((prev) => ({
      ...prev,
      ...updated,
      modules: prev?.modules || updated.modules,
    })),
  onModuleUpdated: (updatedMod) => {
    data.setCourse((prev) => updateModuleInCourse(prev, updatedMod));
    setStructureVersion((prev) => prev + 1);
  },
  onLessonUpdated: (updatedLesson) => {
    data.setCourse((prev) => updateLessonInCourse(prev, updatedLesson));
    setStructureVersion((prev) => prev + 1);
  },
  onQuizSaved: (savedQuiz, isEdit) =>
    handleSavedAssessment({
      savedItem: savedQuiz,
      isEdit,
      refreshList: data.refreshQuizzes,
      bumpVersion: setQuizRefreshVersion,
      selectItem: nav.selectQuiz,
      toastKeys: { created: 'quiz.toastCreated', updated: 'quiz.toastUpdated' },
      addToast,
      t,
    }),
  onAssignmentSaved: (savedAssignment, isEdit) =>
    handleSavedAssessment({
      savedItem: savedAssignment,
      isEdit,
      refreshList: data.refreshAssignments,
      bumpVersion: setAssignmentRefreshVersion,
      selectItem: nav.selectAssignment,
      toastKeys: { created: 'assignment.toastCreated', updated: 'assignment.toastUpdated' },
      addToast,
      t,
    }),
  onDeleteConfirm: handleDeleteConfirm,
});

/**
 * Orchestrates course detail loading, media session gating, URL-synced curriculum navigation,
 * enrollment, completion toggling, and authoring modals for `/course/:id`.
 * @returns {JSX.Element} CourseDetails page layout.
 */
export const CourseDetails = () => {
  const { id } = useParams();
  const { currentUser, userLoading } = useAuth();
  const { lang, isRtl, t, formatCount, tServer } = useLanguage();
  const { addToast } = useToast();

  const data = useCourseData({ id, currentUserRole: currentUser?.role, userLoading });
  // Gate media cookie minting until enrollment/access succeeds to avoid 403 churn on denied courses.
  const activeCourseId = data.accessDenied ? null : (data.course?._id || data.course?.id || null);
  const mediaSession = useMediaSession(activeCourseId);
  const modules = useMemo(() => data.course?.modules || [], [data.course?.modules]);
  // Synchronizes ?view=gradebook, ?lesson=, ?quiz=, ?assignment=, and ?submission= URL params.
  const nav = useCurriculumNavigation({
    modules,
    quizzes: data.quizzes,
    assignments: data.assignments,
    progressData: data.progressData,
    quizzesLoaded: data.quizzesLoaded,
    assignmentsLoaded: data.assignmentsLoaded,
    quizzesError: data.quizzesError,
    assignmentsError: data.assignmentsError,
  });
  const { clearSubmissionParam } = nav;
  const handleInvalidSubmission = useCallback(() => {
    clearSubmissionParam();
    addToast(t('grading.deepLinkNotFound'), 'info');
  }, [clearSubmissionParam, addToast, t]);

  const [enrolling, setEnrolling] = useState(false);
  const [markingComplete, setMarkingComplete] = useState(false);
  const [mobileSyllabusOpen, setMobileSyllabusOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [quizRefreshVersion, setQuizRefreshVersion] = useState(0);
  const [assignmentRefreshVersion, setAssignmentRefreshVersion] = useState(0);
  const [structureVersion, setStructureVersion] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const { modals, controls } = useCourseModalState();

  const isStudent = currentUser?.role === 'student';
  const canManage = canManageCourse(currentUser, data.course);
  const checkers = buildProgressCheckers(data.progressData);

  const handleEnroll = async () => {
    setEnrolling(true);
    data.setError('');
    try {
      await coursesAPI.enroll(id);
      await data.fetchCourseData();
      addToast(t('player.enrolledSuccess'), 'success');
    } catch (err) {
      data.setError(err.message || 'Failed to enroll in course');
    } finally {
      setEnrolling(false);
    }
  };

  const handleToggleComplete = async () => {
    if (!data.course || nav.activeItem?.type !== 'lesson') return;
    const { lessonId, lesson } = nav.activeItem;
    setMarkingComplete(true);
    data.setError('');
    try {
      const courseId = data.course._id || data.course.id;
      const wasDone = checkers.isLessonCompleted(lessonId);
      await progressAPI.completeLesson(lessonId, courseId);
      await data.refreshProgress();
      const key = wasDone ? 'player.progressMarkedUndone' : 'player.progressMarkedDone';
      addToast(t(key, { title: lesson.title }), 'success');
    } catch (err) {
      data.setError(err.message || 'Could not update completion status.');
    } finally {
      setMarkingComplete(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!modals.deleteTarget) return;
    setDeleting(true);
    data.setError('');
    try {
      await executeTargetDelete({ deleteTarget: modals.deleteTarget, data, addToast, t });
      setStructureVersion((prev) => prev + 1);
      if (isStudent) await data.refreshProgress();
      controls.setDeleteTarget(null);
    } catch (err) {
      data.setError(err.message || 'Failed to delete item.');
    } finally {
      setDeleting(false);
    }
  };

  if (data.loading || userLoading) return <CourseDetailsSkeleton />;
  if (!data.course) return <CourseNotFound error={data.error} t={t} tServer={tServer} />;

  const courseId = data.course._id || data.course.id;
  // Detect overview fallback payloads where modules are raw IDs instead of populated objects.
  const isPopulated = modules.length > 0 && typeof modules[0] === 'object';
  // Disable focus mode on the gradebook tab so full-width table layout stays readable.
  const effectiveFocusMode = focusMode && !nav.isGradebookView;
  const sidebarProps = buildSidebarProps({
    modules,
    data,
    nav,
    canManage,
    isStudent,
    checkers,
    setMobileSyllabusOpen,
    modalControls: controls,
    formatCount,
    t,
  });
  const workspaceProps = buildWorkspaceActionProps({
    nav,
    versions: { quizRefreshVersion, assignmentRefreshVersion, structureVersion },
    modalControls: controls,
    isLessonCompleted: checkers.isLessonCompleted,
    markingComplete,
    handleToggleComplete,
    handleInvalidSubmission,
    setMobileSyllabusOpen,
  });
  const modalHandlers = buildModalHandlers({
    controls,
    data,
    nav,
    deleting,
    setStructureVersion,
    setQuizRefreshVersion,
    setAssignmentRefreshVersion,
    handleDeleteConfirm,
    addToast,
    t,
  });

  return (
    <div>
      <CourseHeader
        course={data.course}
        canManage={canManage}
        isStudent={isStudent}
        accessDenied={data.accessDenied}
        progressData={data.progressData}
        completedCount={data.progressData?.completedCount ?? 0}
        totalLessons={data.progressData?.totalLessons ?? nav.lessonCount}
        percentage={data.progressData?.percentage ?? 0}
        focusMode={effectiveFocusMode}
        isGradebookView={nav.isGradebookView}
        onToggleGradebook={() =>
          nav.isGradebookView ? nav.closeGradebookView() : nav.openGradebookView()
        }
        onToggleFocusMode={() => setFocusMode((prev) => !prev)}
        onEditCourse={() => controls.setShowEditModal(true)}
        onAddModule={() => controls.setShowModuleModal(true)}
        t={t}
      />

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {data.error && (
          <AlertBanner variant="error" className="mb-6" onDismiss={() => data.setError('')}>
            {tServer(data.error)}
          </AlertBanner>
        )}

        {data.accessDenied ? (
          <CourseEnrollmentGate
            isStudent={isStudent}
            enrolling={enrolling}
            onEnroll={handleEnroll}
            moduleCount={modules.length}
            formatCount={formatCount}
            t={t}
          />
        ) : (
          <CourseUnlockedContent
            courseId={courseId}
            modules={modules}
            isPopulated={isPopulated}
            effectiveFocusMode={effectiveFocusMode}
            canManage={canManage}
            isStudent={isStudent}
            mediaSession={mediaSession}
            nav={nav}
            data={data}
            mobileSyllabusOpen={mobileSyllabusOpen}
            setMobileSyllabusOpen={setMobileSyllabusOpen}
            isRtl={isRtl}
            sidebarProps={sidebarProps}
            workspaceProps={workspaceProps}
            lang={lang}
            t={t}
            formatCount={formatCount}
            tServer={tServer}
          />
        )}
      </div>

      <CourseModals
        course={data.course}
        modules={modules}
        modals={modals}
        deleting={deleting}
        handlers={modalHandlers}
        t={t}
      />
    </div>
  );
};
