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

const isRequestActive = (isCancelled, mountedRef, reqIdRef, reqId) => {
  if (isCancelled() || !mountedRef.current) return false;
  return reqIdRef.current === reqId;
};

const runAssignmentLoad = async ({ assignmentId, refs, isCancelled, setters }) => {
  const reqId = ++refs.reqIdRef.current;
  setters.setLoading(true);
  setters.setReloadError('');
  try {
    const res = await assignmentsAPI.getById(assignmentId);
    if (isRequestActive(isCancelled, refs.mountedRef, refs.reqIdRef, reqId)) {
      setters.setAssignment(unwrapAssignment(res));
    }
  } catch (err) {
    if (isRequestActive(isCancelled, refs.mountedRef, refs.reqIdRef, reqId)) {
      setters.setReloadError(getErrorMessage(err));
    }
  } finally {
    if (isRequestActive(isCancelled, refs.mountedRef, refs.reqIdRef, reqId)) {
      setters.setLoading(false);
    }
  }
};

const runSilentAssignmentRefresh = async ({ assignmentId, refs, setters }) => {
  const reqId = ++refs.reqIdRef.current;
  try {
    const res = await assignmentsAPI.getById(assignmentId);
    if (refs.mountedRef.current && refs.reqIdRef.current === reqId) {
      setters.setAssignment(unwrapAssignment(res));
    }
  } catch {
    // Preserve current workspace view if silent refresh fails
  } finally {
    if (refs.mountedRef.current && refs.reqIdRef.current === reqId) {
      setters.setLoading(false);
    }
  }
};

const useMountedRef = () => {
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  return mountedRef;
};

const useActionsRef = (actions) => {
  const actionsRef = useRef(actions);
  useEffect(() => {
    actionsRef.current = actions;
  }, [actions]);
  return actionsRef;
};

/**
 * Loads full assignment details and coordinates student submission & instructor grading refreshes.
 */
export const useAssignmentWorkspace = ({ assignmentId, refreshVersion, actions, t }) => {
  const { addToast } = useToast();
  const [assignment, setAssignment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reloadError, setReloadError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  const mountedRef = useMountedRef();
  const actionsRef = useActionsRef(actions);
  const reqIdRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const isCancelled = () => cancelled;
    runAssignmentLoad({
      assignmentId,
      refs: { mountedRef, reqIdRef },
      isCancelled,
      setters: { setAssignment, setLoading, setReloadError },
    });
    return () => {
      cancelled = true;
    };
  }, [assignmentId, refreshVersion, reloadTick, mountedRef]);

  const refreshSilently = useCallback(() => {
    runSilentAssignmentRefresh({
      assignmentId,
      refs: { mountedRef, reqIdRef },
      setters: { setAssignment, setLoading },
    });
  }, [assignmentId, mountedRef]);

  const handleSubmissionSaved = useCallback(
    (savedSubmission, meta) => {
      if (!mountedRef.current) return;
      setAssignment((prev) => (prev ? { ...prev, submission: savedSubmission } : prev));
      addToast(t(getSubmissionToastKey(meta)), 'success');
      actionsRef.current.onAssignmentStateChanged();
      actionsRef.current.onRefreshProgress();
    },
    [addToast, t, actionsRef, mountedRef]
  );

  const handleGraded = useCallback(() => {
    if (!mountedRef.current) return;
    refreshSilently();
    actionsRef.current.onAssignmentStateChanged();
  }, [refreshSilently, actionsRef, mountedRef]);

  return {
    assignment,
    loading,
    reloadError,
    retryLoad: () => setReloadTick((prev) => prev + 1),
    handleSubmissionSaved,
    handleGraded,
  };
};
