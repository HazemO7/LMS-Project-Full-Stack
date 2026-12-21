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
import { MarkdownRenderer } from '../media/MarkdownRenderer';
import { LessonAttachmentsSection } from '../media/LessonAttachmentsSection';
import { StudentSubmissionPanel } from './StudentSubmissionPanel';
import { InstructorGradingPanel } from './InstructorGradingPanel';
import { useAssignmentWorkspace } from './useAssignmentWorkspace';
import { formatAssignmentDate, isPastDueDate } from './assignmentHelpers';

const AssignmentLoading = ({ t }) => (
  <div className="space-y-4 py-8" role="status" aria-busy="true">
    <span className="sr-only">{t('common.loading')}</span>
    <div className="h-8 w-56 animate-pulse rounded-lg bg-[#E6F7F5]" />
    <div className="h-36 animate-pulse rounded-xl bg-[#F0FDFA]" />
  </div>
);

const AssignmentLoadError = ({ message, onRetry, t, tServer }) => (
  <div className="space-y-4">
    <AlertBanner variant="error">{tServer(message)}</AlertBanner>
    <button
      type="button"
      onClick={onRetry}
      className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-4 py-2 text-xs font-semibold text-[#0F766E] hover:bg-[#CCFBF1]"
    >
      {t('common.retry')}
    </button>
  </div>
);

const AssignmentHeader = ({ assignment, moduleTitle, canManage, onEdit, onDelete, t }) => (
  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#CCFBF1] pb-5">
    <div className="min-w-0 flex-1 text-start">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-block rounded-md bg-[#CCFBF1] px-2.5 py-0.5 text-xs font-semibold text-[#0F766E]">
          <bdi>{moduleTitle || t('quiz.courseFinalTitle')}</bdi>
        </span>
        {canManage && (
          <span
            className={`rounded-md px-2.5 py-0.5 text-xs font-semibold ${
              assignment.isPublished
                ? 'bg-[#D1FAE5] text-[#065F46]'
                : 'bg-[#FEF3C7] text-[#92400E]'
            }`}
          >
            {assignment.isPublished ? t('courseStatus.published') : t('courseStatus.draft')}
          </span>
        )}
      </div>
      <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-[#0D2E2F]">
        <bdi>{assignment.title}</bdi>
      </h2>
    </div>

    {canManage && (
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onEdit(assignment)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3.5 py-2 text-xs font-medium text-[#0D2E2F] hover:bg-[#CCFBF1]"
        >
          <PencilSimple size={14} aria-hidden="true" />
          {t('assignment.editBtn')}
        </button>
        <button
          type="button"
          onClick={() => onDelete(assignment)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2 text-xs font-medium text-[#DC2626] hover:bg-[#FEE2E2]"
        >
          <Trash size={14} aria-hidden="true" />
          {t('common.delete')}
        </button>
      </div>
    )}
  </div>
);

const DueDateMetadataPills = ({ assignment, lang, t }) => {
  const pastDue = isPastDueDate(assignment.dueDate);
  const dueDateText = assignment.dueDate ? formatAssignmentDate(assignment.dueDate, lang) : '';

  return (
    <>
      <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3 py-1.5 font-medium text-[#0D2E2F]">
        <CalendarBlank size={14} aria-hidden="true" className="text-[#0F766E]" />
        {dueDateText ? t('assignment.dueLabel', { date: dueDateText }) : t('assignment.noDueDate')}
      </span>
      {pastDue && (
        <span className="rounded-lg bg-[#FEF2F2] px-3 py-1.5 font-semibold text-[#DC2626]">
          {t('assignment.pastDueBadge')}
        </span>
      )}
      {assignment.dueDate && (
        <span className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3 py-1.5 font-medium text-[#335C5D]">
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
    <span className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3 py-1.5 font-medium text-[#0D2E2F]">
      {formatCount(assignment.maxPoints ?? 100, 'point')}
    </span>
    <DueDateMetadataPills assignment={assignment} lang={lang} t={t} />
    {canManage && (
      <span className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3 py-1.5 font-medium text-[#0F766E]">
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
  <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-[#CCFBF1] pt-6">
    <div className="flex items-center gap-2">
      <button
        type="button"
        disabled={!prevItem}
        onClick={() => prevItem && onSelectItem(prevItem.type, prevItem.id, true)}
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-4 py-2 text-sm font-medium text-[#0D2E2F] hover:bg-[#CCFBF1] disabled:cursor-not-allowed disabled:opacity-40"
      >
        <ArrowLeft size={15} aria-hidden="true" className="rtl:rotate-180" />
        {t('player.prevLesson')}
      </button>
      <button
        type="button"
        disabled={!nextItem}
        onClick={() => nextItem && onSelectItem(nextItem.type, nextItem.id, true)}
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-4 py-2 text-sm font-medium text-[#0D2E2F] hover:bg-[#CCFBF1] disabled:cursor-not-allowed disabled:opacity-40"
      >
        {t('player.nextLesson')}
        <ArrowRight size={15} aria-hidden="true" className="rtl:rotate-180" />
      </button>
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
        <h3 className="text-xs font-semibold uppercase tracking-wide text-[#4A6F70]">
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
