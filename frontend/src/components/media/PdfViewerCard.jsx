/**
 * @file Collapsible inline PDF preview card backed by the `lms_media` session cookie.
 */

import React, { useState } from 'react';
import { ArrowSquareOut, CaretDown, CaretUp, DownloadSimple, FilePdf, SpinnerGap } from '@phosphor-icons/react';
import { filesAPI } from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { AlertBanner } from '../ui/AlertBanner';
import { Button } from '../ui/button';
import { formatFileSize, getAssetId } from './mediaFormatters';

const PdfActionLinks = ({ fileUrl, downloadUrl, canAccess, t }) => {
  if (!canAccess) {
    return (
      <>
        <Button type="button" variant="outline" size="sm" disabled className="min-h-11 sm:min-h-9">
          <ArrowSquareOut size={14} aria-hidden="true" />
          {t('media.openNewTab')}
        </Button>
        <Button type="button" variant="ink" size="sm" disabled className="min-h-11 sm:min-h-9">
          <DownloadSimple size={14} aria-hidden="true" />
          {t('media.downloadFile')}
        </Button>
      </>
    );
  }
  return (
    <>
      <Button asChild variant="outline" size="sm" className="min-h-11 sm:min-h-9">
        <a href={fileUrl} target="_blank" rel="noopener noreferrer">
          <ArrowSquareOut size={14} aria-hidden="true" />
          {t('media.openNewTab')}
        </a>
      </Button>
      <Button asChild variant="ink" size="sm" className="min-h-11 sm:min-h-9">
        <a href={downloadUrl}>
          <DownloadSimple size={14} aria-hidden="true" />
          {t('media.downloadFile')}
        </a>
      </Button>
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
  <div className="flex flex-wrap items-center justify-between gap-3 bg-recessed px-4 py-3">
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <div className="pdf-badge-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-danger-border bg-danger-bg text-danger">
        <FilePdf size={20} weight="duotone" aria-hidden="true" />
      </div>
      <div className="min-w-0 text-start">
        <p dir="auto" className="truncate text-sm font-semibold text-ink ltr:text-left rtl:text-right">
          {file.originalName || t('media.pdfUntitled')}
        </p>
        <p className="font-mono-tabular text-xs text-ink-muted">
          {formatFileSize(file.size)}
        </p>
      </div>
    </div>

    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onToggle}
        aria-expanded={expanded}
        className="min-h-11 sm:min-h-9"
      >
        {expanded ? <CaretUp size={14} aria-hidden="true" /> : <CaretDown size={14} aria-hidden="true" />}
        {expanded ? t('media.hidePdf') : t('media.previewPdf')}
      </Button>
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
    <div className="overflow-hidden rounded-sm border border-mountain bg-surface shadow-[var(--shadow-sheet-sm)]">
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
        <div className="border-t border-mountain p-3">
          {mediaError ? (
            <AlertBanner variant="error">
              {tServer(mediaError.message, 'media.sessionError')}
            </AlertBanner>
          ) : !sessionReady ? (
            <div className="flex h-64 flex-col items-center justify-center rounded-sm bg-recessed text-center">
              <SpinnerGap size={26} aria-hidden="true" className="animate-spin text-valley-ink" />
              <p className="mt-2 text-xs font-medium text-ink-secondary">{t('media.preparingDocument')}</p>
            </div>
          ) : (
            <iframe
              src={fileUrl}
              title={file.originalName || t('media.pdfViewerAria')}
              className="h-[520px] w-full rounded-sm border border-mountain bg-surface sm:h-[640px]"
            />
          )}
        </div>
      )}
    </div>
  );
};
