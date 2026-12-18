import { useEffect, useState } from 'react';
import { filesAPI } from '../../services/api';

let coverQueueTail = Promise.resolve();

const fetchCoverBlobUrl = async (courseId, thumbId, signal) => {
  if (signal.aborted) return null;
  await filesAPI.createSession(courseId);
  if (signal.aborted) return null;
  const res = await fetch(filesAPI.getFileUrl(thumbId), {
    credentials: 'include',
    signal,
  });
  if (!res.ok) return null;
  const blob = await res.blob();
  if (signal.aborted) return null;
  return URL.createObjectURL(blob);
};

const enqueueProtectedCoverFetch = (courseId, thumbId, signal) => {
  const run = () => fetchCoverBlobUrl(courseId, thumbId, signal);
  const next = coverQueueTail.then(run, run);
  coverQueueTail = next.catch(() => {});
  return next;
};

const buildPublicCoverState = (thumbId) => ({
  src: thumbId ? filesAPI.getFileUrl(thumbId) : '',
  failed: false,
});

const deriveProtectedCoverState = (result, activeKey) => {
  if (result.key !== activeKey) return { src: '', failed: false };
  return { src: result.objectUrl, failed: result.failed };
};

const revokeIfPresent = (objectUrl) => {
  if (objectUrl) URL.revokeObjectURL(objectUrl);
};

const hasProtectedTarget = (isProtected, courseId, thumbId) =>
  Boolean(isProtected && courseId && thumbId);

const resolveActiveKey = (enabled, courseId, thumbId) =>
  enabled ? `${courseId}:${thumbId}` : '';

const useProtectedCoverEffect = ({ activeKey, courseId, thumbId, setResult }) => {
  useEffect(() => {
    if (!activeKey) return undefined;
    const controller = new AbortController();
    let createdUrl = '';

    enqueueProtectedCoverFetch(courseId, thumbId, controller.signal)
      .then((objectUrl) => {
        if (controller.signal.aborted) {
          revokeIfPresent(objectUrl);
          return;
        }
        createdUrl = objectUrl || '';
        setResult({ key: activeKey, objectUrl: createdUrl, failed: !objectUrl });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setResult({ key: activeKey, objectUrl: '', failed: true });
        }
      });

    return () => {
      controller.abort();
      revokeIfPresent(createdUrl);
    };
  }, [activeKey, courseId, thumbId, setResult]);
};

export const useProtectedCoverUrl = ({ courseId, thumbId, isProtected }) => {
  const [result, setResult] = useState({ key: '', objectUrl: '', failed: false });
  const enabled = hasProtectedTarget(isProtected, courseId, thumbId);
  const activeKey = resolveActiveKey(enabled, courseId, thumbId);

  useProtectedCoverEffect({ activeKey, courseId, thumbId, setResult });

  return enabled
    ? deriveProtectedCoverState(result, activeKey)
    : buildPublicCoverState(thumbId);
};
