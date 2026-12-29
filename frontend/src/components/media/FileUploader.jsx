/**
 * @file Reusable drag-and-drop and click-to-browse file uploader with progress bar and uploaded asset list.
 */

import React, { useId } from 'react';
import { CloudArrowUp, File as FileIcon, FilmSlate, Trash, X } from '@phosphor-icons/react';
import { filesAPI } from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { useMediaSession } from '../../hooks/useMediaSession';
import { AlertBanner } from '../ui/AlertBanner';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Label } from '../ui/label';
import { Progress } from '../ui/progress';
import { SmoothImage } from '../ui/SmoothImage';
import {
  getDropZoneBorderClass,
  isPreviewableImage,
  triggerFilePicker,
} from './fileUploaderActions';
import { formatFileSize, getAssetId } from './mediaFormatters';
import { useFileUploader } from './useFileUploader';

const UploaderLabel = ({ htmlFor, label }) => {
  if (!label) return null;
  return <Label htmlFor={htmlFor}>{label}</Label>;
};

const UploaderError = ({ error, onDismiss, tServer }) => {
  if (!error) return null;
  return (
    <AlertBanner variant="error" onDismiss={onDismiss}>
      {tServer(error)}
    </AlertBanner>
  );
};

const UploadProgressBar = ({ fileName, progress, onCancel, t }) => {
  if (!fileName) return null;
  return (
    <div className="rounded-sm border border-mountain bg-recessed p-3" aria-live="polite">
      <div className="flex items-center justify-between gap-2 text-xs font-medium text-ink">
        <span dir="auto" className="truncate">
          {fileName}
        </span>
        <div className="flex shrink-0 items-center gap-2">
          <span className="font-semibold tabular-nums text-gold-ink">
            {t('media.uploadingPct', { pct: progress })}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onCancel}
            className="min-h-9 border-danger-border bg-surface text-danger hover:bg-danger-bg"
          >
            <X size={12} aria-hidden="true" />
            {t('media.cancelUpload')}
          </Button>
        </div>
      </div>
      <Progress
        value={progress}
        aria-label={t('media.uploadProgressAria', { name: fileName })}
        className="mt-2 h-2 bg-surface"
        indicatorClassName="bg-gold"
      />
    </div>
  );
};

const AssetIconBox = ({ kind }) => {
  const Icon = kind === 'video' ? FilmSlate : FileIcon;
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-mountain bg-recessed text-ink-secondary">
      <Icon size={18} aria-hidden="true" />
    </div>
  );
};

const AssetRowThumbnail = ({ asset, sessionReady }) => {
  if (!isPreviewableImage(asset, sessionReady)) return <AssetIconBox kind={asset.kind} />;
  return (
    <SmoothImage
      src={filesAPI.getFileUrl(getAssetId(asset))}
      alt={asset.originalName || 'Preview'}
      wrapperClassName="h-10 w-10 shrink-0 rounded-sm border border-mountain"
      className="h-full w-full object-cover"
    />
  );
};

const PendingBadge = ({ status, t }) => {
  if (status !== 'pending') return null;
  return <Badge variant="warning">{t('media.pendingBadge')}</Badge>;
};

const RemoveAssetButton = ({ asset, displayName, disabled, isRemoving, onRemoveClick, t }) => {
  if (!onRemoveClick) return null;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      disabled={disabled || isRemoving}
      onClick={() => onRemoveClick(asset)}
      aria-label={t('media.removeFileNamed', { name: displayName })}
      className="text-danger hover:bg-danger-bg hover:text-danger"
    >
      <Trash size={16} aria-hidden="true" />
    </Button>
  );
};

const UploadedAssetRow = ({
  asset,
  sessionReady,
  removingId,
  disabled,
  onRemoveClick,
  t,
}) => {
  const assetId = getAssetId(asset);
  const displayName = asset.originalName || assetId;
  return (
    <li className="flex items-center justify-between gap-3 rounded-sm border border-mountain bg-surface px-3 py-2">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <AssetRowThumbnail asset={asset} sessionReady={sessionReady} />
        <div className="min-w-0 text-start">
          <p dir="auto" className="truncate text-xs font-semibold text-ink ltr:text-left rtl:text-right">
            {displayName}
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className="font-mono-tabular">{formatFileSize(asset.size)}</span>
            <PendingBadge status={asset.status} t={t} />
          </div>
        </div>
      </div>

      <RemoveAssetButton
        asset={asset}
        displayName={displayName}
        disabled={disabled}
        isRemoving={removingId === assetId}
        onRemoveClick={onRemoveClick}
        t={t}
      />
    </li>
  );
};

const HelperCaption = ({ text }) => {
  if (!text) return null;
  return <p className="mt-1 text-xs text-ink-muted">{text}</p>;
};

const extractDroppedFiles = (event) => (event.dataTransfer ? event.dataTransfer.files : null);

const UploadDropZone = ({
  inputId,
  fileInputRef,
  accept,
  multiple,
  disabled,
  dragActive,
  onDragChange,
  onFilesSelected,
  helperText,
  t,
}) => {
  const handleDragOver = (e) => {
    e.preventDefault();
    if (!disabled) onDragChange(true);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    onDragChange(false);
    if (!disabled) onFilesSelected(extractDroppedFiles(e));
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={() => onDragChange(false)}
      onDrop={handleDrop}
      className={`rounded-sm border-2 border-dashed p-4 text-center transition-colors ${getDropZoneBorderClass(dragActive, disabled)}`}
    >
      <input
        ref={fileInputRef}
        id={inputId}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={(e) => onFilesSelected(e.target.files)}
        className="sr-only"
      />
      <CloudArrowUp
        size={26}
        weight="duotone"
        aria-hidden="true"
        className={`mx-auto ${dragActive ? 'text-valley-ink' : 'text-ink-muted'}`}
      />
      <p className="mt-1.5 text-xs font-medium text-ink">{t('media.dropOrChoose')}</p>
      <HelperCaption text={helperText} />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        onClick={() => triggerFilePicker(fileInputRef)}
        className="mt-3 min-h-11 sm:min-h-9"
      >
        {multiple ? t('media.chooseFiles') : t('media.chooseFile')}
      </Button>
    </div>
  );
};

const UploadedFilesList = ({ files, sessionReady, removingId, disabled, onRemoveClick, t }) => {
  if (files.length === 0) return null;
  return (
    <ul className="space-y-2">
      {files.map((asset) => (
        <UploadedAssetRow
          key={getAssetId(asset)}
          asset={asset}
          sessionReady={sessionReady}
          removingId={removingId}
          disabled={disabled}
          onRemoveClick={onRemoveClick}
          t={t}
        />
      ))}
    </ul>
  );
};

/**
 * Renders a file upload dropzone, validation/error banner, cancelable progress bar, and existing file list.
 *
 * @param {object} props Component props.
 * @param {string} props.courseId Course ID scoping uploads and the `lms_media` cookie session.
 * @param {string} [props.accept] HTML file `accept` filter (MIME types, wildcards, or extensions).
 * @param {string} [props.label] Optional label linked to the hidden file input.
 * @param {string} [props.helperText] Optional format/size hint rendered inside the dropzone.
 * @param {boolean} [props.multiple=false] Allows selecting or dropping multiple files at once.
 * @param {Array<object>} [props.existingFiles=[]] Currently attached or pending file asset objects.
 * @param {Function} [props.uploadFn=filesAPI.upload] Upload transport receiving `(file, courseId, onProgress, { signal })`.
 * @param {number} [props.maxFiles=Infinity] Maximum allowed total files including `existingFiles`.
 * @param {Function} [props.onUploaded] Called with each newly uploaded asset object.
 * @param {Function} [props.onRemove] Called after an asset is removed; omitting hides remove buttons.
 * @param {Function} [props.onUploadingChange] Called with `true`/`false` as uploads or deletions start/finish.
 * @param {boolean} [props.disabled=false] Disables file selection and removal controls.
 * @returns {JSX.Element} File uploader UI.
 */
export const FileUploader = ({
  courseId,
  accept,
  label,
  helperText,
  multiple = false,
  existingFiles = [],
  uploadFn = filesAPI.upload,
  maxFiles = Infinity,
  onUploaded,
  onRemove,
  onUploadingChange,
  disabled = false,
}) => {
  const { t, tServer } = useLanguage();
  const inputId = useId();
  // Image thumbnails load via /api/files/... using the lms_media cookie established by this hook.
  const { sessionReady } = useMediaSession(courseId);
  const uploader = useFileUploader({
    courseId,
    accept,
    multiple,
    disabled,
    existingFiles,
    uploadFn,
    maxFiles,
    onUploaded,
    onRemove,
    onUploadingChange,
    t,
  });

  return (
    <div className="space-y-3">
      <UploaderLabel htmlFor={inputId} label={label} />

      <UploaderError
        error={uploader.error}
        onDismiss={() => uploader.setError('')}
        tServer={tServer}
      />

      <UploadDropZone
        inputId={inputId}
        fileInputRef={uploader.fileInputRef}
        accept={accept}
        multiple={multiple}
        disabled={uploader.isDropDisabled}
        dragActive={uploader.dragActive}
        onDragChange={uploader.setDragActive}
        onFilesSelected={uploader.handleFilesSelected}
        helperText={helperText}
        t={t}
      />

      <UploadProgressBar
        fileName={uploader.uploadingFile}
        progress={uploader.progress}
        onCancel={uploader.handleCancelUpload}
        t={t}
      />

      <UploadedFilesList
        files={uploader.normalizedFiles}
        sessionReady={sessionReady}
        removingId={uploader.removingId}
        disabled={uploader.isBusy}
        onRemoveClick={uploader.onRemoveAsset}
        t={t}
      />
    </div>
  );
};
