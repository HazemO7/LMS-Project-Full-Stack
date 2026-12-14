import React from 'react';
import { CheckCircle, Clock, Lock, Warning } from '@phosphor-icons/react';
import { filesAPI } from '../../services/api';
import { AlertBanner } from '../ui/AlertBanner';
import { FileUploader } from '../media/FileUploader';
import { SubmissionFilesPreview } from './SubmissionFilesPreview';
import { useStudentSubmission } from './useStudentSubmission';
import {
  computeSubmissionLockState,
  formatAssignmentDate,
  getEntityId,
  getGraderDisplayName,
  getSubmissionStatusMeta,
  MAX_SUBMISSION_FILES,
  SUBMISSION_FILE_ACCEPT,
} from './assignmentHelpers';

const INPUT_CLASS =
  'w-full rounded-lg border border-[#99F6E4] px-3.5 py-2.5 text-start text-sm text-[#0D2E2F] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20';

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

const ResubmitFeedbackBanner = ({ submission, t }) => {
  if (submission?.status === 'resubmit_requested') {
    return (
      <div className="rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-4 text-start">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#92400E]">
          <Warning size={18} weight="fill" aria-hidden="true" />
          <span>{t('submission.resubmitBannerTitle')}</span>
        </div>
        <p className="mt-1 text-xs text-[#92400E]">{t('submission.resubmitBypassNote')}</p>
        <FeedbackQuoteBox
          feedback={submission.feedback}
          borderClass="border-[#FDE68A]"
          titleClass="text-[#92400E]"
          t={t}
        />
      </div>
    );
  }

  if (submission?.status === 'submitted' && submission.feedback) {
    return (
      <div className="rounded-xl border border-[#99F6E4] bg-[#F0FDFA] p-3.5 text-start">
        <p className="text-xs font-semibold text-[#0F766E]">{t('submission.previousFeedbackLabel')}</p>
        <p dir="auto" className="mt-1 whitespace-pre-wrap text-sm text-[#0D2E2F]">
          {submission.feedback}
        </p>
      </div>
    );
  }

  return null;
};

const getSubmitButtonLabel = ({ submitting, isResubmitRequested, hasSubmission, t }) => {
  if (submitting) return t('submission.submittingBtn');
  if (isResubmitRequested) return t('submission.resubmitBtn');
  if (hasSubmission) return t('submission.updateBtn');
  return t('submission.submitBtn');
};

const StudentSubmissionForm = ({
  assignment,
  courseId,
  submission,
  lockState,
  onSubmissionSaved,
  t,
  tServer,
}) => {
  const assignmentId = getEntityId(assignment);
  const state = useStudentSubmission({ assignmentId, submission, onSubmissionSaved, t });
  const showLateWarning =
    lockState.isPastDue && assignment.allowLateSubmission && !lockState.isResubmitRequested;

  return (
    <form onSubmit={state.handleSubmit} className="space-y-4">
      {state.error && (
        <AlertBanner variant="error" onDismiss={() => state.setError('')}>
          {tServer(state.error)}
        </AlertBanner>
      )}

      {showLateWarning && (
        <AlertBanner variant="warning">
          <div className="flex items-center gap-2">
            <Clock size={16} aria-hidden="true" className="shrink-0" />
            <span>{t('submission.willBeMarkedLateNotice')}</span>
          </div>
        </AlertBanner>
      )}

      <div>
        <label htmlFor="submission-text" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
          {t('submission.textResponseLabel')}{' '}
          <span className="font-normal text-[#4A6F70]">{t('modal.optional')}</span>
        </label>
        <textarea
          id="submission-text"
          rows={4}
          dir="auto"
          maxLength={20000}
          disabled={state.submitting}
          value={state.text}
          onChange={(e) => state.setText(e.target.value)}
          placeholder={t('submission.textResponsePlaceholder')}
          className={INPUT_CLASS}
        />
      </div>

      <div>
        <label htmlFor="submission-url" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
          {t('submission.externalUrlLabel')}{' '}
          <span className="font-normal text-[#4A6F70]">{t('modal.optional')}</span>
        </label>
        <input
          id="submission-url"
          type="url"
          dir="ltr"
          maxLength={2000}
          disabled={state.submitting}
          value={state.externalUrl}
          onChange={(e) => state.setExternalUrl(e.target.value)}
          placeholder="https://..."
          className={`min-h-[44px] ${INPUT_CLASS}`}
        />
      </div>

      <div className="rounded-xl border border-[#CCFBF1] bg-[#F0FDFA]/40 p-4">
        <FileUploader
          courseId={courseId}
          uploadFn={filesAPI.uploadSubmission}
          maxFiles={MAX_SUBMISSION_FILES}
          accept={SUBMISSION_FILE_ACCEPT}
          label={t('submission.filesLabel')}
          helperText={t('submission.filesHint', { max: MAX_SUBMISSION_FILES })}
          multiple
          existingFiles={state.files}
          onUploaded={state.handleFileUploaded}
          onRemove={state.handleFileRemoved}
          onUploadingChange={state.setIsUploading}
          disabled={state.submitting}
        />
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={state.submitting || state.isUploading}
          className="inline-flex min-h-[44px] items-center rounded-lg bg-[#0F766E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#115E59] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488] disabled:opacity-60"
        >
          {getSubmitButtonLabel({
            submitting: state.submitting,
            isResubmitRequested: lockState.isResubmitRequested,
            hasSubmission: Boolean(submission),
            t,
          })}
        </button>
      </div>
    </form>
  );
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

const buildSubmissionFormKey = (assignment, submission) => {
  const assignmentId = getEntityId(assignment);
  const subId = getEntityId(submission) || 'new';
  const count = submission?.submissionCount || 0;
  const status = submission?.status || 'none';
  return `${assignmentId}-${subId}-${count}-${status}`;
};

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
  const lockState = computeSubmissionLockState({ assignment, submission });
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
