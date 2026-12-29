/**
 * @file Editable student assignment submission form supporting text, external URL,
 * and private submission file uploads.
 */

import React from 'react';
import { Clock } from '@phosphor-icons/react';
import { filesAPI } from '../../services/api';
import { AlertBanner } from '../ui/AlertBanner';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Textarea } from '../ui/textarea';
import { FileUploader } from '../media/FileUploader';
import { useStudentSubmission } from './useStudentSubmission';
import { MAX_SUBMISSION_FILES, SUBMISSION_FILE_ACCEPT } from './assignmentHelpers';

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
      <Label htmlFor="submission-text" className="mb-1.5">
        {t('submission.textResponseLabel')}{' '}
        <span className="text-xs font-normal text-ink-muted">{t('modal.optional')}</span>
      </Label>
      <Textarea
        id="submission-text"
        rows={4}
        dir={text ? 'auto' : undefined}
        maxLength={20000}
        disabled={submitting}
        value={text}
        onChange={(e) => onTextChange(e.target.value)}
        placeholder={t('submission.textResponsePlaceholder')}
      />
    </div>

    <div>
      <Label htmlFor="submission-url" className="mb-1.5">
        {t('submission.externalUrlLabel')}{' '}
        <span className="text-xs font-normal text-ink-muted">{t('modal.optional')}</span>
      </Label>
      <Input
        id="submission-url"
        type="url"
        dir="ltr"
        maxLength={2000}
        disabled={submitting}
        value={externalUrl}
        onChange={(e) => onUrlChange(e.target.value)}
        placeholder="https://..."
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

      <div className="rounded-md border border-mountain bg-recessed p-4">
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
        <Button
          type="submit"
          variant="default"
          disabled={state.submitting || state.isUploading}
          className="w-full justify-center px-5 sm:w-auto"
        >
          {getSubmitButtonLabel({
            submitting: state.submitting,
            isResubmitRequested: lockState.isResubmitRequested,
            hasSubmission: Boolean(submission),
            t,
          })}
        </Button>
      </div>
    </form>
  );
};
