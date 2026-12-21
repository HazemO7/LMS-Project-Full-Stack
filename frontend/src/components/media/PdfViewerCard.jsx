/**
 * @file Collapsible inline PDF preview card backed by the `lms_media` session cookie.
 */

import React, { useState } from 'react';
import { ArrowSquareOut, CaretDown, CaretUp, DownloadSimple, FilePdf, SpinnerGap } from '@phosphor-icons/react';
import { filesAPI } from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { AlertBanner } from '../ui/AlertBanner';
import { formatFileSize, getAssetId } from './mediaFormatters';

const PdfActionLinks = ({ fileUrl, downloadUrl, canAccess, t }) => {
  if (!canAccess) {
    return (
      <>
        <button
          type="button"
          disabled
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-white px-3 py-2 text-xs font-medium text-[#0F766E] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ArrowSquareOut size={14} aria-hidden="true" />
          {t('media.openNewTab')}
        </button>
        <button
          type="button"
          disabled
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0F766E] px-3 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          <DownloadSimple size={14} aria-hidden="true" />
          {t('media.downloadFile')}
        </button>
      </>
    );
  }
  return (
    <>
      <a
        href={fileUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-white px-3 py-2 text-xs font-medium text-[#0F766E] hover:bg-[#CCFBF1]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
      >
        <ArrowSquareOut size={14} aria-hidden="true" />
        {t('media.openNewTab')}
      </a>
      <a
        href={downloadUrl}
        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0F766E] px-3 py-2 text-xs font-semibold text-white hover:bg-[#115E59] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
      >
        <DownloadSimple size={14} aria-hidden="true" />
        {t('media.downloadFile')}
      </a>
    </>
  );
};

const PdfCardHeader = ({
  file,
  fileUrl,
  downloadUrl,
  canAccess,
  expanded,
  onToggle,
  t,
}) => (
  <div className="flex flex-wrap items-center justify-between gap-3 bg-[#F0FDFA] px-4 py-3">
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <div className="pdf-badge-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#FEE2E2] text-[#DC2626]">
        <FilePdf size={20} weight="duotone" aria-hidden="true" />
      </div>
      <div className="min-w-0 text-start">
        <p className="truncate text-sm font-semibold text-[#0D2E2F]">
          <bdi>{file.originalName || t('media.pdfUntitled')}</bdi>
        </p>
        <p className="font-mono-tabular text-xs text-[#4A6F70]">
          {formatFileSize(file.size)}
        </p>
      </div>
    </div>

    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#99F6E4] bg-white px-3 py-2 text-xs font-medium text-[#0D2E2F] hover:bg-[#CCFBF1]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
      >
        {expanded ? <CaretUp size={14} aria-hidden="true" /> : <CaretDown size={14} aria-hidden="true" />}
        {expanded ? t('media.hidePdf') : t('media.previewPdf')}
      </button>
      <PdfActionLinks
        fileUrl={fileUrl}
        downloadUrl={downloadUrl}
        canAccess={canAccess}
        t={t}
      />
    </div>
  </div>
);

/**
 * Renders a PDF attachment card with collapsible `<iframe>` preview, new-tab link, and download action.
 *
 * @param {object} props Component props.
 * @param {object|string} props.file PDF asset descriptor or ID.
 * @param {boolean} props.sessionReady Whether the `lms_media` cookie is active for embedded/direct access.
 * @param {{ message?: string }|null} props.mediaError Session initialization error, if any.
 * @param {boolean} [props.defaultExpanded=true] Whether the preview starts expanded.
 * @returns {JSX.Element|null} PDF card element, or `null` when no file ID exists.
 */
export const PdfViewerCard = ({ file, sessionReady, mediaError, defaultExpanded = true }) => {
  const { t, tServer } = useLanguage();
  const [expanded, setExpanded] = useState(defaultExpanded);
  const fileId = getAssetId(file);
  if (!fileId) return null;

  const fileUrl = filesAPI.getFileUrl(fileId);
  const downloadUrl = filesAPI.getFileUrl(fileId, { download: true });
  // Keep iframe loading and direct links gated until the lms_media cookie is established without errors.
  const canAccess = Boolean(sessionReady && !mediaError);

  return (
    <div className="overflow-hidden rounded-xl border border-[#99F6E4] bg-white shadow-xs">
      <PdfCardHeader
        file={file}
        fileUrl={fileUrl}
        downloadUrl={downloadUrl}
        canAccess={canAccess}
        expanded={expanded}
        onToggle={() => setExpanded((prev) => !prev)}
        t={t}
      />

      {expanded && (
        <div className="border-t border-[#CCFBF1] p-3">
          {mediaError ? (
            <AlertBanner variant="error">
              {tServer(mediaError.message, 'media.sessionError')}
            </AlertBanner>
          ) : !sessionReady ? (
            <div className="flex h-64 flex-col items-center justify-center rounded-lg bg-[#F0FDFA] text-center">
              <SpinnerGap size={26} aria-hidden="true" className="animate-spin text-[#0D9488]" />
              <p className="mt-2 text-xs font-medium text-[#335C5D]">{t('media.preparingDocument')}</p>
            </div>
          ) : (
            <iframe
              src={fileUrl}
              title={file.originalName || t('media.pdfViewerAria')}
              className="h-[520px] w-full rounded-lg border border-[#CCFBF1] bg-white sm:h-[640px]"
            />
          )}
        </div>
      )}
    </div>
  );
};
