import { useCallback, useEffect, useRef, useState } from 'react';
import { assignmentsAPI, filesAPI } from '../../services/api';
import { cleanupUnattachedPending, trackPendingAsset } from '../media/lessonFormHelpers';
import {
  buildAssignmentPayload,
  getEntityId,
  hydrateAssignmentForm,
  validateAssignmentForm,
} from './assignmentHelpers';

const submitAssignmentRequest = async ({ isEdit, assignmentId, payload }) => {
  const res = isEdit
    ? await assignmentsAPI.update(assignmentId, payload)
    : await assignmentsAPI.create(payload);
  return (res && res.data) || res;
};

const cleanupSavedPending = (pendingIdsRef, attachments) => {
  const kept = new Set(attachments || []);
  cleanupUnattachedPending(pendingIdsRef.current, filesAPI.deleteFile, kept);
  pendingIdsRef.current = [];
};

const cleanupOrphanedPendingOnUnmount = (pendingIdsRef, inFlightFilesRef) => {
  if (pendingIdsRef.current.length === 0) return;
  cleanupUnattachedPending(pendingIdsRef.current, filesAPI.deleteFile, inFlightFilesRef.current);
  pendingIdsRef.current = [];
};

const usePendingCleanupLifecycle = (pendingIdsRef, inFlightFilesRef, mountedRef) => {
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cleanupOrphanedPendingOnUnmount(pendingIdsRef, inFlightFilesRef);
    };
  }, [pendingIdsRef, inFlightFilesRef, mountedRef]);
};

const validateModalSubmit = ({
  isUploading,
  formState,
  setNotesTab,
  setError,
  t,
}) => {
  if (isUploading) {
    setError(t('media.waitForUpload'));
    return false;
  }
  const validationError = validateAssignmentForm(formState, t);
  if (!validationError) return true;
  if (!String(formState.instructions || '').trim()) {
    setNotesTab('write');
  }
  setError(validationError);
  return false;
};

const handleModalSaveFailure = ({ err, mountedRef, inFlightFilesRef, setError }) => {
  const failedInFlightIds = Array.from(inFlightFilesRef.current);
  inFlightFilesRef.current = new Set();
  if (!mountedRef.current) {
    cleanupUnattachedPending(failedInFlightIds, filesAPI.deleteFile);
    return;
  }
  setError(err.message || 'Failed to save assignment');
};

const executeAssignmentSave = async ({
  isEdit,
  assignmentId,
  payload,
  refs,
  callbacks,
  setError,
}) => {
  refs.inFlightFilesRef.current = new Set(payload.attachments);
  refs.savingRef.current = true;
  callbacks.setSaving(true);
  setError('');
  try {
    const saved = await submitAssignmentRequest({ isEdit, assignmentId, payload });
    refs.inFlightFilesRef.current = new Set();
    cleanupSavedPending(refs.pendingIdsRef, payload.attachments);
    if (refs.mountedRef.current) {
      callbacks.onSaved(saved, isEdit);
      callbacks.onHide();
    }
  } catch (err) {
    handleModalSaveFailure({
      err,
      mountedRef: refs.mountedRef,
      inFlightFilesRef: refs.inFlightFilesRef,
      setError,
    });
  } finally {
    refs.savingRef.current = false;
    if (refs.mountedRef.current) callbacks.setSaving(false);
  }
};

const applyFieldUpdate = (prev, field, valueOrUpdater) => ({
  ...prev,
  [field]: typeof valueOrUpdater === 'function' ? valueOrUpdater(prev[field]) : valueOrUpdater,
});

const useAttachmentFieldHandlers = (setField, pendingIdsRef) => {
  const handleAttachmentUploaded = useCallback(
    (asset) => {
      trackPendingAsset(pendingIdsRef, asset);
      setField('attachments', (prev = []) => [...prev, asset]);
    },
    [setField, pendingIdsRef]
  );

  const handleAttachmentRemoved = useCallback(
    (removed) => {
      const removedId = getEntityId(removed);
      setField('attachments', (prev = []) => prev.filter((item) => getEntityId(item) !== removedId));
    },
    [setField]
  );

  return { handleAttachmentUploaded, handleAttachmentRemoved };
};

const submitAssignmentModalIfValid = async ({
  e,
  courseId,
  initialAssignment,
  assignmentId,
  isEdit,
  fields,
  refs,
  setters,
  callbacks,
  t,
}) => {
  e.preventDefault();
  if (refs.savingRef.current) return;
  const ok = validateModalSubmit({
    isUploading: fields.isUploading,
    formState: fields.formState,
    setNotesTab: setters.setNotesTab,
    setError: setters.setError,
    t,
  });
  if (!ok) return;

  const payload = buildAssignmentPayload(fields.formState, {
    courseId,
    isEdit,
    initialDueDate: (initialAssignment && initialAssignment.dueDate) || null,
  });
  await executeAssignmentSave({
    isEdit,
    assignmentId,
    payload,
    refs,
    callbacks,
    setError: setters.setError,
  });
};

/**
 * Manages assignment creation/editing form state, pending attachment cleanup, and API submission.
 */
export const useAssignmentModalForm = ({
  courseId,
  defaultModuleId,
  initialAssignment,
  callbacks,
  t,
}) => {
  const assignmentId = getEntityId(initialAssignment);
  const isEdit = Boolean(assignmentId);
  const [formState, setFormState] = useState(() =>
    hydrateAssignmentForm(initialAssignment, defaultModuleId)
  );
  const [notesTab, setNotesTab] = useState('write');
  const [error, setError] = useState('');
  const [isUploading, setIsUploading] = useState(false);

  const pendingIdsRef = useRef([]);
  const inFlightFilesRef = useRef(new Set());
  const savingRef = useRef(false);
  const mountedRef = useRef(true);

  usePendingCleanupLifecycle(pendingIdsRef, inFlightFilesRef, mountedRef);

  const setField = useCallback((field, valueOrUpdater) => {
    setFormState((prev) => applyFieldUpdate(prev, field, valueOrUpdater));
  }, []);

  const attachmentHandlers = useAttachmentFieldHandlers(setField, pendingIdsRef);

  const cleanupBeforeClose = useCallback(() => {
    cleanupUnattachedPending(pendingIdsRef.current, filesAPI.deleteFile, inFlightFilesRef.current);
    pendingIdsRef.current = [];
  }, []);

  const handleSubmit = (e) =>
    submitAssignmentModalIfValid({
      e,
      courseId,
      initialAssignment,
      assignmentId,
      isEdit,
      fields: { isUploading, formState },
      refs: { pendingIdsRef, inFlightFilesRef, savingRef, mountedRef },
      setters: { setNotesTab, setError },
      callbacks,
      t,
    });

  return {
    isEdit,
    formState,
    notesTab,
    setNotesTab,
    error,
    setError,
    isUploading,
    setIsUploading,
    setField,
    ...attachmentHandlers,
    cleanupBeforeClose,
    handleSubmit,
  };
};
