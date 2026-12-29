/**
 * @file Shared form fields and footer reused by CreateModuleModal and EditModuleModal.
 */
import React from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

/**
 * Renders module title, summary description, and overview notes inputs.
 * Uses consistent multiline textareas across both creation and editing modals.
 *
 * @param {object} props
 * @param {string} props.idPrefix - DOM ID prefix (`'create-module'` or `'edit-module'`).
 * @param {{ title: string, description: string, content: string }} props.formData - Controlled field values.
 * @param {(field: string, value: string) => void} props.onFieldChange - Field update callback.
 * @param {(key: string) => string} props.t - Translation function.
 * @returns {JSX.Element}
 */
export const ModuleFormFields = ({ idPrefix, formData, onFieldChange, t }) => {
  const titleId = `${idPrefix}-title`;
  const descId = `${idPrefix}-desc`;
  const contentId = `${idPrefix}-content`;

  return (
    <>
      <div>
        <Label htmlFor={titleId} className="mb-1.5">
          {t('modal.moduleTitleLabel')}
        </Label>
        <Input
          id={titleId}
          name="title"
          type="text"
          dir={formData.title ? 'auto' : undefined}
          required
          value={formData.title}
          onChange={(e) => onFieldChange('title', e.target.value)}
          placeholder={t('modal.moduleTitlePh')}
        />
      </div>

      <div>
        <Label htmlFor={descId} className="mb-1.5">
          {t('modal.moduleSummaryLabel')}
        </Label>
        <Textarea
          id={descId}
          name="description"
          rows={2}
          dir={formData.description ? 'auto' : undefined}
          required
          value={formData.description}
          onChange={(e) => onFieldChange('description', e.target.value)}
          placeholder={t('modal.moduleSummaryPh')}
        />
      </div>

      <div>
        <Label htmlFor={contentId} className="mb-1.5">
          {t('modal.moduleOverviewLabel')}
        </Label>
        <Textarea
          id={contentId}
          name="content"
          rows={3}
          dir={formData.content ? 'auto' : undefined}
          required
          value={formData.content}
          onChange={(e) => onFieldChange('content', e.target.value)}
          placeholder={t('modal.moduleOverviewPh')}
        />
      </div>
    </>
  );
};

/**
 * Renders Cancel and Save buttons for module authoring modals.
 *
 * @param {object} props
 * @param {() => void} props.onHide - Closes the modal.
 * @param {boolean} props.loading - Disables actions while saving.
 * @param {string} props.submitLabel - Primary submit button label.
 * @param {(key: string) => string} props.t - Translation function.
 * @returns {JSX.Element}
 */
export const ModuleFormFooter = ({ onHide, loading, submitLabel, t }) => (
  <div className="flex flex-wrap justify-end gap-3 border-t border-mountain pt-4">
    <Button type="button" variant="outline" onClick={onHide} disabled={loading}>
      {t('common.cancel')}
    </Button>
    <Button type="submit" disabled={loading}>
      {loading ? t('common.saving') : submitLabel}
    </Button>
  </div>
);
