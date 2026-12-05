import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal } from './ui/Modal';
import { AlertBanner } from './ui/AlertBanner';
import { LessonResourcesEditor, MarkdownNotesField } from './media/LessonResourcesEditor';
import {
  buildLessonMediaPayload,
  getAssetId,
  normalizeExternalLinks,
  validateLessonResources,
} from './media/mediaFormatters';
import { filesAPI, lessonsAPI } from '../services/api';
import { useLanguage } from '../context/LanguageContext';

const EMPTY_LESSON_FORM = {
  title: '',
  description: '',
  content: '',
  videoSourceType: 'none',
  videoUrl: '',
  videoFile: null,
  attachments: [],
  externalLinks: [],
};

const resolveInitialSourceType = (lessonData) => {
  if (lessonData?.videoSourceType) return lessonData.videoSourceType;
  if (lessonData?.videoFile) return 'uploaded_video';
  return lessonData?.videoUrl ? 'external_url' : 'none';
};

const pickLessonText = (lessonData) => ({
  title: lessonData?.title || '',
  description: lessonData?.description || '',
  content: lessonData?.content || '',
});

const pickLessonMedia = (lessonData) => ({
  videoSourceType: resolveInitialSourceType(lessonData),
  videoUrl: lessonData?.videoUrl || '',
  videoFile: lessonData?.videoFile || null,
  attachments: Array.isArray(lessonData?.attachments) ? lessonData.attachments : [],
  externalLinks: normalizeExternalLinks(lessonData?.externalLinks),
});

const buildLessonForm = (lessonData) => ({
  ...pickLessonText(lessonData),
  ...pickLessonMedia(lessonData),
});

const extractUpdatedLesson = (res) => res.lesson || res.data || res;

const INPUT_CLASS =
  'w-full rounded-lg border border-[#99F6E4] px-3.5 py-2.5 text-start text-sm text-[#0D2E2F] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20';

const cleanupUnattachedPending = (pendingIds, keptIds = new Set()) => {
  pendingIds.forEach((id) => {
    if (id && !keptIds.has(id)) {
      filesAPI.deleteFile(id).catch(() => {});
    }
  });
};

const ModalFormFooter = ({ onHide, loading, disabled = false, submitLabel, t }) => (
  <div className="flex justify-end gap-3 border-t border-[#CCFBF1] pt-4">
    <button
      type="button"
      onClick={onHide}
      disabled={loading || disabled}
      className="inline-flex min-h-[44px] items-center rounded-lg border border-[#99F6E4] bg-white px-4 py-2 text-sm font-medium text-[#0D2E2F] hover:bg-[#F0FDFA] disabled:opacity-60"
    >
      {t('common.cancel')}
    </button>
    <button
      type="submit"
      disabled={loading || disabled}
      className="inline-flex min-h-[44px] items-center rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
    >
      {loading ? t('common.saving') : submitLabel}
    </button>
  </div>
);

export const EditLessonModal = ({ show, onHide, lessonData, courseId, onUpdate }) => {
  const { t, tServer } = useLanguage();
  const [formData, setFormData] = useState(EMPTY_LESSON_FORM);
  const [notesTab, setNotesTab] = useState('write');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [activeUploads, setActiveUploads] = useState({});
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
    setActiveUploads((prev) => (prev[id] === busy ? prev : { ...prev, [id]: busy }));
  }, []);

  const handleClose = () => {
    if (loading || isUploading) return;
    cleanupUnattachedPending(pendingIdsRef.current);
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
    if (isUploading) {
      setError(t('media.waitForUpload'));
      return;
    }
    const resourceError = validateLessonResources({ ...formData, t });
    if (resourceError) {
      if (!formData.content.trim()) setNotesTab('write');
      setError(resourceError);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const lId = lessonData._id || lessonData.id;
      const payload = buildLessonMediaPayload(formData);
      const res = await lessonsAPI.update(lId, payload);
      const keptIds = new Set([payload.videoFile, ...payload.attachments].filter(Boolean));
      cleanupUnattachedPending(pendingIdsRef.current, keptIds);
      pendingIdsRef.current = [];
      onUpdate(extractUpdatedLesson(res));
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

        <div>
          <label htmlFor="edit-lesson-title" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
            {t('modal.lessonTitleLabel')}
          </label>
          <input
            id="edit-lesson-title"
            type="text"
            dir="auto"
            required
            disabled={loading}
            value={formData.title}
            onChange={(e) => handleFieldChange('title', e.target.value)}
            className={`min-h-[44px] ${INPUT_CLASS}`}
          />
        </div>

        <div>
          <label htmlFor="edit-lesson-desc" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
            {t('modal.lessonDescLabel')}
          </label>
          <input
            id="edit-lesson-desc"
            type="text"
            dir="auto"
            required
            disabled={loading}
            value={formData.description}
            onChange={(e) => handleFieldChange('description', e.target.value)}
            className={`min-h-[44px] ${INPUT_CLASS}`}
          />
        </div>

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
          key={lessonData?._id || lessonData?.id || 'empty'}
          courseId={courseId}
          videoSourceType={formData.videoSourceType}
          videoUrl={formData.videoUrl}
          videoFile={formData.videoFile}
          attachments={formData.attachments}
          externalLinks={formData.externalLinks}
          onFieldChange={handleFieldChange}
          onTrackPending={(asset) => {
            const id = getAssetId(asset);
            if (id) pendingIdsRef.current.push(id);
          }}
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
