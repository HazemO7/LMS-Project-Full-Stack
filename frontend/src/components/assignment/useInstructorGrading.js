import { useCallback, useEffect, useRef, useState } from 'react';
import { assignmentsAPI } from '../../services/api';
import { getEntityId } from './assignmentHelpers';

const normalizeSubmissions = (res) => {
  const data = res?.data ?? res;
  return Array.isArray(data) ? data : [];
};

const pickSelectedSubmission = (submissions, selectedId) => {
  if (submissions.length === 0) return null;
  const matched = selectedId
    ? submissions.find((item) => getEntityId(item) === selectedId)
    : null;
  return matched || submissions[0];
};

/**
 * Fetches filtered assignment submissions for instructors/admins with monotonic stale-request guards.
 */
export const useInstructorGrading = (assignmentId) => {
  const [activeFilter, setActiveFilter] = useState('all');
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  const reqIdRef = useRef(0);
  const mountedRef = useRef(true);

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

  const fetchSubmissions = useCallback(
    async (isCancelled) => {
      const reqId = ++reqIdRef.current;
      setLoading(true);
      setLoadError('');
      try {
        const res = await assignmentsAPI.listSubmissions(assignmentId, activeFilter);
        if (isActiveReq(isCancelled, reqId)) setSubmissions(normalizeSubmissions(res));
      } catch (err) {
        if (isActiveReq(isCancelled, reqId)) {
          setLoadError(err.message || 'Failed to load submissions');
        }
      } finally {
        if (isActiveReq(isCancelled, reqId)) setLoading(false);
      }
    },
    [assignmentId, activeFilter, isActiveReq]
  );

  useEffect(() => {
    let cancelled = false;
    fetchSubmissions(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [fetchSubmissions, reloadTick]);

  const refreshSubmissions = useCallback(() => {
    setReloadTick((prev) => prev + 1);
  }, []);

  const selectedSubmission = pickSelectedSubmission(submissions, selectedId);

  return {
    activeFilter,
    setActiveFilter,
    submissions,
    selectedSubmission,
    selectedId: getEntityId(selectedSubmission),
    setSelectedId,
    loading,
    loadError,
    refreshSubmissions,
  };
};
