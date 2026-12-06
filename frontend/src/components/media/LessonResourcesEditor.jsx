import React from 'react';
import { Plus, Trash } from '@phosphor-icons/react';
import { FileUploader } from './FileUploader';
import { MarkdownRenderer } from './MarkdownRenderer';
import { createExternalLinkRow } from './lessonFormHelpers';
import { getAssetId } from './mediaFormatters';

const INPUT_CLASS =
  'w-full rounded-lg border border-[#99F6E4] px-3.5 py-2 text-start text-sm text-[#0D2E2F] focus:border-[#0D9488] focus:outline-none focus:ring-2 focus:ring-[#0D9488]/20';

const resolveNotesTabKey = (key, current) => {
  if (key === 'Home') return 'write';
  if (key === 'End') return 'preview';
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    return current === 'write' ? 'preview' : 'write';
  }
  return null;
};

export const MarkdownNotesField = ({
  id,
  value,
  onChange,
  notesTab,
  onTabChange,
  disabled,
  t,
}) => {
  const writeTabId = `${id}-tab-write`;
  const previewTabId = `${id}-tab-preview`;
  const panelId = `${id}-panel`;

  const handleTabKeyDown = (e) => {
    const nextTab = resolveNotesTabKey(e.key, notesTab);
    if (!nextTab) return;
    e.preventDefault();
    onTabChange(nextTab);
    document.getElementById(nextTab === 'write' ? writeTabId : previewTabId)?.focus();
  };

  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <label htmlFor={id} className="block text-sm font-medium text-[#0D2E2F]">
            {t('modal.lessonNotesLabel')}
          </label>
          <p className="text-[11px] text-[#4A6F70]">{t('modal.markdownHint')}</p>
        </div>
        <div
          role="tablist"
          aria-label={t('modal.lessonNotesLabel')}
          onKeyDown={handleTabKeyDown}
          className="inline-flex rounded-lg border border-[#99F6E4] bg-[#F0FDFA] p-1 text-xs"
        >
          <button
            id={writeTabId}
            type="button"
            role="tab"
            tabIndex={notesTab === 'write' ? 0 : -1}
            aria-selected={notesTab === 'write'}
            aria-controls={panelId}
            onClick={() => onTabChange('write')}
            className={`min-h-[34px] rounded-md px-3 py-1 font-semibold transition-colors ${
              notesTab === 'write'
                ? 'bg-[#0F766E] text-white'
                : 'text-[#335C5D] hover:bg-[#CCFBF1]/60'
            }`}
          >
            {t('modal.notesWriteTab')}
          </button>
          <button
            id={previewTabId}
            type="button"
            role="tab"
            tabIndex={notesTab === 'preview' ? 0 : -1}
            aria-selected={notesTab === 'preview'}
            aria-controls={panelId}
            onClick={() => onTabChange('preview')}
            className={`min-h-[34px] rounded-md px-3 py-1 font-semibold transition-colors ${
              notesTab === 'preview'
                ? 'bg-[#0F766E] text-white'
                : 'text-[#335C5D] hover:bg-[#CCFBF1]/60'
            }`}
          >
            {t('modal.notesPreviewTab')}
          </button>
        </div>
      </div>

      <div
        id={panelId}
        role="tabpanel"
        aria-labelledby={notesTab === 'write' ? writeTabId : previewTabId}
      >
        {notesTab === 'write' ? (
          <textarea
            id={id}
            name="content"
            rows={5}
            dir="auto"
            required
            disabled={disabled}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={t('modal.lessonNotesPh')}
            className={INPUT_CLASS}
          />
        ) : (
          <div className="min-h-[132px] rounded-lg border border-[#99F6E4] bg-[#F0FDFA]/40 p-3.5">
            {value.trim() ? (
              <MarkdownRenderer content={value} />
            ) : (
              <p className="text-xs text-[#4A6F70]">{t('modal.notesPreviewEmpty')}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

const VideoSourceSection = ({
  courseId,
  videoSourceType,
  videoUrl,
  videoFile,
  onSourceTypeChange,
  onVideoUrlChange,
  onVideoUploaded,
  onVideoRemoved,
  onUploadingChange,
  disabled,
  t,
}) => (
  <div className="space-y-3 rounded-xl border border-[#CCFBF1] bg-[#F0FDFA]/40 p-4">
    <div>
      <label htmlFor="lesson-video-source-type" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
        {t('modal.videoSourceLabel')}
      </label>
      <select
        id="lesson-video-source-type"
        value={videoSourceType}
        disabled={disabled}
        onChange={(e) => onSourceTypeChange(e.target.value)}
        className={`min-h-[44px] bg-white ${INPUT_CLASS}`}
      >
        <option value="none">{t('modal.videoSourceNone')}</option>
        <option value="external_url">{t('modal.videoSourceYoutube')}</option>
        <option value="uploaded_video">{t('modal.videoSourceUpload')}</option>
      </select>
    </div>

    {videoSourceType === 'external_url' && (
      <div>
        <label htmlFor="lesson-video-url" className="mb-1.5 block text-sm font-medium text-[#0D2E2F]">
          {t('modal.lessonVideoLabel')}{' '}
          <span className="font-normal text-[#4A6F70]">{t('modal.optional')}</span>
        </label>
        <input
          id="lesson-video-url"
          type="url"
          dir="ltr"
          disabled={disabled}
          value={videoUrl}
          onChange={(e) => onVideoUrlChange(e.target.value)}
          placeholder="https://www.youtube.com/watch?v=..."
          className={`min-h-[44px] bg-white ${INPUT_CLASS}`}
        />
      </div>
    )}

    {videoSourceType === 'uploaded_video' && (
      <FileUploader
        courseId={courseId}
        accept="video/mp4"
        label={t('modal.uploadVideoLabel')}
        helperText={t('modal.uploadVideoHint')}
        multiple={false}
        existingFiles={videoFile ? [videoFile] : []}
        onUploaded={onVideoUploaded}
        onRemove={onVideoRemoved}
        onUploadingChange={onUploadingChange}
        disabled={disabled}
      />
    )}
  </div>
);

const ExternalLinkRow = ({ link, idx, disabled, onChange, onRemove, t }) => (
  <div className="grid gap-2 sm:grid-cols-12 sm:items-center">
    <input
      type="text"
      dir="auto"
      disabled={disabled}
      value={link.title}
      onChange={(e) => onChange(idx, 'title', e.target.value)}
      placeholder={t('modal.linkTitlePh')}
      aria-label={t('modal.linkTitleAria', { num: idx + 1 })}
      className={`min-h-[44px] bg-white sm:col-span-5 ${INPUT_CLASS}`}
    />
    <input
      type="url"
      dir="ltr"
      disabled={disabled}
      value={link.url}
      onChange={(e) => onChange(idx, 'url', e.target.value)}
      placeholder="https://..."
      aria-label={t('modal.linkUrlAria', { num: idx + 1 })}
      className={`min-h-[44px] bg-white sm:col-span-6 ${INPUT_CLASS}`}
    />
    <button
      type="button"
      disabled={disabled}
      onClick={() => onRemove(idx)}
      aria-label={t('modal.removeLinkAria', { num: idx + 1 })}
      className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 text-[#DC2626] hover:bg-[#FEE2E2] sm:col-span-1"
    >
      <Trash size={16} aria-hidden="true" />
    </button>
  </div>
);

export const LessonResourcesEditor = ({
  courseId,
  videoSourceType,
  videoUrl,
  videoFile,
  attachments,
  externalLinks,
  onFieldChange,
  onTrackPending,
  onUploadingChange,
  disabled,
  t,
}) => {
  const handleLinkChange = (idx, key, val) => {
    onFieldChange('externalLinks', (prev = []) =>
      prev.map((item, i) => (i === idx ? { ...item, [key]: val } : item))
    );
  };

  const handleRemoveLink = (idx) => {
    onFieldChange('externalLinks', (prev = []) => prev.filter((_, i) => i !== idx));
  };

  const handleAddLink = () => {
    onFieldChange('externalLinks', (prev = []) => [...prev, createExternalLinkRow()]);
  };

  return (
    <div className="space-y-4">
      <VideoSourceSection
        courseId={courseId}
        videoSourceType={videoSourceType}
        videoUrl={videoUrl}
        videoFile={videoFile}
        onSourceTypeChange={(nextType) => onFieldChange('videoSourceType', nextType)}
        onVideoUrlChange={(val) => onFieldChange('videoUrl', val)}
        onVideoUploaded={(asset) => {
          onTrackPending(asset);
          onFieldChange('videoFile', asset);
        }}
        onVideoRemoved={(removed) => {
          const removedId = getAssetId(removed);
          onFieldChange('videoFile', (prev) => (getAssetId(prev) === removedId ? null : prev));
        }}
        onUploadingChange={(busy) => onUploadingChange?.('video', busy)}
        disabled={disabled}
        t={t}
      />

      <div className="rounded-xl border border-[#CCFBF1] bg-[#F0FDFA]/40 p-4">
        <FileUploader
          courseId={courseId}
          accept=".pdf,application/pdf,image/jpeg,image/png,image/webp"
          label={t('modal.attachmentsLabel')}
          helperText={t('modal.attachmentsHint')}
          multiple
          existingFiles={attachments}
          onUploaded={(asset) => {
            onTrackPending(asset);
            onFieldChange('attachments', (prev = []) => [...prev, asset]);
          }}
          onRemove={(removed) => {
            const removedId = getAssetId(removed);
            onFieldChange('attachments', (prev = []) =>
              prev.filter((item) => getAssetId(item) !== removedId)
            );
          }}
          onUploadingChange={(busy) => onUploadingChange?.('attachments', busy)}
          disabled={disabled}
        />
      </div>

      <div className="space-y-2 rounded-xl border border-[#CCFBF1] bg-[#F0FDFA]/40 p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-[#0D2E2F]">{t('modal.externalLinksLabel')}</span>
          <button
            type="button"
            disabled={disabled}
            onClick={handleAddLink}
            className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[#99F6E4] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F766E] hover:bg-[#CCFBF1]/60"
          >
            <Plus size={13} weight="bold" aria-hidden="true" />
            {t('modal.addExternalLink')}
          </button>
        </div>
        {externalLinks.length > 0 && (
          <div className="space-y-2 pt-1">
            {externalLinks.map((link, idx) => (
              <ExternalLinkRow
                key={link._key || idx}
                link={link}
                idx={idx}
                disabled={disabled}
                onChange={handleLinkChange}
                onRemove={handleRemoveLink}
                t={t}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
