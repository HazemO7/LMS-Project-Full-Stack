/**
 * @file Modal form for creating a new lesson with markdown notes, video, attachments, and links.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal } from './ui/Modal';
import { AlertBanner } from './ui/AlertBanner';
import { LessonResourcesEditor, MarkdownNotesField } from './media/LessonResourcesEditor';
import {
  buildLessonMediaPayload,
  cleanupUnattachedPending,
  EMPTY_LESSON_FORM,
  validateLessonResources,
} from './media/lessonFormHelpers';
import { getAssetId } from './media/mediaFormatters';
import { filesAPI, lessonsAPI } from '../services/api';
import { useLanguage } from '../context/LanguageContext';

const INPUT_CLASS =
  'w-full rounded-lg border border-[#99F6E4] px-3.5 py-2 text-start text-sm text-[#0D2E2F] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20';

/**
 * Modal dialog allowing course authors to create a lesson within a module.
 * Tracks newly uploaded FileAsset IDs so orphaned pending uploads are deleted on cancel or drop.
 *
 * @param {object} props - Component props.
 * @param {boolean} props.show - Controls modal visibility and resets form state when false.
 * @param {() => void} props.onHide - Callback invoked when the modal closes.
 * @param {string} props.moduleId - Parent module identifier for the new lesson.
 * @param {string} props.courseId - Owning course identifier passed to media uploaders.
 * @param {(lesson: object, moduleId: string) => void} props.onLessonCreated - Callback receiving the created lesson.
 * @returns {React.ReactElement} Lesson creation modal.
 */
export const CreateLessonModal = ({
  show,
  onHide,
  moduleId,
  courseId,
  onLessonCreated,
}) => {
  const { t, tServer } = useLanguage();
  const [lessonData, setLessonData] = useState(EMPTY_LESSON_FORM);
  const [notesTab, setNotesTab] = useState('write');
  const [loading, setLoading] = useState(false);
  const [activeUploads, setActiveUploads] = useState({});
  const [error, setError] = useState('');
  // Tracks unattached uploads from this session for cleanup if the user cancels or removes them.
  const pendingIdsRef = useRef([]);
  const errorRef = useRef(null);
  const isUploading = Object.values(activeUploads).some(Boolean);

  useEffect(() => {
    if (!show) {
      setLessonData(EMPTY_LESSON_FORM);
      setNotesTab('write');
      setActiveUploads({});
      setError('');
      pendingIdsRef.current = [];
    }
  }, [show]);

  useEffect(() => {
    if (error && errorRef.current) {
      // Scroll validation or server errors into view inside the scrollable modal body.
      errorRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [error]);

  const handleUploadingChange = useCallback((id, busy) => {
    // Skip state churn when an uploader reports the same busy flag.
    setActiveUploads((prev) => (prev[id] === busy ? prev : { ...prev, [id]: busy }));
  }, []);

  const handleClose = () => {
    // Block dismissal during saves or active uploads to avoid dangling requests and orphan files.
    if (loading || isUploading) return;
    cleanupUnattachedPending(pendingIdsRef.current, filesAPI.deleteFile);
    pendingIdsRef.current = [];
    onHide();
  };

  const handleFieldChange = (field, valueOrUpdater) => {
    setLessonData((prev) => ({
      ...prev,
      [field]: typeof valueOrUpdater === 'function' ? valueOrUpdater(prev[field]) : valueOrUpdater,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isUploading) {
      setError(t('media.waitForUpload'));
      return;
    }
    const resourceError = validateLessonResources({ ...lessonData, t });
    if (resourceError) {
      // Switch back to the editor tab so a missing notes error is immediately actionable.
      if (!lessonData.content.trim()) setNotesTab('write');
      setError(resourceError);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const mediaPayload = buildLessonMediaPayload(lessonData);
      const newLessonRes = await lessonsAPI.create({ ...mediaPayload, module: moduleId });
      const newLesson = newLessonRes.data || newLessonRes;
      // Preserve only assets actually attached to the saved lesson; delete any replaced uploads.
      const keptIds = new Set([mediaPayload.videoFile, ...mediaPayload.attachments].filter(Boolean));
      cleanupUnattachedPending(pendingIdsRef.current, filesAPI.deleteFile, keptIds);
      pendingIdsRef.current = [];

      onLessonCreated(newLesson, moduleId);
      onHide();
      setLessonData(EMPTY_LESSON_FORM);
    } catch (err) {
      setError(err.message || 'Failed to create lesson');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={show}
      onClose={handleClose}
      title={t('modal.addLessonTitle')}
      description={t('modal.addLessonDesc')}
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div ref={errorRef}>
          {error && <AlertBanner variant="error">{tServer(error)}</AlertBanner>}
        </div>

        <div>
          <label htmlFor="create-lesson-title" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
            {t('modal.lessonTitleLabel')}
          </label>
          <input
            id="create-lesson-title"
            type="text"
            dir="auto"
            required
            disabled={loading}
            value={lessonData.title}
            onChange={(e) => handleFieldChange('title', e.target.value)}
            placeholder={t('modal.lessonTitlePh')}
            className={`min-h-[44px] ${INPUT_CLASS}`}
          />
        </div>

        <div>
          <label htmlFor="create-lesson-desc" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
            {t('modal.lessonDescLabel')}
          </label>
          <input
            id="create-lesson-desc"
            type="text"
            dir="auto"
            required
            disabled={loading}
            value={lessonData.description}
            onChange={(e) => handleFieldChange('description', e.target.value)}
            placeholder={t('modal.lessonDescPh')}
            className={`min-h-[44px] ${INPUT_CLASS}`}
          />
        </div>

        <MarkdownNotesField
          id="create-lesson-content"
          value={lessonData.content}
          onChange={(val) => handleFieldChange('content', val)}
          notesTab={notesTab}
          onTabChange={setNotesTab}
          disabled={loading}
          t={t}
        />

        <LessonResourcesEditor
          courseId={courseId}
          videoSourceType={lessonData.videoSourceType}
          videoUrl={lessonData.videoUrl}
          videoFile={lessonData.videoFile}
          attachments={lessonData.attachments}
          externalLinks={lessonData.externalLinks}
          onFieldChange={handleFieldChange}
          onTrackPending={(asset) => {
            const id = getAssetId(asset);
            if (id) pendingIdsRef.current.push(id);
          }}
          onUploadingChange={handleUploadingChange}
          disabled={loading}
          t={t}
        />

        <div className="flex justify-end gap-3 border-t border-[#CCFBF1] pt-4">
          <button
            type="button"
            onClick={handleClose}
            disabled={loading || isUploading}
            className="inline-flex min-h-[44px] items-center rounded-lg border border-[#99F6E4] bg-white px-4 py-2 text-sm font-medium text-[#0D2E2F] hover:bg-[#F0FDFA] disabled:opacity-60"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={loading || isUploading}
            className="inline-flex min-h-[44px] items-center rounded-lg bg-[#0D9488] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0F766E] disabled:opacity-60"
          >
            {loading ? t('common.saving') : t('modal.saveLesson')}
          </button>
        </div>
      </form>
    </Modal>
  );
};
