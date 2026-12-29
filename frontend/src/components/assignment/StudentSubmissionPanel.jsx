/**
 * @file Student-facing assignment submission panel combining status badges, graded outcome card,
 * instructor feedback/resubmit prompts, live deadline locking, and submission form or read-only preview.
 */

import React from 'react';
import { CheckCircle, Lock, Warning } from '@phosphor-icons/react';
import { AlertBanner } from '../ui/AlertBanner';
import { Badge } from '../ui/badge';
import { SubmissionFilesPreview } from './SubmissionFilesPreview';
import { StudentSubmissionForm } from './StudentSubmissionForm';
import { useDeadlineClock } from './useStudentSubmission';
import {
  computeSubmissionLockState,
  formatAssignmentDate,
  getEntityId,
  getGraderDisplayName,
  getSubmissionStatusMeta,
} from './assignmentHelpers';

const SubmissionLateRevisionBadges = ({ submission, t }) => {
  const count = submission ? submission.submissionCount : 0;
  return (
    <>
      {submission && submission.isLate && (
        <Badge variant="destructive">{t('submission.lateBadge')}</Badge>
      )}
      {count > 0 && (
        <span className="rounded-xs border border-mountain bg-recessed px-2 py-0.5 text-xs font-medium tabular-nums text-ink-secondary">
          {t('submission.revisionCount', { count })}
        </span>
      )}
    </>
  );
};

const SubmissionHeaderBadges = ({ submission, t }) => {
  const statusMeta = getSubmissionStatusMeta(submission && submission.status);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <h3 className="font-display text-base font-semibold text-ink">
        {t('submission.heading')}
      </h3>
      <span className={`inline-flex items-center rounded-xs px-2 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}>
        {t(statusMeta.key)}
      </span>
      <SubmissionLateRevisionBadges submission={submission} t={t} />
    </div>
  );
};

const SubmissionStatusHeader = ({ submission, lang, t }) => {
  const submittedAtText = submission?.submittedAt
    ? formatAssignmentDate(submission.submittedAt, lang)
    : '';

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-mountain pb-3">
      <SubmissionHeaderBadges submission={submission} t={t} />
      {submittedAtText && (
        <span className="text-xs tabular-nums text-ink-muted">
          {t('submission.lastSubmittedAt', { date: submittedAtText })}
        </span>
      )}
    </div>
  );
};

const FeedbackQuoteBox = ({ feedback, title, dividerClass, titleClass, t }) => {
  if (!feedback) return null;
  return (
    <div className={`mt-3 border-t pt-3 ${dividerClass}`}>
      <p className={`text-xs font-semibold ${titleClass}`}>
        {title || t('submission.instructorFeedbackLabel')}
      </p>
      <p dir="auto" className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-ink ltr:text-left rtl:text-right">
        {feedback}
      </p>
    </div>
  );
};

const GradedOutcomeCard = ({ submission, maxPoints, lang, t }) => {
  if (submission?.status !== 'graded') return null;
  const graderName = getGraderDisplayName(submission.gradedBy, t);
  const gradedAtText = submission.gradedAt ? formatAssignmentDate(submission.gradedAt, lang) : '';

  return (
    <div className="rounded-md border border-success-border bg-success-bg p-4 text-start">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-success">
          <CheckCircle size={18} weight="fill" aria-hidden="true" />
          <span>{t('submission.gradedBannerTitle')}</span>
        </div>
        <span dir="ltr" className="font-mono-tabular text-lg font-bold text-success">
          {submission.score ?? 0}/{maxPoints}
        </span>
      </div>
      <p className="mt-1.5 text-xs tabular-nums text-success/90">
        {t('grading.gradedByLabel', { name: graderName })}
        {gradedAtText ? ` · ${gradedAtText}` : ''}
      </p>
      <FeedbackQuoteBox
        feedback={submission.feedback}
        dividerClass="border-success-border/60"
        titleClass="text-success"
        t={t}
      />
    </div>
  );
};

const ResubmitRequestedCard = ({ feedback, t }) => (
  <div className="rounded-md border border-warning-border bg-warning-bg p-4 text-start">
    <div className="flex items-center gap-2 text-sm font-semibold text-warning">
      <Warning size={18} weight="fill" aria-hidden="true" />
      <span>{t('submission.resubmitBannerTitle')}</span>
    </div>
    <p className="mt-1 text-xs text-warning/90">{t('submission.resubmitBypassNote')}</p>
    <FeedbackQuoteBox
      feedback={feedback}
      dividerClass="border-warning-border/60"
      titleClass="text-warning"
      t={t}
    />
  </div>
);

const PreviousFeedbackCard = ({ feedback, t }) => (
  <div className="rounded-md border border-valley-line/60 bg-cobalt-soft/40 p-3.5 text-start dark:bg-cobalt-soft/30">
    <p className="text-xs font-semibold text-cobalt-ink">{t('submission.previousFeedbackLabel')}</p>
    <p dir="auto" className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-ink ltr:text-left rtl:text-right">
      {feedback}
    </p>
  </div>
);

// Show the warning action card while awaiting resubmission, and retain the previous note
// after the student submits a new revision so they can verify they addressed the feedback.
const ResubmitFeedbackBanner = ({ submission, t }) => {
  if (submission?.status === 'resubmit_requested') {
    return <ResubmitRequestedCard feedback={submission.feedback} t={t} />;
  }
  if (submission?.status === 'submitted' && submission.feedback) {
    return <PreviousFeedbackCard feedback={submission.feedback} t={t} />;
  }
  return null;
};

const LockedSubmissionView = ({ submission, lockState, mediaSession, t }) => (
  <div className="space-y-4">
    <AlertBanner variant={lockState.isGraded ? 'info' : 'warning'}>
      <div className="flex items-center gap-2">
        <Lock size={16} aria-hidden="true" className="shrink-0" />
        <span>
          {lockState.isGraded
            ? t('submission.gradedLockedNotice')
            : t('submission.deadlinePassedLocked')}
        </span>
      </div>
    </AlertBanner>

    {submission && (
      <SubmissionFilesPreview
        text={submission.text}
        externalUrl={submission.externalUrl}
        files={submission.files}
        mediaSession={mediaSession}
        t={t}
      />
    )}
  </div>
);

// Remount StudentSubmissionForm across assignment, revision, or status transitions
// so local draft fields reflect the latest persisted submission snapshot.
const buildSubmissionFormKey = (assignment, submission) => {
  const assignmentId = getEntityId(assignment);
  const subId = getEntityId(submission) || 'new';
  const count = submission?.submissionCount || 0;
  const status = submission?.status || 'none';
  return `${assignmentId}-${subId}-${count}-${status}`;
};

/**
 * Displays a student's submission status, grading outcome, resubmit feedback, and editable form or locked preview.
 * @param {object} props - Component props.
 * @param {object} props.assignment - Assignment metadata (`dueDate`, `allowLateSubmission`, `maxPoints`).
 * @param {string} props.courseId - Owning course ID.
 * @param {object|null} props.submission - Current student submission record, if any.
 * @param {{sessionReady: boolean, mediaError: string|null}} [props.mediaSession] - Media cookie session state.
 * @param {Function} props.onSubmissionSaved - Callback invoked after saving a submission.
 * @param {Function} props.t - Translation function.
 * @param {Function} props.tServer - Server error translator.
 * @param {string} props.lang - Active UI locale code.
 * @returns {React.ReactElement} Student submission panel.
 */
export const StudentSubmissionPanel = ({
  assignment,
  courseId,
  submission,
  mediaSession,
  onSubmissionSaved,
  t,
  tServer,
  lang,
}) => {
  const { nowMs, refreshNow } = useDeadlineClock(assignment?.dueDate);
  const lockState = computeSubmissionLockState({ assignment, submission, nowMs });
  const formKey = buildSubmissionFormKey(assignment, submission);

  return (
    <div className="space-y-4 rounded-md border border-mountain bg-surface p-5 shadow-[var(--shadow-sheet-sm)]">
      <SubmissionStatusHeader submission={submission} lang={lang} t={t} />

      <GradedOutcomeCard
        submission={submission}
        maxPoints={assignment.maxPoints}
        lang={lang}
        t={t}
      />

      <ResubmitFeedbackBanner submission={submission} t={t} />

      {lockState.canEdit ? (
        <StudentSubmissionForm
          key={formKey}
          assignment={assignment}
          courseId={courseId}
          submission={submission}
          lockState={lockState}
          onSubmissionSaved={onSubmissionSaved}
          onDeadlineReached={refreshNow}
          t={t}
          tServer={tServer}
        />
      ) : (
        <LockedSubmissionView
          submission={submission}
          lockState={lockState}
          mediaSession={mediaSession}
          t={t}
        />
      )}
    </div>
  );
};
