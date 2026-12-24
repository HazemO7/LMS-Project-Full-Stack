/**
 * @file Markdown notes write/preview field and lesson media/attachments/links editor controls.
 */

import React from 'react';
import { Plus, Trash } from '@phosphor-icons/react';
import { Button } from '../ui/button';
import { Label } from '../ui/label';
import { FileUploader } from './FileUploader';
import { MarkdownRenderer } from './MarkdownRenderer';
import { createExternalLinkRow } from './lessonFormHelpers';
import { getAssetId } from './mediaFormatters';

const INPUT_CLASS =
  'w-full rounded-sm border border-strong bg-surface px-3.5 py-2 text-start text-sm text-ink placeholder:text-ink-muted focus:border-valley-ink focus:outline-none focus:ring-2 focus:ring-valley-ink/25 disabled:cursor-not-allowed disabled:bg-recessed disabled:opacity-60';

const resolveNotesTabKey = (key, current) => {
  if (key === 'Home') return 'write';
  if (key === 'End') return 'preview';
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    return current === 'write' ? 'preview' : 'write';
  }
  return null;
};

const MarkdownTabButton = ({ tabId, panelId, active, label, onSelect }) => (
  <button
    id={tabId}
    type="button"
    role="tab"
    tabIndex={active ? 0 : -1}
    aria-selected={active}
    aria-controls={panelId}
    onClick={onSelect}
    className={`min-h-9 rounded-xs px-3 py-1 font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-valley-ink ${
      active
        ? 'bg-elevated text-ink ring-1 ring-mountain shadow-[var(--shadow-sheet-sm)]'
        : 'text-ink-secondary hover:text-ink'
    }`}
  >
    {label}
  </button>
);

const MarkdownPreviewBox = ({ value, t }) => (
  <div className="min-h-[132px] rounded-sm border border-mountain bg-recessed/50 p-3.5">
    {value.trim() ? (
      <MarkdownRenderer content={value} />
    ) : (
      <p className="text-xs text-ink-muted">{t('modal.notesPreviewEmpty')}</p>
    )}
  </div>
);

/**
 * Renders a tabbed Markdown textarea and live preview box with keyboard-navigable Write/Preview tabs.
 *
 * @param {object} props Component props.
 * @param {string} props.id Base DOM ID used for label association and tab/panel ARIA IDs.
 * @param {string} props.value Controlled Markdown text.
 * @param {Function} props.onChange Change handler receiving the updated text string.
 * @param {'write'|'preview'} props.notesTab Active tab.
 * @param {Function} props.onTabChange Callback invoked with the next tab ID.
 * @param {boolean} props.disabled Disables editing when `true`.
 * @param {Function} props.t Translation function.
 * @param {string} [props.label] Optional custom field label override.
 * @param {string} [props.placeholder] Optional custom textarea placeholder override.
 * @param {string} [props.name='content'] Textarea `name` attribute.
 * @returns {JSX.Element} Tabbed Markdown editor field.
 */
export const MarkdownNotesField = ({
  id,
  value,
  onChange,
  notesTab,
  onTabChange,
  disabled,
  t,
  label,
  placeholder,
  name = 'content',
}) => {
  const writeTabId = `${id}-tab-write`;
  const previewTabId = `${id}-tab-preview`;
  const panelId = `${id}-panel`;
  const resolvedLabel = label || t('modal.lessonNotesLabel');
  const resolvedPlaceholder = placeholder || t('modal.lessonNotesPh');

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
          <Label htmlFor={id}>{resolvedLabel}</Label>
          <p className="mt-1 text-xs text-ink-muted">{t('modal.markdownHint')}</p>
        </div>
        <div
          role="tablist"
          aria-label={resolvedLabel}
          onKeyDown={handleTabKeyDown}
          className="inline-flex rounded-sm border border-mountain bg-recessed p-1 text-xs"
        >
          <MarkdownTabButton
            tabId={writeTabId}
            panelId={panelId}
            active={notesTab === 'write'}
            label={t('modal.notesWriteTab')}
            onSelect={() => onTabChange('write')}
          />
          <MarkdownTabButton
            tabId={previewTabId}
            panelId={panelId}
            active={notesTab === 'preview'}
            label={t('modal.notesPreviewTab')}
            onSelect={() => onTabChange('preview')}
          />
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
            name={name}
            rows={5}
            dir={value ? 'auto' : undefined}
            required
            disabled={disabled}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={resolvedPlaceholder}
            className={INPUT_CLASS}
          />
        ) : (
          <MarkdownPreviewBox value={value} t={t} />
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
  <div className="space-y-3 rounded-sm border border-mountain bg-recessed/50 p-4">
    <div>
      <Label htmlFor="lesson-video-source-type" className="mb-1.5">
        {t('modal.videoSourceLabel')}
      </Label>
      <select
        id="lesson-video-source-type"
        value={videoSourceType}
        disabled={disabled}
        onChange={(e) => onSourceTypeChange(e.target.value)}
        className={`min-h-11 ${INPUT_CLASS}`}
      >
        <option value="none">{t('modal.videoSourceNone')}</option>
        <option value="external_url">{t('modal.videoSourceYoutube')}</option>
        <option value="uploaded_video">{t('modal.videoSourceUpload')}</option>
      </select>
    </div>

    {videoSourceType === 'external_url' && (
      <div>
        <Label htmlFor="lesson-video-url" className="mb-1.5">
          {t('modal.lessonVideoLabel')}{' '}
          <span className="font-normal text-ink-muted">{t('modal.optional')}</span>
        </Label>
        <input
          id="lesson-video-url"
          type="url"
          dir="ltr"
          disabled={disabled}
          value={videoUrl}
          onChange={(e) => onVideoUrlChange(e.target.value)}
          placeholder="https://www.youtube.com/watch?v=..."
          className={`min-h-11 ${INPUT_CLASS}`}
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
      id={`lesson-link-title-${idx}`}
      name="linkTitle"
      type="text"
      dir={link.title ? 'auto' : undefined}
      disabled={disabled}
      value={link.title}
      onChange={(e) => onChange(idx, 'title', e.target.value)}
      placeholder={t('modal.linkTitlePh')}
      aria-label={t('modal.linkTitleAria', { num: idx + 1 })}
      className={`min-h-11 sm:col-span-5 ${INPUT_CLASS}`}
    />
    <input
      id={`lesson-link-url-${idx}`}
      name="linkUrl"
      type="url"
      dir="ltr"
      disabled={disabled}
      value={link.url}
      onChange={(e) => onChange(idx, 'url', e.target.value)}
      placeholder="https://..."
      aria-label={t('modal.linkUrlAria', { num: idx + 1 })}
      className={`min-h-11 sm:col-span-6 ${INPUT_CLASS}`}
    />
    <button
      type="button"
      disabled={disabled}
      onClick={() => onRemove(idx)}
      aria-label={t('modal.removeLinkAria', { num: idx + 1 })}
      className="inline-flex min-h-11 items-center justify-center rounded-sm border border-danger-border bg-danger-bg px-2.5 text-danger transition-colors hover:brightness-95 focus-visible:outline-2 focus-visible:outline-danger disabled:opacity-50 sm:col-span-1"
    >
      <Trash size={16} aria-hidden="true" />
    </button>
  </div>
);

/**
 * Renders lesson video source selection, attachment uploader, and external link rows.
 *
 * @param {object} props Component props.
 * @param {string} props.courseId Course ID scoping uploaded files and media sessions.
 * @param {'none'|'external_url'|'uploaded_video'} props.videoSourceType Active video source mode.
 * @param {string} props.videoUrl External video URL value.
 * @param {object|string|null} props.videoFile Uploaded video asset descriptor.
 * @param {Array<object>} props.attachments Attached PDF/image asset descriptors.
 * @param {Array<{ _key?: string, title: string, url: string }>} props.externalLinks Editable external link rows.
 * @param {Function} props.onFieldChange State updater receiving `(fieldName, valueOrUpdater)`.
 * @param {Function} props.onTrackPending Records newly uploaded assets for orphan cleanup on cancel/replace.
 * @param {Function} [props.onUploadingChange] Reports busy state per uploader key (`'video'` | `'attachments'`).
 * @param {boolean} props.disabled Disables all controls while saving.
 * @param {Function} props.t Translation function.
 * @returns {JSX.Element} Lesson resources editor sections.
 */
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
          // Register before updating form state so cancelling or replacing the file cleans up the orphan.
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

      <div className="rounded-sm border border-mountain bg-recessed/50 p-4">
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

      <div className="space-y-2 rounded-sm border border-mountain bg-recessed/50 p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-ink">{t('modal.externalLinksLabel')}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={handleAddLink}
            className="min-h-11 sm:min-h-9"
          >
            <Plus size={13} weight="bold" aria-hidden="true" />
            {t('modal.addExternalLink')}
          </Button>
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
