/**
 * @file Shared constants and pure helper functions for the admin governance console.
 */
import { BookOpen, ChartBar, ClipboardText, Gear, Users } from '@phosphor-icons/react';

export const AUDIT_ACTIONS = [
  'USER_CREATED',
  'ROLE_UPDATED',
  'USER_STATUS_CHANGED',
  'USER_UNLOCKED',
  'USER_DELETED',
  'COURSE_TRANSFERRED',
  'ENROLLMENT_ADDED',
  'ENROLLMENT_REMOVED',
  'SETTINGS_UPDATED',
];

export const DEFAULT_SETTINGS = {
  allowPublicRegistration: true,
  maxVideoSizeMB: 250,
  maxDocumentSizeMB: 25,
  maxImageSizeMB: 10,
};

/**
 * Normalizes API platform settings with safe defaults for missing fields.
 *
 * @param {object} data - Raw settings object returned by the backend.
 * @returns {{ allowPublicRegistration: boolean, maxVideoSizeMB: number, maxDocumentSizeMB: number, maxImageSizeMB: number }} Normalized settings.
 */
export const normalizeSettingsData = (data) => ({
  allowPublicRegistration: Boolean(data.allowPublicRegistration),
  maxVideoSizeMB: data.maxVideoSizeMB ?? 250,
  maxDocumentSizeMB: data.maxDocumentSizeMB ?? 25,
  maxImageSizeMB: data.maxImageSizeMB ?? 10,
});

/**
 * Builds a minimal PATCH payload containing only settings changed since `baseline`.
 *
 * @param {object|null} baseline - Last loaded/saved normalized settings snapshot.
 * @param {object} form - Current controlled form values.
 * @returns {object} Partial settings update object (empty when unchanged).
 */
export const buildSettingsPatch = (baseline, form) => {
  const nextValues = {
    allowPublicRegistration: Boolean(form.allowPublicRegistration),
    maxVideoSizeMB: Number(form.maxVideoSizeMB),
    maxDocumentSizeMB: Number(form.maxDocumentSizeMB),
    maxImageSizeMB: Number(form.maxImageSizeMB),
  };
  const patch = {};
  for (const key of Object.keys(nextValues)) {
    // Only send modified keys so unchanged fields do not overwrite concurrent edits.
    if (!baseline || nextValues[key] !== baseline[key]) {
      patch[key] = nextValues[key];
    }
  }
  return patch;
};

/**
 * Returns the admin console tab definitions permitted for the caller's privilege level.
 *
 * @param {boolean} isSuperAdmin - Whether the caller holds the `super_admin` role.
 * @param {(key: string) => string} t - Translation helper from LanguageContext.
 * @returns {Array<{ id: string, label: string, icon: React.ComponentType }>} Ordered tab descriptors.
 */
export const getAdminTabs = (isSuperAdmin, t) => {
  const baseTabs = [
    { id: 'overview', label: t('admin.tabOverview'), icon: ChartBar },
    { id: 'users', label: t('admin.tabUsers'), icon: Users },
    { id: 'courses', label: t('admin.tabCourses'), icon: BookOpen },
  ];
  if (!isSuperAdmin) return baseTabs;
  return [
    ...baseTabs,
    { id: 'settings', label: t('admin.tabSettings'), icon: Gear },
    { id: 'audit', label: t('admin.tabAudit'), icon: ClipboardText },
  ];
};
