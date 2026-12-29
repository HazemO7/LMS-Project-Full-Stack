/**
 * @file Thumbnail grid and accessible modal lightbox for lesson image attachments with retry and keyboard navigation.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowClockwise,
  CaretLeft,
  CaretRight,
  DownloadSimple,
  Image as ImageIcon,
  X,
} from '@phosphor-icons/react';
import { filesAPI } from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { AlertBanner } from '../ui/AlertBanner';
import { SmoothImage } from '../ui/SmoothImage';
import { formatFileSize, getAssetId } from './mediaFormatters';

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const focusFirstElement = (panel) => {
  const focusable = panel.querySelectorAll(FOCUSABLE_SELECTOR);
  if (focusable.length > 0) {
    focusable[0].focus();
  } else {
    panel.focus();
  }
};

const shouldWrapToLast = (e, first, panel) => {
  if (!e.shiftKey) return false;
  if (document.activeElement === first) return true;
  return document.activeElement === panel;
};

const shouldWrapToFirst = (e, last) => {
  if (e.shiftKey) return false;
  return document.activeElement === last;
};

// Keep Tab / Shift+Tab cycling inside the open modal dialog instead of escaping to background content.
const focusBoundaryElement = ({ e, first, last, panel }) => {
  if (!panel.contains(document.activeElement)) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
    return;
  }
  if (shouldWrapToLast(e, first, panel)) {
    e.preventDefault();
    last.focus();
    return;
  }
  if (shouldWrapToFirst(e, last)) {
    e.preventDefault();
    first.focus();
  }
};

const trapTabNavigation = (e, panel) => {
  if (!panel) return;
  const focusable = Array.from(panel.querySelectorAll(FOCUSABLE_SELECTOR));
  if (focusable.length === 0) {
    e.preventDefault();
    panel.focus();
    return;
  }
  focusBoundaryElement({ e, first: focusable[0], last: focusable[focusable.length - 1], panel });
};

const isConnectedFocusable = (el) => {
  if (!el) return false;
  if (!el.isConnected) return false;
  return typeof el.focus === 'function';
};

// Flip ArrowLeft/ArrowRight deltas in RTL so keyboard stepping follows visual tile order.
const resolveArrowDelta = (key, isRtl) => {
  if (key === 'ArrowRight') return isRtl ? -1 : 1;
  if (key === 'ArrowLeft') return isRtl ? 1 : -1;
  return 0;
};

const omitKey = (map, key) => {
  const next = { ...map };
  delete next[key];
  return next;
};

// Scope lightbox selection to the current image list key so switching lessons closes any stale dialog.
const resolveActiveIndex = (selection, collectionKey, images) => {
  if (!selection || selection.key !== collectionKey) return null;
  return getAssetId(images[selection.index]) ? selection.index : null;
};

const incrementCount = (prev, id) => ({ ...prev, [id]: (prev[id] || 0) + 1 });

// Increment per-image retry counts (used in the React key) to force <img> to re-request after transient failure.
const useImageRetryState = () => {
  const [failedIds, setFailedIds] = useState({});
  const [retryCounts, setRetryCounts] = useState({});

  const handleImageError = (id) => {
    setFailedIds((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
  };

  const handleRetryImage = (id) => {
    setFailedIds((prev) => omitKey(prev, id));
    setRetryCounts((prev) => incrementCount(prev, id));
  };

  return { failedIds, retryCounts, handleImageError, handleRetryImage };
};

// Lock background scrolling while the modal is open and restore focus to the trigger button on close.
const useLightboxFocusLock = (panelRef) => {
  useEffect(() => {
    const previouslyFocused = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      if (panelRef.current) focusFirstElement(panelRef.current);
    }, 0);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      if (isConnectedFocusable(previouslyFocused)) {
        previouslyFocused.focus();
      }
    };
  }, [panelRef]);
};

const useLightboxKeyNav = ({ panelRef, count, activeIndex, onClose, onChangeIndex }) => {
  const { isRtl } = useLanguage();
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'Tab') {
        trapTabNavigation(e, panelRef.current);
        return;
      }
      if (count <= 1) return;
      const delta = resolveArrowDelta(e.key, isRtl);
      if (!delta) return;
      e.preventDefault();
      onChangeIndex((activeIndex + delta + count) % count);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeIndex, count, isRtl, onChangeIndex, onClose, panelRef]);
};

const FallbackRetryButton = ({ onRetry, t }) => {
  if (!onRetry) return null;
  return (
    <button
      type="button"
      onClick={onRetry}
      className="btn-accent mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-xs border border-gold-deep/30 px-3 py-1.5 text-xs font-semibold text-on-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
    >
      <ArrowClockwise size={14} aria-hidden="true" />
      {t('common.retry')}
    </button>
  );
};

const ImageErrorFallback = ({ label, dark = false, onRetry = null, t = null }) => (
  <span
    className={`flex flex-col items-center justify-center px-4 text-center ${
      dark ? 'h-64 w-full text-[#F8FAFC]/80' : 'h-40 w-full bg-recessed text-ink-muted'
    }`}
  >
    <ImageIcon size={28} weight="duotone" aria-hidden="true" />
    <span className="mt-1.5 text-xs font-medium">{label}</span>
    {t && <FallbackRetryButton onRetry={onRetry} t={t} />}
  </span>
);

const LightboxHeader = ({ active, activeIndex, count, downloadUrl, onClose, t }) => (
  <div className="flex items-center justify-between gap-3 border-b border-[#253552] px-4 py-3 text-[#F8FAFC]">
    <div className="min-w-0 flex-1 text-start">
      <p dir="auto" className="truncate text-sm font-semibold ltr:text-left rtl:text-right">
        {active.originalName || t('media.imageAttachment')}
      </p>
      <p className="font-mono-tabular text-xs text-[#F8FAFC]/70">
        {activeIndex + 1} / {count} · {formatFileSize(active.size)}
      </p>
    </div>
    <div className="flex items-center gap-2">
      <a
        href={downloadUrl}
        className="btn-accent inline-flex min-h-10 items-center gap-1.5 rounded-xs border border-gold-deep/30 px-3 py-1.5 text-xs font-semibold text-on-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
      >
        <DownloadSimple size={14} aria-hidden="true" />
        {t('media.downloadFile')}
      </a>
      <button
        type="button"
        onClick={onClose}
        aria-label={t('common.closeModal')}
        className="inline-flex h-11 w-11 items-center justify-center rounded-xs text-[#F8FAFC]/80 transition-colors hover:bg-[#1E2D4D] hover:text-[#F8FAFC] focus-visible:outline-2 focus-visible:outline-gold"
      >
        <X size={18} aria-hidden="true" />
      </button>
    </div>
  </div>
);

const LightboxStage = ({
  active,
  fileId,
  hasMultiple,
  isFailed,
  retryCount,
  onPrev,
  onNext,
  onImageError,
  onRetryImage,
  t,
}) => (
  <div className="relative flex flex-1 items-center justify-center bg-[#0B1120] p-4">
    {hasMultiple && (
      <button
        type="button"
        onClick={onPrev}
        aria-label={t('media.prevImage')}
        className="absolute start-3 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-[#253552] bg-[#0F172A]/90 text-[#F8FAFC] transition-colors hover:bg-[#1E2D4D] focus-visible:outline-2 focus-visible:outline-gold"
      >
        <CaretLeft size={20} aria-hidden="true" className="rtl:rotate-180" />
      </button>
    )}

    {isFailed ? (
      <ImageErrorFallback
        label={t('media.imageLoadFailed')}
        dark
        onRetry={() => onRetryImage(fileId)}
        t={t}
      />
    ) : (
      <SmoothImage
        key={`${fileId}-${retryCount}`}
        src={filesAPI.getFileUrl(fileId)}
        alt={active.originalName || t('media.imageAttachment')}
        loading="eager"
        onError={() => onImageError(fileId)}
        wrapperClassName="inline-flex max-h-[70vh] max-w-full items-center justify-center rounded-sm"
        placeholderClassName="min-h-56 min-w-[min(70vw,24rem)]"
        className="max-h-[70vh] max-w-full rounded-sm object-contain"
      />
    )}

    {hasMultiple && (
      <button
        type="button"
        onClick={onNext}
        aria-label={t('media.nextImage')}
        className="absolute end-3 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-[#253552] bg-[#0F172A]/90 text-[#F8FAFC] transition-colors hover:bg-[#1E2D4D] focus-visible:outline-2 focus-visible:outline-gold"
      >
        <CaretRight size={20} aria-hidden="true" className="rtl:rotate-180" />
      </button>
    )}
  </div>
);

const LightboxDialog = ({
  images,
  activeIndex,
  failedIds,
  retryCounts,
  onImageError,
  onRetryImage,
  onClose,
  onChangeIndex,
  t,
}) => {
  const panelRef = useRef(null);
  const active = images[activeIndex];
  const fileId = getAssetId(active);

  useLightboxFocusLock(panelRef);
  useLightboxKeyNav({ panelRef, count: images.length, activeIndex, onClose, onChangeIndex });

  if (!active || !fileId) return null;

  return (
    // Listen on mousedown rather than click so text-selection drags ending on the backdrop do not close the dialog.
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1120]/90 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={active.originalName || t('media.lightboxAria')}
        tabIndex={-1}
        className="relative flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-md border border-[#253552] bg-[#0F172A] text-[#F8FAFC] shadow-2xl outline-none"
      >
        <LightboxHeader
          active={active}
          activeIndex={activeIndex}
          count={images.length}
          downloadUrl={filesAPI.getFileUrl(fileId, { download: true })}
          onClose={onClose}
          t={t}
        />
        <LightboxStage
          active={active}
          fileId={fileId}
          hasMultiple={images.length > 1}
          isFailed={Boolean(failedIds[fileId])}
          retryCount={retryCounts[fileId] || 0}
          onPrev={() => onChangeIndex((activeIndex - 1 + images.length) % images.length)}
          onNext={() => onChangeIndex((activeIndex + 1) % images.length)}
          onImageError={onImageError}
          onRetryImage={onRetryImage}
          t={t}
        />
      </div>
    </div>
  );
};

const TilePreviewBody = ({
  img,
  imgId,
  idx,
  sessionReady,
  isFailed,
  retryCount,
  onImageError,
  onOpen,
  t,
}) => {
  if (!sessionReady) {
    return (
      <div className="skeleton-shimmer flex h-40 items-center justify-center text-ink-muted">
        <ImageIcon size={26} aria-hidden="true" className="relative z-10" />
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onOpen(idx)}
      className="block w-full overflow-hidden focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cobalt"
    >
      {isFailed ? (
        <ImageErrorFallback label={t('media.imageLoadFailed')} />
      ) : (
        <SmoothImage
          key={`${imgId}-${retryCount}`}
          src={filesAPI.getFileUrl(imgId)}
          alt={img.originalName || t('media.imageAttachment')}
          loading="lazy"
          onError={() => onImageError(imgId)}
          wrapperClassName="h-40 w-full"
          className="h-40 w-full object-cover transition-[transform,opacity] duration-300 hover:scale-[1.02]"
        />
      )}
    </button>
  );
};

const TileRetryAction = ({ isFailed, sessionReady, onRetry, t }) => {
  if (!isFailed || !sessionReady) return null;
  return (
    <button
      type="button"
      onClick={onRetry}
      aria-label={t('common.retry')}
      className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-xs text-cobalt-ink transition-colors hover:bg-elevated hover:text-ink focus-visible:outline-2 focus-visible:outline-cobalt"
    >
      <ArrowClockwise size={16} aria-hidden="true" />
    </button>
  );
};

const TileDownloadAction = ({ imgId, name, sessionReady, t }) => {
  if (!sessionReady) {
    return (
      <button
        type="button"
        disabled
        aria-label={t('media.downloadNamed', { name })}
        className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-xs text-ink-muted disabled:cursor-not-allowed disabled:opacity-50"
      >
        <DownloadSimple size={16} aria-hidden="true" />
      </button>
    );
  }
  return (
    <a
      href={filesAPI.getFileUrl(imgId, { download: true })}
      aria-label={t('media.downloadNamed', { name })}
      className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-xs text-cobalt-ink transition-colors hover:bg-elevated hover:text-ink focus-visible:outline-2 focus-visible:outline-cobalt"
    >
      <DownloadSimple size={16} aria-hidden="true" />
    </a>
  );
};

const GalleryImageTile = ({
  img,
  idx,
  sessionReady,
  isFailed,
  retryCount,
  onImageError,
  onRetryImage,
  onOpen,
  t,
}) => {
  const imgId = getAssetId(img);
  if (!imgId) return null;
  const displayName = img.originalName || t('media.imageAttachment');

  return (
    <div className="overflow-hidden rounded-md border border-mountain bg-surface shadow-[var(--shadow-sheet-sm)]">
      <TilePreviewBody
        img={img}
        imgId={imgId}
        idx={idx}
        sessionReady={sessionReady}
        isFailed={isFailed}
        retryCount={retryCount}
        onImageError={onImageError}
        onOpen={onOpen}
        t={t}
      />
      <div className="flex items-center justify-between gap-2 border-t border-mountain bg-recessed/55 px-3 py-1.5">
        <span dir="auto" className="truncate text-xs font-medium text-ink ltr:text-left rtl:text-right">
          {displayName}
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <TileRetryAction
            isFailed={isFailed}
            sessionReady={sessionReady}
            onRetry={() => onRetryImage(imgId)}
            t={t}
          />
          <TileDownloadAction
            imgId={imgId}
            name={img.originalName || 'image'}
            sessionReady={sessionReady}
            t={t}
          />
        </div>
      </div>
    </div>
  );
};

const GalleryTilesGrid = ({
  images,
  sessionReady,
  failedIds,
  retryCounts,
  onImageError,
  onRetryImage,
  onOpen,
  t,
}) => (
  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
    {images.map((img, idx) => {
      const imgId = getAssetId(img);
      return (
        <GalleryImageTile
          key={imgId || idx}
          img={img}
          idx={idx}
          sessionReady={sessionReady}
          isFailed={Boolean(failedIds[imgId])}
          retryCount={retryCounts[imgId] || 0}
          onImageError={onImageError}
          onRetryImage={onRetryImage}
          onOpen={onOpen}
          t={t}
        />
      );
    })}
  </div>
);

const GalleryLightboxModal = ({
  images,
  activeIndex,
  sessionReady,
  failedIds,
  retryCounts,
  onImageError,
  onRetryImage,
  onClose,
  onChangeIndex,
  t,
}) => {
  if (activeIndex === null || !sessionReady) return null;
  return (
    <LightboxDialog
      images={images}
      activeIndex={activeIndex}
      failedIds={failedIds}
      retryCounts={retryCounts}
      onImageError={onImageError}
      onRetryImage={onRetryImage}
      onClose={onClose}
      onChangeIndex={onChangeIndex}
      t={t}
    />
  );
};

/**
 * Renders a responsive gallery of `lms_media` cookie-backed image thumbnails that open in a keyboard-accessible lightbox.
 *
 * @param {object} props Component props.
 * @param {Array<object>} [props.images=[]] Image attachment descriptors.
 * @param {boolean} props.sessionReady Defers image requests and download links until the `lms_media` cookie is ready.
 * @param {{ message?: string }|null} props.mediaError Session initialization error, if any.
 * @returns {JSX.Element|null} Gallery grid and lightbox modal, error banner, or `null` when empty.
 */
export const ImageLightboxGallery = ({ images = [], sessionReady, mediaError }) => {
  const { t, tServer } = useLanguage();
  const [selection, setSelection] = useState(null);
  const { failedIds, retryCounts, handleImageError, handleRetryImage } = useImageRetryState();

  if (!images || images.length === 0) return null;

  if (mediaError) {
    return (
      <AlertBanner variant="error">
        {tServer(mediaError.message, 'media.sessionError')}
      </AlertBanner>
    );
  }

  const collectionKey = images.map(getAssetId).join('|');
  const activeIndex = resolveActiveIndex(selection, collectionKey, images);
  const handleSelectIndex = (index) => setSelection({ key: collectionKey, index });

  return (
    <div>
      <GalleryTilesGrid
        images={images}
        sessionReady={sessionReady}
        failedIds={failedIds}
        retryCounts={retryCounts}
        onImageError={handleImageError}
        onRetryImage={handleRetryImage}
        onOpen={handleSelectIndex}
        t={t}
      />

      <GalleryLightboxModal
        images={images}
        activeIndex={activeIndex}
        sessionReady={sessionReady}
        failedIds={failedIds}
        retryCounts={retryCounts}
        onImageError={handleImageError}
        onRetryImage={handleRetryImage}
        onClose={() => setSelection(null)}
        onChangeIndex={handleSelectIndex}
        t={t}
      />
    </div>
  );
};
