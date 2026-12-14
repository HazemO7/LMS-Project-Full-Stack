import { useCallback, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

const getEntityId = (entity) => entity?._id || entity?.id || null;

const getModuleRefId = (quiz) => {
  if (!quiz?.module) return null;
  if (typeof quiz.module === 'object') return getEntityId(quiz.module);
  return quiz.module;
};

const compareByOrderThenCreated = (a, b) => {
  const orderDiff = (a?.order ?? 0) - (b?.order ?? 0);
  if (orderDiff !== 0) return orderDiff;
  return String(a?.createdAt || '').localeCompare(String(b?.createdAt || ''));
};

/**
 * Sorts assessments deterministically by order ascending, then createdAt ascending.
 */
export const sortQuizzes = (quizzes = []) => [...quizzes].sort(compareByOrderThenCreated);

const addQuizToGroup = (byModule, courseFinal, quiz) => {
  if (!quiz || typeof quiz !== 'object') return;
  const modId = getModuleRefId(quiz);
  if (!modId) {
    courseFinal.push(quiz);
    return;
  }
  const bucket = byModule.get(modId) || [];
  bucket.push(quiz);
  byModule.set(modId, bucket);
};

/**
 * Groups quizzes into per-module buckets and course-final assessments (module === null).
 */
export const groupQuizzesByModule = (quizzes = []) => {
  const byModule = new Map();
  const courseFinal = [];
  quizzes.forEach((quiz) => addQuizToGroup(byModule, courseFinal, quiz));

  byModule.forEach((bucket, key) => {
    byModule.set(key, sortQuizzes(bucket));
  });

  return { byModule, courseFinal: sortQuizzes(courseFinal) };
};

const toLessonEntry = (lessonObj, mod, moduleId) => {
  if (typeof lessonObj !== 'object' || lessonObj === null) return null;
  const id = getEntityId(lessonObj);
  if (!id) return null;
  return {
    type: 'lesson',
    id,
    lessonId: id,
    lesson: lessonObj,
    title: lessonObj.title,
    moduleId,
    moduleTitle: mod.title,
  };
};

const appendLessonItems = (list, mod, moduleId) => {
  if (!Array.isArray(mod.lesson)) return;
  mod.lesson.forEach((lessonObj) => {
    const entry = toLessonEntry(lessonObj, mod, moduleId);
    if (entry) list.push(entry);
  });
};

const toQuizEntry = (quizObj, moduleId, moduleTitle) => {
  const id = getEntityId(quizObj);
  if (!id) return null;
  return {
    type: 'quiz',
    id,
    quizId: id,
    quiz: quizObj,
    title: quizObj.title,
    moduleId,
    moduleTitle,
  };
};

const appendQuizItems = (list, quizList, moduleId, moduleTitle) => {
  quizList.forEach((quizObj) => {
    const entry = toQuizEntry(quizObj, moduleId, moduleTitle);
    if (entry) list.push(entry);
  });
};

const appendModuleEntries = (list, mod, byModule) => {
  if (typeof mod !== 'object' || mod === null) return;
  const moduleId = getEntityId(mod);
  if (!moduleId) return;
  appendLessonItems(list, mod, moduleId);
  appendQuizItems(list, byModule.get(moduleId) || [], moduleId, mod.title);
};

/**
 * Flattens course modules (Lessons -> Quizzes) followed by Course Final quizzes.
 */
export const flattenCurriculumItems = (modules = [], quizzes = []) => {
  const { byModule, courseFinal } = groupQuizzesByModule(quizzes);
  const items = [];
  modules.forEach((mod) => appendModuleEntries(items, mod, byModule));
  appendQuizItems(items, courseFinal, null, null);
  return items;
};

const isMatchingItem = (item, type, id) => {
  if (item.type !== type) return false;
  return item.id === id;
};

const findItemByTypeAndId = (items, type, id) => {
  if (!id) return null;
  return items.find((item) => isMatchingItem(item, type, id)) || null;
};

const getCompletedLessonSet = (progressData) =>
  new Set(progressData?.lessons?.completedIds || progressData?.completedLessons || []);

const getPassedQuizSet = (progressData) =>
  new Set(progressData?.quizzes?.passedIds || []);

const isItemCompleted = (item, completedLessonSet, passedQuizSet) => {
  if (item.type === 'lesson') return completedLessonSet.has(item.id);
  if (passedQuizSet.has(item.id)) return true;
  return Boolean(item.quiz?.passed);
};

const resolveInitialItem = (items, progressData) => {
  if (items.length === 0) return null;
  const completedLessons = getCompletedLessonSet(progressData);
  const passedQuizzes = getPassedQuizSet(progressData);
  const firstPending = items.find((item) => !isItemCompleted(item, completedLessons, passedQuizzes));
  return firstPending || items[0];
};

const resolveActiveItem = ({ items, urlQuizId, urlLessonId, progressData }) => {
  if (items.length === 0) return null;
  const fromQuiz = findItemByTypeAndId(items, 'quiz', urlQuizId);
  if (fromQuiz) return fromQuiz;
  const fromLesson = findItemByTypeAndId(items, 'lesson', urlLessonId);
  if (fromLesson) return fromLesson;
  return resolveInitialItem(items, progressData);
};

const findActiveIndex = (items, activeItem) => {
  if (!activeItem) return -1;
  return items.findIndex((item) => isMatchingItem(item, activeItem.type, activeItem.id));
};

const getAdjacentItems = (items, activeItem) => {
  const activeIndex = findActiveIndex(items, activeItem);
  if (activeIndex < 0) return { prevItem: null, nextItem: null };
  return {
    prevItem: activeIndex > 0 ? items[activeIndex - 1] : null,
    nextItem: activeIndex < items.length - 1 ? items[activeIndex + 1] : null,
  };
};

const isSupportedItemType = (type) => type === 'lesson' || type === 'quiz';

const getSelectedIdForType = (activeItem, type) =>
  activeItem?.type === type ? activeItem.id : null;

const countByType = (items, type) => items.filter((item) => item.type === type).length;

const hasUrlSelection = (urlQuizId, urlLessonId) => Boolean(urlQuizId) || Boolean(urlLessonId);

const shouldPinAutoSelection = ({ urlQuizId, urlLessonId, activeItem, quizzesLoaded }) => {
  if (hasUrlSelection(urlQuizId, urlLessonId)) return false;
  if (!activeItem) return false;
  if (activeItem.type === 'quiz') return true;
  return Boolean(quizzesLoaded);
};

/**
 * Manages ?lesson= and ?quiz= curriculum selection and unified Prev/Next traversal.
 */
export const useCurriculumNavigation = ({
  modules = [],
  quizzes = [],
  progressData = null,
  quizzesLoaded = true,
}) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlQuizId = searchParams.get('quiz');
  const urlLessonId = searchParams.get('lesson');

  const items = useMemo(() => flattenCurriculumItems(modules, quizzes), [modules, quizzes]);
  const activeItem = resolveActiveItem({ items, urlQuizId, urlLessonId, progressData });

  useEffect(() => {
    if (!shouldPinAutoSelection({ urlQuizId, urlLessonId, activeItem, quizzesLoaded })) return;
    setSearchParams({ [activeItem.type]: activeItem.id }, { replace: true });
  }, [urlQuizId, urlLessonId, activeItem, quizzesLoaded, setSearchParams]);

  const selectItem = useCallback(
    (type, id, shouldScroll = false) => {
      if (id && isSupportedItemType(type)) setSearchParams({ [type]: id }, { replace: true });
      if (shouldScroll) window.scrollTo({ top: 0, behavior: 'smooth' });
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

  const { prevItem, nextItem } = getAdjacentItems(items, activeItem);

  return {
    items,
    activeItem,
    prevItem,
    nextItem,
    selectedLessonId: getSelectedIdForType(activeItem, 'lesson'),
    selectedQuizId: getSelectedIdForType(activeItem, 'quiz'),
    lessonCount: countByType(items, 'lesson'),
    quizCount: countByType(items, 'quiz'),
    selectItem,
    selectLesson,
    selectQuiz,
  };
};
