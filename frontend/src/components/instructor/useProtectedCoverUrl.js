/**
 * @file Resolves course card thumbnail URLs, serializing protected draft/archived cover
 * fetches through a single media-session cookie queue with AbortController cleanup.
 */

import { useEffect, useState } from 'react';
import { filesAPI } from '../../services/api';

// Shared promise queue serializes protected cover fetches across all cards because
// POST /api/files/session sets one course-scoped lms_media HttpOnly cookie per browser;
// concurrent calls for different courses would overwrite each other's cookie mid-fetch.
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
  // Keep the queue tail resolved even when an individual card's fetch fails.
  coverQueueTail = next.catch(() => {});
  return next;
};

const buildPublicCoverState = (thumbId) => ({
  src: thumbId ? filesAPI.getFileUrl(thumbId) : '',
  failed: false,
});

const deriveProtectedCoverState = (result, activeKey) => {
  // Key result by activeKey so an old cover's blob URL is never shown for a different course/asset.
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
        // Revoke late-arriving object URLs immediately if the effect was superseded or unmounted.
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

/**
 * Returns an image src and failure flag for a course cover thumbnail.
 * Published covers resolve directly to the public file URL, while draft/archived covers
 * establish a serialized course media session and load into a revocable blob object URL.
 *
 * @param {object} params
 * @param {string} params.courseId - Owning course identifier.
 * @param {string} params.thumbId - Thumbnail FileAsset identifier.
 * @param {boolean} params.isProtected - True for non-published courses requiring cookie auth.
 * @returns {{ src: string, failed: boolean }}
 */
export const useProtectedCoverUrl = ({ courseId, thumbId, isProtected }) => {
  const [result, setResult] = useState({ key: '', objectUrl: '', failed: false });
  const enabled = hasProtectedTarget(isProtected, courseId, thumbId);
  const activeKey = resolveActiveKey(enabled, courseId, thumbId);

  useProtectedCoverEffect({ activeKey, courseId, thumbId, setResult });

  return enabled
    ? deriveProtectedCoverState(result, activeKey)
    : buildPublicCoverState(thumbId);
};
