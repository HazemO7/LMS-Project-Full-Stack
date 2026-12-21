/**
 * @file Pure validation, UI helpers, and async upload/removal orchestration for `FileUploader`.
 */

import { filesAPI } from '../../services/api';
import { getAssetId } from './mediaFormatters';

/**
 * Filters null/undefined entries out of an `existingFiles` prop value.
 *
 * @param {Array<object>|*} existingFiles Raw existing files list.
 * @returns {Array<object>} Validated array of non-empty file entries.
 */
export const normalizeExistingFiles = (existingFiles) =>
  Array.isArray(existingFiles) ? existingFiles.filter(Boolean) : [];

/**
 * Checks whether an asset can render as an authenticated `<img>` thumbnail once the `lms_media` cookie is ready.
 *
 * @param {object} asset Uploaded asset descriptor.
 * @param {boolean} sessionReady Whether the course `lms_media` session cookie is active.
 * @returns {boolean} `true` when the asset is an image with an ID and an active media session.
 */
export const isPreviewableImage = (asset, sessionReady) => {
  if (asset.kind !== 'image') return false;
  if (!sessionReady) return false;
  return Boolean(getAssetId(asset));
};

/**
 * Returns whether the existing file count has reached a finite `maxFiles` cap.
 *
 * @param {number} existingCount Current number of files.
 * @param {number} maxFiles Maximum permitted files (`Infinity` for unlimited).
 * @returns {boolean} `true` when no further uploads are allowed.
 */
export const isAtMaxFiles = (existingCount, maxFiles) =>
  Number.isFinite(maxFiles) && existingCount >= maxFiles;

const hasExceededMaxFiles = (existingCount, batchLength, maxFiles) =>
  Number.isFinite(maxFiles) && existingCount + batchLength > maxFiles;

/**
 * Computes Tailwind border and background classes for the dropzone based on drag and disabled state.
 *
 * @param {boolean} dragActive Whether a dragged file is hovering over the zone.
 * @param {boolean} [disabled=false] Whether uploads are disabled.
 * @returns {string} Utility class string.
 */
export const getDropZoneBorderClass = (dragActive, disabled = false) => {
  if (disabled) {
    return 'border-[#CCFBF1] bg-[#F0FDFA]/40 opacity-60 cursor-not-allowed';
  }
  return dragActive
    ? 'border-[#0D9488] bg-[#CCFBF1]/40'
    : 'border-[#99F6E4] bg-[#F0FDFA]/50 hover:border-[#0D9488]';
};

/**
 * Programmatically opens the hidden file input dialog.
 *
 * @param {{ current: HTMLInputElement|null }} fileInputRef Ref pointing to the file `<input>`.
 * @returns {void}
 */
export const triggerFilePicker = (fileInputRef) => {
  if (fileInputRef.current) fileInputRef.current.click();
};

// Clear the native input value after each attempt so re-selecting the same file still fires onChange.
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

/**
 * Checks whether a browser `File` matches an HTML `accept` filter (extensions, exact MIME types, or wildcards).
 *
 * @param {File} file File selected or dropped by the user.
 * @param {string} accept Comma-separated `accept` tokens.
 * @returns {boolean} `true` if `accept` is empty or at least one token matches.
 */
export const isFileAccepted = (file, accept) => {
  const tokens = parseAcceptTokens(accept);
  if (tokens.length === 0) return true;
  return !hasRejectedFileType(file, tokens);
};

const hasRejectedFiles = (batch, accept) =>
  batch.some((file) => !isFileAccepted(file, accept));

/**
 * Signals the in-flight upload's `AbortController`, if one is active.
 *
 * @param {{ current: AbortController|null }} abortControllerRef Ref holding the current controller.
 * @returns {void}
 */
export const abortActiveUpload = (abortControllerRef) => {
  if (abortControllerRef.current) {
    abortControllerRef.current.abort();
  }
};

/**
 * Safely invokes the latest `onUploadingChange` callback stored in a ref.
 *
 * @param {{ current: Function|undefined }} onUploadingChangeRef Ref to the parent busy-state listener.
 * @param {boolean} isUploading Current upload/removal busy state.
 * @returns {void}
 */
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

// Suppress error banners after unmount or intentional user cancellation.
const shouldReportUploadError = (err, isMounted) => {
  if (!isMounted) return false;
  return err?.code !== 'ABORTED';
};

// Best-effort orphan cleanup if an upload finishes after its owning modal/component has unmounted.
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
    // Only clear the ref if this controller is still active (avoids clobbering a newer upload).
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

// Precheck the full batch against maxFiles and accepted types before sending any network request.
const validateUploadBatch = ({ batch, existingCount, maxFiles, accept, t }) => {
  if (hasExceededMaxFiles(existingCount, batch.length, maxFiles)) {
    return t('media.maxFilesExceeded', { max: maxFiles });
  }
  if (hasRejectedFiles(batch, accept)) {
    return t('media.invalidFileType');
  }
  return '';
};

/**
 * Validates and sequentially uploads a selected/dropped batch of files, reporting progress and abort/unmount cleanup.
 *
 * @param {object} options Upload options.
 * @param {FileList|Array<File>|null} options.fileList Browser file list from input or drop event.
 * @param {string} options.accept Comma-separated `accept` filter string.
 * @param {string} options.courseId Target course ID.
 * @param {boolean} options.multiple Whether to upload all files or only the first.
 * @param {boolean} options.disabled Skips upload when `true`.
 * @param {number} [options.existingCount=0] Count of already attached files.
 * @param {number} [options.maxFiles=Infinity] Maximum allowed total files.
 * @param {object} options.refs Uploader ref bundle (`fileInputRef`, `abortControllerRef`, `mountedRef`, callback refs).
 * @param {Function} options.setUploadingFile State setter for the active file name.
 * @param {Function} options.setProgress State setter for upload percentage (0-100).
 * @param {Function} options.setError State setter for localized error text.
 * @param {Function} options.t Translation function.
 * @returns {Promise<void>} Resolves once validation fails, batch finishes, or upload aborts.
 */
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

// Treat 404 as success so removing an already-deleted pending asset stays idempotent.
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

// Only delete unattached pending uploads immediately; persisted attachments are detached on form save.
const removePendingIfNeeded = ({ asset, assetId, mountedRef, setRemovingId, setError, t }) => {
  if (asset.status !== 'pending') return true;
  return removePendingAsset({ assetId, mountedRef, setRemovingId, setError, t });
};

const notifyAssetRemoved = (refs, asset) => {
  if (refs.mountedRef.current && refs.onRemoveRef.current) {
    refs.onRemoveRef.current(asset);
  }
};

/**
 * Removes an asset from the uploader list, deleting `'pending'` uploads on the server before notifying the parent.
 *
 * @param {object} options Removal options.
 * @param {object} options.asset Asset object to remove.
 * @param {object} options.refs Uploader ref bundle (`mountedRef`, `onRemoveRef`).
 * @param {Function} options.setRemovingId State setter for the asset ID currently being deleted.
 * @param {Function} options.setError State setter for error feedback.
 * @param {Function} options.t Translation function.
 * @returns {Promise<void>} Resolves when removal succeeds or fails with error state updated.
 */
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
