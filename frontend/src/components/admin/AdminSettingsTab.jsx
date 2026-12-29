/**
 * @file Super-admin platform settings tab for public registration and upload size limits.
 */
import React from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AlertBanner } from '../ui/AlertBanner';

const SettingsNumberField = ({ id, label, min, max, value, onChange }) => (
  <div>
    <Label htmlFor={id} className="mb-1.5 text-xs font-semibold text-ink-secondary">
      {label}
    </Label>
    <Input
      id={id}
      type="number"
      dir="ltr"
      min={min}
      max={max}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="font-mono-tabular"
    />
  </div>
);

const SettingsLoadError = ({ errorMessage, onRetry, t, tServer }) => (
  <div className="mt-6">
    <AlertBanner variant="error">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>{tServer(errorMessage || 'Failed to load platform settings')}</span>
        <Button type="button" variant="outline" size="sm" onClick={onRetry} className="border-danger-border text-danger hover:bg-danger-bg">
          {t('common.retry')}
        </Button>
      </div>
    </AlertBanner>
  </div>
);

const SettingsForm = ({ form, saving, onFieldChange, onSubmit, t }) => (
  <form onSubmit={onSubmit} className="mt-6">
    <fieldset disabled={saving} className="space-y-5 disabled:opacity-75">
      <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-sm border border-mountain bg-recessed/60 p-4">
        <input
          id="admin-allow-public-registration"
          name="allowPublicRegistration"
          type="checkbox"
          checked={form.allowPublicRegistration}
          onChange={(e) => onFieldChange('allowPublicRegistration', e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded-xs border-strong accent-valley-ink"
        />
        <div>
          <span className="block text-sm font-semibold text-ink">{t('admin.allowPublicRegLabel')}</span>
          <span className="mt-0.5 block text-xs text-ink-secondary">{t('admin.allowPublicRegHint')}</span>
        </div>
      </label>

      <div className="grid items-end gap-4 sm:grid-cols-3">
        <SettingsNumberField
          id="setting-video-mb"
          label={t('admin.maxVideoSizeLabel')}
          min={10}
          max={2048}
          value={form.maxVideoSizeMB}
          onChange={(v) => onFieldChange('maxVideoSizeMB', v)}
        />
        <SettingsNumberField
          id="setting-doc-mb"
          label={t('admin.maxDocSizeLabel')}
          min={1}
          max={250}
          value={form.maxDocumentSizeMB}
          onChange={(v) => onFieldChange('maxDocumentSizeMB', v)}
        />
        <SettingsNumberField
          id="setting-img-mb"
          label={t('admin.maxImgSizeLabel')}
          min={1}
          max={50}
          value={form.maxImageSizeMB}
          onChange={(v) => onFieldChange('maxImageSizeMB', v)}
        />
      </div>

      <Button type="submit" disabled={saving}>
        {saving ? t('common.saving') : t('admin.saveSettingsBtn')}
      </Button>
    </fieldset>
  </form>
);

/**
 * Renders platform configuration controls with loading and retryable error states.
 *
 * @param {object} props - Component props.
 * @param {object} props.form - Controlled settings form state.
 * @param {boolean} props.loaded - True once settings have been fetched from the server.
 * @param {boolean} props.loading - True during initial load or retry.
 * @param {boolean} props.saving - Disables the form while saving.
 * @param {string} props.loadError - Raw server or fallback error message from the last fetch.
 * @param {() => void} props.onRetry - Retries loading platform settings.
 * @param {(field: string, value: string|boolean) => void} props.onFieldChange - Field updater callback.
 * @param {(e: React.FormEvent) => void} props.onSubmit - Form submit handler.
 * @param {(key: string) => string} props.t - Translation helper.
 * @param {(msg: string) => string} props.tServer - Server error translator.
 * @returns {React.ReactElement} Settings tab panel.
 */
export const AdminSettingsTab = ({
  form, loaded, loading, saving, loadError, onRetry, onFieldChange, onSubmit, t, tServer,
}) => (
  <div className="max-w-3xl rounded-md border border-mountain bg-surface p-6 shadow-[var(--shadow-sheet-sm)] sm:p-8">
    <h2 className="font-display text-lg font-bold text-ink">{t('admin.settingsTitle')}</h2>
    <p className="mt-1 text-sm text-ink-secondary">{t('admin.settingsDesc')}</p>
    {loading ? (
      <p className="mt-6 text-sm text-ink-muted">{t('common.loading')}</p>
    ) : !loaded ? (
      <SettingsLoadError errorMessage={loadError} onRetry={onRetry} t={t} tServer={tServer} />
    ) : (
      <SettingsForm form={form} saving={saving} onFieldChange={onFieldChange} onSubmit={onSubmit} t={t} />
    )}
  </div>
);
