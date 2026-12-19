import React, { useCallback, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle,
  Circle,
  FilmSlate,
  List,
  PencilSimple,
  Trash,
  VideoCameraSlash,
  X,
} from '@phosphor-icons/react';
import {
  assignmentsAPI,
  coursesAPI,
  lessonsAPI,
  modulesAPI,
  progressAPI,
  quizzesAPI,
} from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { useMediaSession } from '../hooks/useMediaSession';
import { canManageCourse } from '../utils/roleUtils';
import { CreateModuleModal } from '../components/CreateModuleModal';
import { CreateLessonModal } from '../components/CreateLessonModal';
import { EditCourseModal } from '../components/EditCourseModal';
import { EditModuleModal } from '../components/EditModuleModal';
import { EditLessonModal } from '../components/EditLessonModal';
import { CourseHeader } from '../components/course/CourseHeader';
import { CourseEnrollmentGate } from '../components/course/CourseEnrollmentGate';
import { CourseSyllabusSidebar } from '../components/course/CourseSyllabusSidebar';
import { useCourseData } from '../components/course/useCourseData';
import { useCurriculumNavigation } from '../components/course/useCurriculumNavigation';
import { QuizWorkspace } from '../components/quiz/QuizWorkspace';
import { QuizBuilderModal } from '../components/quiz/QuizBuilderModal';
import { AssignmentWorkspace } from '../components/assignment/AssignmentWorkspace';
import { AssignmentModal } from '../components/assignment/AssignmentModal';
import { CourseGradebookView } from '../components/gradebook/CourseGradebookView';
import { VideoPlayer } from '../components/media/VideoPlayer';
import { MarkdownRenderer } from '../components/media/MarkdownRenderer';
import { LessonAttachmentsSection } from '../components/media/LessonAttachmentsSection';
import { AlertBanner } from '../components/ui/AlertBanner';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { getYouTubeEmbedUrl, isDemoPlaceholderVideo } from '../utils/youtube';

const appendModuleToCourse = (course, newModule) => ({
  ...course,
  modules: [...(course.modules || []), newModule],
});

const appendLessonToCourse = (course, moduleId, newLesson) => ({
  ...course,
  modules: (course.modules || []).map((mod) =>
    (mod._id || mod.id) === moduleId
      ? { ...mod, lesson: [...(mod.lesson || []), newLesson] }
      : mod
  ),
});

const removeModuleFromCourse = (course, targetId) => ({
  ...course,
  modules: (course.modules || []).filter((m) => (m._id || m.id) !== targetId),
});

const removeLessonFromCourse = (course, moduleId, lessonId) => ({
  ...course,
  modules: (course.modules || []).map((m) => {
    if ((m._id || m.id) !== moduleId) return m;
    return { ...m, lesson: (m.lesson || []).filter((l) => (l._id || l.id) !== lessonId) };
  }),
});

const updateModuleInCourse = (course, updatedMod) => ({
  ...course,
  modules: (course.modules || []).map((m) =>
    (m._id || m.id) === (updatedMod._id || updatedMod.id) ? { ...m, ...updatedMod } : m
  ),
});

const updateLessonInCourse = (course, updatedLesson) => ({
  ...course,
  modules: (course.modules || []).map((m) => ({
    ...m,
    lesson: m.lesson
      ? m.lesson.map((l) =>
          (l._id || l.id) === (updatedLesson._id || updatedLesson.id)
            ? { ...l, ...updatedLesson }
            : l
        )
      : [],
  })),
});

const CourseDetailsSkeleton = () => (
  <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8" role="status" aria-busy="true">
    <div className="h-28 animate-pulse rounded-2xl border border-[#99F6E4] bg-white" />
    <div className="mt-6 grid gap-6 lg:grid-cols-12">
      <div className="h-96 animate-pulse rounded-2xl border border-[#99F6E4] bg-white lg:col-span-4" />
      <div className="h-96 animate-pulse rounded-2xl border border-[#99F6E4] bg-white lg:col-span-8" />
    </div>
  </div>
);

const LessonVideoTheater = ({ lesson, courseId, mediaSession, t }) => {
  if (!lesson || lesson.videoSourceType === 'none') return null;

  if (lesson.videoSourceType === 'uploaded_video') {
    if (!lesson.videoFile) return null;
    return (
      <VideoPlayer
        file={lesson.videoFile}
        courseId={courseId}
        title={lesson.title}
        sessionReady={mediaSession.sessionReady}
        mediaError={mediaSession.mediaError}
        refreshNow={mediaSession.refreshNow}
      />
    );
  }

  const { videoUrl, title: lessonTitle } = lesson;
  if (!videoUrl) return null;

  if (isDemoPlaceholderVideo(videoUrl)) {
    return (
      <div className="mb-6 overflow-hidden rounded-xl border border-[#1E6466] bg-[#0B3B3C]">
        <div className="flex aspect-video flex-col items-center justify-center px-6 text-center text-white">
          <FilmSlate size={36} weight="duotone" aria-hidden="true" className="text-[#F59E0B]" />
          <p className="mt-3 font-display text-base font-semibold">{t('player.placeholderTitle')}</p>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-[#CCFBF1]/80">
            {t('player.placeholderBody', { url: videoUrl })}
          </p>
        </div>
      </div>
    );
  }

  const embedUrl = getYouTubeEmbedUrl(videoUrl);
  if (embedUrl) {
    return (
      <div className="mb-6 overflow-hidden rounded-xl border border-[#1E6466] bg-[#0B3B3C]">
        <div className="aspect-video w-full">
          <iframe
            src={embedUrl}
            title={lessonTitle}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="h-full w-full border-0"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="mb-6 overflow-hidden rounded-xl border border-[#1E6466] bg-[#0B3B3C]">
      <div className="flex aspect-video flex-col items-center justify-center px-6 text-center text-white">
        <VideoCameraSlash size={34} weight="duotone" aria-hidden="true" className="text-[#99F6E4]" />
        <p className="mt-3 text-sm font-medium">{t('player.unsupportedVideo')}</p>
        <p className="mt-1 text-xs text-[#99F6E4]/80">{t('player.unsupportedVideoHint')}</p>
      </div>
    </div>
  );
};

const CourseNotFound = ({ error, t, tServer }) => (
  <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
    <AlertBanner variant="error">
      {error ? tServer(error) : tServer('Course not found')}
    </AlertBanner>
    <Link
      to="/courses"
      className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 py-2 text-sm font-semibold text-[#0F766E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
    >
      <ArrowLeft size={15} aria-hidden="true" className="rtl:rotate-180" />
      {t('player.returnCatalog')}
    </Link>
  </div>
);

const MobileSyllabusBar = ({ mobileSyllabusOpen, onToggle, summaryLabel, t }) => (
  <div className="mb-4 flex items-center justify-between lg:hidden">
    <button
      type="button"
      aria-expanded={mobileSyllabusOpen}
      aria-controls="course-curriculum-sidebar"
      onClick={onToggle}
      className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#99F6E4] bg-white px-4 py-2 text-sm font-semibold text-[#0D2E2F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
    >
      {mobileSyllabusOpen ? <X size={16} aria-hidden="true" /> : <List size={16} aria-hidden="true" />}
      {mobileSyllabusOpen ? t('player.hideCurriculum') : t('player.showCurriculum')}
    </button>
    <span className="font-mono-tabular rounded bg-[#CCFBF1] px-2.5 py-1 text-xs font-semibold text-[#0F766E]">
      {summaryLabel}
    </span>
  </div>
);

const LessonHeaderBar = ({ activeEntry, canManage, onEditLesson, onDeleteLesson, t }) => (
  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#CCFBF1] pb-5">
    <div className="min-w-0 flex-1 text-start">
      <span className="inline-block rounded-md bg-[#CCFBF1] px-2.5 py-0.5 text-xs font-semibold text-[#0F766E]">
        <bdi>{activeEntry.moduleTitle}</bdi>
      </span>
      <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-[#0D2E2F]">
        <bdi>{activeEntry.lesson.title}</bdi>
      </h2>
      {activeEntry.lesson.description && (
        <p className="mt-1.5 text-sm text-[#335C5D]">
          <bdi>{activeEntry.lesson.description}</bdi>
        </p>
      )}
    </div>

    {canManage && (
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onEditLesson(activeEntry.lesson)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3.5 py-2 text-xs font-medium text-[#0D2E2F] hover:bg-[#CCFBF1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
        >
          <PencilSimple size={14} aria-hidden="true" />
          {t('player.editLesson')}
        </button>
        <button
          type="button"
          onClick={() => onDeleteLesson(activeEntry)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2 text-xs font-medium text-[#DC2626] hover:bg-[#FEE2E2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626]"
        >
          <Trash size={14} aria-hidden="true" />
          {t('common.delete')}
        </button>
      </div>
    )}
  </div>
);

const CompletionToggleButton = ({ completed, markingComplete, onClick, t }) => {
  const styleClass = completed
    ? 'bg-[#D1FAE5] text-[#065F46] ring-1 ring-[#6EE7B7] hover:bg-[#A7F3D0]'
    : 'bg-[#0F766E] text-white hover:bg-[#115E59]';

  return (
    <button
      type="button"
      aria-pressed={completed}
      disabled={markingComplete}
      onClick={onClick}
      className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488] focus-visible:ring-offset-2 disabled:opacity-60 ${styleClass}`}
    >
      {completed ? (
        <>
          <CheckCircle size={17} weight="fill" aria-hidden="true" />
          {t('player.completed')}
        </>
      ) : (
        <>
          <Circle size={17} aria-hidden="true" />
          {markingComplete ? t('common.saving') : t('player.markComplete')}
        </>
      )}
    </button>
  );
};

const LessonNavigationBar = ({
  prevItem,
  nextItem,
  onSelectItem,
  showCompletion,
  completed,
  markingComplete,
  onToggleComplete,
  t,
}) => (
  <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-[#CCFBF1] pt-6">
    <div className="flex items-center gap-2">
      <button
        type="button"
        disabled={!prevItem}
        onClick={() => prevItem && onSelectItem(prevItem.type, prevItem.id, true)}
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-4 py-2 text-sm font-medium text-[#0D2E2F] transition-colors hover:bg-[#CCFBF1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488] disabled:cursor-not-allowed disabled:opacity-40"
      >
        <ArrowLeft size={15} aria-hidden="true" className="rtl:rotate-180" />
        {t('player.prevLesson')}
      </button>
      <button
        type="button"
        disabled={!nextItem}
        onClick={() => nextItem && onSelectItem(nextItem.type, nextItem.id, true)}
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-4 py-2 text-sm font-medium text-[#0D2E2F] transition-colors hover:bg-[#CCFBF1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488] disabled:cursor-not-allowed disabled:opacity-40"
      >
        {t('player.nextLesson')}
        <ArrowRight size={15} aria-hidden="true" className="rtl:rotate-180" />
      </button>
    </div>

    {showCompletion && (
      <CompletionToggleButton
        completed={completed}
        markingComplete={markingComplete}
        onClick={onToggleComplete}
        t={t}
      />
    )}
  </div>
);

const LessonEmptySelection = ({ modulesEmpty, t }) => (
  <div className="py-12 text-center">
    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#CCFBF1] text-[#0F766E]">
      <BookOpen size={24} weight="duotone" aria-hidden="true" />
    </div>
    <h2 className="mt-4 font-display text-lg font-semibold text-[#0D2E2F]">
      {t('player.noSelectionTitle')}
    </h2>
    <p className="mx-auto mt-1.5 max-w-md text-sm text-[#335C5D]">
      {modulesEmpty ? t('player.noSelectionModulesEmpty') : t('player.noSelectionLessonsEmpty')}
    </p>
  </div>
);

const CourseLessonPanel = ({
  courseId,
  mediaSession,
  focusMode,
  activeEntry,
  prevItem,
  nextItem,
  modulesEmpty,
  canManage,
  showCompletion,
  completed,
  markingComplete,
  onSelectItem,
  onEditLesson,
  onDeleteLesson,
  onToggleComplete,
  t,
}) => (
  <section
    aria-label={t('player.activeLessonAria')}
    className={`overflow-hidden rounded-2xl border border-[#99F6E4] border-t-4 border-t-[#0F766E] bg-white shadow-xs ${
      focusMode ? 'mx-auto w-full max-w-4xl lg:col-span-12' : 'lg:col-span-8'
    }`}
  >
    <div className="p-6 sm:p-8">
      {!activeEntry ? (
        <LessonEmptySelection modulesEmpty={modulesEmpty} t={t} />
      ) : (
        <div>
          <LessonVideoTheater
            lesson={activeEntry.lesson}
            courseId={courseId}
            mediaSession={mediaSession}
            t={t}
          />
          <LessonHeaderBar
            activeEntry={activeEntry}
            canManage={canManage}
            onEditLesson={onEditLesson}
            onDeleteLesson={onDeleteLesson}
            t={t}
          />
          <MarkdownRenderer
            content={activeEntry.lesson.content}
            sessionReady={mediaSession.sessionReady}
            className="mt-6"
          />
          <LessonAttachmentsSection
            attachments={activeEntry.lesson.attachments}
            externalLinks={activeEntry.lesson.externalLinks}
            sessionReady={mediaSession.sessionReady}
            mediaError={mediaSession.mediaError}
          />
          <LessonNavigationBar
            prevItem={prevItem}
            nextItem={nextItem}
            onSelectItem={onSelectItem}
            showCompletion={showCompletion}
            completed={completed}
            markingComplete={markingComplete}
            onToggleComplete={onToggleComplete}
            t={t}
          />
        </div>
      )}
    </div>
  </section>
);

const DELETE_COPY_META = {
  module: {
    titleKey: 'player.deleteModuleTitle',
    msgKey: 'player.deleteModuleCascadeMsg',
    confirmKey: 'player.deleteModuleTitle',
  },
  quiz: {
    titleKey: 'quiz.deleteTitle',
    msgKey: 'quiz.deleteCascadeMsg',
    confirmKey: 'quiz.deleteTitle',
  },
  assignment: {
    titleKey: 'assignment.deleteTitle',
    msgKey: 'assignment.deleteCascadeMsg',
    confirmKey: 'assignment.deleteTitle',
  },
  lesson: {
    titleKey: 'player.deleteLessonTitle',
    msgKey: 'player.deleteConfirmMsg',
    confirmKey: 'player.deleteLessonTitle',
  },
};

const resolveDeleteDialogCopy = (deleteTarget, t) => {
  if (!deleteTarget) return { title: '', message: '', confirmLabel: '' };
  const meta = DELETE_COPY_META[deleteTarget.type] || DELETE_COPY_META.lesson;
  return {
    title: t(meta.titleKey),
    message: t(meta.msgKey, { title: deleteTarget.title }),
    confirmLabel: t(meta.confirmKey),
  };
};

const buildMobileSummary = (nav, formatCount) => {
  const parts = [formatCount(nav.lessonCount, 'lesson')];
  if (nav.quizCount > 0) parts.push(formatCount(nav.quizCount, 'quiz'));
  if (nav.assignmentCount > 0) parts.push(formatCount(nav.assignmentCount, 'assignment'));
  return parts.join(' · ');
};

const executeTargetDelete = async ({ deleteTarget, data, addToast, t }) => {
  if (deleteTarget.type === 'module') {
    await modulesAPI.delete(deleteTarget.id);
    data.setCourse((prev) => removeModuleFromCourse(prev, deleteTarget.id));
    await Promise.all([data.refreshQuizzes(), data.refreshAssignments()]);
    return;
  }
  if (deleteTarget.type === 'quiz') {
    await quizzesAPI.delete(deleteTarget.id);
    data.removeQuizById(deleteTarget.id);
    addToast(t('quiz.toastDeleted', { title: deleteTarget.title }), 'success');
    return;
  }
  if (deleteTarget.type === 'assignment') {
    await assignmentsAPI.delete(deleteTarget.id);
    data.removeAssignmentById(deleteTarget.id);
    addToast(t('assignment.toastDeleted', { title: deleteTarget.title }), 'success');
    return;
  }
  await lessonsAPI.delete(deleteTarget.id);
  data.setCourse((prev) => removeLessonFromCourse(prev, deleteTarget.moduleId, deleteTarget.id));
};

const AssessmentLoadErrors = ({ data, t }) => (
  <>
    {data.quizzesError && (
      <AlertBanner
        variant="warning"
        className="mb-6"
        onDismiss={() => data.setQuizzesError('')}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span>{t('quiz.loadError')}</span>
          <button
            type="button"
            onClick={data.refreshQuizzes}
            className="rounded-lg border border-[#F59E0B] bg-white px-3 py-1 text-xs font-semibold text-[#92400E] hover:bg-[#FFFBEB]"
          >
            {t('common.retry')}
          </button>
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
          <button
            type="button"
            onClick={data.refreshAssignments}
            className="rounded-lg border border-[#F59E0B] bg-white px-3 py-1 text-xs font-semibold text-[#92400E] hover:bg-[#FFFBEB]"
          >
            {t('common.retry')}
          </button>
        </div>
      </AlertBanner>
    )}
  </>
);

const getWorkspacePanelClass = (focusMode) =>
  `overflow-hidden rounded-2xl border border-[#99F6E4] border-t-4 border-t-[#0F766E] bg-white shadow-xs ${
    focusMode ? 'mx-auto w-full max-w-4xl lg:col-span-12' : 'lg:col-span-8'
  }`;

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
      <div className="h-8 w-56 animate-pulse rounded-lg bg-[#E6F7F5]" />
      <div className="h-44 animate-pulse rounded-xl bg-[#F0FDFA]" />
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
);

const renderActiveItemWorkspace = (props) => {
  const {
    courseId,
    canManage,
    isStudent,
    mediaSession,
    nav,
    data,
    quizProps,
    assignmentProps,
    panelClass,
    t,
    formatCount,
    tServer,
  } = props;
  const itemType = nav.activeItem?.type;

  if (itemType === 'assignment') {
    return (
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
    );
  }

  if (itemType === 'quiz') {
    return (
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
    );
  }

  return renderLessonWorkspace(props);
};

const CourseWorkspaceMain = (props) => {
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

const handleSavedAssessment = ({
  savedItem,
  isEdit,
  refreshList,
  bumpVersion,
  selectItem,
  toastKeys,
  addToast,
  t,
}) => {
  refreshList();
  const title = (savedItem && savedItem.title) || '';
  addToast(t(isEdit ? toastKeys.updated : toastKeys.created, { title }), 'success');
  if (isEdit) {
    bumpVersion((prev) => prev + 1);
    return;
  }
  const newId = savedItem && (savedItem._id || savedItem.id);
  if (newId) selectItem(newId);
};
const CourseModals = ({
  course,
  modules,
  modals,
  handlers,
  deleting,
  t,
}) => {
  const courseId = course._id || course.id;
  const deleteCopy = resolveDeleteDialogCopy(modals.deleteTarget, t);

  return (
    <>
      <CreateModuleModal
        show={modals.showModule}
        onHide={handlers.onCloseModule}
        courseId={courseId}
        existingModules={modules}
        onModuleCreated={handlers.onModuleCreated}
      />
      <CreateLessonModal
        show={modals.showLesson}
        onHide={handlers.onCloseLesson}
        moduleId={modals.activeModuleId}
        courseId={courseId}
        onLessonCreated={handlers.onLessonCreated}
      />
      <EditCourseModal
        show={modals.showEditCourse}
        onHide={handlers.onCloseEditCourse}
        course={course}
        onUpdate={handlers.onCourseUpdated}
      />
      <EditModuleModal
        show={Boolean(modals.editingModule)}
        onHide={handlers.onCloseEditModule}
        moduleData={modals.editingModule}
        onUpdate={handlers.onModuleUpdated}
      />
      <EditLessonModal
        show={Boolean(modals.editingLesson)}
        onHide={handlers.onCloseEditLesson}
        lessonData={modals.editingLesson}
        courseId={courseId}
        onUpdate={handlers.onLessonUpdated}
      />
      <QuizBuilderModal
        show={modals.showQuiz}
        onHide={handlers.onCloseQuiz}
        courseId={courseId}
        modules={modules}
        defaultModuleId={modals.quizModuleId}
        initialQuiz={modals.editingQuiz}
        onSaved={handlers.onQuizSaved}
      />
      <AssignmentModal
        show={modals.showAssignment}
        onHide={handlers.onCloseAssignment}
        courseId={courseId}
        modules={modules}
        defaultModuleId={modals.assignmentModuleId}
        initialAssignment={modals.editingAssignment}
        onSaved={handlers.onAssignmentSaved}
      />
      <ConfirmDialog
        open={Boolean(modals.deleteTarget)}
        onClose={handlers.onCloseDelete}
        onConfirm={handlers.onDeleteConfirm}
        loading={deleting}
        title={deleteCopy.title}
        message={deleteCopy.message}
        confirmLabel={deleteCopy.confirmLabel}
      />
    </>
  );
};

export const CourseDetails = () => {
  const { id } = useParams();
  const { currentUser, userLoading } = useAuth();
  const { lang, t, formatCount, tServer } = useLanguage();
  const { addToast } = useToast();

  const data = useCourseData({ id, currentUserRole: currentUser?.role, userLoading });
  const activeCourseId = data.accessDenied ? null : (data.course?._id || data.course?.id || null);
  const mediaSession = useMediaSession(activeCourseId);
  const modules = useMemo(() => data.course?.modules || [], [data.course?.modules]);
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
  const effectiveFocusMode = focusMode && !nav.isGradebookView;
  const gradebookRefreshVersion = `${quizRefreshVersion}:${assignmentRefreshVersion}:${structureVersion}`;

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

            <MobileSyllabusBar
              mobileSyllabusOpen={mobileSyllabusOpen}
              onToggle={() => setMobileSyllabusOpen((prev) => !prev)}
              summaryLabel={mobileSummary}
              t={t}
            />

            <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
              <CourseSyllabusSidebar
                modules={modules}
                quizzes={data.quizzes}
                assignments={data.assignments}
                flattenedCount={nav.lessonCount}
                canManage={canManage}
                isStudent={isStudent}
                hasProgress={Boolean(data.progressData)}
                focusMode={effectiveFocusMode}
                selectedLessonId={nav.selectedLessonId}
                selectedQuizId={nav.selectedQuizId}
                selectedAssignmentId={nav.selectedAssignmentId}
                isLessonCompleted={isLessonCompleted}
                isQuizPassed={isQuizPassed}
                isAssignmentCompleted={isAssignmentCompleted}
                isAssignmentResubmitRequested={isAssignmentResubmitRequested}
                mobileSyllabusOpen={mobileSyllabusOpen}
                onSelectLesson={(lessonId) => {
                  nav.selectLesson(lessonId);
                  setMobileSyllabusOpen(false);
                }}
                onSelectQuiz={(quizId) => {
                  nav.selectQuiz(quizId);
                  setMobileSyllabusOpen(false);
                }}
                onSelectAssignment={(assignmentId) => {
                  nav.selectAssignment(assignmentId);
                  setMobileSyllabusOpen(false);
                }}
                onAddModule={() => setShowModuleModal(true)}
                onEditModule={setEditingModule}
                onDeleteModule={(moduleId, title) =>
                  setDeleteTarget({ type: 'module', id: moduleId, title })
                }
                onAddLesson={(moduleId) => {
                  setActiveModuleId(moduleId);
                  setShowLessonModal(true);
                }}
                onAddQuiz={(moduleId) => {
                  setEditingQuiz(null);
                  setQuizModuleId(moduleId);
                  setShowQuizModal(true);
                }}
                onAddAssignment={(moduleId) => {
                  setEditingAssignment(null);
                  setAssignmentModuleId(moduleId);
                  setShowAssignmentModal(true);
                }}
                formatCount={formatCount}
                t={t}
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
