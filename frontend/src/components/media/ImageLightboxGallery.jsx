import React, { useEffect, useRef, useState } from 'react';
import { CaretLeft, CaretRight, DownloadSimple, Image as ImageIcon, X } from '@phosphor-icons/react';
import { filesAPI } from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { AlertBanner } from '../ui/AlertBanner';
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

const resolveArrowDelta = (key, isRtl) => {
  if (key === 'ArrowRight') return isRtl ? -1 : 1;
  if (key === 'ArrowLeft') return isRtl ? 1 : -1;
  return 0;
};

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

const ImageErrorFallback = ({ label, dark = false }) => (
  <span
    className={`flex flex-col items-center justify-center px-4 text-center ${
      dark ? 'h-64 w-full text-[#99F6E4]' : 'h-40 w-full bg-[#E6F7F5] text-[#4A6F70]'
    }`}
  >
    <ImageIcon size={28} weight="duotone" aria-hidden="true" />
    <span className="mt-1.5 text-xs font-medium">{label}</span>
  </span>
);

const LightboxHeader = ({ active, activeIndex, count, downloadUrl, onClose, t }) => (
  <div className="flex items-center justify-between gap-3 border-b border-[#1E6466] px-4 py-3 text-white">
    <div className="min-w-0 flex-1 text-start">
      <p className="truncate text-sm font-semibold">
        <bdi>{active.originalName || t('media.imageAttachment')}</bdi>
      </p>
      <p className="font-mono-tabular text-xs text-[#99F6E4]">
        {activeIndex + 1} / {count} · {formatFileSize(active.size)}
      </p>
    </div>
    <div className="flex items-center gap-2">
      <a
        href={downloadUrl}
        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0D9488] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0F766E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
      >
        <DownloadSimple size={14} aria-hidden="true" />
        {t('media.downloadFile')}
      </a>
      <button
        type="button"
        onClick={onClose}
        aria-label={t('common.closeModal')}
        className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#CCFBF1] hover:bg-[#114B4D] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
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
  onPrev,
  onNext,
  onImageError,
  t,
}) => (
  <div className="relative flex flex-1 items-center justify-center bg-black/50 p-4">
    {hasMultiple && (
      <button
        type="button"
        onClick={onPrev}
        aria-label={t('media.prevImage')}
        className="absolute start-3 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-[#0B3B3C]/90 text-white hover:bg-[#0D9488] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
      >
        <CaretLeft size={20} aria-hidden="true" className="rtl:rotate-180" />
      </button>
    )}

    {isFailed ? (
      <ImageErrorFallback label={t('media.imageLoadFailed')} dark />
    ) : (
      <img
        src={filesAPI.getFileUrl(fileId)}
        alt={active.originalName || t('media.imageAttachment')}
        onError={() => onImageError(fileId)}
        className="max-h-[70vh] max-w-full rounded-lg object-contain"
      />
    )}

    {hasMultiple && (
      <button
        type="button"
        onClick={onNext}
        aria-label={t('media.nextImage')}
        className="absolute end-3 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-[#0B3B3C]/90 text-white hover:bg-[#0D9488] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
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
  onImageError,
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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#071E1F]/90 p-4"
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
        className="relative flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#1E6466] bg-[#0B3B3C] shadow-2xl outline-none"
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
          onPrev={() => onChangeIndex((activeIndex - 1 + images.length) % images.length)}
          onNext={() => onChangeIndex((activeIndex + 1) % images.length)}
          onImageError={onImageError}
          t={t}
        />
      </div>
    </div>
  );
};

const GalleryImageTile = ({
  img,
  idx,
  sessionReady,
  isFailed,
  onImageError,
  onOpen,
  t,
}) => {
  const imgId = getAssetId(img);
  if (!imgId) return null;

  return (
    <div className="overflow-hidden rounded-xl border border-[#99F6E4] bg-white shadow-xs">
      {!sessionReady ? (
        <div className="flex h-40 animate-pulse items-center justify-center bg-[#E6F7F5] text-[#0D9488]">
          <ImageIcon size={26} aria-hidden="true" />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => onOpen(idx)}
          className="block w-full overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
        >
          {isFailed ? (
            <ImageErrorFallback label={t('media.imageLoadFailed')} />
          ) : (
            <img
              src={filesAPI.getFileUrl(imgId)}
              alt={img.originalName || t('media.imageAttachment')}
              loading="lazy"
              onError={() => onImageError(imgId)}
              className="h-40 w-full object-cover transition-transform duration-200 hover:scale-[1.02]"
            />
          )}
        </button>
      )}
      <div className="flex items-center justify-between gap-2 border-t border-[#CCFBF1] bg-[#F0FDFA] px-3 py-1.5">
        <span className="truncate text-xs font-medium text-[#0D2E2F]">
          <bdi>{img.originalName || t('media.imageAttachment')}</bdi>
        </span>
        <a
          href={filesAPI.getFileUrl(imgId, { download: true })}
          aria-label={t('media.downloadNamed', { name: img.originalName || 'image' })}
          className="inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-lg text-[#0F766E] hover:bg-[#CCFBF1]"
        >
          <DownloadSimple size={16} aria-hidden="true" />
        </a>
      </div>
    </div>
  );
};

export const ImageLightboxGallery = ({ images = [], sessionReady, mediaError }) => {
  const { t, tServer } = useLanguage();
  const [activeIndex, setActiveIndex] = useState(null);
  const [failedIds, setFailedIds] = useState({});

  if (!images || images.length === 0) return null;

  if (mediaError) {
    return (
      <AlertBanner variant="error">
        {tServer(mediaError.message, 'media.sessionError')}
      </AlertBanner>
    );
  }

  const handleImageError = (id) => {
    setFailedIds((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
  };

  return (
    <div>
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
              onImageError={handleImageError}
              onOpen={setActiveIndex}
              t={t}
            />
          );
        })}
      </div>

      {activeIndex !== null && sessionReady && (
        <LightboxDialog
          images={images}
          activeIndex={activeIndex}
          failedIds={failedIds}
          onImageError={handleImageError}
          onClose={() => setActiveIndex(null)}
          onChangeIndex={setActiveIndex}
          t={t}
        />
      )}
    </div>
  );
};
