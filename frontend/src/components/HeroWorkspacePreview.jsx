/**
 * @file Student-first interactive Course Player preview for the landing hero.
 * Uses a single calm tabbed surface (Lesson / Quick quiz / Assignment) with live progress sync
 * and static localized sample data (zero auth API calls).
 */
import React, { useEffect, useState } from 'react';
import {
  ArrowCounterClockwise,
  CheckCircle,
  CheckSquareOffset,
  Circle,
  Pause,
  Play,
  PlayCircle,
  Timer,
  XCircle,
} from '@phosphor-icons/react';
import { useLanguage } from '@/context/LanguageContext';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

const LESSONS_BY_LANG = {
  en: [
    {
      id: 'l1',
      title: 'Semantic HTML Foundations',
      duration: '12:00',
      summary:
        'Structure headings, navigation landmarks, and sections clearly before adding styling.',
      codeHint: '<main>\n  <article>Lesson notes</article>\n</main>',
    },
    {
      id: 'l2',
      title: 'Responsive CSS Grid Layouts',
      duration: '18:00',
      summary:
        'Build clean multi-column pages that adapt naturally across desktop, tablet, and phone.',
      codeHint: '.courses-grid {\n  grid-template-columns: repeat(3, 1fr);\n}',
    },
    {
      id: 'l3',
      title: 'Interactive JavaScript State',
      duration: '15:00',
      summary:
        'Respond to clicks, update completion state, and keep learners oriented at every step.',
      codeHint: 'button.addEventListener("click", markComplete);',
    },
  ],
  ar: [
    {
      id: 'l1',
      title: 'أساسيات HTML الدلالية',
      duration: '12:00',
      summary:
        'تنظيم العناوين والأقسام الأساسية بوضوح لتسهيل القراءة والوصول قبل التنسيق.',
      codeHint: '<main>\n  <article>ملاحظات الدرس</article>\n</main>',
    },
    {
      id: 'l2',
      title: 'تخطيط الشبكات بـ CSS Grid',
      duration: '18:00',
      summary:
        'بناء شبكات أعمدة متجاوبة تتكيّف بسلاسة مع الحاسوب واللوحي والهاتف.',
      codeHint: '.courses-grid {\n  grid-template-columns: repeat(3, 1fr);\n}',
    },
    {
      id: 'l3',
      title: 'إدارة التفاعل بلغة JavaScript',
      duration: '15:00',
      summary:
        'التفاعل مع نقرات المستخدم وحفظ حالة إكمال كل درس لمتابعة التقدّم بدقة.',
      codeHint: 'button.addEventListener("click", markComplete);',
    },
  ],
};

const QUIZ_OPTIONS = [
  { id: 'a', code: 'grid-template-columns' },
  { id: 'b', code: 'display-columns' },
  { id: 'c', code: 'flex-direction' },
];

const TASKS_BY_LANG = {
  en: [
    { id: 't1', label: 'Create a 3-column course grid layout' },
    { id: 't2', label: 'Make the grid collapse to 1 column on mobile' },
    { id: 't3', label: 'Add clear spacing between lesson cards' },
  ],
  ar: [
    { id: 't1', label: 'إنشاء شبكة كورسات من 3 أعمدة باستخدام CSS Grid' },
    { id: 't2', label: 'تحويل الشبكة إلى عمود واحد على شاشة الهاتف' },
    { id: 't3', label: 'إضافة مسافات واضحة ومتوازنة بين البطاقات' },
  ],
};

const INITIAL_SECONDS = 300;
const TAB_TRIGGER_CLASS = 'cursor-pointer gap-1.5 text-xs sm:text-sm';

const formatClock = (totalSeconds) => {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

const PreviewCourseHeader = ({ doneSteps, totalSteps, percentage, t }) => (
  <div className="border-b border-mountain bg-recessed/55 px-4 py-3.5 sm:px-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full bg-gold-bright" />
        <h3 className="truncate font-display text-sm font-bold leading-snug text-ink sm:text-base">
          {t('preview.courseTitle')}
        </h3>
      </div>
      <span
        aria-live="polite"
        className="rounded-xs border border-success-border bg-success-bg px-2.5 py-0.5 font-mono-tabular text-xs font-semibold text-success"
      >
        {t('preview.progress', { done: doneSteps, total: totalSteps, pct: percentage })}
      </span>
    </div>
    <Progress
      value={percentage}
      aria-label={t('preview.aria')}
      className="mt-2.5 h-1.5"
      indicatorClassName="bg-success"
    />
  </div>
);

const LessonRowIcon = ({ isDone, isActive }) => {
  if (isDone) {
    return <CheckCircle size={15} weight="fill" aria-hidden="true" className="shrink-0 text-success" />;
  }
  if (isActive) {
    return (
      <PlayCircle
        size={15}
        weight="fill"
        aria-hidden="true"
        className="shrink-0 text-cobalt dark:text-cobalt-ink"
      />
    );
  }
  return <Circle size={15} aria-hidden="true" className="shrink-0 text-ink-muted" />;
};

const LessonSyllabusRail = ({ lessons, activeLessonId, lessonDoneIds, onSelectLesson, t }) => (
  <div className="border-b border-mountain bg-recessed/35 p-3.5 sm:col-span-5 sm:border-e sm:border-b-0">
    <p className="mb-2.5 text-xs font-semibold text-ink-muted">{t('preview.moduleLessons')}</p>
    <div className="space-y-1.5" role="group" aria-label={t('preview.syllabus')}>
      {lessons.map((lesson) => {
        const isActive = lesson.id === activeLessonId;
        const isDone = lessonDoneIds.includes(lesson.id);
        return (
          <button
            key={lesson.id}
            type="button"
            aria-current={isActive ? 'true' : undefined}
            onClick={() => onSelectLesson(lesson.id)}
            className={cn(
              'flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-sm border px-3 py-2 text-start text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt dark:focus-visible:outline-cobalt-ink',
              isActive
                ? 'border-cobalt/50 bg-cobalt-soft/60 font-semibold text-cobalt-ink shadow-[0_1px_2px_rgba(15,23,42,0.06)] dark:bg-cobalt-soft'
                : 'border-transparent bg-transparent text-ink-secondary hover:border-mountain hover:bg-surface/80 hover:text-ink dark:hover:bg-elevated/60'
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              <LessonRowIcon isDone={isDone} isActive={isActive} />
              <span className="truncate">{lesson.title}</span>
            </span>
            <span className="shrink-0 font-mono-tabular text-xs text-ink-muted">
              {lesson.duration}
            </span>
          </button>
        );
      })}
    </div>
  </div>
);

const LessonStagePanel = ({ activeLesson, isLessonDone, onToggleDone, onTryQuiz, t }) => (
  <div className="flex flex-col justify-between gap-4 p-4 sm:col-span-7 sm:p-5">
    <div className="space-y-3">
      <div className="rounded-md border border-[#1E3A8A]/60 bg-[#0F234B] p-4 text-[#F8FAFC] dark:border-mountain dark:bg-[#070D1A]">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-xs border border-[#FBBF24]/40 bg-[#FBBF24]/15 px-2 py-0.5 text-xs font-medium text-[#FDE68A]">
            <Play size={11} weight="fill" aria-hidden="true" />
            {t('preview.interactiveLesson')}
          </span>
          <span className="font-mono-tabular text-xs text-[#CBD5E1]">{activeLesson.duration}</span>
        </div>
        <h4 className="mt-3 font-display text-base font-bold leading-snug text-[#F8FAFC]">
          {activeLesson.title}
        </h4>
        <pre
          dir="ltr"
          className="mt-3 overflow-x-auto rounded-sm border border-[#1E3A8A]/70 bg-[#0A1836] px-3 py-2.5 text-left font-mono-tabular text-xs leading-relaxed text-[#E2E8F0] dark:border-mountain dark:bg-[#0B1120]"
        >
          <code>{activeLesson.codeHint}</code>
        </pre>
      </div>
      <p className="text-xs leading-relaxed text-ink-secondary sm:text-sm">
        {activeLesson.summary}
      </p>
    </div>

    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
      <Button
        type="button"
        variant={isLessonDone ? 'outline' : 'default'}
        size="sm"
        aria-pressed={isLessonDone}
        onClick={() => onToggleDone(activeLesson.id)}
        className={cn(
          'min-h-11 flex-1 justify-center sm:min-h-9 sm:flex-initial',
          isLessonDone && 'border-success-border bg-success-bg text-success hover:brightness-95'
        )}
      >
        {isLessonDone ? (
          <>
            <CheckCircle size={15} weight="fill" aria-hidden="true" />
            {t('preview.completed')}
          </>
        ) : (
          <>
            <Circle size={15} aria-hidden="true" />
            {t('preview.markComplete')}
          </>
        )}
      </Button>
      <Button
        type="button"
        variant="accent"
        size="sm"
        onClick={onTryQuiz}
        className="min-h-11 flex-1 justify-center sm:min-h-9 sm:flex-initial"
      >
        {t('preview.tryQuizCta')}
      </Button>
    </div>
  </div>
);

const getQuizFeedbackState = ({ isQuizCorrect, selectedOption, secondsLeft, t }) => {
  if (isQuizCorrect) return { tone: 'text-success', text: t('ribbon.quizCorrect') };
  if (selectedOption) return { tone: 'text-danger', text: t('ribbon.quizWrong') };
  if (secondsLeft === 0) return { tone: 'text-warning', text: t('preview.timerEnded') };
  return { tone: 'text-ink-secondary', text: t('preview.quizPrompt') };
};

const QuizPreviewTab = ({
  selectedOption,
  isQuizCorrect,
  secondsLeft,
  timerRunning,
  onToggleTimer,
  onResetTimer,
  onSelectOption,
  t,
}) => {
  const feedback = getQuizFeedbackState({ isQuizCorrect, selectedOption, secondsLeft, t });

  return (
    <TabsContent value="quiz" className="mt-0 flex min-h-[352px] flex-col p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-cobalt-ink">
          <Timer size={15} weight="duotone" aria-hidden="true" />
          {t('ribbon.quizFacet')}
        </span>
        <div className="inline-flex items-center gap-1.5">
          <span className="rounded-sm border border-valley-line bg-cobalt-soft px-2.5 py-1 font-mono-tabular text-xs font-semibold text-cobalt-ink">
            {formatClock(secondsLeft)}
          </span>
          <button
            type="button"
            onClick={onToggleTimer}
            aria-label={timerRunning ? t('ribbon.pauseTimer') : t('ribbon.startTimer')}
            title={timerRunning ? t('ribbon.pauseTimer') : t('ribbon.startTimer')}
            className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-sm border border-strong bg-surface text-ink transition-colors hover:bg-recessed focus-visible:outline-2 focus-visible:outline-cobalt sm:h-9 sm:w-9 dark:focus-visible:outline-cobalt-ink"
          >
            {timerRunning ? (
              <Pause size={14} weight="fill" aria-hidden="true" />
            ) : (
              <Play size={14} weight="fill" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={onResetTimer}
            aria-label={t('ribbon.resetTimer')}
            title={t('ribbon.resetTimer')}
            className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-sm border border-strong bg-surface text-ink transition-colors hover:bg-recessed focus-visible:outline-2 focus-visible:outline-cobalt sm:h-9 sm:w-9 dark:focus-visible:outline-cobalt-ink"
          >
            <ArrowCounterClockwise size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      <h4
        id="preview-quiz-question"
        className="mt-4 font-display text-sm font-bold leading-snug text-ink sm:text-base"
      >
        {t('ribbon.quizQuestion')}
      </h4>

      <div role="radiogroup" aria-labelledby="preview-quiz-question" className="mt-3.5 space-y-2">
        {QUIZ_OPTIONS.map((opt) => {
          const selected = selectedOption === opt.id;
          const isCorrectPick = selected && opt.id === 'a';
          const isWrongPick = selected && opt.id !== 'a';
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onSelectOption(opt.id)}
              className={cn(
                'flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-sm border px-3.5 py-2.5 text-start text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-cobalt sm:text-sm dark:focus-visible:outline-cobalt-ink',
                isCorrectPick
                  ? 'border-success bg-success-bg font-semibold text-success'
                  : isWrongPick
                    ? 'border-danger bg-danger-bg font-semibold text-danger'
                    : 'border-strong bg-surface text-ink hover:border-cobalt/50 hover:bg-recessed dark:hover:bg-elevated'
              )}
            >
              <bdi dir="ltr" className="font-mono font-semibold">
                {opt.code}
              </bdi>
              {isCorrectPick && (
                <CheckCircle size={16} weight="fill" aria-hidden="true" className="shrink-0 text-success" />
              )}
              {isWrongPick && (
                <XCircle size={16} weight="fill" aria-hidden="true" className="shrink-0 text-danger" />
              )}
            </button>
          );
        })}
      </div>

      <p aria-live="polite" className={cn('mt-auto min-h-6 border-t border-mountain pt-3 text-xs font-medium leading-snug', feedback.tone)}>
        {feedback.text}
      </p>
    </TabsContent>
  );
};

const AssignmentPreviewTab = ({ tasks, checkedTaskIds, onToggleTask, t }) => (
  <TabsContent value="assignment" className="mt-0 flex min-h-[352px] flex-col p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
        <CheckSquareOffset size={15} weight="duotone" aria-hidden="true" className="text-gold-ink dark:text-gold-bright" />
        {t('ribbon.tasksFacet')}
      </span>
      <span className="text-xs font-semibold tabular-nums text-ink-secondary">
        {t('ribbon.tasksProgress', { done: checkedTaskIds.length, total: tasks.length })}
      </span>
    </div>

    <div className="mt-3.5 space-y-2.5">
      {tasks.map((task) => {
        const checked = checkedTaskIds.includes(task.id);
        return (
          <label
            key={task.id}
            className={cn(
              'flex min-h-11 cursor-pointer items-center gap-3 rounded-sm border px-3.5 py-2.5 text-xs transition-colors sm:text-sm',
              checked
                ? 'border-gold-deep/60 bg-gold-soft text-ink dark:border-gold/50 dark:bg-gold-soft'
                : 'border-strong bg-surface text-ink-secondary hover:border-cobalt/40 hover:bg-recessed hover:text-ink dark:hover:bg-elevated'
            )}
          >
            <input
              id={`hero-rubric-${task.id}`}
              name={`hero-rubric-${task.id}`}
              type="checkbox"
              checked={checked}
              onChange={() => onToggleTask(task.id)}
              className="h-4 w-4 shrink-0 cursor-pointer rounded-xs border border-strong accent-gold-deep"
            />
            <span className={cn('leading-snug', checked && 'font-semibold text-ink')}>
              {task.label}
            </span>
          </label>
        );
      })}
    </div>

    <p className="mt-auto border-t border-mountain pt-3 text-xs leading-snug text-ink-secondary">
      {t('ribbon.tasksHint')}
    </p>
  </TabsContent>
);

export const HeroWorkspacePreview = () => {
  const { lang, t } = useLanguage();
  const lessons = LESSONS_BY_LANG[lang] || LESSONS_BY_LANG.en;
  const tasks = TASKS_BY_LANG[lang] || TASKS_BY_LANG.en;

  const [activeTab, setActiveTab] = useState('lesson');
  const [activeLessonId, setActiveLessonId] = useState('l2');
  const [lessonDoneIds, setLessonDoneIds] = useState(['l1']);
  const [selectedOption, setSelectedOption] = useState(null);
  const [checkedTaskIds, setCheckedTaskIds] = useState(['t1']);
  const [secondsLeft, setSecondsLeft] = useState(INITIAL_SECONDS);
  const [timerRunning, setTimerRunning] = useState(false);

  useEffect(() => {
    if (!timerRunning) return undefined;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const activeLesson = lessons.find((l) => l.id === activeLessonId) || lessons[0];
  const isLessonDone = lessonDoneIds.includes(activeLesson.id);
  const isQuizCorrect = selectedOption === 'a';
  const doneSteps = lessonDoneIds.length + (isQuizCorrect ? 1 : 0) + checkedTaskIds.length;
  const totalSteps = lessons.length + 1 + tasks.length;
  const percentage = Math.round((doneSteps / totalSteps) * 100);

  const toggleId = (setter, id) =>
    setter((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));

  const handleSelectOption = (optionId) => {
    setSelectedOption(optionId);
    if (optionId === 'a' && timerRunning) setTimerRunning(false);
  };

  return (
    <section aria-label={t('preview.aria')} className="w-full">
      <h2 className="sr-only">{t('preview.aria')}</h2>

      <div className="overflow-hidden rounded-md border border-mountain bg-surface text-ink shadow-[var(--shadow-sheet-sm)]">
        <PreviewCourseHeader
          doneSteps={doneSteps}
          totalSteps={totalSteps}
          percentage={percentage}
          t={t}
        />

        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <div className="border-b border-mountain bg-surface px-3 py-2 sm:px-4">
            <TabsList className="grid w-full grid-cols-3 bg-recessed">
              <TabsTrigger value="lesson" className={TAB_TRIGGER_CLASS}>
                <PlayCircle size={15} weight="duotone" aria-hidden="true" />
                {t('preview.tabLesson')}
              </TabsTrigger>
              <TabsTrigger value="quiz" className={TAB_TRIGGER_CLASS}>
                <Timer size={15} weight="duotone" aria-hidden="true" />
                {t('preview.tabQuiz')}
              </TabsTrigger>
              <TabsTrigger value="assignment" className={TAB_TRIGGER_CLASS}>
                <CheckSquareOffset size={15} weight="duotone" aria-hidden="true" />
                {t('preview.tabAssignment')}
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="lesson" className="mt-0 min-h-[352px]">
            <div className="grid min-h-[352px] grid-cols-1 sm:grid-cols-12">
              <LessonSyllabusRail
                lessons={lessons}
                activeLessonId={activeLesson.id}
                lessonDoneIds={lessonDoneIds}
                onSelectLesson={setActiveLessonId}
                t={t}
              />
              <LessonStagePanel
                activeLesson={activeLesson}
                isLessonDone={isLessonDone}
                onToggleDone={(id) => toggleId(setLessonDoneIds, id)}
                onTryQuiz={() => setActiveTab('quiz')}
                t={t}
              />
            </div>
          </TabsContent>

          <QuizPreviewTab
            selectedOption={selectedOption}
            isQuizCorrect={isQuizCorrect}
            secondsLeft={secondsLeft}
            timerRunning={timerRunning}
            onToggleTimer={() => setTimerRunning((prev) => !prev)}
            onResetTimer={() => {
              setTimerRunning(false);
              setSecondsLeft(INITIAL_SECONDS);
            }}
            onSelectOption={handleSelectOption}
            t={t}
          />

          <AssignmentPreviewTab
            tasks={tasks}
            checkedTaskIds={checkedTaskIds}
            onToggleTask={(id) => toggleId(setCheckedTaskIds, id)}
            t={t}
          />
        </Tabs>
      </div>
    </section>
  );
};
