/**
 * @file Authenticated `<video>` player for `lms_media` cookie-backed streams with automatic single refresh-and-retry.
 */

import React, { useEffect, useRef, useState } from 'react';
import { ArrowClockwise, DownloadSimple, SpinnerGap, WarningCircle } from '@phosphor-icons/react';
import { filesAPI } from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { getAssetId } from './mediaFormatters';

// Capture playback state before reloading the media element after refreshing an expired lms_media cookie.
const captureVideoSnapshot = (videoEl) => ({
  currentTime: Number.isFinite(videoEl.currentTime) ? videoEl.currentTime : 0,
  playbackRate: Number.isFinite(videoEl.playbackRate) ? videoEl.playbackRate : 1,
  wasPaused: Boolean(videoEl.paused),
});

const restoreVideoSnapshot = (videoEl, snap) => {
  if (!videoEl || !snap) return;
  if (snap.currentTime > 0) {
    try {
      videoEl.currentTime = snap.currentTime;
    } catch {
      // Ignore seek errors if duration metadata is unavailable
    }
  }
  videoEl.playbackRate = snap.playbackRate;
  if (!snap.wasPaused) {
    videoEl.play().catch(() => {});
  }
};

const VideoUnavailableState = ({ message, downloadUrl, onRetry, t }) => (
  <div className="mb-6 overflow-hidden rounded-md border border-[#253552] bg-[#0F172A]">
    <div className="flex aspect-video flex-col items-center justify-center px-6 text-center text-[#F8FAFC]">
      <WarningCircle size={36} weight="duotone" aria-hidden="true" className="text-gold" />
      <p className="mt-3 font-display text-base font-semibold">{t('media.videoErrorTitle')}</p>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-[#F8FAFC]/80">{message}</p>
      <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="btn-accent inline-flex min-h-11 items-center gap-1.5 rounded-xs border border-gold-deep/30 px-3.5 py-2 text-xs font-semibold text-on-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold sm:min-h-9"
          >
            <ArrowClockwise size={14} aria-hidden="true" />
            {t('common.retry')}
          </button>
        )}
        {downloadUrl && (
          <a
            href={downloadUrl}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xs border border-[#253552] bg-[#152038] px-3.5 py-2 text-xs font-semibold text-[#F8FAFC] transition-colors hover:bg-[#1E2D4D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold sm:min-h-9"
          >
            <DownloadSimple size={14} aria-hidden="true" />
            {t('media.downloadFile')}
          </a>
        )}
      </div>
    </div>
  </div>
);

const VideoLoadingState = ({ t }) => (
  <div
    className="mb-6 overflow-hidden rounded-md border border-[#253552] bg-[#0F172A]"
    role="status"
    aria-live="polite"
  >
    <div className="flex aspect-video flex-col items-center justify-center px-6 text-center text-[#F8FAFC]">
      <SpinnerGap size={34} aria-hidden="true" className="animate-spin text-gold" />
      <p className="mt-3 text-sm font-medium text-[#F8FAFC]/85">{t('media.preparingVideo')}</p>
    </div>
  </div>
);

const detachPendingListener = (ref) => {
  const entry = ref.current;
  if (entry) {
    entry.node.removeEventListener('loadedmetadata', entry.listener);
    ref.current = null;
  }
};

/**
 * Plays course-protected MP4 streams using the `lms_media` cookie, retrying once on playback error after refreshing the session.
 *
 * @param {object} props Component props.
 * @param {object|string} props.file Video asset descriptor or ID.
 * @param {string} props.courseId Course ID scoping retry state alongside `fileId`.
 * @param {string} [props.title] Accessible label for the `<video>` element.
 * @param {boolean} props.sessionReady Defers mounting `<video>` until the `lms_media` cookie is active.
 * @param {{ message?: string, status?: number }|null} props.mediaError Session initialization error, if any.
 * @param {Function} props.refreshNow Refreshes the `lms_media` cookie and resolves to `true` on success.
 * @returns {JSX.Element|null} Video player, loading/error state, or `null` when no file ID exists.
 */
export const VideoPlayer = ({
  file,
  courseId,
  title,
  sessionReady,
  mediaError,
  refreshNow,
}) => {
  const { t, tServer } = useLanguage();
  const fileId = getAssetId(file);
  // Key retry/failure tracking per file+course so switching lessons resets recovery state cleanly.
  const epochKey = `${fileId}:${courseId || ''}`;

  const videoRef = useRef(null);
  const retriedEpochRef = useRef('');
  const pendingListenerRef = useRef(null);
  const activeEpochRef = useRef(epochKey);
  const [failedEpoch, setFailedEpoch] = useState('');
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    activeEpochRef.current = epochKey;
  }, [epochKey]);

  useEffect(() => () => detachPendingListener(pendingListenerRef), [epochKey]);

  if (!fileId) return null;

  const streamUrl = filesAPI.getFileUrl(fileId);
  const downloadUrl = filesAPI.getFileUrl(fileId, { download: true });

  if (mediaError) {
    return (
      <VideoUnavailableState
        message={tServer(mediaError.message, 'media.sessionError')}
        // Hide retry/download on terminal 403/404 responses that cannot succeed without updated access or assets.
        downloadUrl={mediaError.status === 403 || mediaError.status === 404 ? '' : downloadUrl}
        onRetry={mediaError.status === 403 || mediaError.status === 404 ? null : refreshNow}
        t={t}
      />
    );
  }

  const handleManualRetry = async () => {
    setRetrying(true);
    retriedEpochRef.current = '';
    const ok = await refreshNow();
    setRetrying(false);
    if (ok) {
      setFailedEpoch('');
    }
  };

  if (!sessionReady || retrying) {
    return <VideoLoadingState t={t} />;
  }

  if (failedEpoch === epochKey) {
    return (
      <VideoUnavailableState
        message={t('media.videoPlaybackFailed')}
        downloadUrl={downloadUrl}
        onRetry={handleManualRetry}
        t={t}
      />
    );
  }

  const handleVideoError = async () => {
    const videoEl = videoRef.current;
    if (!videoEl || retriedEpochRef.current === epochKey) {
      setFailedEpoch(epochKey);
      return;
    }

    retriedEpochRef.current = epochKey;
    const snapshot = captureVideoSnapshot(videoEl);
    // Refresh the lms_media cookie once per epoch; bail out if the user switched lessons mid-refresh.
    const refreshed = await refreshNow();
    const isStale = videoRef.current !== videoEl || activeEpochRef.current !== epochKey;
    if (isStale) return;
    if (!refreshed) {
      setFailedEpoch(epochKey);
      return;
    }

    detachPendingListener(pendingListenerRef);
    const onMetadata = () => {
      pendingListenerRef.current = null;
      restoreVideoSnapshot(videoEl, snapshot);
    };
    pendingListenerRef.current = { node: videoEl, listener: onMetadata };
    videoEl.addEventListener('loadedmetadata', onMetadata, { once: true });
    videoEl.load();
  };

  // Remount <video> via key={fileId} when switching videos so browser buffers and error state reset cleanly.
  return (
    <div className="mb-6 overflow-hidden rounded-md border border-[#253552] bg-[#0F172A]">
      <div className="aspect-video w-full bg-[#0B1120]">
        <video
          ref={videoRef}
          key={fileId}
          src={streamUrl}
          aria-label={title || t('media.videoPlayerAria')}
          controls
          playsInline
          preload="metadata"
          onError={handleVideoError}
          className="h-full w-full object-contain"
        />
      </div>
    </div>
  );
};
