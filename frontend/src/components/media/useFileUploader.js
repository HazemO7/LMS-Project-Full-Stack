import { useEffect, useRef, useState } from 'react';
import {
  abortActiveUpload,
  normalizeExistingFiles,
  notifyUploadingState,
  performAssetRemoval,
  performBatchUpload,
} from './fileUploaderActions';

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
  };
};

const useUploadBatch = ({ courseId, multiple, disabled, refs, setError, t }) => {
  const [uploadingFile, setUploadingFile] = useState('');
  const [progress, setProgress] = useState(0);
  const { onUploadingChangeRef, abortControllerRef } = refs;

  useEffect(() => {
    notifyUploadingState(onUploadingChangeRef, Boolean(uploadingFile));
  }, [onUploadingChangeRef, uploadingFile]);

  const handleFilesSelected = (fileList) =>
    performBatchUpload({
      fileList,
      courseId,
      multiple,
      disabled,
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

export const useFileUploader = ({
  courseId,
  multiple,
  disabled,
  existingFiles,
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
  const normalizedFiles = normalizeExistingFiles(existingFiles);
  const isBusy = disabled || Boolean(upload.uploadingFile);

  return {
    fileInputRef: refs.fileInputRef,
    dragActive,
    setDragActive,
    error,
    setError,
    normalizedFiles,
    isBusy,
    isDropDisabled: isBusy || !courseId,
    onRemoveAsset: onRemove ? removal.handleRemoveAsset : null,
    ...upload,
    ...removal,
  };
};
