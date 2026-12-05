import { useEffect, useRef, useState } from 'react';
import { filesAPI } from '../../services/api';
import { getAssetId } from './mediaFormatters';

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

const runSingleUpload = async ({ file, courseId, refs, onProgress }) => {
  const controller = new AbortController();
  refs.abortControllerRef.current = controller;
  try {
    const res = await filesAPI.upload(file, courseId, onProgress, { signal: controller.signal });
    finalizeUploadedAsset({
      asset: res?.data || res,
      mountedRef: refs.mountedRef,
      onUploadedRef: refs.onUploadedRef,
    });
  } finally {
    if (refs.abortControllerRef.current === controller) {
      refs.abortControllerRef.current = null;
    }
  }
};

const useUploaderRefs = ({ onUploaded, onRemove, onUploadingChange }) => {
  const fileInputRef = useRef(null);
  const abortControllerRef = useRef(null);
  const mountedRef = useRef(true);
  const onUploadedRef = useRef(onUploaded);
  const onRemoveRef = useRef(onRemove);
  const onUploadingChangeRef = useRef(onUploadingChange);

  useEffect(() => {
    onUploadedRef.current = onUploaded;
    onRemoveRef.current = onRemove;
    onUploadingChangeRef.current = onUploadingChange;
  }, [onUploaded, onRemove, onUploadingChange]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      onUploadingChangeRef.current?.(false);
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);

  return {
    fileInputRef,
    abortControllerRef,
    mountedRef,
    onUploadedRef,
    onRemoveRef,
    onUploadingChangeRef,
  };
};

const useUploadBatch = ({ courseId, multiple, disabled, refs, setError, t }) => {
  const [uploadingFile, setUploadingFile] = useState('');
  const [progress, setProgress] = useState(0);
  const { onUploadingChangeRef, mountedRef, fileInputRef, abortControllerRef } = refs;

  useEffect(() => {
    onUploadingChangeRef.current?.(Boolean(uploadingFile));
  }, [onUploadingChangeRef, uploadingFile]);

  const resetUploadProgress = () => {
    if (!mountedRef.current) return;
    setUploadingFile('');
    setProgress(0);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFilesSelected = async (fileList) => {
    if (!courseId || disabled) return;
    const batch = extractUploadBatch(fileList, multiple);
    if (batch.length === 0) return;

    setError('');
    try {
      for (const file of batch) {
        if (!mountedRef.current) break;
        setUploadingFile(file.name);
        setProgress(0);
        await runSingleUpload({ file, courseId, refs, onProgress: setProgress });
      }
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

  return { uploadingFile, progress, handleFilesSelected, handleCancelUpload };
};

const useAssetRemoval = ({ refs, setError, t }) => {
  const [removingId, setRemovingId] = useState('');
  const { mountedRef, onRemoveRef } = refs;

  const removePendingAsset = async (assetId) => {
    setRemovingId(assetId);
    const result = await deletePendingAssetOnServer(assetId);
    if (!mountedRef.current) return false;
    setRemovingId('');
    if (result.ok) return true;
    setError(result.message || t('media.deleteFailed'));
    return false;
  };

  const handleRemoveAsset = async (asset) => {
    const assetId = getAssetId(asset);
    if (!assetId || !onRemoveRef.current) return;

    setError('');
    if (asset.status === 'pending') {
      const deleted = await removePendingAsset(assetId);
      if (!deleted) return;
    }
    if (mountedRef.current) onRemoveRef.current?.(asset);
  };

  return { removingId, handleRemoveAsset };
};

export const useFileUploader = ({
  courseId,
  multiple,
  disabled,
  onUploaded,
  onRemove,
  onUploadingChange,
  t,
}) => {
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState('');
  const refs = useUploaderRefs({ onUploaded, onRemove, onUploadingChange });
  const upload = useUploadBatch({ courseId, multiple, disabled, refs, setError, t });
  const removal = useAssetRemoval({ refs, setError, t });

  return {
    fileInputRef: refs.fileInputRef,
    dragActive,
    setDragActive,
    error,
    setError,
    ...upload,
    ...removal,
  };
};
