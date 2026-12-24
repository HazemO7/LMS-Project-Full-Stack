/**
 * @file Pure state updaters, dialog copy resolution, and workspace panel helpers for CourseDetails.
 */

import {
  assignmentsAPI,
  lessonsAPI,
  modulesAPI,
  quizzesAPI,
} from '../../services/api';

const getEntityId = (entity) => entity._id || entity.id;

const replaceEntityById = (items, targetId, updater) =>
  (items || []).map((item) => (getEntityId(item) === targetId ? updater(item) : item));

/**
 * Appends a newly created module to the course state snapshot.
 * @param {Object} course - Current course object.
 * @param {Object} newModule - Created module record.
 * @returns {Object} Updated course object.
 */
export const appendModuleToCourse = (course, newModule) => ({
  ...course,
  modules: [...(course.modules || []), newModule],
});

/**
 * Appends a newly created lesson to the matching module inside course state.
 * @param {Object} course - Current course object.
 * @param {string} moduleId - Target module id.
 * @param {Object} newLesson - Created lesson record.
 * @returns {Object} Updated course object.
 */
export const appendLessonToCourse = (course, moduleId, newLesson) => ({
  ...course,
  modules: replaceEntityById(course.modules, moduleId, (mod) => ({
    ...mod,
    lesson: [...(mod.lesson || []), newLesson],
  })),
});

/**
 * Removes a module from the course state snapshot by id.
 * @param {Object} course - Current course object.
 * @param {string} targetId - Deleted module id.
 * @returns {Object} Updated course object.
 */
export const removeModuleFromCourse = (course, targetId) => ({
  ...course,
  modules: (course.modules || []).filter((m) => getEntityId(m) !== targetId),
});

/**
 * Removes a lesson from its parent module inside course state.
 * @param {Object} course - Current course object.
 * @param {string} moduleId - Parent module id.
 * @param {string} lessonId - Deleted lesson id.
 * @returns {Object} Updated course object.
 */
export const removeLessonFromCourse = (course, moduleId, lessonId) => ({
  ...course,
  modules: replaceEntityById(course.modules, moduleId, (m) => ({
    ...m,
    lesson: (m.lesson || []).filter((l) => getEntityId(l) !== lessonId),
  })),
});

/**
 * Merges updated metadata into the matching module inside course state.
 * @param {Object} course - Current course object.
 * @param {Object} updatedMod - Updated module record.
 * @returns {Object} Updated course object.
 */
export const updateModuleInCourse = (course, updatedMod) => ({
  ...course,
  modules: replaceEntityById(course.modules, getEntityId(updatedMod), (m) => ({
    ...m,
    ...updatedMod,
  })),
});

/**
 * Merges updated metadata into the matching lesson across course modules.
 * @param {Object} course - Current course object.
 * @param {Object} updatedLesson - Updated lesson record.
 * @returns {Object} Updated course object.
 */
export const updateLessonInCourse = (course, updatedLesson) => {
  const targetId = getEntityId(updatedLesson);
  return {
    ...course,
    modules: (course.modules || []).map((m) => ({
      ...m,
      lesson: replaceEntityById(m.lesson, targetId, (l) => ({ ...l, ...updatedLesson })),
    })),
  };
};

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

/**
 * Resolves localized confirm-dialog title, body, and button copy for the pending delete target.
 * @param {Object|null} deleteTarget - Selected entity descriptor (`module`, `quiz`, `assignment`, `lesson`).
 * @param {Function} t - Translation function.
 * @returns {{ title: string, message: string, confirmLabel: string }} Dialog copy.
 */
export const resolveDeleteDialogCopy = (deleteTarget, t) => {
  if (!deleteTarget) return { title: '', message: '', confirmLabel: '' };
  const meta = DELETE_COPY_META[deleteTarget.type] || DELETE_COPY_META.lesson;
  return {
    title: t(meta.titleKey),
    message: t(meta.msgKey, { title: deleteTarget.title }),
    confirmLabel: t(meta.confirmKey),
  };
};

/**
 * Formats a compact curriculum count string for the mobile syllabus header bar.
 * @param {Object} nav - Return value from `useCurriculumNavigation`.
 * @param {Function} formatCount - Pluralized count formatter.
 * @returns {string} Dot-separated item summary.
 */
export const buildMobileSummary = (nav, formatCount) => {
  const parts = [formatCount(nav.lessonCount, 'lesson')];
  if (nav.quizCount > 0) parts.push(formatCount(nav.quizCount, 'quiz'));
  if (nav.assignmentCount > 0) parts.push(formatCount(nav.assignmentCount, 'assignment'));
  return parts.join(' · ');
};

const buildSuccessToast = (addToast, t, key, title) =>
  addToast(t(key, { title }), 'success');

const DELETE_HANDLERS = {
  module: async ({ deleteTarget, data }) => {
    await modulesAPI.delete(deleteTarget.id);
    data.setCourse((prev) => removeModuleFromCourse(prev, deleteTarget.id));
    // Deleting a module cascades to its quizzes and assignments server-side, so refetch both lists.
    await Promise.all([data.refreshQuizzes(), data.refreshAssignments()]);
  },
  quiz: async ({ deleteTarget, data, addToast, t }) => {
    await quizzesAPI.delete(deleteTarget.id);
    data.removeQuizById(deleteTarget.id);
    buildSuccessToast(addToast, t, 'quiz.toastDeleted', deleteTarget.title);
  },
  assignment: async ({ deleteTarget, data, addToast, t }) => {
    await assignmentsAPI.delete(deleteTarget.id);
    data.removeAssignmentById(deleteTarget.id);
    buildSuccessToast(addToast, t, 'assignment.toastDeleted', deleteTarget.title);
  },
  lesson: async ({ deleteTarget, data }) => {
    await lessonsAPI.delete(deleteTarget.id);
    data.setCourse((prev) => removeLessonFromCourse(prev, deleteTarget.moduleId, deleteTarget.id));
  },
};

/**
 * Dispatches deletion to the matching API and updates local course or assessment state.
 * @param {Object} params
 * @param {Object} params.deleteTarget - Target descriptor to remove.
 * @param {Object} params.data - Return value from `useCourseData`.
 * @param {Function} params.addToast - Toast notification helper.
 * @param {Function} params.t - Translation function.
 * @returns {Promise<void>}
 */
export const executeTargetDelete = (params) => {
  const handler = DELETE_HANDLERS[params.deleteTarget.type] || DELETE_HANDLERS.lesson;
  return handler(params);
};

/**
 * Refreshes assessment lists and shows feedback after creating or editing a quiz/assignment.
 * @param {Object} params
 * @returns {void}
 */
export const handleSavedAssessment = ({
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
  // Edits refetch the active workspace in place; creates navigate directly to the new item.
  if (isEdit) {
    bumpVersion((prev) => prev + 1);
    return;
  }
  const newId = savedItem && (savedItem._id || savedItem.id);
  if (newId) selectItem(newId);
};

/**
 * Computes workspace container classes, widening to full 12 columns or a centered column in focus mode.
 * @param {boolean} focusMode - Whether the syllabus sidebar is collapsed.
 * @param {boolean} [isFullWidth=false] - Whether the panel should span all 12 columns without a max-width cap (e.g. gradebook).
 * @returns {string} Combined class string.
 */
export const getWorkspacePanelClass = (focusMode, isFullWidth = false) => {
  if (isFullWidth) {
    return 'overflow-hidden rounded-md border border-mountain bg-surface shadow-[var(--shadow-sheet-sm)] w-full lg:col-span-12';
  }
  return `overflow-hidden rounded-md border border-mountain bg-surface shadow-[var(--shadow-sheet-sm)] ${
    focusMode ? 'mx-auto w-full max-w-4xl lg:col-span-12' : 'lg:col-span-8'
  }`;
};
