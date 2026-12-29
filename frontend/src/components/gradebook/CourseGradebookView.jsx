/**
 * @file Course gradebook container that routes instructors/admins to the paginated
 * matrix table and enrolled students to their derived "My Grades" summary.
 */

import React from 'react';
import { ArrowLeft } from '@phosphor-icons/react';
import { AlertBanner } from '../ui/AlertBanner';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { InstructorGradebookTable } from './InstructorGradebookTable';
import { StudentGradesSummary } from './StudentGradesSummary';
import { useCourseGradebook } from './useCourseGradebook';

const getHeaderMeta = (canManage, isStudent, t) => {
  if (canManage) {
    return {
      title: t('gradebook.instructorTitle'),
      subtitle: t('gradebook.instructorSubtitle'),
    };
  }
  if (isStudent) {
    return {
      title: t('gradebook.studentTitle'),
      subtitle: t('gradebook.studentSubtitle'),
    };
  }
  return {
    title: t('gradebook.studentTitle'),
    subtitle: '',
  };
};

const GradebookViewHeader = ({ courseTitle, canManage, isStudent, onBackToCurriculum, t }) => {
  const { title, subtitle } = getHeaderMeta(canManage, isStudent, t);
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-mountain pb-5">
      <div className="min-w-0 flex-1 text-start">
        {courseTitle && (
          <Badge variant="valley" dir="auto">
            {courseTitle}
          </Badge>
        )}
        <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-ink">
          {title}
        </h2>
        {subtitle && <p className="mt-1 text-sm text-ink-secondary">{subtitle}</p>}
      </div>
      <Button type="button" variant="outline" onClick={onBackToCurriculum} className="shrink-0">
        <ArrowLeft size={15} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
        <span>{t('gradebook.backToCurriculum')}</span>
      </Button>
    </div>
  );
};

const GradebookViewBody = ({ canManage, isStudent, instructorProps, studentProps, t }) => {
  if (canManage) {
    return <InstructorGradebookTable {...instructorProps} />;
  }
  if (isStudent) {
    return <StudentGradesSummary {...studentProps} />;
  }
  return <AlertBanner variant="warning">{t('gradebook.unavailable')}</AlertBanner>;
};

/**
 * Renders the course gradebook view, branching between instructor matrix management
 * and the student personal grade summary while keeping the gradebook hook inert for
 * non-managers.
 *
 * @param {object} props
 * @param {string} props.courseId - Active course identifier.
 * @param {object} [props.course] - Loaded course metadata (used for header title).
 * @param {boolean} props.canManage - Whether the viewer can manage and export the full gradebook.
 * @param {boolean} props.isStudent - Whether the viewer is an enrolled student.
 * @param {Array<object>} props.quizzes - Course quiz payloads for student summary derivation.
 * @param {Array<object>} props.assignments - Course assignment payloads for student summary derivation.
 * @param {object} [props.progressData] - Unified course progress payload for the student view.
 * @param {object} [props.assessmentState] - Load/error flags and retry callbacks for student payloads.
 * @param {string|number} [props.refreshVersion] - Token bumped to refetch instructor gradebook data.
 * @param {(quizId: string) => void} props.onSelectQuiz - Deep-link callback to open a quiz item.
 * @param {(assignmentId: string) => void} props.onSelectAssignment - Deep-link callback to open an assignment item.
 * @param {() => void} props.onBackToCurriculum - Returns to the course curriculum view.
 * @param {string} props.lang - Active UI locale code.
 * @param {(key: string, params?: object) => string} props.t - Translation function.
 * @param {(count: number, unit: string) => string} props.formatCount - Pluralized count formatter.
 * @param {(msg: string) => string} props.tServer - Server error message translator.
 * @returns {JSX.Element}
 */
export const CourseGradebookView = ({
  courseId,
  course,
  canManage,
  isStudent,
  quizzes,
  assignments,
  progressData,
  assessmentState,
  refreshVersion,
  onSelectQuiz,
  onSelectAssignment,
  onBackToCurriculum,
  lang,
  t,
  formatCount,
  tServer,
}) => {
  // Always call the hook to satisfy Rules of Hooks; enabled=false keeps it strictly inert
  // (no network requests) when a student or unauthorized viewer opens this view.
  const gradebook = useCourseGradebook({
    courseId,
    enabled: Boolean(canManage),
    refreshVersion,
  });

  const ariaLabel = canManage ? t('gradebook.instructorAria') : t('gradebook.studentAria');
  const courseTitle = course?.title || '';

  return (
    <section aria-label={ariaLabel} className="space-y-6 p-4 sm:p-6 lg:p-8">
      <GradebookViewHeader
        courseTitle={courseTitle}
        canManage={canManage}
        isStudent={isStudent}
        onBackToCurriculum={onBackToCurriculum}
        t={t}
      />
      <GradebookViewBody
        canManage={canManage}
        isStudent={isStudent}
        instructorProps={{ gradebook, courseTitle, lang, t, tServer }}
        studentProps={{
          quizzes,
          assignments,
          progressData,
          assessmentState,
          onSelectQuiz,
          onSelectAssignment,
          t,
          formatCount,
        }}
        t={t}
      />
    </section>
  );
};
