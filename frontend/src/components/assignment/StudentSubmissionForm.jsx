/**
 * @file Editable student assignment submission form supporting text, external URL,
 * and private submission file uploads.
 */

import React from 'react';
import { Clock } from '@phosphor-icons/react';
import { filesAPI } from '../../services/api';
import { AlertBanner } from '../ui/AlertBanner';
import { FileUploader } from '../media/FileUploader';
import { useStudentSubmission } from './useStudentSubmission';
import { MAX_SUBMISSION_FILES, SUBMISSION_FILE_ACCEPT } from './assignmentHelpers';

const INPUT_CLASS =
  'w-full rounded-lg border border-[#99F6E4] px-3.5 py-2.5 text-start text-sm text-[#0D2E2F] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20';

// Resubmissions requested by an instructor are exempt from late-submission warnings/blocking.
const shouldShowLateWarning = (assignment, lockState) => {
  if (!lockState.isPastDue || lockState.isResubmitRequested) return false;
  return Boolean(assignment.allowLateSubmission);
};

const getSubmitButtonLabel = ({ submitting, isResubmitRequested, hasSubmission, t }) => {
  if (submitting) return t('submission.submittingBtn');
  if (isResubmitRequested) return t('submission.resubmitBtn');
  if (hasSubmission) return t('submission.updateBtn');
  return t('submission.submitBtn');
};

const LateSubmissionWarning = ({ visible, t }) => {
  if (!visible) return null;
  return (
    <AlertBanner variant="warning">
      <div className="flex items-center gap-2">
        <Clock size={16} aria-hidden="true" className="shrink-0" />
        <span>{t('submission.willBeMarkedLateNotice')}</span>
      </div>
    </AlertBanner>
  );
};

const SubmissionTextUrlFields = ({
  text,
  externalUrl,
  submitting,
  onTextChange,
  onUrlChange,
  t,
}) => (
  <>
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
        disabled={submitting}
        value={text}
        onChange={(e) => onTextChange(e.target.value)}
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
        disabled={submitting}
        value={externalUrl}
        onChange={(e) => onUrlChange(e.target.value)}
        placeholder="https://..."
        className={`min-h-[44px] ${INPUT_CLASS}`}
      />
    </div>
  </>
);

/**
 * Renders the student submission editor wired to the private `filesAPI.uploadSubmission` endpoint.
 * @param {object} props - Component props.
 * @param {object} props.assignment - Assignment metadata.
 * @param {string} props.courseId - Owning course ID for upload scoping.
 * @param {object|null} props.submission - Existing submission when updating or resubmitting.
 * @param {{isPastDue: boolean, isResubmitRequested: boolean}} props.lockState - Current deadline/resubmit lock state.
 * @param {Function} props.onSubmissionSaved - Callback fired after `PUT /submission` succeeds.
 * @param {Function} props.onDeadlineReached - Callback forcing a clock tick if deadline passes before submit.
 * @param {Function} props.t - Translation function.
 * @param {Function} props.tServer - Server error translator.
 * @returns {React.ReactElement} Student submission form.
 */
export const StudentSubmissionForm = ({
  assignment,
  courseId,
  submission,
  lockState,
  onSubmissionSaved,
  onDeadlineReached,
  t,
  tServer,
}) => {
  const state = useStudentSubmission({
    assignment,
    submission,
    onSubmissionSaved,
    onDeadlineReached,
    t,
  });

  return (
    <form onSubmit={state.handleSubmit} className="space-y-4">
      {state.error && (
        <AlertBanner variant="error" onDismiss={() => state.setError('')}>
          {tServer(state.error)}
        </AlertBanner>
      )}

      <LateSubmissionWarning visible={shouldShowLateWarning(assignment, lockState)} t={t} />

      <SubmissionTextUrlFields
        text={state.text}
        externalUrl={state.externalUrl}
        submitting={state.submitting}
        onTextChange={state.setText}
        onUrlChange={state.setExternalUrl}
        t={t}
      />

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
