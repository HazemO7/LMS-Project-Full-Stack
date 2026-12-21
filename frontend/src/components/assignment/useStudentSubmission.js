/**
 * @file Student submission lifecycle hooks: live deadline ticking plus form state,
 * private pending-file cleanup, pre-submit deadline enforcement, and persistence.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { assignmentsAPI, filesAPI } from '../../services/api';
import { cleanupUnattachedPending, trackPendingAsset } from '../media/lessonFormHelpers';
import {
  buildSubmissionPayload,
  computeSubmissionLockState,
  getEntityId,
  validateStudentSubmission,
} from './assignmentHelpers';

// Browsers clamp setTimeout delays to a signed 32-bit integer (~24.8 days); add +250ms past
// the deadline so the fired tick cleanly evaluates as strictly past due.
const MAX_TIMEOUT_MS = 2_147_483_647;

const getInitialText = (submission) => (submission && submission.text) || '';
const getInitialUrl = (submission) => (submission && submission.externalUrl) || '';
const getInitialFiles = (submission) => (Array.isArray(submission?.files) ? submission.files : []);

const getDeadlineDelayMs = (dueDate, nowMs) => {
  if (!dueDate) return null;
  const dueMs = Date.parse(dueDate);
  if (!Number.isFinite(dueMs)) return null;
  const remaining = dueMs - Date.now();
  if (remaining > 0) return Math.min(remaining + 250, MAX_TIMEOUT_MS);
  return nowMs <= dueMs ? 0 : null;
};

/**
 * Tracks a live clock tick across an assignment dueDate so open submission panels update on expiry.
 * @param {string|null|undefined} dueDate - ISO due date timestamp.
 * @returns {{nowMs: number, refreshNow: Function}} Current epoch snapshot and manual refresh trigger.
 */
export const useDeadlineClock = (dueDate) => {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const delay = getDeadlineDelayMs(dueDate, nowMs);
    if (delay === null) return undefined;
    const timerId = window.setTimeout(() => setNowMs(Date.now()), delay);
    return () => window.clearTimeout(timerId);
  }, [dueDate, nowMs]);

  const refreshNow = useCallback(() => setNowMs(Date.now()), []);
  return { nowMs, refreshNow };
};

const cleanupAfterSave = (pendingIdsRef, savedFiles) => {
  const kept = new Set(savedFiles || []);
  cleanupUnattachedPending(pendingIdsRef.current, filesAPI.deleteFile, kept);
  pendingIdsRef.current = [];
};

// Keep IDs belonging to an active PUT /submission call out of unmount cleanup until it settles.
const cleanupOrphanedPendingOnUnmount = (pendingIdsRef, inFlightFilesRef) => {
  if (pendingIdsRef.current.length === 0) return;
  cleanupUnattachedPending(pendingIdsRef.current, filesAPI.deleteFile, inFlightFilesRef.current);
  pendingIdsRef.current = [];
};

const usePendingSubmissionLifecycle = (pendingIdsRef, inFlightFilesRef, mountedRef) => {
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cleanupOrphanedPendingOnUnmount(pendingIdsRef, inFlightFilesRef);
    };
  }, [pendingIdsRef, inFlightFilesRef, mountedRef]);
};

// Re-check against Date.now() on submit in case the tab slept past the scheduled deadline timeout.
const checkDeadlineBeforeSubmit = ({ assignment, submission, onDeadlineReached, setError, t }) => {
  const latestLock = computeSubmissionLockState({ assignment, submission, nowMs: Date.now() });
  if (!latestLock.isLateBlocked) return true;
  if (onDeadlineReached) onDeadlineReached();
  setError(t('submission.deadlinePassedLocked'));
  return false;
};

const validateSubmissionBeforeSubmit = ({
  isUploading,
  text,
  externalUrl,
  files,
  setError,
  t,
}) => {
  if (isUploading) {
    setError(t('media.waitForUpload'));
    return false;
  }
  const validationErr = validateStudentSubmission({ text, externalUrl, files, t });
  if (!validationErr) return true;
  setError(validationErr);
  return false;
};

const getSavedSubmissionMeta = (submission) => ({
  wasResubmit: Boolean(submission && submission.status === 'resubmit_requested'),
  wasUpdate: Boolean(submission),
});

const handleSubmitFailure = ({ err, mountedRef, inFlightFilesRef, setError }) => {
  const failedInFlightIds = Array.from(inFlightFilesRef.current);
  inFlightFilesRef.current = new Set();
  // Delete deferred uploads if the component already unmounted before the submission request failed.
  if (!mountedRef.current) {
    cleanupUnattachedPending(failedInFlightIds, filesAPI.deleteFile);
    return;
  }
  setError(err.message || 'Failed to submit assignment');
};

const executeSubmissionSave = async ({
  assignmentId,
  payload,
  submission,
  refs,
  setSubmitting,
  setError,
  onSubmissionSaved,
}) => {
  refs.inFlightFilesRef.current = new Set(payload.files);
  refs.submittingRef.current = true;
  setSubmitting(true);
  setError('');
  try {
    const res = await assignmentsAPI.upsertSubmission(assignmentId, payload);
    refs.inFlightFilesRef.current = new Set();
    cleanupAfterSave(refs.pendingIdsRef, payload.files);
    if (refs.mountedRef.current) {
      onSubmissionSaved((res && res.data) || res, getSavedSubmissionMeta(submission));
    }
  } catch (err) {
    handleSubmitFailure({
      err,
      mountedRef: refs.mountedRef,
      inFlightFilesRef: refs.inFlightFilesRef,
      setError,
    });
  } finally {
    refs.submittingRef.current = false;
    if (refs.mountedRef.current) setSubmitting(false);
  }
};

const submitSubmissionIfValid = async ({
  e,
  assignment,
  submission,
  fields,
  refs,
  callbacks,
  t,
}) => {
  e.preventDefault();
  if (refs.submittingRef.current) return;
  const deadlineOk = checkDeadlineBeforeSubmit({
    assignment,
    submission,
    onDeadlineReached: callbacks.onDeadlineReached,
    setError: callbacks.setError,
    t,
  });
  if (!deadlineOk) return;

  const isValid = validateSubmissionBeforeSubmit({
    isUploading: fields.isUploading,
    text: fields.text,
    externalUrl: fields.externalUrl,
    files: fields.files,
    setError: callbacks.setError,
    t,
  });
  if (!isValid) return;

  const payload = buildSubmissionPayload({
    text: fields.text,
    externalUrl: fields.externalUrl,
    files: fields.files,
  });
  await executeSubmissionSave({
    assignmentId: getEntityId(assignment),
    payload,
    submission,
    refs,
    setSubmitting: callbacks.setSubmitting,
    setError: callbacks.setError,
    onSubmissionSaved: callbacks.onSubmissionSaved,
  });
};

/**
 * Manages student submission form state, pending file tracking, and PUT /submission persistence.
 * @param {object} params - Hook parameters.
 * @param {object} params.assignment - Assignment metadata used for ID and deadline checks.
 * @param {object|null} params.submission - Existing submission record for updates/resubmissions.
 * @param {Function} params.onSubmissionSaved - Called with `(savedSubmission, { wasResubmit, wasUpdate })`.
 * @param {Function} [params.onDeadlineReached] - Called to sync parent clock state if deadline passed.
 * @param {Function} params.t - Translation function.
 * @returns {object} Form values, upload/submit flags, error state, file handlers, and submit handler.
 */
export const useStudentSubmission = ({
  assignment,
  submission,
  onSubmissionSaved,
  onDeadlineReached,
  t,
}) => {
  const [text, setText] = useState(() => getInitialText(submission));
  const [externalUrl, setExternalUrl] = useState(() => getInitialUrl(submission));
  const [files, setFiles] = useState(() => getInitialFiles(submission));
  const [isUploading, setIsUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const pendingIdsRef = useRef([]);
  const inFlightFilesRef = useRef(new Set());
  const submittingRef = useRef(false);
  const mountedRef = useRef(true);

  usePendingSubmissionLifecycle(pendingIdsRef, inFlightFilesRef, mountedRef);

  const handleFileUploaded = useCallback((asset) => {
    trackPendingAsset(pendingIdsRef, asset);
    setFiles((prev) => [...prev, asset]);
  }, []);

  const handleFileRemoved = useCallback((removed) => {
    const removedId = getEntityId(removed);
    setFiles((prev) => prev.filter((item) => getEntityId(item) !== removedId));
  }, []);

  const handleSubmit = (e) =>
    submitSubmissionIfValid({
      e,
      assignment,
      submission,
      fields: { isUploading, text, externalUrl, files },
      refs: { pendingIdsRef, inFlightFilesRef, submittingRef, mountedRef },
      callbacks: { setSubmitting, setError, onSubmissionSaved, onDeadlineReached },
      t,
    });

  return {
    text,
    setText,
    externalUrl,
    setExternalUrl,
    files,
    isUploading,
    setIsUploading,
    submitting,
    error,
    setError,
    handleFileUploaded,
    handleFileRemoved,
    handleSubmit,
  };
};
