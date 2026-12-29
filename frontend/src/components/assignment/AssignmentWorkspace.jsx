/**
 * @file Course player workspace for viewing an assignment prompt and rendering
 * either the instructor grading panel or the student submission panel.
 */

import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarBlank,
  PencilSimple,
  Trash,
} from '@phosphor-icons/react';
import { useLanguage } from '../../context/LanguageContext';
import { AlertBanner } from '../ui/AlertBanner';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Skeleton } from '../ui/skeleton';
import { MarkdownRenderer } from '../media/MarkdownRenderer';
import { LessonAttachmentsSection } from '../media/LessonAttachmentsSection';
import { StudentSubmissionPanel } from './StudentSubmissionPanel';
import { InstructorGradingPanel } from './InstructorGradingPanel';
import { useAssignmentWorkspace } from './useAssignmentWorkspace';
import { formatAssignmentDate, isPastDueDate } from './assignmentHelpers';

const AssignmentLoading = ({ t }) => (
  <div className="space-y-4 py-8" role="status" aria-busy="true">
    <span className="sr-only">{t('common.loading')}</span>
    <Skeleton className="h-8 w-56" />
    <Skeleton className="h-36 w-full" />
  </div>
);

const AssignmentLoadError = ({ message, onRetry, t, tServer }) => (
  <div className="space-y-4">
    <AlertBanner variant="error">{tServer(message)}</AlertBanner>
    <Button type="button" variant="outline" onClick={onRetry}>
      {t('common.retry')}
    </Button>
  </div>
);

const AssignmentHeader = ({ assignment, moduleTitle, canManage, onEdit, onDelete, t }) => (
  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-mountain pb-5">
    <div className="min-w-0 flex-1 text-start">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="cobalt" dir="auto">
          {moduleTitle || t('quiz.courseFinalTitle')}
        </Badge>
        {canManage && (
          <Badge variant={assignment.isPublished ? 'success' : 'warning'}>
            {assignment.isPublished ? t('courseStatus.published') : t('courseStatus.draft')}
          </Badge>
        )}
      </div>
      <h2
        dir="auto"
        className="mt-2 font-display text-2xl font-bold tracking-tight text-ink ltr:text-left rtl:text-right"
      >
        {assignment.title}
      </h2>
    </div>

    {canManage && (
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" onClick={() => onEdit(assignment)}>
          <PencilSimple size={15} aria-hidden="true" />
          {t('assignment.editBtn')}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => onDelete(assignment)}
          className="border-danger-border bg-danger-bg text-danger hover:bg-danger-bg/80"
        >
          <Trash size={15} aria-hidden="true" />
          {t('common.delete')}
        </Button>
      </div>
    )}
  </div>
);

const DueDateMetadataPills = ({ assignment, lang, t }) => {
  const pastDue = isPastDueDate(assignment.dueDate);
  const dueDateText = assignment.dueDate ? formatAssignmentDate(assignment.dueDate, lang) : '';

  return (
    <>
      <span className="inline-flex items-center gap-1.5 rounded-xs border border-mountain bg-recessed px-3 py-1.5 font-medium tabular-nums text-ink-secondary">
        <CalendarBlank size={14} aria-hidden="true" className="text-cobalt-ink" />
        {dueDateText ? t('assignment.dueLabel', { date: dueDateText }) : t('assignment.noDueDate')}
      </span>
      {pastDue && (
        <Badge variant="destructive" className="px-3 py-1.5">
          {t('assignment.pastDueBadge')}
        </Badge>
      )}
      {assignment.dueDate && (
        <span className="rounded-xs border border-mountain bg-recessed px-3 py-1.5 font-medium text-ink-secondary">
          {assignment.allowLateSubmission
            ? t('assignment.lateAllowedBadge')
            : t('assignment.lateBlockedBadge')}
        </span>
      )}
    </>
  );
};

const AssignmentMetadataStrip = ({ assignment, canManage, formatCount, lang, t }) => (
  <div className="flex flex-wrap gap-2 text-xs">
    <span className="rounded-xs border border-mountain bg-recessed px-3 py-1.5 font-medium tabular-nums text-ink-secondary">
      {formatCount(assignment.maxPoints ?? 100, 'point')}
    </span>
    <DueDateMetadataPills assignment={assignment} lang={lang} t={t} />
    {canManage && (
      <span className="rounded-xs border border-valley-line bg-cobalt-soft px-3 py-1.5 font-medium tabular-nums text-cobalt-ink">
        {t('assignment.staffCountsBadge', {
          total: assignment.submissionCount ?? 0,
          pending: assignment.pendingGradingCount ?? 0,
        })}
      </span>
    )}
  </div>
);

const AssignmentRolePanel = ({
  assignment,
  courseId,
  canManage,
  isStudent,
  mediaSession,
  initialSubmissionId,
  onInvalidSubmission,
  state,
  t,
  tServer,
  lang,
}) => {
  if (canManage) {
    return (
      <InstructorGradingPanel
        assignment={assignment}
        mediaSession={mediaSession}
        initialSubmissionId={initialSubmissionId}
        onInvalidSubmission={onInvalidSubmission}
        onGraded={state.handleGraded}
        t={t}
        tServer={tServer}
        lang={lang}
      />
    );
  }
  if (!isStudent) return null;
  return (
    <StudentSubmissionPanel
      assignment={assignment}
      courseId={courseId}
      submission={assignment.submission || null}
      mediaSession={mediaSession}
      onSubmissionSaved={state.handleSubmissionSaved}
      t={t}
      tServer={tServer}
      lang={lang}
    />
  );
};

const AssignmentNavigationFooter = ({ prevItem, nextItem, onSelectItem, t }) => (
  <div className="mt-8 flex flex-col-reverse gap-3 border-t border-mountain pt-6 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
    <div className="flex items-center gap-2">
      <Button
        type="button"
        variant="outline"
        disabled={!prevItem}
        onClick={() => prevItem && onSelectItem(prevItem.type, prevItem.id, true)}
        className="flex-1 justify-center sm:flex-initial"
      >
        <ArrowLeft size={15} aria-hidden="true" className="rtl:rotate-180" />
        {t('player.prevLesson')}
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled={!nextItem}
        onClick={() => nextItem && onSelectItem(nextItem.type, nextItem.id, true)}
        className="flex-1 justify-center sm:flex-initial"
      >
        {t('player.nextLesson')}
        <ArrowRight size={15} aria-hidden="true" className="rtl:rotate-180" />
      </Button>
    </div>
  </div>
);

const AssignmentContentBody = ({
  assignment,
  courseId,
  moduleTitle,
  canManage,
  isStudent,
  mediaSession,
  initialSubmissionId,
  onInvalidSubmission,
  navigation,
  actions,
  state,
  t,
  formatCount,
  tServer,
  lang,
}) => {
  const sessionReady = Boolean(mediaSession && mediaSession.sessionReady);
  const mediaError = (mediaSession && mediaSession.mediaError) || null;

  return (
    <div className="space-y-6">
      <AssignmentHeader
        assignment={assignment}
        moduleTitle={moduleTitle}
        canManage={canManage}
        onEdit={actions.onEditAssignment}
        onDelete={actions.onDeleteAssignment}
        t={t}
      />

      <AssignmentMetadataStrip
        assignment={assignment}
        canManage={canManage}
        formatCount={formatCount}
        lang={lang}
        t={t}
      />

      <div className="space-y-4">
        <h3 className="text-xs font-semibold text-ink-muted">
          {t('assignment.instructionsHeading')}
        </h3>
        <MarkdownRenderer content={assignment.instructions} sessionReady={sessionReady} />
        <LessonAttachmentsSection
          attachments={assignment.attachments}
          externalLinks={[]}
          sessionReady={sessionReady}
          mediaError={mediaError}
        />
      </div>

      <AssignmentRolePanel
        assignment={assignment}
        courseId={courseId}
        canManage={canManage}
        isStudent={isStudent}
        mediaSession={mediaSession}
        initialSubmissionId={initialSubmissionId}
        onInvalidSubmission={onInvalidSubmission}
        state={state}
        t={t}
        tServer={tServer}
        lang={lang}
      />

      <AssignmentNavigationFooter
        prevItem={navigation.prevItem}
        nextItem={navigation.nextItem}
        onSelectItem={navigation.onSelectItem}
        t={t}
      />
    </div>
  );
};

/**
 * Displays assignment instructions, metadata, attachments, role-specific submission/grading panels, and item navigation.
 * @param {object} props - Component props.
 * @param {string} props.assignmentId - Assignment identifier to load.
 * @param {string} props.courseId - Owning course ID (passed to student file uploader).
 * @param {string} [props.moduleTitle] - Module label; defaults to course-final title when omitted.
 * @param {boolean} props.canManage - True for course instructors/admins (shows edit/delete and grading panel).
 * @param {boolean} props.isStudent - True for enrolled students (shows submission panel).
 * @param {{sessionReady: boolean, mediaError: string|null}} [props.mediaSession] - Cookie-backed media session state.
 * @param {number} [props.refreshVersion=0] - External counter incremented to force reload after modal edits.
 * @param {string} [props.initialSubmissionId] - Optional deep-linked submission ID for instructor grading.
 * @param {Function} [props.onInvalidSubmission] - Called when a deep-linked submission ID does not exist.
 * @param {{prevItem: object|null, nextItem: object|null, onSelectItem: Function}} props.navigation - Adjacent curriculum navigation.
 * @param {object} props.actions - Workspace callbacks (`onEditAssignment`, `onDeleteAssignment`, `onAssignmentStateChanged`, `onRefreshProgress`).
 * @param {Function} props.t - Translation function.
 * @param {Function} props.formatCount - Pluralized counter formatter.
 * @param {Function} props.tServer - Server error translator.
 * @returns {React.ReactElement} Rendered assignment workspace.
 */
export const AssignmentWorkspace = (props) => {
  const {
    assignmentId,
    courseId,
    moduleTitle,
    canManage,
    isStudent,
    mediaSession,
    refreshVersion = 0,
    initialSubmissionId,
    onInvalidSubmission,
    navigation,
    actions,
    t,
    formatCount,
    tServer,
  } = props;
  const { lang } = useLanguage();
  const state = useAssignmentWorkspace({ assignmentId, refreshVersion, actions, t });

  if (state.loading) return <AssignmentLoading t={t} />;
  if (!state.assignment || state.reloadError) {
    return (
      <AssignmentLoadError
        message={state.reloadError || 'Assignment not found'}
        onRetry={state.retryLoad}
        t={t}
        tServer={tServer}
      />
    );
  }

  return (
    <AssignmentContentBody
      assignment={state.assignment}
      courseId={courseId}
      moduleTitle={moduleTitle}
      canManage={canManage}
      isStudent={isStudent}
      mediaSession={mediaSession}
      initialSubmissionId={initialSubmissionId}
      onInvalidSubmission={onInvalidSubmission}
      navigation={navigation}
      actions={actions}
      state={state}
      t={t}
      formatCount={formatCount}
      tServer={tServer}
      lang={lang}
    />
  );
};
