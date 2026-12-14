import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { coursesAPI, lessonsAPI, modulesAPI, progressAPI, quizzesAPI } from '../services/api';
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
import { useCurriculumNavigation } from '../components/course/useCurriculumNavigation';
import { QuizWorkspace } from '../components/quiz/QuizWorkspace';
import { QuizBuilderModal } from '../components/quiz/QuizBuilderModal';
import { VideoPlayer } from '../components/media/VideoPlayer';
import { MarkdownRenderer } from '../components/media/MarkdownRenderer';
import { LessonAttachmentsSection } from '../components/media/LessonAttachmentsSection';
import { AlertBanner } from '../components/ui/AlertBanner';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { getYouTubeEmbedUrl, isDemoPlaceholderVideo } from '../utils/youtube';

const isAccessDeniedError = (err) => {
  if (err.status === 403) return true;
  const msg = (err.message || '').toLowerCase();
  return msg.includes('enrolled') || msg.includes('access denied');
};

const normalizeQuizList = (res) => {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data)) return res.data;
  return [];
};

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

const useCourseData = ({ id, currentUserRole, userLoading }) => {
  const [course, setCourse] = useState(null);
  const [quizzes, setQuizzes] = useState([]);
  const [quizzesError, setQuizzesError] = useState('');
  const [progressData, setProgressData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [accessDenied, setAccessDenied] = useState(false);

  const courseScopeRef = useRef({ courseId: id, gen: 0 });
  const quizReqIdRef = useRef(0);

  const loadOverviewFallback = useCallback(
    async (scopeGen) => {
      try {
        const basicData = await coursesAPI.getById(id);
        if (courseScopeRef.current.gen !== scopeGen) return;
        setCourse(basicData.data || basicData);
      } catch {
        if (courseScopeRef.current.gen === scopeGen) {
          setError('Failed to load course overview.');
        }
      }
    },
    [id]
  );

  const loadQuizzesSafely = useCallback(
    async (scopeGen = courseScopeRef.current.gen) => {
      const reqId = ++quizReqIdRef.current;
      try {
        const qRes = await quizzesAPI.listByCourse(id);
        if (courseScopeRef.current.gen !== scopeGen || reqId !== quizReqIdRef.current) {
          return false;
        }
        setQuizzes(normalizeQuizList(qRes));
        setQuizzesError('');
        return true;
      } catch (err) {
        if (courseScopeRef.current.gen === scopeGen && reqId === quizReqIdRef.current) {
          setQuizzesError(err?.message || 'Failed to load course quizzes');
        }
        return false;
      }
    },
    [id]
  );

  const refreshQuizzes = useCallback(() => loadQuizzesSafely(), [loadQuizzesSafely]);

  const refreshProgress = useCallback(async () => {
    if (currentUserRole !== 'student') return;
    const scopeGen = courseScopeRef.current.gen;
    const pData = await progressAPI.getCourseProgress(id).catch(() => null);
    if (pData && courseScopeRef.current.gen === scopeGen) {
      setProgressData(pData);
    }
  }, [id, currentUserRole]);

  const fetchCourseData = useCallback(async () => {
    const scopeGen = courseScopeRef.current.gen + 1;
    courseScopeRef.current = { courseId: id, gen: scopeGen };
    quizReqIdRef.current += 1;

    setLoading(true);
    setError('');
    setQuizzes([]);
    setQuizzesError('');
    try {
      const courseData = await coursesAPI.getByIdFull(id);
      if (courseScopeRef.current.gen !== scopeGen) return;
      setCourse(courseData.course || courseData.data || courseData);
      setAccessDenied(false);

      loadQuizzesSafely(scopeGen);
      if (currentUserRole === 'student') {
        const pData = await progressAPI.getCourseProgress(id).catch(() => null);
        if (courseScopeRef.current.gen === scopeGen) setProgressData(pData);
      } else {
        setProgressData(null);
      }
    } catch (err) {
      if (courseScopeRef.current.gen !== scopeGen) return;
      if (isAccessDeniedError(err)) {
        setAccessDenied(true);
        setQuizzes([]);
        setQuizzesError('');
        await loadOverviewFallback(scopeGen);
      } else {
        setError(err.message || 'Failed to fetch course details.');
      }
    } finally {
      if (courseScopeRef.current.gen === scopeGen) {
        setLoading(false);
      }
    }
  }, [id, currentUserRole, loadOverviewFallback, loadQuizzesSafely]);

  useEffect(() => {
    if (!userLoading) {
      fetchCourseData();
    }
  }, [userLoading, fetchCourseData]);

  return {
    course,
    setCourse,
    quizzes,
    setQuizzes,
    quizzesError,
    setQuizzesError,
    progressData,
    setProgressData,
    loading,
    error,
    setError,
    accessDenied,
    fetchCourseData,
    refreshQuizzes,
    refreshProgress,
  };
};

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

const resolveDeleteDialogCopy = (deleteTarget, t) => {
  if (!deleteTarget) return { title: '', message: '', confirmLabel: '' };
  if (deleteTarget.type === 'module') {
    return {
      title: t('player.deleteModuleTitle'),
      message: t('player.deleteModuleCascadeMsg', { title: deleteTarget.title }),
      confirmLabel: t('player.deleteModuleTitle'),
    };
  }
  if (deleteTarget.type === 'quiz') {
    return {
      title: t('quiz.deleteTitle'),
      message: t('quiz.deleteCascadeMsg', { title: deleteTarget.title }),
      confirmLabel: t('quiz.deleteTitle'),
    };
  }
  return {
    title: t('player.deleteLessonTitle'),
    message: t('player.deleteConfirmMsg', { title: deleteTarget.title }),
    confirmLabel: t('player.deleteLessonTitle'),
  };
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
  const { t, formatCount, tServer } = useLanguage();
  const { addToast } = useToast();

  const data = useCourseData({ id, currentUserRole: currentUser?.role, userLoading });
  const activeCourseId = data.accessDenied ? null : (data.course?._id || data.course?.id || null);
  const mediaSession = useMediaSession(activeCourseId);
  const modules = useMemo(() => data.course?.modules || [], [data.course?.modules]);
  const nav = useCurriculumNavigation({
    modules,
    quizzes: data.quizzes,
    progressData: data.progressData,
  });

  const [enrolling, setEnrolling] = useState(false);
  const [markingComplete, setMarkingComplete] = useState(false);
  const [mobileSyllabusOpen, setMobileSyllabusOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);

  const [showModuleModal, setShowModuleModal] = useState(false);
  const [showLessonModal, setShowLessonModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showQuizModal, setShowQuizModal] = useState(false);
  const [activeModuleId, setActiveModuleId] = useState(null);
  const [quizModuleId, setQuizModuleId] = useState(null);
  const [editingModule, setEditingModule] = useState(null);
  const [editingLesson, setEditingLesson] = useState(null);
  const [editingQuiz, setEditingQuiz] = useState(null);
  const [quizRefreshVersion, setQuizRefreshVersion] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const isStudent = currentUser?.role === 'student';
  const canManage = canManageCourse(currentUser, data.course);
  const isPopulated = modules.length > 0 && typeof modules[0] === 'object';
  const completedLessonIds =
    data.progressData?.lessons?.completedIds || data.progressData?.completedLessons || [];
  const passedQuizIds = data.progressData?.quizzes?.passedIds || [];
  const isLessonCompleted = (lessonId) => completedLessonIds.includes(lessonId);
  const isQuizPassed = (quizId) => passedQuizIds.includes(quizId);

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
      data.setProgressData(await progressAPI.getCourseProgress(courseId));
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
      if (deleteTarget.type === 'module') {
        await modulesAPI.delete(deleteTarget.id);
        data.setCourse((prev) => removeModuleFromCourse(prev, deleteTarget.id));
        await data.refreshQuizzes();
      } else if (deleteTarget.type === 'quiz') {
        await quizzesAPI.delete(deleteTarget.id);
        data.setQuizzes((prev) => prev.filter((q) => (q._id || q.id) !== deleteTarget.id));
        addToast(t('quiz.toastDeleted', { title: deleteTarget.title }), 'success');
      } else {
        await lessonsAPI.delete(deleteTarget.id);
        data.setCourse((prev) =>
          removeLessonFromCourse(prev, deleteTarget.moduleId, deleteTarget.id)
        );
      }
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

  const activeLessonEntry = nav.activeItem?.type === 'lesson' ? nav.activeItem : null;
  const activeQuizItem = nav.activeItem?.type === 'quiz' ? nav.activeItem : null;
  const courseId = data.course._id || data.course.id;
  const mobileSummary =
    nav.quizCount > 0
      ? `${formatCount(nav.lessonCount, 'lesson')} · ${formatCount(nav.quizCount, 'quiz')}`
      : formatCount(nav.lessonCount, 'lesson');

  return (
    <div>
      <CourseHeader
        course={data.course}
        canManage={canManage}
        accessDenied={data.accessDenied}
        progressData={data.progressData}
        completedCount={data.progressData?.completedCount ?? 0}
        totalLessons={data.progressData?.totalLessons ?? nav.lessonCount}
        percentage={data.progressData?.percentage ?? 0}
        focusMode={focusMode}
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
                flattenedCount={nav.lessonCount}
                canManage={canManage}
                isStudent={isStudent}
                hasProgress={Boolean(data.progressData)}
                focusMode={focusMode}
                selectedLessonId={nav.selectedLessonId}
                selectedQuizId={nav.selectedQuizId}
                isLessonCompleted={isLessonCompleted}
                isQuizPassed={isQuizPassed}
                mobileSyllabusOpen={mobileSyllabusOpen}
                onSelectLesson={(lessonId) => {
                  nav.selectLesson(lessonId);
                  setMobileSyllabusOpen(false);
                }}
                onSelectQuiz={(quizId) => {
                  nav.selectQuiz(quizId);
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
                formatCount={formatCount}
                t={t}
              />

              {activeQuizItem ? (
                <section
                  aria-label={t('quiz.activeQuizAria')}
                  className={`overflow-hidden rounded-2xl border border-[#99F6E4] border-t-4 border-t-[#0F766E] bg-white shadow-xs ${
                    focusMode ? 'mx-auto w-full max-w-4xl lg:col-span-12' : 'lg:col-span-8'
                  }`}
                >
                  <div className="p-6 sm:p-8">
                    <QuizWorkspace
                      key={activeQuizItem.id}
                      quizId={activeQuizItem.id}
                      moduleTitle={activeQuizItem.moduleTitle}
                      canManage={canManage}
                      isStudent={isStudent}
                      refreshVersion={quizRefreshVersion}
                      navigation={{
                        prevItem: nav.prevItem,
                        nextItem: nav.nextItem,
                        onSelectItem: nav.selectItem,
                      }}
                      actions={{
                        onQuizStateChanged: data.refreshQuizzes,
                        onRefreshProgress: data.refreshProgress,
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
                      t={t}
                      formatCount={formatCount}
                      tServer={tServer}
                    />
                  </div>
                </section>
              ) : (
                <CourseLessonPanel
                  courseId={courseId}
                  mediaSession={mediaSession}
                  focusMode={focusMode}
                  activeEntry={activeLessonEntry}
                  prevItem={nav.prevItem}
                  nextItem={nav.nextItem}
                  modulesEmpty={modules.length === 0}
                  canManage={canManage}
                  showCompletion={Boolean(isStudent && data.progressData)}
                  completed={activeLessonEntry ? isLessonCompleted(activeLessonEntry.lessonId) : false}
                  markingComplete={markingComplete}
                  onSelectItem={nav.selectItem}
                  onEditLesson={setEditingLesson}
                  onDeleteLesson={(entry) =>
                    setDeleteTarget({
                      type: 'lesson',
                      id: entry.lessonId,
                      moduleId: entry.moduleId,
                      title: entry.lesson.title,
                    })
                  }
                  onToggleComplete={handleToggleComplete}
                  t={t}
                />
              )}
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
          activeModuleId,
          quizModuleId,
          editingModule,
          editingLesson,
          editingQuiz,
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
          onCloseDelete: () => !deleting && setDeleteTarget(null),
          onModuleCreated: (newMod) => data.setCourse((prev) => appendModuleToCourse(prev, newMod)),
          onLessonCreated: (newLesson, moduleId) => {
            data.setCourse((prev) => appendLessonToCourse(prev, moduleId, newLesson));
            const newId = newLesson._id || newLesson.id;
            if (newId) nav.selectLesson(newId);
          },
          onCourseUpdated: (updated) =>
            data.setCourse((prev) => ({
              ...prev,
              ...updated,
              modules: prev?.modules || updated.modules,
            })),
          onModuleUpdated: (updatedMod) =>
            data.setCourse((prev) => updateModuleInCourse(prev, updatedMod)),
          onLessonUpdated: (updatedLesson) =>
            data.setCourse((prev) => updateLessonInCourse(prev, updatedLesson)),
          onQuizSaved: (savedQuiz, isEdit) => {
            data.refreshQuizzes();
            addToast(
              t(isEdit ? 'quiz.toastUpdated' : 'quiz.toastCreated', { title: savedQuiz?.title || '' }),
              'success'
            );
            if (isEdit) {
              setQuizRefreshVersion((prev) => prev + 1);
            } else {
              const newId = savedQuiz?._id || savedQuiz?.id;
              if (newId) nav.selectQuiz(newId);
            }
          },
          onDeleteConfirm: handleDeleteConfirm,
        }}
        t={t}
      />
    </div>
  );
};
