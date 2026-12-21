/**
 * @file Deterministic assessment sorting/grouping, curriculum flattening, and URL-synced player navigation.
 */

import { useCallback, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

const SUPPORTED_ITEM_TYPES = new Set(['lesson', 'quiz', 'assignment']);

const getEntityId = (entity) => entity?._id || entity?.id || null;

const getModuleRefId = (item) => {
  if (!item?.module) return null;
  if (typeof item.module === 'object') return getEntityId(item.module);
  return item.module;
};

const getSortOrder = (item) => (item?.order ?? 0);
const getCreatedTimestamp = (item) => String(item?.createdAt || '');

const compareByOrderThenCreated = (a, b) => {
  const orderDiff = getSortOrder(a) - getSortOrder(b);
  if (orderDiff !== 0) return orderDiff;
  return getCreatedTimestamp(a).localeCompare(getCreatedTimestamp(b));
};

/**
 * Sorts quizzes deterministically by order ascending, then createdAt ascending.
 *
 * @param {Array<object>} [quizzes=[]] Unsorted quiz list.
 * @returns {Array<object>} New sorted array of quizzes.
 */
export const sortQuizzes = (quizzes = []) => [...quizzes].sort(compareByOrderThenCreated);

/**
 * Sorts assignments deterministically by order ascending, then createdAt ascending.
 *
 * @param {Array<object>} [assignments=[]] Unsorted assignment list.
 * @returns {Array<object>} New sorted array of assignments.
 */
export const sortAssignments = (assignments = []) => [...assignments].sort(compareByOrderThenCreated);

const addAssessmentToGroup = (byModule, courseFinal, item) => {
  if (!item || typeof item !== 'object') return;
  const modId = getModuleRefId(item);
  if (!modId) {
    courseFinal.push(item);
    return;
  }
  const bucket = byModule.get(modId) || [];
  bucket.push(item);
  byModule.set(modId, bucket);
};

const groupAssessmentsByModule = (items = []) => {
  const byModule = new Map();
  const courseFinal = [];
  items.forEach((item) => addAssessmentToGroup(byModule, courseFinal, item));

  byModule.forEach((bucket, key) => {
    byModule.set(key, sortQuizzes(bucket));
  });

  return { byModule, courseFinal: sortQuizzes(courseFinal) };
};

/**
 * Groups quizzes into per-module buckets and course-final assessments (`module === null`), each sorted by order and creation time.
 *
 * @param {Array<object>} [quizzes=[]] Course quizzes.
 * @returns {{ byModule: Map<string, Array<object>>, courseFinal: Array<object> }} Grouped quiz buckets.
 */
export const groupQuizzesByModule = (quizzes = []) => groupAssessmentsByModule(quizzes);

/**
 * Groups assignments into per-module buckets and course-final assessments (`module === null`), each sorted by order and creation time.
 *
 * @param {Array<object>} [assignments=[]] Course assignments.
 * @returns {{ byModule: Map<string, Array<object>>, courseFinal: Array<object> }} Grouped assignment buckets.
 */
export const groupAssignmentsByModule = (assignments = []) => groupAssessmentsByModule(assignments);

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

const toAssignmentEntry = (assignmentObj, moduleId, moduleTitle) => {
  const id = getEntityId(assignmentObj);
  if (!id) return null;
  return {
    type: 'assignment',
    id,
    assignmentId: id,
    assignment: assignmentObj,
    title: assignmentObj.title,
    moduleId,
    moduleTitle,
  };
};

const appendMappedItems = ({ list, items, mapper, moduleId, moduleTitle }) => {
  items.forEach((itemObj) => {
    const entry = mapper(itemObj, moduleId, moduleTitle);
    if (entry) list.push(entry);
  });
};

const appendModuleEntries = ({ list, mod, quizzesByModule, assignmentsByModule }) => {
  if (typeof mod !== 'object' || mod === null) return;
  const moduleId = getEntityId(mod);
  if (!moduleId) return;
  appendLessonItems(list, mod, moduleId);
  appendMappedItems({
    list,
    items: quizzesByModule.get(moduleId) || [],
    mapper: toQuizEntry,
    moduleId,
    moduleTitle: mod.title,
  });
  appendMappedItems({
    list,
    items: assignmentsByModule.get(moduleId) || [],
    mapper: toAssignmentEntry,
    moduleId,
    moduleTitle: mod.title,
  });
};

/**
 * Flattens course modules (Lessons -> Quizzes -> Assignments) followed by Course Final assessments.
 *
 * @param {Array<object>} [modules=[]] Ordered course modules with embedded lesson arrays.
 * @param {Array<object>} [quizzes=[]] Course quizzes merged into owning modules or appended as course finals.
 * @param {Array<object>} [assignments=[]] Course assignments merged into owning modules or appended as course finals.
 * @returns {Array<object>} Unified traversal list matching sidebar display order.
 */
export const flattenCurriculumItems = (modules = [], quizzes = [], assignments = []) => {
  const quizGroups = groupQuizzesByModule(quizzes);
  const assignmentGroups = groupAssignmentsByModule(assignments);
  const items = [];
  modules.forEach((mod) =>
    appendModuleEntries({
      list: items,
      mod,
      quizzesByModule: quizGroups.byModule,
      assignmentsByModule: assignmentGroups.byModule,
    })
  );
  appendMappedItems({
    list: items,
    items: quizGroups.courseFinal,
    mapper: toQuizEntry,
    moduleId: null,
    moduleTitle: null,
  });
  appendMappedItems({
    list: items,
    items: assignmentGroups.courseFinal,
    mapper: toAssignmentEntry,
    moduleId: null,
    moduleTitle: null,
  });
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

const getCompletedLessonIds = (progressData) => {
  const lessons = progressData && progressData.lessons;
  if (lessons && lessons.completedIds) return lessons.completedIds;
  return (progressData && progressData.completedLessons) || [];
};

const getPassedQuizIds = (progressData) => {
  const quizzes = progressData && progressData.quizzes;
  return (quizzes && quizzes.passedIds) || [];
};

const getCompletedAssignmentIds = (progressData) => {
  const assignments = progressData && progressData.assignments;
  return (assignments && assignments.completedIds) || [];
};

const getResubmitAssignmentIds = (progressData) => {
  const assignments = progressData && progressData.assignments;
  return (assignments && assignments.resubmitRequestedIds) || [];
};

const buildCompletionSets = (progressData) => ({
  lessons: new Set(getCompletedLessonIds(progressData)),
  quizzes: new Set(getPassedQuizIds(progressData)),
  assignments: new Set(getCompletedAssignmentIds(progressData)),
  resubmitAssignments: new Set(getResubmitAssignmentIds(progressData)),
});

const getAssignmentStatus = (item) =>
  (item.assignment && item.assignment.mySubmission && item.assignment.mySubmission.status) || '';

const isAssignmentResubmissionPending = (item, sets) => {
  if (getAssignmentStatus(item) === 'resubmit_requested') return true;
  return sets.resubmitAssignments.has(item.id);
};

const isAssignmentItemCompleted = (item, sets) => {
  if (isAssignmentResubmissionPending(item, sets)) return false;
  if (sets.assignments.has(item.id)) return true;
  const status = getAssignmentStatus(item);
  return status === 'submitted' || status === 'graded';
};

const isQuizCompleted = (item, passedQuizzes) =>
  passedQuizzes.has(item.id) || Boolean(item.quiz?.passed);

const isItemCompleted = (item, sets) => {
  if (item.type === 'lesson') return sets.lessons.has(item.id);
  if (item.type === 'quiz') return isQuizCompleted(item, sets.quizzes);
  return isAssignmentItemCompleted(item, sets);
};

const resolveInitialItem = (items, progressData) => {
  if (items.length === 0) return null;
  const sets = buildCompletionSets(progressData);
  const firstPending = items.find((item) => !isItemCompleted(item, sets));
  return firstPending || items[0];
};

// Prioritize more specific deep links (assignment -> quiz -> lesson) if multiple query params appear together.
const findUrlMatchedItem = (items, { urlAssignmentId, urlQuizId, urlLessonId }) => {
  if (items.length === 0) return null;
  const fromAssignment = findItemByTypeAndId(items, 'assignment', urlAssignmentId);
  if (fromAssignment) return fromAssignment;
  const fromQuiz = findItemByTypeAndId(items, 'quiz', urlQuizId);
  if (fromQuiz) return fromQuiz;
  return findItemByTypeAndId(items, 'lesson', urlLessonId);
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

const getSelectedIdForType = (activeItem, type) =>
  activeItem?.type === type ? activeItem.id : null;

const countByType = (items, type) => items.filter((item) => item.type === type).length;

const isMatchingUrlAssignment = (item, urlAssignmentId) =>
  Boolean(item && item.type === 'assignment' && item.id === urlAssignmentId);

const getSelectedSubmissionId = (activeItem, urlSelection) => {
  if (!isMatchingUrlAssignment(activeItem, urlSelection.urlAssignmentId)) return null;
  return urlSelection.urlSubmissionId || null;
};

const hasUrlSelection = ({ urlAssignmentId, urlQuizId, urlLessonId }) =>
  Boolean(urlAssignmentId) || Boolean(urlQuizId) || Boolean(urlLessonId);

// Keep the failing query param intact on assessment fetch errors instead of redirecting the user away.
const isExplicitSelectionBlockedByError = (urlSelection, quizzesError, assignmentsError) => {
  if (urlSelection.urlAssignmentId && assignmentsError) return true;
  if (urlSelection.urlQuizId && quizzesError) return true;
  return false;
};

const resolveUnmatchedPinParams = (urlSelection, activeItem, loadErrors) => {
  if (isExplicitSelectionBlockedByError(urlSelection, loadErrors.quizzesError, loadErrors.assignmentsError)) {
    return null;
  }
  if (activeItem) return { [activeItem.type]: activeItem.id };
  const hasStale = hasUrlSelection(urlSelection) || Boolean(urlSelection.urlSubmissionId);
  return hasStale ? {} : null;
};

const shouldStripStraySubmission = (matchedUrlItem, urlSelection) => {
  if (!urlSelection.urlSubmissionId) return false;
  return !isMatchingUrlAssignment(matchedUrlItem, urlSelection.urlAssignmentId);
};

// Wait for both assessment lists before auto-pinning so deep links to quizzes/assignments are not overwritten.
const isAutoPinBlocked = (urlSelection, quizzesLoaded, assignmentsLoaded) => {
  if (urlSelection.urlView === 'gradebook') return true;
  return !quizzesLoaded || !assignmentsLoaded;
};

const resolveAutoPinParams = ({
  urlSelection,
  matchedUrlItem,
  activeItem,
  quizzesLoaded,
  assignmentsLoaded,
  quizzesError,
  assignmentsError,
}) => {
  if (isAutoPinBlocked(urlSelection, quizzesLoaded, assignmentsLoaded)) return null;
  if (!matchedUrlItem) {
    return resolveUnmatchedPinParams(urlSelection, activeItem, { quizzesError, assignmentsError });
  }
  if (shouldStripStraySubmission(matchedUrlItem, urlSelection)) {
    return { [matchedUrlItem.type]: matchedUrlItem.id };
  }
  return null;
};

const buildItemSearchParams = (prev, type, id) => {
  const next = new URLSearchParams();
  next.set(type, id);
  const keepSubmission = type === 'assignment' && prev.get('assignment') === id;
  const submissionId = keepSubmission ? prev.get('submission') : '';
  if (submissionId) next.set('submission', submissionId);
  return next;
};

const buildNavOutputs = ({
  items,
  activeItem,
  prevItem,
  nextItem,
  isSelectionSettled,
  isGradebookView,
  selectedSubmissionId,
  actions,
}) => ({
  items,
  activeItem,
  prevItem,
  nextItem,
  isSelectionSettled,
  isGradebookView,
  selectedLessonId: getSelectedIdForType(activeItem, 'lesson'),
  selectedQuizId: getSelectedIdForType(activeItem, 'quiz'),
  selectedAssignmentId: getSelectedIdForType(activeItem, 'assignment'),
  selectedSubmissionId,
  lessonCount: countByType(items, 'lesson'),
  quizCount: countByType(items, 'quiz'),
  assignmentCount: countByType(items, 'assignment'),
  ...actions,
});

const readUrlSelection = (searchParams) => ({
  urlView: searchParams.get('view') || '',
  urlAssignmentId: searchParams.get('assignment'),
  urlQuizId: searchParams.get('quiz'),
  urlLessonId: searchParams.get('lesson'),
  urlSubmissionId: searchParams.get('submission') || '',
});

const useCurriculumActions = (setSearchParams) => {
  const selectItem = useCallback(
    (type, id, shouldScroll = false) => {
      if (id && SUPPORTED_ITEM_TYPES.has(type)) {
        setSearchParams((prev) => buildItemSearchParams(prev, type, id), { replace: true });
      }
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

  const selectAssignment = useCallback(
    (assignmentId, shouldScroll = false) => selectItem('assignment', assignmentId, shouldScroll),
    [selectItem]
  );

  const clearSubmissionParam = useCallback(() => {
    setSearchParams(
      (prev) => {
        if (!prev.has('submission')) return prev;
        const next = new URLSearchParams(prev);
        next.delete('submission');
        return next;
      },
      { replace: true }
    );
  }, [setSearchParams]);

  const openGradebookView = useCallback(
    (shouldScroll = false) => {
      setSearchParams({ view: 'gradebook' }, { replace: true });
      if (shouldScroll) window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [setSearchParams]
  );

  return useMemo(
    () => ({
      selectItem,
      selectLesson,
      selectQuiz,
      selectAssignment,
      clearSubmissionParam,
      openGradebookView,
    }),
    [selectItem, selectLesson, selectQuiz, selectAssignment, clearSubmissionParam, openGradebookView]
  );
};

const useAutoPinSelection = ({
  urlSelection,
  matchedUrlItem,
  activeItem,
  quizzesLoaded,
  assignmentsLoaded,
  quizzesError,
  assignmentsError,
  setSearchParams,
}) => {
  useEffect(() => {
    const nextParams = resolveAutoPinParams({
      urlSelection,
      matchedUrlItem,
      activeItem,
      quizzesLoaded,
      assignmentsLoaded,
      quizzesError,
      assignmentsError,
    });
    if (nextParams !== null) {
      setSearchParams(nextParams, { replace: true });
    }
  }, [
    urlSelection,
    matchedUrlItem,
    activeItem,
    quizzesLoaded,
    assignmentsLoaded,
    quizzesError,
    assignmentsError,
    setSearchParams,
  ]);
};

const resolveSelectionState = ({
  items,
  urlSelection,
  fallbackItem,
  quizzesLoaded,
  assignmentsLoaded,
}) => {
  const isGradebookView = urlSelection.urlView === 'gradebook';
  const areQuizzesLoaded = quizzesLoaded !== false;
  const areAssignmentsLoaded = assignmentsLoaded !== false;
  if (isGradebookView) {
    return {
      isGradebookView: true,
      areQuizzesLoaded,
      areAssignmentsLoaded,
      matchedUrlItem: null,
      activeItem: null,
      isSelectionSettled: true,
    };
  }
  const matchedUrlItem = findUrlMatchedItem(items, urlSelection);
  const activeItem = matchedUrlItem || fallbackItem;
  const isSelectionSettled =
    Boolean(matchedUrlItem) || (areQuizzesLoaded && areAssignmentsLoaded);
  return {
    isGradebookView: false,
    areQuizzesLoaded,
    areAssignmentsLoaded,
    matchedUrlItem,
    activeItem,
    isSelectionSettled,
  };
};

const resolveNavViewDetails = (selection, items, urlSelection) => {
  if (selection.isGradebookView) {
    return { prevItem: null, nextItem: null, selectedSubmissionId: null };
  }
  const { prevItem, nextItem } = getAdjacentItems(items, selection.activeItem);
  return {
    prevItem,
    nextItem,
    selectedSubmissionId: getSelectedSubmissionId(selection.activeItem, urlSelection),
  };
};

const useCloseGradebookView = (fallbackItem, selectItem, setSearchParams) => {
  const fallbackType = fallbackItem?.type || null;
  const fallbackId = fallbackItem?.id || null;
  return useCallback(() => {
    if (fallbackType && fallbackId) {
      selectItem(fallbackType, fallbackId, true);
      return;
    }
    setSearchParams({}, { replace: true });
  }, [fallbackType, fallbackId, selectItem, setSearchParams]);
};

/**
 * Manages ?view=gradebook, ?lesson=, ?quiz=, ?assignment=, and ?submission= selection and unified Prev/Next traversal.
 *
 * @param {object} options Hook options.
 * @param {Array<object>} [options.modules=[]] Course modules.
 * @param {Array<object>} [options.quizzes=[]] Course quizzes.
 * @param {Array<object>} [options.assignments=[]] Course assignments.
 * @param {object|null} options.progressData Student progress payload used to pick the first incomplete item.
 * @param {boolean} [options.quizzesLoaded] Whether quizzes have finished their initial fetch.
 * @param {boolean} [options.assignmentsLoaded] Whether assignments have finished their initial fetch.
 * @param {string} [options.quizzesError] Error message from quiz loading, guarding URL auto-pinning.
 * @param {string} [options.assignmentsError] Error message from assignment loading, guarding URL auto-pinning.
 * @returns {object} Flattened items, active/adjacent items, selected IDs, counts, and navigation actions.
 */
export const useCurriculumNavigation = ({
  modules = [],
  quizzes = [],
  assignments = [],
  progressData,
  quizzesLoaded,
  assignmentsLoaded,
  quizzesError,
  assignmentsError,
}) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlSelection = useMemo(() => readUrlSelection(searchParams), [searchParams]);

  const items = useMemo(
    () => flattenCurriculumItems(modules, quizzes, assignments),
    [modules, quizzes, assignments]
  );
  const fallbackItem = useMemo(
    () => resolveInitialItem(items, progressData || null),
    [items, progressData]
  );
  const selection = resolveSelectionState({
    items,
    urlSelection,
    fallbackItem,
    quizzesLoaded,
    assignmentsLoaded,
  });

  useAutoPinSelection({
    urlSelection,
    matchedUrlItem: selection.matchedUrlItem,
    activeItem: selection.activeItem,
    quizzesLoaded: selection.areQuizzesLoaded,
    assignmentsLoaded: selection.areAssignmentsLoaded,
    quizzesError: Boolean(quizzesError),
    assignmentsError: Boolean(assignmentsError),
    setSearchParams,
  });

  const actions = useCurriculumActions(setSearchParams);
  const closeGradebookView = useCloseGradebookView(fallbackItem, actions.selectItem, setSearchParams);
  const { prevItem, nextItem, selectedSubmissionId } = resolveNavViewDetails(
    selection,
    items,
    urlSelection
  );

  return buildNavOutputs({
    items,
    activeItem: selection.activeItem,
    prevItem,
    nextItem,
    isSelectionSettled: selection.isSelectionSettled,
    isGradebookView: selection.isGradebookView,
    selectedSubmissionId,
    actions: { ...actions, closeGradebookView },
  });
};
