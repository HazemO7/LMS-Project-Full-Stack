import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

const getEntityId = (entity) => entity?._id || entity?.id || null;

const getModuleRefId = (quiz) => {
  if (!quiz?.module) return null;
  if (typeof quiz.module === 'object') return getEntityId(quiz.module);
  return quiz.module;
};

/**
 * Sorts assessments deterministically by order ascending, then createdAt ascending.
 */
export const sortQuizzes = (quizzes = []) =>
  [...quizzes].sort((a, b) => {
    const orderDiff = (a?.order ?? 0) - (b?.order ?? 0);
    if (orderDiff !== 0) return orderDiff;
    return String(a?.createdAt || '').localeCompare(String(b?.createdAt || ''));
  });

/**
 * Groups quizzes into per-module buckets and course-final assessments (module === null).
 */
export const groupQuizzesByModule = (quizzes = []) => {
  const byModule = new Map();
  const courseFinal = [];

  quizzes.forEach((quiz) => {
    if (!quiz || typeof quiz !== 'object') return;
    const modId = getModuleRefId(quiz);
    if (!modId) {
      courseFinal.push(quiz);
      return;
    }
    if (!byModule.has(modId)) byModule.set(modId, []);
    byModule.get(modId).push(quiz);
  });

  byModule.forEach((bucket, key) => {
    byModule.set(key, sortQuizzes(bucket));
  });

  return {
    byModule,
    courseFinal: sortQuizzes(courseFinal),
  };
};

const appendLessonItems = (list, mod, moduleId) => {
  if (!Array.isArray(mod.lesson)) return;
  mod.lesson.forEach((lessonObj) => {
    if (typeof lessonObj !== 'object' || lessonObj === null) return;
    const id = getEntityId(lessonObj);
    if (!id) return;
    list.push({
      type: 'lesson',
      id,
      lessonId: id,
      lesson: lessonObj,
      title: lessonObj.title,
      moduleId,
      moduleTitle: mod.title,
    });
  });
};

const appendQuizItems = (list, quizList, moduleId, moduleTitle) => {
  quizList.forEach((quizObj) => {
    const id = getEntityId(quizObj);
    if (!id) return;
    list.push({
      type: 'quiz',
      id,
      quizId: id,
      quiz: quizObj,
      title: quizObj.title,
      moduleId,
      moduleTitle,
    });
  });
};

/**
 * Flattens course modules (Lessons -> Quizzes) followed by Course Final quizzes.
 */
export const flattenCurriculumItems = (modules = [], quizzes = []) => {
  const { byModule, courseFinal } = groupQuizzesByModule(quizzes);
  const items = [];

  modules.forEach((mod) => {
    if (typeof mod !== 'object' || mod === null) return;
    const moduleId = getEntityId(mod);
    if (!moduleId) return;
    appendLessonItems(items, mod, moduleId);
    appendQuizItems(items, byModule.get(moduleId) || [], moduleId, mod.title);
  });

  appendQuizItems(items, courseFinal, null, null);
  return items;
};

const isItemCompleted = (item, completedLessonSet, passedQuizSet) => {
  if (item.type === 'lesson') return completedLessonSet.has(item.id);
  return passedQuizSet.has(item.id) || Boolean(item.quiz?.passed);
};

const resolveInitialItem = (items, progressData) => {
  if (items.length === 0) return null;
  const completedLessonSet = new Set(
    progressData?.lessons?.completedIds || progressData?.completedLessons || []
  );
  const passedQuizSet = new Set(progressData?.quizzes?.passedIds || []);
  return items.find((item) => !isItemCompleted(item, completedLessonSet, passedQuizSet)) || items[0];
};

const resolveActiveItem = ({ items, urlQuizId, urlLessonId, progressData }) => {
  if (items.length === 0) return null;
  if (urlQuizId) {
    const matchedQuiz = items.find((item) => item.type === 'quiz' && item.id === urlQuizId);
    if (matchedQuiz) return matchedQuiz;
  }
  if (urlLessonId) {
    const matchedLesson = items.find((item) => item.type === 'lesson' && item.id === urlLessonId);
    if (matchedLesson) return matchedLesson;
  }
  return resolveInitialItem(items, progressData);
};

/**
 * Manages ?lesson= and ?quiz= curriculum selection and unified Prev/Next traversal.
 */
export const useCurriculumNavigation = ({ modules = [], quizzes = [], progressData = null }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlQuizId = searchParams.get('quiz');
  const urlLessonId = searchParams.get('lesson');

  const items = useMemo(() => flattenCurriculumItems(modules, quizzes), [modules, quizzes]);

  const selectItem = useCallback(
    (type, id, shouldScroll = false) => {
      if (id && (type === 'lesson' || type === 'quiz')) {
        setSearchParams({ [type]: id }, { replace: true });
      }
      if (shouldScroll) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [setSearchParams]
  );

  const selectLesson = useCallback(
    (lessonId, shouldScroll = false) => selectItem('lesson', lessonId, shouldScroll),
    [selectItem]
  );

  const selectQuiz = useCallback(
    (quizId, shouldScroll = false) => selectItem('quiz', quizId, shouldScroll),
    [selectItem]
  );

  const activeItem = resolveActiveItem({ items, urlQuizId, urlLessonId, progressData });
  const activeIndex = activeItem
    ? items.findIndex((item) => item.type === activeItem.type && item.id === activeItem.id)
    : -1;
  const prevItem = activeIndex > 0 ? items[activeIndex - 1] : null;
  const nextItem = activeIndex >= 0 && activeIndex < items.length - 1 ? items[activeIndex + 1] : null;

  const lessonCount = items.filter((item) => item.type === 'lesson').length;
  const quizCount = items.filter((item) => item.type === 'quiz').length;

  return {
    items,
    activeItem,
    prevItem,
    nextItem,
    selectedLessonId: activeItem?.type === 'lesson' ? activeItem.id : null,
    selectedQuizId: activeItem?.type === 'quiz' ? activeItem.id : null,
    lessonCount,
    quizCount,
    selectItem,
    selectLesson,
    selectQuiz,
  };
};
