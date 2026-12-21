/**
 * @file Read-only preview renderer for a student submission's text response,
 * safe external link, and cookie-gated private file attachments (PDFs, images, downloads).
 */

import React from 'react';
import { ArrowSquareOut, DownloadSimple, File as FileIcon, Link as LinkIcon } from '@phosphor-icons/react';
import { filesAPI } from '../../services/api';
import { formatFileSize, isSafeExternalUrl } from '../media/mediaFormatters';
import { PdfViewerCard } from '../media/PdfViewerCard';
import { ImageLightboxGallery } from '../media/ImageLightboxGallery';
import { getEntityId, partitionSubmissionFiles } from './assignmentHelpers';

const SubmissionTextBlock = ({ text, t }) => {
  if (!text) return null;
  return (
    <div className="space-y-1.5">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-[#4A6F70]">
        {t('submission.textResponseLabel')}
      </h4>
      <div
        dir="auto"
        className="whitespace-pre-wrap rounded-xl border border-[#CCFBF1] bg-[#F0FDFA]/50 p-4 text-sm leading-relaxed text-[#0D2E2F]"
      >
        {text}
      </div>
    </div>
  );
};

const SubmissionUrlBlock = ({ externalUrl, t }) => {
  if (!externalUrl) return null;
  return (
    <div className="space-y-1.5">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-[#4A6F70]">
        {t('submission.externalUrlLabel')}
      </h4>
      {isSafeExternalUrl(externalUrl) ? (
        <a
          href={externalUrl}
          target="_blank"
          rel="noopener noreferrer"
          dir="ltr"
          className="inline-flex min-h-[40px] max-w-full items-center gap-2 rounded-xl border border-[#99F6E4] bg-[#F0FDFA] px-3.5 py-2 text-sm font-medium text-[#0F766E] hover:border-[#0D9488] hover:bg-[#CCFBF1]/50"
        >
          <LinkIcon size={15} aria-hidden="true" className="shrink-0" />
          <span className="truncate">{externalUrl}</span>
          <ArrowSquareOut size={14} aria-hidden="true" className="shrink-0" />
        </a>
      ) : (
        <p dir="ltr" className="break-all rounded-lg border border-[#CCFBF1] bg-[#F0FDFA] px-3 py-2 text-xs text-[#335C5D]">
          {externalUrl}
        </p>
      )}
    </div>
  );
};

const OtherSubmissionFileRow = ({ file, canAccess, t }) => {
  const fileId = getEntityId(file);
  if (!fileId) return null;
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-[#99F6E4] bg-[#F0FDFA] px-4 py-3">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#CCFBF1] text-[#0F766E]">
          <FileIcon size={18} aria-hidden="true" />
        </div>
        <div className="min-w-0 text-start">
          <p className="truncate text-sm font-semibold text-[#0D2E2F]">
            <bdi>{file.originalName || fileId}</bdi>
          </p>
          <p className="font-mono-tabular text-xs text-[#4A6F70]">{formatFileSize(file.size)}</p>
        </div>
      </div>
      {canAccess ? (
        <a
          href={filesAPI.getFileUrl(fileId, { download: true })}
          className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg bg-[#0F766E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#115E59]"
        >
          <DownloadSimple size={14} aria-hidden="true" />
          {t('media.downloadFile')}
        </a>
      ) : (
        <button
          type="button"
          disabled
          className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg bg-[#0F766E] px-3 py-1.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          <DownloadSimple size={14} aria-hidden="true" />
          {t('media.downloadFile')}
        </button>
      )}
    </div>
  );
};

// Private submission files stream/download via the HttpOnly `lms_media` cookie,
// so access stays gated until the media session initializes without errors.
const getMediaAccessState = (mediaSession) => {
  const sessionReady = Boolean(mediaSession?.sessionReady);
  const mediaError = mediaSession?.mediaError || null;
  return {
    sessionReady,
    mediaError,
    canAccess: sessionReady && !mediaError,
  };
};

const SubmissionMediaFilesBlock = ({ files, mediaSession, t }) => {
  const { pdfDocs, images, otherFiles } = partitionSubmissionFiles(files);
  const totalCount = pdfDocs.length + images.length + otherFiles.length;
  if (totalCount === 0) return null;

  const { sessionReady, mediaError, canAccess } = getMediaAccessState(mediaSession);

  return (
    <div className="space-y-3">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-[#4A6F70]">
        {t('submission.uploadedFilesLabel')}
      </h4>
      {pdfDocs.map((doc, idx) => (
        <PdfViewerCard
          key={getEntityId(doc)}
          file={doc}
          sessionReady={sessionReady}
          mediaError={mediaError}
          defaultExpanded={idx === 0}
        />
      ))}
      <ImageLightboxGallery
        images={images}
        sessionReady={sessionReady}
        mediaError={mediaError}
      />
      {otherFiles.map((file) => (
        <OtherSubmissionFileRow
          key={getEntityId(file)}
          file={file}
          canAccess={canAccess}
          t={t}
        />
      ))}
    </div>
  );
};

const hasSubmissionContent = (text, externalUrl, files) => {
  if (text || externalUrl) return true;
  return Array.isArray(files) && files.length > 0;
};

/**
 * Renders submitted text, external URL, and categorized file previews (or an empty notice).
 * @param {object} props - Component props.
 * @param {string} [props.text] - Submitted plain-text response.
 * @param {string} [props.externalUrl] - Submitted external URL (rendered as a link only if http/https safe).
 * @param {Array<object>} [props.files=[]] - Private submission FileAsset objects.
 * @param {{sessionReady: boolean, mediaError: string|null}} [props.mediaSession] - Media cookie session state.
 * @param {Function} props.t - Translation function.
 * @returns {React.ReactElement} Submission content preview.
 */
export const SubmissionFilesPreview = ({ text, externalUrl, files = [], mediaSession, t }) => {
  if (!hasSubmissionContent(text, externalUrl, files)) {
    return <p className="text-xs text-[#4A6F70]">{t('submission.noContentRecorded')}</p>;
  }

  return (
    <div className="space-y-4">
      <SubmissionTextBlock text={text} t={t} />
      <SubmissionUrlBlock externalUrl={externalUrl} t={t} />
      <SubmissionMediaFilesBlock files={files} mediaSession={mediaSession} t={t} />
    </div>
  );
};
