/**
 * @file Modal form for editing an existing lesson's details, markdown notes, and media resources.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal } from './ui/Modal';
import { AlertBanner } from './ui/AlertBanner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { LessonResourcesEditor, MarkdownNotesField } from './media/LessonResourcesEditor';
import {
  buildLessonForm,
  cleanupUnattachedPending,
  EMPTY_LESSON_FORM,
  submitLessonUpdate,
  trackPendingAsset,
  validateBeforeSubmit,
} from './media/lessonFormHelpers';
import { getAssetId } from './media/mediaFormatters';
import { filesAPI, lessonsAPI } from '../services/api';
import { useLanguage } from '../context/LanguageContext';

const ModalFormFooter = ({ onHide, loading, disabled = false, submitLabel, t }) => (
  <div className="flex flex-wrap justify-end gap-3 border-t border-mountain pt-4">
    <Button
      type="button"
      variant="outline"
      onClick={onHide}
      disabled={loading || disabled}
    >
      {t('common.cancel')}
    </Button>
    <Button
      type="submit"
      disabled={loading || disabled}
    >
      {loading ? t('common.saving') : submitLabel}
    </Button>
  </div>
);

const EditLessonBasicFields = ({ formData, loading, onFieldChange, t }) => (
  <>
    <div>
      <Label htmlFor="edit-lesson-title" className="mb-1.5">
        {t('modal.lessonTitleLabel')}
      </Label>
      <Input
        id="edit-lesson-title"
        type="text"
        dir={formData.title ? 'auto' : undefined}
        required
        disabled={loading}
        value={formData.title}
        onChange={(e) => onFieldChange('title', e.target.value)}
      />
    </div>

    <div>
      <Label htmlFor="edit-lesson-desc" className="mb-1.5">
        {t('modal.lessonDescLabel')}
      </Label>
      <Input
        id="edit-lesson-desc"
        type="text"
        dir={formData.description ? 'auto' : undefined}
        required
        disabled={loading}
        value={formData.description}
        onChange={(e) => onFieldChange('description', e.target.value)}
      />
    </div>
  </>
);

/**
 * Modal dialog for updating an existing lesson and managing its pending media uploads.
 *
 * @param {object} props - Component props.
 * @param {boolean} props.show - Controls modal visibility.
 * @param {() => void} props.onHide - Callback invoked when closing the modal.
 * @param {object|null} props.lessonData - Lesson document to hydrate into the form.
 * @param {string} props.courseId - Owning course identifier used by media uploaders.
 * @param {(updatedLesson: object) => void} props.onUpdate - Callback receiving the saved lesson.
 * @returns {React.ReactElement} Lesson editing modal.
 */
export const EditLessonModal = ({ show, onHide, lessonData, courseId, onUpdate }) => {
  const { t, tServer } = useLanguage();
  const [formData, setFormData] = useState(EMPTY_LESSON_FORM);
  const [notesTab, setNotesTab] = useState('write');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [activeUploads, setActiveUploads] = useState({});
  // Tracks unattached uploads from this edit session so cancelling deletes orphaned files.
  const pendingIdsRef = useRef([]);
  const errorRef = useRef(null);
  const isUploading = Object.values(activeUploads).some(Boolean);

  useEffect(() => {
    if (!show || !lessonData) return;
    setFormData(buildLessonForm(lessonData));
    setNotesTab('write');
    setActiveUploads({});
    setError('');
    pendingIdsRef.current = [];
  }, [show, lessonData]);

  useEffect(() => {
    if (error && errorRef.current) {
      errorRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [error]);

  const handleUploadingChange = useCallback((id, busy) => {
    // Avoid redundant object allocations when an uploader reports an unchanged status.
    setActiveUploads((prev) => (prev[id] === busy ? prev : { ...prev, [id]: busy }));
  }, []);

  const handleClose = () => {
    // Prevent dismissal while saving or uploading so requests and cleanup remain deterministic.
    if (loading || isUploading) return;
    cleanupUnattachedPending(pendingIdsRef.current, filesAPI.deleteFile);
    pendingIdsRef.current = [];
    onHide();
  };

  const handleFieldChange = (field, valueOrUpdater) =>
    setFormData((prev) => ({
      ...prev,
      [field]: typeof valueOrUpdater === 'function' ? valueOrUpdater(prev[field]) : valueOrUpdater,
    }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateBeforeSubmit({ isUploading, formData, setNotesTab, setError, t })) return;

    setLoading(true);
    setError('');
    try {
      const updated = await submitLessonUpdate({
        lessonId: getAssetId(lessonData),
        formData,
        pendingIdsRef,
        updateLesson: lessonsAPI.update,
        deleteFile: filesAPI.deleteFile,
      });
      onUpdate(updated);
      onHide();
    } catch (err) {
      setError(err.message || 'Failed to update lesson');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open={show} onClose={handleClose} title={t('modal.editLessonTitle')} maxWidthClass="max-w-2xl">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div ref={errorRef}>
          {error && <AlertBanner variant="error">{tServer(error)}</AlertBanner>}
        </div>

        <EditLessonBasicFields
          formData={formData}
          loading={loading}
          onFieldChange={handleFieldChange}
          t={t}
        />

        <MarkdownNotesField
          id="edit-lesson-content"
          value={formData.content}
          onChange={(val) => handleFieldChange('content', val)}
          notesTab={notesTab}
          onTabChange={setNotesTab}
          disabled={loading}
          t={t}
        />

        <LessonResourcesEditor
          // Remount per lesson ID so internal uploader queues reset when switching lessons.
          key={getAssetId(lessonData) || 'empty'}
          courseId={courseId}
          videoSourceType={formData.videoSourceType}
          videoUrl={formData.videoUrl}
          videoFile={formData.videoFile}
          attachments={formData.attachments}
          externalLinks={formData.externalLinks}
          onFieldChange={handleFieldChange}
          onTrackPending={(asset) => trackPendingAsset(pendingIdsRef, asset)}
          onUploadingChange={handleUploadingChange}
          disabled={loading}
          t={t}
        />

        <ModalFormFooter
          onHide={handleClose}
          loading={loading}
          disabled={isUploading}
          submitLabel={t('modal.saveLesson')}
          t={t}
        />
      </form>
    </Modal>
  );
};
