import React, { useEffect, useId, useRef, useState } from 'react';
import { CloudArrowUp, File as FileIcon, FilmSlate, Trash, X } from '@phosphor-icons/react';
import { filesAPI } from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { useMediaSession } from '../../hooks/useMediaSession';
import { AlertBanner } from '../ui/AlertBanner';
import { formatFileSize, getAssetId } from './mediaFormatters';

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

const extractUploadBatch = (fileList, multiple) => {
  const files = Array.from(fileList || []);
  if (files.length === 0) return [];
  return multiple ? files : [files[0]];
};

const shouldReportUploadError = (err, isMounted) => {
  if (!isMounted) return false;
  return err?.code !== 'ABORTED';
};

const finalizeUploadedAsset = ({ asset, mountedRef, onUploadedRef }) => {
  const assetId = getAssetId(asset);
  if (!mountedRef.current) {
    if (assetId) filesAPI.deleteFile(assetId).catch(() => {});
    return;
  }
  if (asset) onUploadedRef.current?.(asset);
};

const deletePendingAssetOnServer = async (assetId) => {
  try {
    await filesAPI.deleteFile(assetId);
    return { ok: true, message: '' };
  } catch (err) {
    if (err.status === 404) return { ok: true, message: '' };
    return { ok: false, message: err.message || '' };
  }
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
  const fileInputRef = useRef(null);
  const abortControllerRef = useRef(null);
  const mountedRef = useRef(true);
  const onUploadedRef = useRef(onUploaded);
  const onRemoveRef = useRef(onRemove);
  const onUploadingChangeRef = useRef(onUploadingChange);
  const { sessionReady } = useMediaSession(courseId || null);

  const [uploadingFile, setUploadingFile] = useState('');
  const [progress, setProgress] = useState(0);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState('');
  const [removingId, setRemovingId] = useState('');

  useEffect(() => {
    onUploadedRef.current = onUploaded;
    onRemoveRef.current = onRemove;
    onUploadingChangeRef.current = onUploadingChange;
  }, [onUploaded, onRemove, onUploadingChange]);

  useEffect(() => {
    onUploadingChangeRef.current?.(Boolean(uploadingFile));
  }, [uploadingFile]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      onUploadingChangeRef.current?.(false);
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
    };
  }, []);

  const uploadSingleFile = async (file) => {
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setUploadingFile(file.name);
    setProgress(0);
    try {
      const res = await filesAPI.upload(file, courseId, setProgress, { signal: controller.signal });
      finalizeUploadedAsset({ asset: res?.data || res, mountedRef, onUploadedRef });
    } finally {
      if (abortControllerRef.current === controller) abortControllerRef.current = null;
    }
  };

  const resetUploadProgress = () => {
    if (!mountedRef.current) return;
    setUploadingFile('');
    setProgress(0);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const uploadBatchFiles = async (batch) => {
    for (const file of batch) {
      if (!mountedRef.current) break;
      await uploadSingleFile(file);
    }
  };

  const handleFilesSelected = async (fileList) => {
    if (!courseId || disabled) return;
    const batch = extractUploadBatch(fileList, multiple);
    if (batch.length === 0) return;

    setError('');
    try {
      await uploadBatchFiles(batch);
    } catch (err) {
      if (shouldReportUploadError(err, mountedRef.current)) {
        setError(err.message || t('media.uploadFailed'));
      }
    } finally {
      resetUploadProgress();
    }
  };

  const handleCancelUpload = () => {
    abortControllerRef.current?.abort();
  };

  const handleRemovePendingAsset = async (assetId) => {
    setRemovingId(assetId);
    const result = await deletePendingAssetOnServer(assetId);
    if (!mountedRef.current) return false;
    setRemovingId('');
    if (!result.ok) {
      setError(result.message || t('media.deleteFailed'));
      return false;
    }
    return true;
  };

  const handleRemoveAsset = async (asset) => {
    const assetId = getAssetId(asset);
    if (!assetId || !onRemoveRef.current) return;

    setError('');
    if (asset.status === 'pending') {
      const deleted = await handleRemovePendingAsset(assetId);
      if (!deleted) return;
    }
    if (mountedRef.current) onRemoveRef.current?.(asset);
  };

  const normalizedFiles = (Array.isArray(existingFiles) ? existingFiles : []).filter(Boolean);
  const isBusy = disabled || Boolean(uploadingFile);

  return (
    <div className="space-y-3">
      {label && (
        <label htmlFor={inputId} className="block text-sm font-medium text-[#0D2E2F]">
          {label}
        </label>
      )}

      {error && (
        <AlertBanner variant="error" onDismiss={() => setError('')}>
          {tServer(error)}
        </AlertBanner>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!isBusy) setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          if (!isBusy) handleFilesSelected(e.dataTransfer?.files);
        }}
        className={`rounded-xl border-2 border-dashed p-4 text-center transition-colors ${
          dragActive
            ? 'border-[#0D9488] bg-[#CCFBF1]/40'
            : 'border-[#99F6E4] bg-[#F0FDFA]/50 hover:border-[#0D9488]'
        }`}
      >
        <input
          ref={fileInputRef}
          id={inputId}
          type="file"
          accept={accept}
          multiple={multiple}
          disabled={isBusy || !courseId}
          onChange={(e) => handleFilesSelected(e.target.files)}
          className="sr-only"
        />
        <CloudArrowUp size={26} weight="duotone" aria-hidden="true" className="mx-auto text-[#0F766E]" />
        <p className="mt-1.5 text-xs font-medium text-[#0D2E2F]">
          {t('media.dropOrChoose')}
        </p>
        {helperText && <p className="mt-1 text-[11px] text-[#4A6F70]">{helperText}</p>}
        <button
          type="button"
          disabled={isBusy || !courseId}
          onClick={() => fileInputRef.current?.click()}
          className="mt-3 inline-flex min-h-[40px] items-center rounded-lg border border-[#99F6E4] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F766E] hover:bg-[#CCFBF1]/60 disabled:opacity-50"
        >
          {multiple ? t('media.chooseFiles') : t('media.chooseFile')}
        </button>
      </div>

      {uploadingFile && (
        <UploadProgressBar
          fileName={uploadingFile}
          progress={progress}
          onCancel={handleCancelUpload}
          t={t}
        />
      )}

      {normalizedFiles.length > 0 && (
        <ul className="space-y-2">
          {normalizedFiles.map((asset) => {
            const key = getAssetId(asset);
            return (
              <UploadedAssetRow
                key={key}
                asset={asset}
                sessionReady={sessionReady}
                removingId={removingId}
                disabled={isBusy}
                onRemoveClick={onRemove ? handleRemoveAsset : null}
                t={t}
              />
            );
          })}
        </ul>
      )}
    </div>
  );
};
