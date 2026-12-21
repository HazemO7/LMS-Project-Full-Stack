/**
 * @file Displays lesson attachments (PDFs, image gallery, downloadable files) and validated external links.
 */

import React from 'react';
import { ArrowSquareOut, DownloadSimple, File as FileIcon, Link as LinkIcon } from '@phosphor-icons/react';
import { filesAPI } from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { formatFileSize, getAssetId, isSafeExternalUrl } from './mediaFormatters';
import { PdfViewerCard } from './PdfViewerCard';
import { ImageLightboxGallery } from './ImageLightboxGallery';

// Split attachments into inline image gallery, embedded PDF cards, and generic download cards.
const partitionAttachments = (attachments) => {
  const pdfDocs = [];
  const images = [];
  const otherFiles = [];

  (attachments || []).forEach((item) => {
    if (!item || typeof item !== 'object') return;
    if (item.kind === 'image') {
      images.push(item);
    } else if (item.kind === 'document' || item.mimeType === 'application/pdf') {
      pdfDocs.push(item);
    } else {
      otherFiles.push(item);
    }
  });

  return { pdfDocs, images, otherFiles };
};

const DownloadFileAction = ({ fileId, canAccess, t }) => {
  if (!canAccess) {
    return (
      <button
        type="button"
        disabled
        className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg bg-[#0F766E] px-3 py-1.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        <DownloadSimple size={14} aria-hidden="true" />
        {t('media.downloadFile')}
      </button>
    );
  }
  return (
    <a
      href={filesAPI.getFileUrl(fileId, { download: true })}
      className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg bg-[#0F766E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#115E59]"
    >
      <DownloadSimple size={14} aria-hidden="true" />
      {t('media.downloadFile')}
    </a>
  );
};

const DownloadableFileCard = ({ file, canAccess, t }) => {
  const fileId = getAssetId(file);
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
      <DownloadFileAction fileId={fileId} canAccess={canAccess} t={t} />
    </div>
  );
};

// Drop non-http/https links before rendering anchors as defense in depth against unsafe URL schemes.
const isValidExternalLink = (link) => {
  if (!link || !link.title) return false;
  return isSafeExternalUrl(link.url);
};

const getValidExternalLinks = (links) =>
  Array.isArray(links) ? links.filter(isValidExternalLink) : [];

const hasAnyAttachments = ({ pdfDocs, images, otherFiles }) =>
  pdfDocs.length + images.length + otherFiles.length > 0;

const ExternalLinksList = ({ links, t }) => {
  const validLinks = getValidExternalLinks(links);
  if (validLinks.length === 0) return null;

  return (
    <div className="space-y-2">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-[#4A6F70]">
        {t('media.externalLinksHeading')}
      </h3>
      <ul className="grid gap-2 sm:grid-cols-2">
        {validLinks.map((link, idx) => (
          <li key={`${link.url}-${idx}`}>
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-[#99F6E4] bg-[#F0FDFA] px-3.5 py-2.5 text-start text-sm font-medium text-[#0F766E] transition-colors hover:border-[#0D9488] hover:bg-[#CCFBF1]/50"
            >
              <span className="flex min-w-0 items-center gap-2">
                <LinkIcon size={16} aria-hidden="true" className="shrink-0" />
                <span className="truncate">
                  <bdi>{link.title}</bdi>
                </span>
              </span>
              <ArrowSquareOut size={15} aria-hidden="true" className="shrink-0" />
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
};

const AttachmentsListPanel = ({ pdfDocs, images, otherFiles, sessionReady, mediaError, t }) => {
  if (!hasAnyAttachments({ pdfDocs, images, otherFiles })) return null;
  // Wait for an active lms_media cookie before enabling direct download anchors to /api/files/...
  const canDownload = Boolean(sessionReady && !mediaError);
  return (
    <div className="space-y-4">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-[#4A6F70]">
        {t('media.attachmentsHeading')}
      </h3>
      {pdfDocs.map((doc, idx) => (
        <PdfViewerCard
          key={getAssetId(doc)}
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
        <DownloadableFileCard
          key={getAssetId(file)}
          file={file}
          canAccess={canDownload}
          t={t}
        />
      ))}
    </div>
  );
};

/**
 * Renders categorized lesson file attachments and safe external links below the lesson content.
 *
 * @param {object} props Component props.
 * @param {Array<object>} [props.attachments=[]] Uploaded lesson attachment descriptors.
 * @param {Array<{ title: string, url: string }>} [props.externalLinks=[]] External reference links.
 * @param {boolean} props.sessionReady Whether the course `lms_media` cookie is active.
 * @param {{ message?: string }|null} props.mediaError Media session error object, if any.
 * @returns {JSX.Element|null} Attachments and links section, or `null` when both are empty.
 */
export const LessonAttachmentsSection = ({
  attachments = [],
  externalLinks = [],
  sessionReady,
  mediaError,
}) => {
  const { t } = useLanguage();
  const partition = partitionAttachments(attachments);
  const hasAttachments = hasAnyAttachments(partition);
  const validLinks = getValidExternalLinks(externalLinks);

  if (!hasAttachments && validLinks.length === 0) return null;

  return (
    <div className="mt-8 space-y-6 border-t border-[#CCFBF1] pt-6">
      <AttachmentsListPanel
        pdfDocs={partition.pdfDocs}
        images={partition.images}
        otherFiles={partition.otherFiles}
        sessionReady={sessionReady}
        mediaError={mediaError}
        t={t}
      />
      <ExternalLinksList links={validLinks} t={t} />
    </div>
  );
};
