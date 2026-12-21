/**
 * @file Instructor editor for previewing a single student submission and recording
 * a grade or requesting a resubmission with optimistic concurrency checks.
 */

import React, { useEffect, useRef, useState } from 'react';
import { assignmentsAPI } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { AlertBanner } from '../ui/AlertBanner';
import { SubmissionFilesPreview } from './SubmissionFilesPreview';
import { GradingDecisionFields, SelectedStudentHeader } from './GradingFormFields';
import { buildGradePayload, getEntityId, validateGradeForm } from './assignmentHelpers';

const getInitialDecision = (submission) =>
  submission.status === 'resubmit_requested' ? 'resubmit_requested' : 'graded';

const getInitialScore = (submission) => {
  if (submission.score === null || submission.score === undefined) return '';
  return String(submission.score);
};

const getGradeToastKey = (decision) =>
  decision === 'graded' ? 'grading.toastGraded' : 'grading.toastResubmitRequested';

const applyGradeError = ({ err, mountedRef, setters }) => {
  if (!mountedRef.current) return;
  // HTTP 409 indicates the student uploaded a newer revision while the grader had this view open.
  if (err.status === 409) setters.setHasConflict(true);
  setters.setError(err.message || 'Failed to save grade');
};

const executeGradeSave = async ({ submission, decision, scoreInput, feedback, refs, setters, callbacks, t }) => {
  refs.savingRef.current = true;
  setters.setSaving(true);
  setters.setError('');
  setters.setHasConflict(false);
  try {
    const payload = buildGradePayload({
      decision,
      scoreInput,
      feedback,
      expectedSubmissionCount: submission.submissionCount,
    });
    await assignmentsAPI.gradeSubmission(getEntityId(submission), payload);
    if (refs.mountedRef.current) {
      callbacks.addToast(t(getGradeToastKey(decision)), 'success');
      callbacks.onReloadSubmissions();
      callbacks.onGraded();
    }
  } catch (err) {
    applyGradeError({ err, mountedRef: refs.mountedRef, setters });
  } finally {
    refs.savingRef.current = false;
    if (refs.mountedRef.current) setters.setSaving(false);
  }
};

const GradeErrorBanner = ({ error, hasConflict, onDismiss, onReloadSubmissions, t, tServer }) => {
  if (!error) return null;
  return (
    <AlertBanner variant="error" onDismiss={onDismiss}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>{tServer(error)}</span>
        {hasConflict && (
          <button
            type="button"
            onClick={onReloadSubmissions}
            className="rounded border border-[#DC2626] bg-white px-2.5 py-1 text-xs font-semibold text-[#DC2626] hover:bg-[#FEF2F2]"
          >
            {t('grading.reloadLatestBtn')}
          </button>
        )}
      </div>
    </AlertBanner>
  );
};

/**
 * Renders a student submission preview alongside the grade/resubmit form.
 * Expects the parent to key this component by submission ID and revision metadata to reset local edits.
 * @param {object} props - Component props.
 * @param {object} props.submission - Active submission record to evaluate.
 * @param {number} props.maxPoints - Assignment maximum points.
 * @param {{sessionReady: boolean, mediaError: string|null}} [props.mediaSession] - Media cookie session state.
 * @param {Function} props.onReloadSubmissions - Refreshes the submission list (also used after 409 conflicts).
 * @param {Function} props.onGraded - Notifies the workspace to refresh assignment counts after saving.
 * @param {Function} props.t - Translation function.
 * @param {Function} props.tServer - Server error translator.
 * @param {string} props.lang - Active UI locale code.
 * @returns {React.ReactElement} Submission grading editor card.
 */
export const GradingSubmissionEditor = ({
  submission,
  maxPoints,
  mediaSession,
  onReloadSubmissions,
  onGraded,
  t,
  tServer,
  lang,
}) => {
  const { addToast } = useToast();
  const [decision, setDecision] = useState(() => getInitialDecision(submission));
  const [scoreInput, setScoreInput] = useState(() => getInitialScore(submission));
  const [feedback, setFeedback] = useState(() => submission.feedback || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [hasConflict, setHasConflict] = useState(false);

  const savingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleSubmitGrade = (e) => {
    e.preventDefault();
    if (savingRef.current) return;
    const validationErr = validateGradeForm({ decision, scoreInput, feedback, maxPoints, t });
    if (validationErr) {
      setError(validationErr);
      return;
    }
    executeGradeSave({
      submission,
      decision,
      scoreInput,
      feedback,
      refs: { savingRef, mountedRef },
      setters: { setSaving, setError, setHasConflict },
      callbacks: { addToast, onReloadSubmissions, onGraded },
      t,
    });
  };

  return (
    <div className="space-y-5 rounded-2xl border border-[#99F6E4] bg-white p-5">
      <SelectedStudentHeader submission={submission} lang={lang} t={t} />

      <SubmissionFilesPreview
        text={submission.text}
        externalUrl={submission.externalUrl}
        files={submission.files}
        mediaSession={mediaSession}
        t={t}
      />

      <form onSubmit={handleSubmitGrade} className="space-y-4 border-t border-[#CCFBF1] pt-4">
        <h4 className="font-display text-sm font-semibold text-[#0D2E2F]">
          {t('grading.evaluateHeading')}
        </h4>

        <GradeErrorBanner
          error={error}
          hasConflict={hasConflict}
          onDismiss={() => setError('')}
          onReloadSubmissions={onReloadSubmissions}
          t={t}
          tServer={tServer}
        />

        <GradingDecisionFields
          decision={decision}
          scoreInput={scoreInput}
          feedback={feedback}
          maxPoints={maxPoints}
          saving={saving}
          onDecisionChange={setDecision}
          onScoreChange={setScoreInput}
          onFeedbackChange={setFeedback}
          t={t}
        />

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[44px] items-center rounded-lg bg-[#0F766E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
          >
            {saving ? t('common.saving') : t('grading.saveBtn')}
          </button>
        </div>
      </form>
    </div>
  );
};
