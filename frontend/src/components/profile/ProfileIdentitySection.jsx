/**
 * @file Profile identity editing section (name, email, and staff specialty/bio fields).
 */
import React, { useEffect, useState } from 'react';
import { Check } from '@phosphor-icons/react';
import { usersAPI } from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { AlertBanner } from '../ui/AlertBanner';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Textarea } from '../ui/textarea';

const EMPTY_PROFILE_FORM = { name: '', email: '', specialty: '', bio: '' };

/**
 * Maps a user document into controlled form fields with empty-string fallbacks.
 *
 * @param {object|null} user - Current authenticated user record.
 * @returns {{ name: string, email: string, specialty: string, bio: string }} Controlled form state.
 */
const toProfileFormState = (user) => {
  if (!user) return EMPTY_PROFILE_FORM;
  return {
    name: user.name || '',
    email: user.email || '',
    specialty: user.specialty || '',
    bio: user.bio || '',
  };
};

const StaffProfileFields = ({ role, profileForm, setProfileForm, t }) => {
  if (!role || role === 'student') return null;
  return (
    <>
      <div>
        <Label htmlFor="profile-specialty" className="mb-1.5">
          {t('profile.specialtyLabel')}
        </Label>
        <Input
          id="profile-specialty"
          type="text"
          value={profileForm.specialty}
          onChange={(e) => setProfileForm((prev) => ({ ...prev, specialty: e.target.value }))}
          placeholder={t('profile.specialtyPlaceholder')}
        />
      </div>
      <div>
        <Label htmlFor="profile-bio" className="mb-1.5">
          {t('profile.bioLabel')}
        </Label>
        <Textarea
          id="profile-bio"
          rows={3}
          value={profileForm.bio}
          onChange={(e) => setProfileForm((prev) => ({ ...prev, bio: e.target.value }))}
          placeholder={t('profile.bioPlaceholder')}
        />
      </div>
    </>
  );
};

/**
 * Builds the trimmed update payload, omitting staff-only fields for students.
 *
 * @param {{ name: string, email: string, specialty: string, bio: string }} profileForm - Form state values.
 * @param {string|undefined} role - Current user's role.
 * @returns {object} Request payload accepted by `usersAPI.updateMe`.
 */
const buildProfilePayload = (profileForm, role) => {
  const payload = {
    name: profileForm.name.trim(),
    email: profileForm.email.trim(),
  };
  if (role && role !== 'student') {
    payload.specialty = profileForm.specialty.trim();
    payload.bio = profileForm.bio.trim();
  }
  return payload;
};

const IdentityStatusAlerts = ({ mustRotatePw, profileError, profileSuccess, onClearError, onClearSuccess, t, tServer }) => (
  <div className="mt-4 space-y-3 empty:hidden">
    {mustRotatePw && <AlertBanner variant="info">{t('profile.detailsLockedUntilPwChange')}</AlertBanner>}
    {profileError && (
      <AlertBanner variant="error" onDismiss={onClearError}>
        {tServer(profileError)}
      </AlertBanner>
    )}
    {profileSuccess && (
      <AlertBanner variant="success" onDismiss={onClearSuccess}>
        {profileSuccess}
      </AlertBanner>
    )}
  </div>
);

const IdentityFormFields = ({ profileForm, setProfileForm, role, disabled, saving, onSubmit, t }) => (
  <form onSubmit={onSubmit} className="mt-5">
    <fieldset disabled={disabled} className="space-y-4 disabled:opacity-60">
      <div>
        <Label htmlFor="profile-name" className="mb-1.5">
          {t('profile.nameLabel')}
        </Label>
        <Input
          id="profile-name"
          type="text"
          required
          value={profileForm.name}
          onChange={(e) => setProfileForm((prev) => ({ ...prev, name: e.target.value }))}
        />
      </div>
      <div>
        <Label htmlFor="profile-email" className="mb-1.5">
          {t('profile.emailLabel')}
        </Label>
        <Input
          id="profile-email"
          type="email"
          dir="ltr"
          required
          value={profileForm.email}
          onChange={(e) => setProfileForm((prev) => ({ ...prev, email: e.target.value }))}
          className="text-start rtl:placeholder:text-right"
        />
      </div>
      <StaffProfileFields role={role} profileForm={profileForm} setProfileForm={setProfileForm} t={t} />
      <Button type="submit" disabled={disabled} className="w-full">
        <Check size={16} weight="bold" aria-hidden="true" />
        {saving ? t('common.saving') : t('profile.saveBtn')}
      </Button>
    </fieldset>
  </form>
);

/**
 * Renders the editable profile details card, locked while a forced password rotation is pending.
 *
 * @param {object} props - Component props.
 * @param {object|null} props.currentUser - Authenticated user document.
 * @param {boolean} props.mustRotatePw - When true, disables edits until the user changes their password.
 * @param {() => Promise<void>} props.refreshUser - Callback to refresh AuthContext user state after saving.
 * @returns {React.ReactElement} Profile identity section card.
 */
export const ProfileIdentitySection = ({ currentUser, mustRotatePw, refreshUser }) => {
  const { t, tServer } = useLanguage();
  const { addToast } = useToast();
  const [profileForm, setProfileForm] = useState(EMPTY_PROFILE_FORM);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState('');
  const [profileError, setProfileError] = useState('');

  useEffect(() => {
    setProfileForm(toProfileFormState(currentUser));
  }, [currentUser]);

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    // Defense-in-depth alongside the disabled fieldset during forced password rotation.
    if (mustRotatePw) return;
    setProfileSaving(true);
    setProfileError('');
    setProfileSuccess('');
    try {
      await usersAPI.updateMe(buildProfilePayload(profileForm, currentUser?.role));
      await refreshUser();
      setProfileSuccess(t('profile.updated'));
      addToast(t('profile.updated'), 'success');
    } catch (err) {
      setProfileError(err.message || 'Failed to update profile.');
    } finally {
      setProfileSaving(false);
    }
  };

  return (
    <section
      aria-labelledby="profile-identity-heading"
      className="rounded-sm border border-mountain bg-surface p-6 shadow-[var(--shadow-sheet-sm)] sm:p-7 lg:col-span-6"
    >
      <h2 id="profile-identity-heading" className="font-display text-lg font-semibold text-ink">
        {t('profile.detailsTitle')}
      </h2>
      <p className="mt-1 text-xs text-ink-secondary">{t('profile.detailsNote')}</p>
      <IdentityStatusAlerts
        mustRotatePw={mustRotatePw}
        profileError={profileError}
        profileSuccess={profileSuccess}
        onClearError={() => setProfileError('')}
        onClearSuccess={() => setProfileSuccess('')}
        t={t}
        tServer={tServer}
      />
      <IdentityFormFields
        profileForm={profileForm}
        setProfileForm={setProfileForm}
        role={currentUser?.role}
        disabled={mustRotatePw || profileSaving}
        saving={profileSaving}
        onSubmit={handleProfileSubmit}
        t={t}
      />
    </section>
  );
};
