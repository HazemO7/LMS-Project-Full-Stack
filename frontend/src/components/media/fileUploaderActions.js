import { filesAPI } from '../../services/api';
import { getAssetId } from './mediaFormatters';

export const normalizeExistingFiles = (existingFiles) =>
  Array.isArray(existingFiles) ? existingFiles.filter(Boolean) : [];

export const isPreviewableImage = (asset, sessionReady) => {
  if (asset.kind !== 'image') return false;
  if (!sessionReady) return false;
  return Boolean(getAssetId(asset));
};

export const isAtMaxFiles = (existingCount, maxFiles) =>
  Number.isFinite(maxFiles) && existingCount >= maxFiles;

const hasExceededMaxFiles = (existingCount, batchLength, maxFiles) =>
  Number.isFinite(maxFiles) && existingCount + batchLength > maxFiles;

export const getDropZoneBorderClass = (dragActive, disabled = false) => {
  if (disabled) {
    return 'border-[#CCFBF1] bg-[#F0FDFA]/40 opacity-60 cursor-not-allowed';
  }
  return dragActive
    ? 'border-[#0D9488] bg-[#CCFBF1]/40'
    : 'border-[#99F6E4] bg-[#F0FDFA]/50 hover:border-[#0D9488]';
};

export const triggerFilePicker = (fileInputRef) => {
  if (fileInputRef.current) fileInputRef.current.click();
};

const clearFileInputValue = (fileInputRef) => {
  if (fileInputRef.current) fileInputRef.current.value = '';
};

const parseAcceptTokens = (accept) =>
  String(accept || '')
    .split(',')
    .map((token) => token.trim().toLowerCase())
    .filter(Boolean);

const matchesMimeToken = (rawType, token) => {
  const mime = (rawType || '').toLowerCase();
  if (token.endsWith('/*')) return mime.startsWith(token.slice(0, -1));
  return mime === token;
};

const matchesAcceptToken = (file, token) => {
  if (token === '*' || token === '*/*') return true;
  if (token.startsWith('.')) {
    return (file.name || '').toLowerCase().endsWith(token);
  }
  return matchesMimeToken(file.type, token);
};

const hasRejectedFileType = (file, tokens) => !tokens.some((token) => matchesAcceptToken(file, token));

export const isFileAccepted = (file, accept) => {
  const tokens = parseAcceptTokens(accept);
  if (tokens.length === 0) return true;
  return !hasRejectedFileType(file, tokens);
};

const hasRejectedFiles = (batch, accept) =>
  batch.some((file) => !isFileAccepted(file, accept));

export const abortActiveUpload = (abortControllerRef) => {
  if (abortControllerRef.current) {
    abortControllerRef.current.abort();
  }
};

export const notifyUploadingState = (onUploadingChangeRef, isUploading) => {
  if (onUploadingChangeRef.current) {
    onUploadingChangeRef.current(isUploading);
  }
};

const extractUploadBatch = (fileList, multiple) => {
  const files = Array.from(fileList || []);
  if (files.length === 0) return [];
  return multiple ? files : [files[0]];
};

const selectUploadBatch = (fileList, { courseId, multiple, disabled }) => {
  if (!courseId || disabled) return [];
  return extractUploadBatch(fileList, multiple);
};

const shouldReportUploadError = (err, isMounted) => {
  if (!isMounted) return false;
  return err?.code !== 'ABORTED';
};

const cleanupUnmountedUpload = (assetId) => {
  if (assetId) filesAPI.deleteFile(assetId).catch(() => {});
};

const finalizeUploadedAsset = ({ asset, mountedRef, onUploadedRef }) => {
  if (!mountedRef.current) {
    cleanupUnmountedUpload(getAssetId(asset));
    return;
  }
  if (asset && onUploadedRef.current) {
    onUploadedRef.current(asset);
  }
};

const unwrapUploadedAsset = (res) => (res && res.data ? res.data : res);

const runSingleUpload = async ({ file, courseId, refs, onProgress }) => {
  const controller = new AbortController();
  refs.abortControllerRef.current = controller;
  const uploadFn = refs.uploadFnRef?.current || filesAPI.upload;
  try {
    const res = await uploadFn(file, courseId, onProgress, { signal: controller.signal });
    finalizeUploadedAsset({
      asset: unwrapUploadedAsset(res),
      mountedRef: refs.mountedRef,
      onUploadedRef: refs.onUploadedRef,
    });
  } finally {
    if (refs.abortControllerRef.current === controller) {
      refs.abortControllerRef.current = null;
    }
  }
};

const clearUploadState = ({ refs, setUploadingFile, setProgress }) => {
  if (!refs.mountedRef.current) return;
  setUploadingFile('');
  setProgress(0);
  clearFileInputValue(refs.fileInputRef);
};

const uploadFileSequence = async ({ batch, courseId, refs, setUploadingFile, setProgress }) => {
  for (const file of batch) {
    if (!refs.mountedRef.current) break;
    setUploadingFile(file.name);
    setProgress(0);
    await runSingleUpload({ file, courseId, refs, onProgress: setProgress });
  }
};

const reportUploadFailure = ({ err, mountedRef, setError, t }) => {
  if (!shouldReportUploadError(err, mountedRef.current)) return;
  setError(err.message || t('media.uploadFailed'));
};

const validateUploadBatch = ({ batch, existingCount, maxFiles, accept, t }) => {
  if (hasExceededMaxFiles(existingCount, batch.length, maxFiles)) {
    return t('media.maxFilesExceeded', { max: maxFiles });
  }
  if (hasRejectedFiles(batch, accept)) {
    return t('media.invalidFileType');
  }
  return '';
};

export const performBatchUpload = async ({
  fileList,
  accept,
  courseId,
  multiple,
  disabled,
  existingCount = 0,
  maxFiles = Infinity,
  refs,
  setUploadingFile,
  setProgress,
  setError,
  t,
}) => {
  const batch = selectUploadBatch(fileList, { courseId, multiple, disabled });
  if (batch.length === 0) return;

  const batchError = validateUploadBatch({ batch, existingCount, maxFiles, accept, t });
  if (batchError) {
    setError(batchError);
    clearFileInputValue(refs.fileInputRef);
    return;
  }

  setError('');
  try {
    await uploadFileSequence({ batch, courseId, refs, setUploadingFile, setProgress });
  } catch (err) {
    reportUploadFailure({ err, mountedRef: refs.mountedRef, setError, t });
  } finally {
    clearUploadState({ refs, setUploadingFile, setProgress });
  }
};

const buildDeleteFailure = (err) => {
  if (err && err.status === 404) return { ok: true, message: '' };
  return { ok: false, message: (err && err.message) || '' };
};

const deletePendingAssetOnServer = async (assetId) => {
  try {
    await filesAPI.deleteFile(assetId);
    return { ok: true, message: '' };
  } catch (err) {
    return buildDeleteFailure(err);
  }
};

const getDeleteErrorMessage = (result, t) => result.message || t('media.deleteFailed');

const removePendingAsset = async ({ assetId, mountedRef, setRemovingId, setError, t }) => {
  setRemovingId(assetId);
  const result = await deletePendingAssetOnServer(assetId);
  if (!mountedRef.current) return false;
  setRemovingId('');
  if (result.ok) return true;
  setError(getDeleteErrorMessage(result, t));
  return false;
};

const canRemoveAsset = (asset, onRemoveRef) => Boolean(getAssetId(asset) && onRemoveRef.current);

const removePendingIfNeeded = ({ asset, assetId, mountedRef, setRemovingId, setError, t }) => {
  if (asset.status !== 'pending') return true;
  return removePendingAsset({ assetId, mountedRef, setRemovingId, setError, t });
};

const notifyAssetRemoved = (refs, asset) => {
  if (refs.mountedRef.current && refs.onRemoveRef.current) {
    refs.onRemoveRef.current(asset);
  }
};

export const performAssetRemoval = async ({ asset, refs, setRemovingId, setError, t }) => {
  if (!canRemoveAsset(asset, refs.onRemoveRef)) return;
  setError('');
  const readyToRemove = await removePendingIfNeeded({
    asset,
    assetId: getAssetId(asset),
    mountedRef: refs.mountedRef,
    setRemovingId,
    setError,
    t,
  });
  if (readyToRemove) notifyAssetRemoved(refs, asset);
};
