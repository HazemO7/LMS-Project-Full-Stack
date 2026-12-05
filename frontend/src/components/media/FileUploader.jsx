import React, { useId } from 'react';
import { CloudArrowUp, File as FileIcon, FilmSlate, Trash, X } from '@phosphor-icons/react';
import { filesAPI } from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { useMediaSession } from '../../hooks/useMediaSession';
import { AlertBanner } from '../ui/AlertBanner';
import { formatFileSize, getAssetId } from './mediaFormatters';
import { useFileUploader } from './useFileUploader';

const UploadProgressBar = ({ fileName, progress, onCancel, t }) => (
  <div className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] p-3" aria-live="polite">
    <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#0D2E2F]">
      <span className="truncate">
        <bdi>{fileName}</bdi>
      </span>
      <div className="flex shrink-0 items-center gap-2">
        <span className="font-mono-tabular text-[#0F766E]">
          {t('media.uploadingPct', { pct: progress })}
        </span>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-[#FECACA] bg-white px-2.5 py-1 text-xs font-semibold text-[#DC2626] hover:bg-[#FEF2F2]"
        >
          <X size={12} aria-hidden="true" />
          {t('media.cancelUpload')}
        </button>
      </div>
    </div>
    <div
      role="progressbar"
      aria-valuenow={progress}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={t('media.uploadProgressAria', { name: fileName })}
      className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#CCFBF1]"
    >
      <div
        className="h-full rounded-full bg-[#0D9488] transition-all duration-150"
        style={{ width: `${progress}%` }}
      />
    </div>
  </div>
);

const AssetIconBox = ({ kind }) => {
  const Icon = kind === 'video' ? FilmSlate : FileIcon;
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#CCFBF1] text-[#0F766E]">
      <Icon size={18} aria-hidden="true" />
    </div>
  );
};

const AssetRowThumbnail = ({ asset, sessionReady }) => {
  const assetId = getAssetId(asset);
  if (asset.kind !== 'image') return <AssetIconBox kind={asset.kind} />;
  if (!sessionReady) return <AssetIconBox kind={asset.kind} />;
  if (!assetId) return <AssetIconBox kind={asset.kind} />;
  return (
    <img
      src={filesAPI.getFileUrl(assetId)}
      alt={asset.originalName || 'Preview'}
      className="h-10 w-10 shrink-0 rounded-lg border border-[#99F6E4] object-cover"
    />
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
  const isRemoving = removingId === assetId;
  return (
    <li className="flex items-center justify-between gap-3 rounded-lg border border-[#99F6E4] bg-white px-3 py-2">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <AssetRowThumbnail asset={asset} sessionReady={sessionReady} />
        <div className="min-w-0 text-start">
          <p className="truncate text-xs font-semibold text-[#0D2E2F]">
            <bdi>{asset.originalName || assetId}</bdi>
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#4A6F70]">
            <span className="font-mono-tabular">{formatFileSize(asset.size)}</span>
            {asset.status === 'pending' && (
              <span className="rounded bg-[#FEF3C7] px-1.5 py-0.5 font-semibold text-[#92400E]">
                {t('media.pendingBadge')}
              </span>
            )}
          </div>
        </div>
      </div>

      {onRemoveClick && (
        <button
          type="button"
          disabled={disabled || isRemoving}
          onClick={() => onRemoveClick(asset)}
          aria-label={t('media.removeFileNamed', { name: asset.originalName || assetId })}
          className="inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-lg p-2 text-[#DC2626] hover:bg-[#FEF2F2] disabled:opacity-50"
        >
          <Trash size={16} aria-hidden="true" />
        </button>
      )}
    </li>
  );
};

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
  const borderClass = dragActive
    ? 'border-[#0D9488] bg-[#CCFBF1]/40'
    : 'border-[#99F6E4] bg-[#F0FDFA]/50 hover:border-[#0D9488]';

  const handleDragOver = (e) => {
    e.preventDefault();
    if (!disabled) onDragChange(true);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    onDragChange(false);
    if (!disabled) onFilesSelected(e.dataTransfer?.files);
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={() => onDragChange(false)}
      onDrop={handleDrop}
      className={`rounded-xl border-2 border-dashed p-4 text-center transition-colors ${borderClass}`}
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
      <CloudArrowUp size={26} weight="duotone" aria-hidden="true" className="mx-auto text-[#0F766E]" />
      <p className="mt-1.5 text-xs font-medium text-[#0D2E2F]">{t('media.dropOrChoose')}</p>
      {helperText && <p className="mt-1 text-[11px] text-[#4A6F70]">{helperText}</p>}
      <button
        type="button"
        disabled={disabled}
        onClick={() => fileInputRef.current?.click()}
        className="mt-3 inline-flex min-h-[40px] items-center rounded-lg border border-[#99F6E4] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F766E] hover:bg-[#CCFBF1]/60 disabled:opacity-50"
      >
        {multiple ? t('media.chooseFiles') : t('media.chooseFile')}
      </button>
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

export const FileUploader = ({
  courseId,
  accept,
  label,
  helperText,
  multiple = false,
  existingFiles = [],
  onUploaded,
  onRemove,
  onUploadingChange,
  disabled = false,
}) => {
  const { t, tServer } = useLanguage();
  const inputId = useId();
  const { sessionReady } = useMediaSession(courseId || null);
  const uploader = useFileUploader({
    courseId,
    multiple,
    disabled,
    onUploaded,
    onRemove,
    onUploadingChange,
    t,
  });

  const normalizedFiles = Array.isArray(existingFiles) ? existingFiles.filter(Boolean) : [];
  const isBusy = disabled || Boolean(uploader.uploadingFile);

  return (
    <div className="space-y-3">
      {label && (
        <label htmlFor={inputId} className="block text-sm font-medium text-[#0D2E2F]">
          {label}
        </label>
      )}

      {uploader.error && (
        <AlertBanner variant="error" onDismiss={() => uploader.setError('')}>
          {tServer(uploader.error)}
        </AlertBanner>
      )}

      <UploadDropZone
        inputId={inputId}
        fileInputRef={uploader.fileInputRef}
        accept={accept}
        multiple={multiple}
        disabled={isBusy || !courseId}
        dragActive={uploader.dragActive}
        onDragChange={uploader.setDragActive}
        onFilesSelected={uploader.handleFilesSelected}
        helperText={helperText}
        t={t}
      />

      {uploader.uploadingFile && (
        <UploadProgressBar
          fileName={uploader.uploadingFile}
          progress={uploader.progress}
          onCancel={uploader.handleCancelUpload}
          t={t}
        />
      )}

      <UploadedFilesList
        files={normalizedFiles}
        sessionReady={sessionReady}
        removingId={uploader.removingId}
        disabled={isBusy}
        onRemoveClick={onRemove ? uploader.handleRemoveAsset : null}
        t={t}
      />
    </div>
  );
};
