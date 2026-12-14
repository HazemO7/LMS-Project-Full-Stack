import { useCallback, useEffect, useRef, useState } from 'react';
import { assignmentsAPI } from '../../services/api';
import { useToast } from '../../context/ToastContext';

const getSubmissionToastKey = ({ wasResubmit, wasUpdate }) => {
  if (wasResubmit) return 'submission.toastResubmitted';
  if (wasUpdate) return 'submission.toastUpdated';
  return 'submission.toastSubmitted';
};

const getErrorMessage = (err) => (err && err.message) || 'Failed to load assignment';

const unwrapAssignment = (res) => (res && res.data) || res;

/**
 * Loads full assignment details and coordinates student submission & instructor grading refreshes.
 */
export const useAssignmentWorkspace = ({ assignmentId, refreshVersion, actions, t }) => {
  const { addToast } = useToast();
  const [assignment, setAssignment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reloadError, setReloadError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  const actionsRef = useRef(actions);
  const mountedRef = useRef(true);
  const reqIdRef = useRef(0);

  useEffect(() => {
    actionsRef.current = actions;
  }, [actions]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const isActiveReq = useCallback(
    (isCancelled, reqId) => !isCancelled() && mountedRef.current && reqIdRef.current === reqId,
    []
  );

  const loadAssignment = useCallback(
    async (isCancelled) => {
      const reqId = ++reqIdRef.current;
      setLoading(true);
      setReloadError('');
      try {
        const res = await assignmentsAPI.getById(assignmentId);
        if (isActiveReq(isCancelled, reqId)) setAssignment(unwrapAssignment(res));
      } catch (err) {
        if (isActiveReq(isCancelled, reqId)) setReloadError(getErrorMessage(err));
      } finally {
        if (isActiveReq(isCancelled, reqId)) setLoading(false);
      }
    },
    [assignmentId, isActiveReq]
  );

  useEffect(() => {
    let cancelled = false;
    loadAssignment(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [loadAssignment, refreshVersion, reloadTick]);

  const refreshSilently = useCallback(async () => {
    const reqId = ++reqIdRef.current;
    try {
      const res = await assignmentsAPI.getById(assignmentId);
      if (mountedRef.current && reqIdRef.current === reqId) {
        setAssignment(unwrapAssignment(res));
      }
    } catch {
      // Preserve current workspace view if silent refresh fails
    } finally {
      if (mountedRef.current && reqIdRef.current === reqId) {
        setLoading(false);
      }
    }
  }, [assignmentId]);

  const handleSubmissionSaved = useCallback(
    (savedSubmission, meta) => {
      setAssignment((prev) => (prev ? { ...prev, submission: savedSubmission } : prev));
      addToast(t(getSubmissionToastKey(meta)), 'success');
      actionsRef.current.onAssignmentStateChanged();
      actionsRef.current.onRefreshProgress();
    },
    [addToast, t]
  );

  const handleGraded = useCallback(() => {
    refreshSilently();
    actionsRef.current.onAssignmentStateChanged();
  }, [refreshSilently]);

  return {
    assignment,
    loading,
    reloadError,
    retryLoad: () => setReloadTick((prev) => prev + 1),
    handleSubmissionSaved,
    handleGraded,
  };
};
