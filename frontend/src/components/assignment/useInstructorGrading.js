/**
 * @file Hook for loading, filtering, selecting, and deep-link-resolving student
 * submissions inside the instructor grading panel.
 */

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

// Only treat a deep-linked submission ID as invalid after the unfiltered ('all') list
// for the current assignment finishes loading, avoiding false negatives under active filters.
const isScopeReadyForDeepLink = (assignmentId, activeFilter, fetchedScope) =>
  activeFilter === 'all' &&
  fetchedScope.assignmentId === assignmentId &&
  fetchedScope.filter === 'all';

const shouldCheckDeepLink = ({
  initialSubmissionId,
  loading,
  loadError,
  activeFilter,
  fetchedScope,
  assignmentId,
}) => {
  if (!initialSubmissionId) return false;
  if (loading || loadError) return false;
  return isScopeReadyForDeepLink(assignmentId, activeFilter, fetchedScope);
};

const evaluateMissingDeepLink = ({
  assignmentId,
  initialSubmissionId,
  submissions,
  resolvedDeepLinkRef,
  onInvalidRef,
}) => {
  const deepLinkKey = `${assignmentId}:${initialSubmissionId}`;
  const exists = submissions.some((item) => getEntityId(item) === initialSubmissionId);
  if (exists) {
    if (resolvedDeepLinkRef.current === deepLinkKey) resolvedDeepLinkRef.current = '';
    return;
  }
  // Fire onInvalidSubmission at most once per assignmentId:submissionId pair to prevent redirect loops.
  if (resolvedDeepLinkRef.current === deepLinkKey) return;
  resolvedDeepLinkRef.current = deepLinkKey;
  onInvalidRef.current?.();
};

const useDeepLinkResolution = ({
  assignmentId,
  initialSubmissionId,
  submissions,
  loading,
  loadError,
  activeFilter,
  fetchedScope,
  onInvalidSubmission,
}) => {
  const onInvalidRef = useRef(onInvalidSubmission);
  const resolvedDeepLinkRef = useRef('');

  useEffect(() => {
    onInvalidRef.current = onInvalidSubmission;
  }, [onInvalidSubmission]);

  useEffect(() => {
    if (!initialSubmissionId) {
      resolvedDeepLinkRef.current = '';
      return;
    }
    const ready = shouldCheckDeepLink({
      initialSubmissionId,
      loading,
      loadError,
      activeFilter,
      fetchedScope,
      assignmentId,
    });
    if (!ready) return;
    evaluateMissingDeepLink({
      assignmentId,
      initialSubmissionId,
      submissions,
      resolvedDeepLinkRef,
      onInvalidRef,
    });
  }, [
    assignmentId,
    initialSubmissionId,
    submissions,
    loading,
    loadError,
    activeFilter,
    fetchedScope,
  ]);
};

/**
 * Fetches filtered assignment submissions for instructors/admins with stale-request and deep-link guards.
 * @param {object} params - Hook parameters.
 * @param {string} params.assignmentId - Assignment identifier whose submissions are listed.
 * @param {string} [params.initialSubmissionId=''] - Optional deep-linked submission ID to pre-select.
 * @param {Function} [params.onInvalidSubmission] - Callback invoked once if the deep-linked ID is absent from `all`.
 * @returns {object} Filter state, submissions list, selected submission, loading/error state, and refresh callback.
 */
export const useInstructorGrading = ({
  assignmentId,
  initialSubmissionId = '',
  onInvalidSubmission,
}) => {
  const [activeFilter, setActiveFilter] = useState('all');
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selectedId, setSelectedId] = useState(initialSubmissionId || '');
  const [prevInitialSubmissionId, setPrevInitialSubmissionId] = useState(initialSubmissionId);
  const [fetchedScope, setFetchedScope] = useState({ assignmentId: '', filter: '' });
  const [reloadTick, setReloadTick] = useState(0);

  // Sync deep-link changes during render and reset to 'all' so the target row is always reachable.
  if (prevInitialSubmissionId !== initialSubmissionId) {
    setPrevInitialSubmissionId(initialSubmissionId);
    if (initialSubmissionId) {
      setSelectedId(initialSubmissionId);
      setActiveFilter('all');
    }
  }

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
        if (isActiveReq(isCancelled, reqId)) {
          setSubmissions(normalizeSubmissions(res));
          setFetchedScope({ assignmentId, filter: activeFilter });
        }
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

  useDeepLinkResolution({
    assignmentId,
    initialSubmissionId,
    submissions,
    loading,
    loadError,
    activeFilter,
    fetchedScope,
    onInvalidSubmission,
  });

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
