/**
 * @file Hosts all course authoring modals and the shared delete confirmation dialog.
 */

import React from 'react';
import { CreateModuleModal } from '../CreateModuleModal';
import { CreateLessonModal } from '../CreateLessonModal';
import { EditCourseModal } from '../EditCourseModal';
import { EditModuleModal } from '../EditModuleModal';
import { EditLessonModal } from '../EditLessonModal';
import { QuizBuilderModal } from '../quiz/QuizBuilderModal';
import { AssignmentModal } from '../assignment/AssignmentModal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { resolveDeleteDialogCopy } from './courseStateHelpers';

/**
 * Hosts all course authoring modals and the shared delete confirmation dialog.
 * @param {Object} props
 * @returns {JSX.Element} Fragment of modal components.
 */
export const CourseModals = ({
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
