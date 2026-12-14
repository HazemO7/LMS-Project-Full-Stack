import React from 'react';
import {
  CheckCircle,
  Clock,
  GraduationCap,
  ListChecks,
  PencilSimple,
  Plus,
  Trash,
} from '@phosphor-icons/react';
import { ModuleLessonsList } from './SyllabusLessonList';
import { groupQuizzesByModule } from './useCurriculumNavigation';

const getVisibilityClass = (focusMode, mobileSyllabusOpen) => {
  const mobileDisplay = mobileSyllabusOpen ? 'block' : 'hidden';
  if (focusMode) {
    return `${mobileDisplay} lg:hidden`;
  }
  return `${mobileDisplay} lg:sticky lg:top-20 lg:col-span-4 lg:block`;
};

const getEntityId = (entity, fallback) => entity._id || entity.id || fallback;

const countCompletedInModule = ({ lessons, moduleQuizzes, isLessonCompleted, isQuizPassed }) => {
  const doneLessons = lessons.filter((l) => typeof l === 'object' && isLessonCompleted(l._id || l.id)).length;
  const doneQuizzes = moduleQuizzes.filter((q) => isQuizPassed(q._id || q.id) || q.passed).length;
  return doneLessons + doneQuizzes;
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

const ModuleHeaderDetails = ({ description, mId, canManage, onAddLesson, onAddQuiz, t }) => (
  <>
    {description && (
      <p className="mt-1.5 text-xs leading-relaxed text-[#335C5D]">
        <bdi>{description}</bdi>
      </p>
    )}
    {canManage && (
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onAddLesson(mId)}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-[#0F766E] hover:bg-white/70 hover:text-[#D97706] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
        >
          <Plus size={14} weight="bold" aria-hidden="true" />
          {t('player.addLesson')}
        </button>
        <button
          type="button"
          onClick={() => onAddQuiz(mId)}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-[#0F766E] hover:bg-white/70 hover:text-[#D97706] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
        >
          <Plus size={14} weight="bold" aria-hidden="true" />
          {t('quiz.addQuizBtn')}
        </button>
      </div>
    )}
  </>
);

const QuizStatusIcon = ({ passed, inProgress, active }) => {
  if (passed) {
    return (
      <CheckCircle
        size={17}
        weight="fill"
        aria-hidden="true"
        className="mt-0.5 shrink-0 text-[#059669]"
      />
    );
  }
  if (inProgress) {
    return (
      <Clock
        size={16}
        weight="fill"
        aria-hidden="true"
        className="mt-0.5 shrink-0 text-[#D97706]"
      />
    );
  }
  return (
    <ListChecks
      size={16}
      weight={active ? 'fill' : 'regular'}
      aria-hidden="true"
      className={`mt-0.5 shrink-0 ${active ? 'text-[#D97706]' : 'text-[#0D9488]'}`}
    />
  );
};

const QuizStatusBadge = ({ quiz, canManage, isStudent, t }) => {
  if (canManage && !quiz.isPublished) {
    return (
      <span className="rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-semibold text-[#92400E]">
        {t('courseStatus.draft')}
      </span>
    );
  }
  if (!isStudent) return null;
  if (quiz.hasInProgressAttempt) {
    return (
      <span className="rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-semibold text-[#92400E]">
        {t('quiz.inProgressBadge')}
      </span>
    );
  }
  if (quiz.bestPercentage !== null && quiz.bestPercentage !== undefined) {
    return (
      <span
        dir="ltr"
        className="font-mono-tabular rounded bg-[#CCFBF1] px-1.5 py-0.5 text-[10px] font-semibold text-[#0F766E]"
      >
        {quiz.bestPercentage}%
      </span>
    );
  }
  return null;
};

const QuizMetaLine = ({ quiz, canManage, isStudent, formatCount, t }) => {
  const questionLabel = formatCount(quiz.questionCount ?? 0, 'question');
  const timeLabel = quiz.timeLimitMinutes
    ? formatCount(quiz.timeLimitMinutes, 'minute')
    : t('quiz.untimedShort');

  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#4A6F70]">
      <span>{questionLabel}</span>
      <span aria-hidden="true">·</span>
      <span>{timeLabel}</span>
      <QuizStatusBadge quiz={quiz} canManage={canManage} isStudent={isStudent} t={t} />
    </div>
  );
};

const QuizListItem = ({
  quiz,
  selectedQuizId,
  passed,
  canManage,
  isStudent,
  onSelectQuiz,
  formatCount,
  t,
}) => {
  const qId = quiz._id || quiz.id;
  const active = qId === selectedQuizId;
  const buttonStyle = active
    ? 'border-s-4 border-s-[#0F766E] bg-[#CCFBF1]/60 text-[#0B3B3C]'
    : 'bg-white text-[#335C5D] hover:bg-[#F0FDFA]';

  return (
    <li>
      <button
        type="button"
        onClick={() => onSelectQuiz(qId)}
        className={`flex min-h-[48px] w-full items-start gap-2.5 px-4 py-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0D9488] ${buttonStyle}`}
      >
        <QuizStatusIcon
          passed={passed}
          inProgress={Boolean(isStudent && quiz.hasInProgressAttempt)}
          active={active}
        />
        <div className="min-w-0 flex-1 text-start">
          <p className={`text-sm leading-snug ${active ? 'font-semibold text-[#0B3B3C]' : 'font-medium'}`}>
            <bdi>{quiz.title}</bdi>
          </p>
          <QuizMetaLine
            quiz={quiz}
            canManage={canManage}
            isStudent={isStudent}
            formatCount={formatCount}
            t={t}
          />
        </div>
      </button>
    </li>
  );
};

const SidebarQuizzesSubsection = ({
  quizzes,
  selectedQuizId,
  isQuizPassed,
  canManage,
  isStudent,
  onSelectQuiz,
  onAddQuiz,
  moduleId,
  formatCount,
  t,
}) => {
  if (quizzes.length === 0 && !canManage) return null;

  return (
    <div className="border-t border-[#CCFBF1]">
      <div className="flex items-center justify-between bg-[#F0FDFA] px-4 py-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-[#0F766E]">
          {t('quiz.sectionLabel')}
        </span>
        {canManage && (
          <button
            type="button"
            onClick={() => onAddQuiz(moduleId)}
            className="inline-flex min-h-[32px] items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold text-[#0F766E] hover:bg-white hover:text-[#D97706] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
          >
            <Plus size={12} weight="bold" aria-hidden="true" />
            {t('quiz.addQuizShort')}
          </button>
        )}
      </div>

      {quizzes.length === 0 ? (
        <p className="px-4 py-2.5 text-xs text-[#4A6F70]">{t('quiz.noneInSection')}</p>
      ) : (
        <ul className="divide-y divide-[#CCFBF1]">
          {quizzes.map((quiz) => {
            const qId = quiz._id || quiz.id;
            return (
              <QuizListItem
                key={qId}
                quiz={quiz}
                selectedQuizId={selectedQuizId}
                passed={Boolean(isQuizPassed(qId) || quiz.passed)}
                canManage={canManage}
                isStudent={isStudent}
                onSelectQuiz={onSelectQuiz}
                formatCount={formatCount}
                t={t}
              />
            );
          })}
        </ul>
      )}
    </div>
  );
};

const ModuleCard = ({
  mod,
  mIdx,
  moduleQuizzes,
  showModuleProgress,
  canManage,
  isStudent,
  selectedLessonId,
  selectedQuizId,
  isLessonCompleted,
  isQuizPassed,
  onSelectLesson,
  onSelectQuiz,
  onEditModule,
  onDeleteModule,
  onAddLesson,
  onAddQuiz,
  formatCount,
  t,
}) => {
  if (typeof mod === 'string') {
    return (
      <div className="rounded-xl border border-[#99F6E4] bg-white p-3 text-xs text-[#335C5D]">
        Module ID: {mod}
      </div>
    );
  }

  const mId = getEntityId(mod, mIdx);
  const lessons = Array.isArray(mod.lesson) ? mod.lesson : [];
  const totalItems = lessons.length + moduleQuizzes.length;
  const showProgress = showModuleProgress && totalItems > 0;
  const doneInMod = showProgress
    ? countCompletedInModule({ lessons, moduleQuizzes, isLessonCompleted, isQuizPassed })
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
          t={t}
        />
      </div>

      {lessons.length > 0 && moduleQuizzes.length > 0 && (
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
    </div>
  );
};

const CourseFinalAssessmentsCard = ({
  quizzes,
  selectedQuizId,
  isQuizPassed,
  canManage,
  isStudent,
  onSelectQuiz,
  onAddQuiz,
  formatCount,
  t,
}) => {
  if (quizzes.length === 0 && !canManage) return null;

  return (
    <div className="overflow-hidden rounded-xl border border-[#99F6E4] bg-white shadow-xs">
      <div className="flex items-center justify-between border-b border-[#CCFBF1] bg-[#E6F7F5] px-4 py-3 text-start">
        <div className="flex items-center gap-2">
          <GraduationCap size={17} weight="duotone" aria-hidden="true" className="text-[#0F766E]" />
          <h3 className="font-display text-sm font-semibold text-[#0D2E2F]">
            {t('quiz.courseFinalTitle')}
          </h3>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => onAddQuiz(null)}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-white/80 px-2.5 py-1 text-xs font-semibold text-[#0F766E] hover:bg-white hover:text-[#D97706] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
          >
            <Plus size={13} weight="bold" aria-hidden="true" />
            {t('quiz.addQuizShort')}
          </button>
        )}
      </div>

      {quizzes.length === 0 ? (
        <p className="px-4 py-3 text-xs text-[#4A6F70]">{t('quiz.noFinalAssessments')}</p>
      ) : (
        <ul className="divide-y divide-[#CCFBF1]">
          {quizzes.map((quiz) => {
            const qId = quiz._id || quiz.id;
            return (
              <QuizListItem
                key={qId}
                quiz={quiz}
                selectedQuizId={selectedQuizId}
                passed={Boolean(isQuizPassed(qId) || quiz.passed)}
                canManage={canManage}
                isStudent={isStudent}
                onSelectQuiz={onSelectQuiz}
                formatCount={formatCount}
                t={t}
              />
            );
          })}
        </ul>
      )}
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

export const CourseSyllabusSidebar = ({
  modules,
  quizzes = [],
  flattenedCount,
  canManage,
  isStudent,
  hasProgress,
  focusMode = false,
  selectedLessonId,
  selectedQuizId = null,
  isLessonCompleted,
  isQuizPassed = () => false,
  mobileSyllabusOpen,
  onSelectLesson,
  onSelectQuiz,
  onAddModule,
  onEditModule,
  onDeleteModule,
  onAddLesson,
  onAddQuiz,
  formatCount,
  t,
}) => {
  const showModuleProgress = Boolean(isStudent && hasProgress);
  const visibilityClass = getVisibilityClass(focusMode, mobileSyllabusOpen);
  const { byModule, courseFinal } = groupQuizzesByModule(quizzes);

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
          {formatCount(modules.length, 'module')} · {formatCount(flattenedCount, 'lesson')}
          {quizzes.length > 0 ? ` · ${formatCount(quizzes.length, 'quiz')}` : ''}
        </span>
      </div>

      <div className="space-y-4">
        {modules.length === 0 && (canManage || courseFinal.length === 0) && (
          <EmptyModulesState canManage={canManage} onAddModule={onAddModule} t={t} />
        )}
        {modules.length > 0 &&
          modules.map((mod, mIdx) => {
            const mId = typeof mod === 'string' ? mod : getEntityId(mod, mIdx);
            return (
              <ModuleCard
                key={mId}
                mod={mod}
                mIdx={mIdx}
                moduleQuizzes={byModule.get(mId) || []}
                showModuleProgress={showModuleProgress}
                canManage={canManage}
                isStudent={isStudent}
                selectedLessonId={selectedLessonId}
                selectedQuizId={selectedQuizId}
                isLessonCompleted={isLessonCompleted}
                isQuizPassed={isQuizPassed}
                onSelectLesson={onSelectLesson}
                onSelectQuiz={onSelectQuiz}
                onEditModule={onEditModule}
                onDeleteModule={onDeleteModule}
                onAddLesson={onAddLesson}
                onAddQuiz={onAddQuiz}
                formatCount={formatCount}
                t={t}
              />
            );
          })}

        <CourseFinalAssessmentsCard
          quizzes={courseFinal}
          selectedQuizId={selectedQuizId}
          isQuizPassed={isQuizPassed}
          canManage={canManage}
          isStudent={isStudent}
          onSelectQuiz={onSelectQuiz}
          onAddQuiz={onAddQuiz}
          formatCount={formatCount}
          t={t}
        />
      </div>
    </aside>
  );
};
