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
  // Clear stale ?submission= deep-links when the referenced submission is missing or inaccessible.
  const handleInvalidSubmission = useCallback(() => {
    clearSubmissionParam();
    addToast(t('grading.deepLinkNotFound'), 'info');
  }, [clearSubmissionParam, addToast, t]);

  const [enrolling, setEnrolling] = useState(false);
  const [markingComplete, setMarkingComplete] = useState(false);
  const [mobileSyllabusOpen, setMobileSyllabusOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);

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
  const [quizRefreshVersion, setQuizRefreshVersion] = useState(0);
  const [assignmentRefreshVersion, setAssignmentRefreshVersion] = useState(0);
  const [structureVersion, setStructureVersion] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const isStudent = currentUser?.role === 'student';
  const canManage = canManageCourse(currentUser, data.course);
  // Detect overview fallback payloads where modules are raw IDs instead of populated objects.
  const isPopulated = modules.length > 0 && typeof modules[0] === 'object';
  const completedLessonIds =
    data.progressData?.lessons?.completedIds || data.progressData?.completedLessons || [];
  const passedQuizIds = data.progressData?.quizzes?.passedIds || [];
  const completedAssignmentIds = data.progressData?.assignments?.completedIds || [];
  const resubmitAssignmentIds = data.progressData?.assignments?.resubmitRequestedIds || [];
  const isLessonCompleted = (lessonId) => completedLessonIds.includes(lessonId);
  const isQuizPassed = (quizId) => passedQuizIds.includes(quizId);
  const isAssignmentCompleted = (assignmentId) => completedAssignmentIds.includes(assignmentId);
  const isAssignmentResubmitRequested = (assignmentId) =>
    resubmitAssignmentIds.includes(assignmentId);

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
      const wasDone = isLessonCompleted(lessonId);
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
    if (!deleteTarget) return;
    setDeleting(true);
    data.setError('');
    try {
      await executeTargetDelete({ deleteTarget, data, addToast, t });
      setStructureVersion((prev) => prev + 1);
      if (isStudent) {
        await data.refreshProgress();
      }
      setDeleteTarget(null);
    } catch (err) {
      data.setError(err.message || 'Failed to delete item.');
    } finally {
      setDeleting(false);
    }
  };

  if (data.loading || userLoading) return <CourseDetailsSkeleton />;
  if (!data.course) return <CourseNotFound error={data.error} t={t} tServer={tServer} />;

  const courseId = data.course._id || data.course.id;
  const mobileSummary = buildMobileSummary(nav, formatCount);
  // Disable focus mode on the gradebook tab so full-width table layout stays readable.
  const effectiveFocusMode = focusMode && !nav.isGradebookView;
  // Composite key triggers gradebook refetches when quizzes, assignments, or module structure change.
  const gradebookRefreshVersion = `${quizRefreshVersion}:${assignmentRefreshVersion}:${structureVersion}`;
  const sidebarProps = {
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
    isLessonCompleted,
    isQuizPassed,
    isAssignmentCompleted,
    isAssignmentResubmitRequested,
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
    onAddModule: () => setShowModuleModal(true),
    onEditModule: setEditingModule,
    onDeleteModule: (moduleId, title) =>
      setDeleteTarget({ type: 'module', id: moduleId, title }),
    onAddLesson: (moduleId) => {
      setActiveModuleId(moduleId);
      setShowLessonModal(true);
    },
    onAddQuiz: (moduleId) => {
      setEditingQuiz(null);
      setQuizModuleId(moduleId);
      setShowQuizModal(true);
    },
    onAddAssignment: (moduleId) => {
      setEditingAssignment(null);
      setAssignmentModuleId(moduleId);
      setShowAssignmentModal(true);
    },
    formatCount,
    t,
  };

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
        onEditCourse={() => setShowEditModal(true)}
        onAddModule={() => setShowModuleModal(true)}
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
          <div>
            {!isPopulated && modules.length > 0 && (
              <AlertBanner variant="warning" className="mb-6">
                {t('player.syncWarning')}
              </AlertBanner>
            )}

            <AssessmentLoadErrors data={data} t={t} />

            {!nav.isGradebookView && (
              <MobileSyllabusBar
                mobileSyllabusOpen={mobileSyllabusOpen}
                onToggle={() => setMobileSyllabusOpen((prev) => !prev)}
                summaryLabel={mobileSummary}
                t={t}
              />
            )}

            <Sheet open={mobileSyllabusOpen} onOpenChange={setMobileSyllabusOpen}>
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
                quizProps={{
                  refreshVersion: quizRefreshVersion,
                  onEditQuiz: (quizObj) => {
                    setQuizModuleId(quizObj.module || null);
                    setEditingQuiz(quizObj);
                    setShowQuizModal(true);
                  },
                  onDeleteQuiz: (quizObj) =>
                    setDeleteTarget({
                      type: 'quiz',
                      id: quizObj._id || quizObj.id,
                      title: quizObj.title,
                    }),
                }}
                assignmentProps={{
                  refreshVersion: assignmentRefreshVersion,
                  onInvalidSubmission: handleInvalidSubmission,
                  onEditAssignment: (assignmentObj) => {
                    setAssignmentModuleId(assignmentObj.module || null);
                    setEditingAssignment(assignmentObj);
                    setShowAssignmentModal(true);
                  },
                  onDeleteAssignment: (assignmentObj) =>
                    setDeleteTarget({
                      type: 'assignment',
                      id: assignmentObj._id || assignmentObj.id,
                      title: assignmentObj.title,
                    }),
                }}
                lessonProps={{
                  isLessonCompleted,
                  markingComplete,
                  onEditLesson: setEditingLesson,
                  onDeleteLesson: (entry) =>
                    setDeleteTarget({
                      type: 'lesson',
                      id: entry.lessonId,
                      moduleId: entry.moduleId,
                      title: entry.lesson.title,
                    }),
                  onToggleComplete: handleToggleComplete,
                }}
                gradebookProps={{
                  refreshVersion: gradebookRefreshVersion,
                  onSelectQuiz: (quizId) => {
                    nav.selectQuiz(quizId, true);
                    setMobileSyllabusOpen(false);
                  },
                  onSelectAssignment: (assignmentId) => {
                    nav.selectAssignment(assignmentId, true);
                    setMobileSyllabusOpen(false);
                  },
                }}
                lang={lang}
                t={t}
                formatCount={formatCount}
                tServer={tServer}
              />
            </div>
          </div>
        )}
      </div>

      <CourseModals
        course={data.course}
        modules={modules}
        modals={{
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
        }}
        deleting={deleting}
        handlers={{
          onCloseModule: () => setShowModuleModal(false),
          onCloseLesson: () => {
            setShowLessonModal(false);
            setActiveModuleId(null);
          },
          onCloseEditCourse: () => setShowEditModal(false),
          onCloseEditModule: () => setEditingModule(null),
          onCloseEditLesson: () => setEditingLesson(null),
          onCloseQuiz: () => {
            setShowQuizModal(false);
            setEditingQuiz(null);
            setQuizModuleId(null);
          },
          onCloseAssignment: () => {
            setShowAssignmentModal(false);
            setEditingAssignment(null);
            setAssignmentModuleId(null);
          },
          onCloseDelete: () => !deleting && setDeleteTarget(null),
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
              toastKeys: {
                created: 'assignment.toastCreated',
                updated: 'assignment.toastUpdated',
              },
              addToast,
              t,
            }),
          onDeleteConfirm: handleDeleteConfirm,
        }}
        t={t}
      />
    </div>
  );
};
