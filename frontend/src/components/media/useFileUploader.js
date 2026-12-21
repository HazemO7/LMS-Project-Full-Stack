/**
 * @file Hook managing file uploader state, drag state, callback refs, abort-on-unmount, and busy notifications.
 */

import { useEffect, useRef, useState } from 'react';
import { filesAPI } from '../../services/api';
import {
  abortActiveUpload,
  isAtMaxFiles,
  normalizeExistingFiles,
  notifyUploadingState,
  performAssetRemoval,
  performBatchUpload,
} from './fileUploaderActions';

const useUploaderRefs = ({ onUploaded, onRemove, onUploadingChange, uploadFn }) => {
  const fileInputRef = useRef(null);
  const abortControllerRef = useRef(null);
  const mountedRef = useRef(true);
  const onUploadedRef = useRef(onUploaded);
  const onRemoveRef = useRef(onRemove);
  const onUploadingChangeRef = useRef(onUploadingChange);
  const uploadFnRef = useRef(uploadFn || filesAPI.upload);

  // Keep latest callbacks in refs so async upload completions invoke current handlers without re-running effects.
  useEffect(() => {
    onUploadedRef.current = onUploaded;
    onRemoveRef.current = onRemove;
    onUploadingChangeRef.current = onUploadingChange;
    uploadFnRef.current = uploadFn || filesAPI.upload;
  }, [onUploaded, onRemove, onUploadingChange, uploadFn]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      // Clear parent busy flags and abort any in-flight upload when the uploader unmounts mid-transfer.
      notifyUploadingState(onUploadingChangeRef, false);
      abortActiveUpload(abortControllerRef);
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
    uploadFnRef,
  };
};

const useUploadBatch = ({
  courseId,
  accept,
  multiple,
  disabled,
  existingCount,
  maxFiles,
  refs,
  setError,
  t,
}) => {
  const [uploadingFile, setUploadingFile] = useState('');
  const [progress, setProgress] = useState(0);
  const { abortControllerRef } = refs;

  const handleFilesSelected = (fileList) =>
    performBatchUpload({
      fileList,
      accept,
      courseId,
      multiple,
      disabled,
      existingCount,
      maxFiles,
      refs,
      setUploadingFile,
      setProgress,
      setError,
      t,
    });

  const handleCancelUpload = () => abortActiveUpload(abortControllerRef);

  return { uploadingFile, progress, handleFilesSelected, handleCancelUpload };
};

const useAssetRemoval = ({ refs, setError, t }) => {
  const [removingId, setRemovingId] = useState('');

  const handleRemoveAsset = (asset) =>
    performAssetRemoval({ asset, refs, setRemovingId, setError, t });

  return { removingId, handleRemoveAsset };
};

const isDropZoneDisabled = ({ isBusy, courseId, atMaxFiles }) =>
  isBusy || !courseId || atMaxFiles;

const resolveRemoveHandler = (onRemove, removal) =>
  onRemove ? removal.handleRemoveAsset : null;

/**
 * Encapsulates validation, sequential upload execution, cancellation, removal, and busy-state reporting for `FileUploader`.
 *
 * @param {object} options Hook options.
 * @param {string} options.courseId Course ID scoping uploads.
 * @param {string} options.accept Comma-separated HTML `accept` filter.
 * @param {boolean} options.multiple Whether multiple files may be uploaded per selection.
 * @param {boolean} options.disabled External disabled flag.
 * @param {Array<object>} options.existingFiles Already attached or pending files.
 * @param {Function} [options.uploadFn=filesAPI.upload] Upload transport implementation.
 * @param {number} [options.maxFiles=Infinity] Maximum allowed total files.
 * @param {Function} [options.onUploaded] Invoked with each uploaded asset.
 * @param {Function} [options.onRemove] Invoked after an asset is removed.
 * @param {Function} [options.onUploadingChange] Notified whenever upload or deletion activity toggles.
 * @param {Function} options.t Translation function.
 * @returns {object} Refs, UI state, progress/error values, and event handlers for `FileUploader`.
 */
export const useFileUploader = ({
  courseId,
  accept,
  multiple,
  disabled,
  existingFiles,
  uploadFn = filesAPI.upload,
  maxFiles = Infinity,
  onUploaded,
  onRemove,
  onUploadingChange,
  t,
}) => {
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState('');
  const normalizedFiles = normalizeExistingFiles(existingFiles);
  const atMaxFiles = isAtMaxFiles(normalizedFiles.length, maxFiles);
  const refs = useUploaderRefs({ onUploaded, onRemove, onUploadingChange, uploadFn });
  const upload = useUploadBatch({
    courseId,
    accept,
    multiple,
    disabled: disabled || atMaxFiles,
    existingCount: normalizedFiles.length,
    maxFiles,
    refs,
    setError,
    t,
  });
  const removal = useAssetRemoval({ refs, setError, t });
  const { onUploadingChangeRef } = refs;
  // Treat both uploads and pending-file deletions as busy so parent submit buttons wait for mutations to finish.
  const isMutating = Boolean(upload.uploadingFile || removal.removingId);

  useEffect(() => {
    notifyUploadingState(onUploadingChangeRef, isMutating);
  }, [onUploadingChangeRef, isMutating]);

  const isBusy = disabled || isMutating;

  return {
    fileInputRef: refs.fileInputRef,
    dragActive,
    setDragActive,
    error,
    setError,
    normalizedFiles,
    isBusy,
    isDropDisabled: isDropZoneDisabled({ isBusy, courseId, atMaxFiles }),
    onRemoveAsset: resolveRemoveHandler(onRemove, removal),
    ...upload,
    ...removal,
  };
};
