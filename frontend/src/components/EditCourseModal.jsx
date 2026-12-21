/**
 * @file Modal form for editing course metadata, publication status, and cover thumbnail.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Modal } from './ui/Modal';
import { AlertBanner } from './ui/AlertBanner';
import { FileUploader } from './media/FileUploader';
import { getAssetId } from './media/mediaFormatters';
import { coursesAPI, filesAPI } from '../services/api';
import { useLanguage } from '../context/LanguageContext';

const buildCourseForm = (course) => ({
  title: course?.title || '',
  description: course?.description || '',
  status: course?.status || 'published',
});

const extractUpdatedCourse = (result) => result.data || result.course || result;

/**
 * Best-effort cleanup for uploaded cover assets abandoned when replacing or cancelling.
 *
 * @param {string[]} pendingIds - FileAsset IDs uploaded during the current modal session.
 * @param {string} [keepId=''] - Asset ID to spare because it was saved on the course.
 */
const cleanupPendingAssets = (pendingIds, keepId = '') => {
  pendingIds.forEach((id) => {
    if (id && id !== keepId) {
      filesAPI.deleteFile(id).catch(() => {});
    }
  });
};

const EditCourseFormFields = ({ formData, onChange, t }) => (
  <>
    <div>
      <label htmlFor="edit-course-title" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
        {t('modal.courseTitleLabel')}
      </label>
      <input
        id="edit-course-title"
        type="text"
        dir="auto"
        required
        value={formData.title}
        onChange={(e) => onChange('title', e.target.value)}
        className="min-h-[44px] w-full rounded-lg border border-[#99F6E4] px-3.5 py-2.5 text-start text-sm text-[#0D2E2F] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
      />
    </div>

    <div>
      <label htmlFor="edit-course-desc" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
        {t('modal.courseDescLabel')}
      </label>
      <textarea
        id="edit-course-desc"
        rows={4}
        dir="auto"
        required
        value={formData.description}
        onChange={(e) => onChange('description', e.target.value)}
        className="w-full rounded-lg border border-[#99F6E4] px-3.5 py-2.5 text-start text-sm text-[#0D2E2F] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
      />
    </div>

    <div>
      <label htmlFor="edit-course-status" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
        {t('modal.courseStatusLabel')}
      </label>
      <select
        id="edit-course-status"
        value={formData.status}
        onChange={(e) => onChange('status', e.target.value)}
        className="min-h-[44px] w-full rounded-lg border border-[#99F6E4] bg-white px-3.5 py-2.5 text-start text-sm text-[#0D2E2F] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20"
      >
        <option value="draft">{t('courseStatus.draft')}</option>
        <option value="published">{t('courseStatus.published')}</option>
        <option value="archived">{t('courseStatus.archived')}</option>
      </select>
    </div>
  </>
);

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

/**
 * Modal dialog for updating an existing course's title, description, status, and cover image.
 *
 * @param {object} props - Component props.
 * @param {boolean} props.show - Controls modal visibility.
 * @param {() => void} props.onHide - Callback invoked when the modal closes.
 * @param {object|null} props.course - Course document currently being edited.
 * @param {(updatedCourse: object) => void} props.onUpdate - Callback receiving the updated course.
 * @returns {React.ReactElement} Course editing modal.
 */
export const EditCourseModal = ({ show, onHide, course, onUpdate }) => {
  const { t, tServer } = useLanguage();
  const [formData, setFormData] = useState({ title: '', description: '', status: 'published' });
  const [thumbnailAsset, setThumbnailAsset] = useState(null);
  const [thumbnailChanged, setThumbnailChanged] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [coverUploading, setCoverUploading] = useState(false);
  const pendingIdsRef = useRef([]);

  useEffect(() => {
    if (!show || !course) return;
    setFormData(buildCourseForm(course));
    setThumbnailAsset(course.thumbnail || null);
    setThumbnailChanged(false);
    setCoverUploading(false);
    setError('');
    pendingIdsRef.current = [];
  }, [show, course]);

  const handleClose = () => {
    if (loading || coverUploading) return;
    cleanupPendingAssets(pendingIdsRef.current);
    pendingIdsRef.current = [];
    onHide();
  };

  const handleFieldChange = (field, value) =>
    setFormData((prev) => ({ ...prev, [field]: value }));

  const handleCoverUploaded = (asset) => {
    const newId = getAssetId(asset);
    if (newId) pendingIdsRef.current.push(newId);
    setThumbnailAsset(asset);
    setThumbnailChanged(true);
  };

  const handleCoverRemoved = (removedAsset) => {
    const removedId = getAssetId(removedAsset);
    setThumbnailAsset((prev) => (getAssetId(prev) === removedId ? null : prev));
    setThumbnailChanged(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (coverUploading) {
      setError(t('media.waitForUpload'));
      return;
    }
    setLoading(true);
    setError('');
    try {
      const courseId = course._id || course.id;
      const savedThumbId = getAssetId(thumbnailAsset) || null;
      const payload = { ...formData };
      // Only send thumbnail when modified so metadata-only edits preserve the server's cover reference.
      if (thumbnailChanged) {
        payload.thumbnail = savedThumbId;
      }
      const result = await coursesAPI.update(courseId, payload);
      cleanupPendingAssets(pendingIdsRef.current, savedThumbId || '');
      pendingIdsRef.current = [];
      onUpdate(extractUpdatedCourse(result));
      onHide();
    } catch (err) {
      setError(err.message || 'Failed to update course');
    } finally {
      setLoading(false);
    }
  };

  const courseId = course?._id || course?.id || '';

  return (
    <Modal open={show} onClose={handleClose} title={t('modal.editCourseTitle')} maxWidthClass="max-w-xl">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <AlertBanner variant="error">{tServer(error)}</AlertBanner>}
        <EditCourseFormFields formData={formData} onChange={handleFieldChange} t={t} />
        <FileUploader
          // Key by course ID so internal uploader state resets when switching courses.
          key={courseId || 'empty'}
          courseId={courseId}
          accept="image/jpeg,image/png,image/webp"
          label={t('modal.courseCoverLabel')}
          helperText={t('createCourse.coverHint')}
          multiple={false}
          existingFiles={thumbnailAsset ? [thumbnailAsset] : []}
          onUploaded={handleCoverUploaded}
          onRemove={handleCoverRemoved}
          onUploadingChange={setCoverUploading}
          disabled={loading}
        />
        <ModalFormFooter
          onHide={handleClose}
          loading={loading}
          disabled={coverUploading}
          submitLabel={t('modal.saveChanges')}
          t={t}
        />
      </form>
    </Modal>
  );
};
