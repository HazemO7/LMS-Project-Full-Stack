import { useCallback, useEffect, useRef, useState } from 'react';
import { assignmentsAPI, filesAPI } from '../../services/api';
import { cleanupUnattachedPending, trackPendingAsset } from '../media/lessonFormHelpers';
import {
  buildSubmissionPayload,
  getEntityId,
  validateStudentSubmission,
} from './assignmentHelpers';

const cleanupAfterSave = (pendingIdsRef, savedFiles) => {
  const kept = new Set(savedFiles || []);
  cleanupUnattachedPending(pendingIdsRef.current, filesAPI.deleteFile, kept);
  pendingIdsRef.current = [];
};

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

/**
 * Manages student submission form state, pending file tracking, and PUT /submission persistence.
 */
export const useStudentSubmission = ({ assignmentId, submission, onSubmissionSaved, t }) => {
  const [text, setText] = useState(() => submission?.text || '');
  const [externalUrl, setExternalUrl] = useState(() => submission?.externalUrl || '');
  const [files, setFiles] = useState(() => (Array.isArray(submission?.files) ? submission.files : []));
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

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submittingRef.current) return;
    if (!validateSubmissionBeforeSubmit({ isUploading, text, externalUrl, files, setError, t })) {
      return;
    }
    const payload = buildSubmissionPayload({ text, externalUrl, files });
    await executeSubmissionSave({
      assignmentId,
      payload,
      submission,
      refs: { pendingIdsRef, inFlightFilesRef, submittingRef, mountedRef },
      setSubmitting,
      setError,
      onSubmissionSaved,
    });
  };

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
