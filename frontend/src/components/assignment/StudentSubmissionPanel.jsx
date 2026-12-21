/**
 * @file Student-facing assignment submission panel combining status badges, graded outcome card,
 * instructor feedback/resubmit prompts, live deadline locking, and submission form or read-only preview.
 */

import React from 'react';
import { CheckCircle, Lock, Warning } from '@phosphor-icons/react';
import { AlertBanner } from '../ui/AlertBanner';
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
        <span className="rounded-md bg-[#FEF2F2] px-2 py-0.5 text-xs font-semibold text-[#DC2626]">
          {t('submission.lateBadge')}
        </span>
      )}
      {count > 0 && (
        <span
          dir="ltr"
          className="font-mono-tabular rounded-md bg-[#F0FDFA] px-2 py-0.5 text-xs font-medium text-[#335C5D] ring-1 ring-[#CCFBF1]"
        >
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
      <h3 className="font-display text-base font-semibold text-[#0D2E2F]">
        {t('submission.heading')}
      </h3>
      <span className={`rounded-md px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}>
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
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CCFBF1] pb-3">
      <SubmissionHeaderBadges submission={submission} t={t} />
      {submittedAtText && (
        <span className="text-xs text-[#4A6F70]">
          {t('submission.lastSubmittedAt', { date: submittedAtText })}
        </span>
      )}
    </div>
  );
};

const FeedbackQuoteBox = ({ feedback, title, borderClass, titleClass, t }) => {
  if (!feedback) return null;
  return (
    <div className={`mt-3 rounded-lg border bg-white/90 p-3 ${borderClass}`}>
      <p className={`text-xs font-semibold ${titleClass}`}>
        {title || t('submission.instructorFeedbackLabel')}
      </p>
      <p dir="auto" className="mt-1 whitespace-pre-wrap text-sm text-[#0D2E2F]">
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
    <div className="rounded-xl border border-[#6EE7B7] bg-[#ECFDF5] p-4 text-start">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#065F46]">
          <CheckCircle size={18} weight="fill" aria-hidden="true" />
          <span>{t('submission.gradedBannerTitle')}</span>
        </div>
        <span dir="ltr" className="font-mono-tabular text-lg font-bold text-[#065F46]">
          {submission.score ?? 0}/{maxPoints}
        </span>
      </div>
      <p className="mt-1.5 text-xs text-[#047857]">
        {t('grading.gradedByLabel', { name: graderName })}
        {gradedAtText ? ` · ${gradedAtText}` : ''}
      </p>
      <FeedbackQuoteBox
        feedback={submission.feedback}
        borderClass="border-[#A7F3D0]"
        titleClass="text-[#065F46]"
        t={t}
      />
    </div>
  );
};

const ResubmitRequestedCard = ({ feedback, t }) => (
  <div className="rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-4 text-start">
    <div className="flex items-center gap-2 text-sm font-semibold text-[#92400E]">
      <Warning size={18} weight="fill" aria-hidden="true" />
      <span>{t('submission.resubmitBannerTitle')}</span>
    </div>
    <p className="mt-1 text-xs text-[#92400E]">{t('submission.resubmitBypassNote')}</p>
    <FeedbackQuoteBox
      feedback={feedback}
      borderClass="border-[#FDE68A]"
      titleClass="text-[#92400E]"
      t={t}
    />
  </div>
);

const PreviousFeedbackCard = ({ feedback, t }) => (
  <div className="rounded-xl border border-[#99F6E4] bg-[#F0FDFA] p-3.5 text-start">
    <p className="text-xs font-semibold text-[#0F766E]">{t('submission.previousFeedbackLabel')}</p>
    <p dir="auto" className="mt-1 whitespace-pre-wrap text-sm text-[#0D2E2F]">
      {feedback}
    </p>
  </div>
);

// Show the yellow action card while awaiting resubmission, and retain the previous note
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
    <div className="space-y-4 rounded-2xl border border-[#99F6E4] bg-[#F0FDFA]/30 p-5">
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
