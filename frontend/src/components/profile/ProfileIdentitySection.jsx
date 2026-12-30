/**
 * @file Profile identity editing section built with React Hook Form, dirty tracking,
 * live character counters, read-only verified email row, and social profile links.
 */
import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import {
  ArrowCounterClockwise,
  Check,
  EnvelopeSimple,
  GithubLogo,
  Globe,
  LinkedinLogo,
  MapPin,
  WarningCircle,
} from '@phosphor-icons/react';
import { usersAPI } from '@/services/api';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/context/ToastContext';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FormErrorSummary } from '@/components/ui/FormErrorSummary';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { isSameSession, readSessionToken } from './profileSession';

const NAME_MIN = 2;
const NAME_MAX = 100;
const SPECIALTY_MAX = 100;
const LOCATION_MAX = 100;
const BIO_MAX = 500;
const SOCIAL_URL_MAX = 300;

const isHttpOrHttpsUrl = (value) => {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

const IDENTITY_FIELD_MAP = {
  name: 'profile-name',
  specialty: 'profile-specialty',
  location: 'profile-location',
  bio: 'profile-bio',
  website: 'profile-website',
  github: 'profile-github',
  linkedin: 'profile-linkedin',
};

const toFormDefaults = (user) => ({
  name: user?.name || '',
  specialty: user?.specialty || '',
  location: user?.location || '',
  bio: user?.bio || '',
  website: user?.socialLinks?.website || '',
  github: user?.socialLinks?.github || '',
  linkedin: user?.socialLinks?.linkedin || '',
});

const buildUpdatePayload = (data) => ({
  name: data.name.trim(),
  specialty: data.specialty.trim(),
  location: data.location.trim(),
  bio: data.bio.trim(),
  socialLinks: {
    website: data.website.trim(),
    github: data.github.trim(),
    linkedin: data.linkedin.trim(),
  },
});

const validateOptionalUrl = (value, t) => {
  const trimmed = String(value || '').trim();
  if (!trimmed) return true;
  if (trimmed.length > SOCIAL_URL_MAX) return t('profile.urlMaxLength');
  return isHttpOrHttpsUrl(trimmed) || t('profile.urlInvalid');
};

const FieldHeader = ({ htmlFor, label, count, max }) => (
  <div className="mb-1.5 flex items-center justify-between gap-2">
    <Label htmlFor={htmlFor}>{label}</Label>
    {max !== undefined && (
      <span className="font-mono-tabular text-[11px] text-ink-muted">
        {count}/{max}
      </span>
    )}
  </div>
);

const FieldError = ({ id, error }) => {
  if (!error?.message) return null;
  return (
    <p id={id} className="mt-1.5 text-xs font-medium text-danger">
      {error.message}
    </p>
  );
};

const EmailSummaryRow = ({ currentUser, mustRotatePw, onSwitchToSecurity, t }) => {
  const hasPending = Boolean(currentUser?.pendingEmail);
  return (
    <div className="min-w-0 rounded-sm border border-mountain bg-recessed/50 p-4">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-full flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
              <EnvelopeSimple size={15} weight="duotone" aria-hidden="true" className="text-cobalt-ink" />
              {t('profile.emailLabel')}
            </span>
            <Badge variant={hasPending ? 'warning' : 'success'}>
              {hasPending ? t('profile.pendingEmailBadge') : t('profile.verifiedBadge')}
            </Badge>
          </div>
          <p className="mt-1.5 truncate font-mono text-sm font-medium text-ink text-start">
            <bdi dir="ltr">{currentUser?.email || '—'}</bdi>
          </p>
          <p className="mt-1 text-xs text-ink-muted">{t('profile.emailReadOnlyNote')}</p>
        </div>

        {onSwitchToSecurity && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={mustRotatePw}
            onClick={onSwitchToSecurity}
            className="min-h-10 sm:min-h-9"
          >
            {t('profile.changeEmailAction')}
          </Button>
        )}
      </div>
    </div>
  );
};

const SocialLinksFields = ({ register, errors, t }) => {
  const links = [
    {
      name: 'website',
      id: 'profile-website',
      label: t('profile.websiteLabel'),
      placeholder: 'https://example.com',
      icon: <Globe size={15} weight="duotone" aria-hidden="true" className="text-cobalt-ink" />,
    },
    {
      name: 'github',
      id: 'profile-github',
      label: t('profile.githubLabel'),
      placeholder: 'https://github.com/username',
      icon: <GithubLogo size={15} weight="duotone" aria-hidden="true" className="text-cobalt-ink" />,
    },
    {
      name: 'linkedin',
      id: 'profile-linkedin',
      label: t('profile.linkedinLabel'),
      placeholder: 'https://linkedin.com/in/username',
      icon: <LinkedinLogo size={15} weight="duotone" aria-hidden="true" className="text-cobalt-ink" />,
    },
  ];

  return (
    <div className="space-y-4 border-t border-mountain pt-5">
      <div>
        <h3 className="font-display text-sm font-semibold text-ink">{t('profile.linksTitle')}</h3>
        <p className="mt-0.5 text-xs text-ink-secondary">{t('profile.linksNote')}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {links.map(({ name, id, label, placeholder, icon }, index) => (
          <div key={name} className={index === 0 ? 'sm:col-span-2' : undefined}>
            <Label htmlFor={id} className="mb-1.5 flex items-center gap-1.5">
              {icon}
              {label}
            </Label>
            <Input
              id={id}
              type="url"
              dir="ltr"
              placeholder={placeholder}
              aria-invalid={Boolean(errors[name])}
              aria-describedby={errors[name] ? `${id}-error` : undefined}
              className="text-start rtl:placeholder:text-right"
              {...register(name, {
                validate: (val) => validateOptionalUrl(val, t),
              })}
            />
            <FieldError id={`${id}-error`} error={errors[name]} />
          </div>
        ))}
      </div>
    </div>
  );
};

/**
 * Renders the editable profile details card with React Hook Form validation, dirty-state
 * protection, character counters, and social profile links for all roles.
 *
 * @param {object} props
 * @param {object|null} props.currentUser - Authenticated user document.
 * @param {boolean} props.mustRotatePw - Disables edits during forced password rotation.
 * @param {() => Promise<object|null>} props.refreshUser - Fallback AuthContext refresh callback.
 * @param {(user: object) => void} [props.setCurrentUser] - Updates AuthContext user directly.
 * @param {() => void} [props.onSwitchToSecurity] - Switches Profile tabs to Security & Email.
 * @param {(dirty: boolean) => void} [props.onDirtyChange] - Notifies parent tab container of unsaved edits.
 * @returns {React.ReactElement}
 */
export const ProfileIdentitySection = ({
  currentUser,
  mustRotatePw,
  refreshUser,
  setCurrentUser,
  onSwitchToSecurity,
  onDirtyChange,
}) => {
  const { t, tServer } = useLanguage();
  const { addToast } = useToast();
  const [saving, setSaving] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState('');
  const [profileError, setProfileError] = useState('');

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isDirty, submitCount },
  } = useForm({
    mode: 'onTouched',
    shouldFocusError: false,
    defaultValues: toFormDefaults(currentUser),
  });

  const identitySnapshot = JSON.stringify({
    id: currentUser?._id || currentUser?.id || '',
    ...toFormDefaults(currentUser),
  });

  useEffect(() => {
    const { id: _ignored, ...defaults } = JSON.parse(identitySnapshot);
    reset(defaults);
  }, [identitySnapshot, reset]);

  useEffect(() => {
    if (typeof onDirtyChange !== 'function') return undefined;
    onDirtyChange(isDirty);
    return () => onDirtyChange(false);
  }, [isDirty, onDirtyChange]);

  const watchedName = watch('name', '');
  const watchedSpecialty = watch('specialty', '');
  const watchedLocation = watch('location', '');
  const watchedBio = watch('bio', '');

  const isStudent = currentUser?.role === 'student';
  const disabled = mustRotatePw || saving;

  const onSubmit = async (data) => {
    if (mustRotatePw) return;
    setSaving(true);
    setProfileError('');
    setProfileSuccess('');
    const tokenSnapshot = readSessionToken();
    try {
      const payload = buildUpdatePayload(data);
      const res = await usersAPI.updateMe(payload);
      if (!isSameSession(tokenSnapshot)) return;
      if (typeof setCurrentUser === 'function' && res?.data && typeof res.data === 'object') {
        setCurrentUser(res.data);
        reset(toFormDefaults(res.data));
      } else {
        const refreshed = await refreshUser();
        if (!isSameSession(tokenSnapshot)) return;
        reset(toFormDefaults(refreshed || { ...currentUser, ...payload }));
      }
      setProfileSuccess(t('profile.updated'));
      addToast(t('profile.updated'), 'success');
    } catch (err) {
      if (isSameSession(tokenSnapshot)) {
        setProfileError(err?.message || 'Failed to update profile.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = () => {
    reset(toFormDefaults(currentUser));
    setProfileError('');
    setProfileSuccess('');
  };

  return (
    <section
      aria-labelledby="profile-identity-heading"
      className="min-w-0 rounded-md border border-mountain bg-surface p-6 shadow-[var(--shadow-sheet-sm)] sm:p-7 lg:col-span-8"
    >
      <h2 id="profile-identity-heading" className="font-display text-lg font-semibold text-ink">
        {t('profile.detailsTitle')}
      </h2>
      <p className="mt-1 text-xs text-ink-secondary">{t('profile.detailsNote')}</p>

      <div className="mt-4 space-y-3 empty:hidden">
        {mustRotatePw && <AlertBanner variant="info">{t('profile.detailsLockedUntilPwChange')}</AlertBanner>}
        {profileError && (
          <AlertBanner variant="error" onDismiss={() => setProfileError('')}>
            {tServer(profileError)}
          </AlertBanner>
        )}
        {profileSuccess && (
          <AlertBanner variant="success" onDismiss={() => setProfileSuccess('')}>
            {profileSuccess}
          </AlertBanner>
        )}
        <FormErrorSummary errors={errors} submitCount={submitCount} fieldMap={IDENTITY_FIELD_MAP} />
      </div>

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-5 min-w-0">
        <fieldset disabled={disabled} className="min-w-0 space-y-4 disabled:opacity-60">
          <EmailSummaryRow
            currentUser={currentUser}
            mustRotatePw={mustRotatePw}
            onSwitchToSecurity={onSwitchToSecurity}
            t={t}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <FieldHeader
                htmlFor="profile-name"
                label={t('profile.nameLabel')}
                count={watchedName.length}
                max={NAME_MAX}
              />
              <Input
                id="profile-name"
                type="text"
                autoComplete="name"
                placeholder={t('profile.namePlaceholder')}
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? 'profile-name-error' : undefined}
                {...register('name', {
                  validate: (val) => {
                    const trimmed = String(val || '').trim();
                    if (!trimmed) return t('profile.nameRequired');
                    if (trimmed.length < NAME_MIN) return t('profile.nameMinLength');
                    if (trimmed.length > NAME_MAX) return t('profile.nameMaxLength');
                    return true;
                  },
                })}
              />
              <FieldError id="profile-name-error" error={errors.name} />
            </div>

            <div>
              <FieldHeader
                htmlFor="profile-specialty"
                label={isStudent ? t('profile.studentHeadlineLabel') : t('profile.specialtyLabel')}
                count={watchedSpecialty.length}
                max={SPECIALTY_MAX}
              />
              <Input
                id="profile-specialty"
                type="text"
                placeholder={
                  isStudent
                    ? t('profile.studentHeadlinePlaceholder')
                    : t('profile.specialtyPlaceholder')
                }
                aria-invalid={Boolean(errors.specialty)}
                aria-describedby={errors.specialty ? 'profile-specialty-error' : undefined}
                {...register('specialty', {
                  maxLength: { value: SPECIALTY_MAX, message: t('profile.specialtyMaxLength') },
                })}
              />
              <FieldError id="profile-specialty-error" error={errors.specialty} />
            </div>

            <div>
              <FieldHeader
                htmlFor="profile-location"
                label={
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin size={14} weight="duotone" aria-hidden="true" className="text-cobalt-ink" />
                    {t('profile.locationLabel')}
                  </span>
                }
                count={watchedLocation.length}
                max={LOCATION_MAX}
              />
              <Input
                id="profile-location"
                type="text"
                placeholder={t('profile.locationPlaceholder')}
                aria-invalid={Boolean(errors.location)}
                aria-describedby={errors.location ? 'profile-location-error' : undefined}
                {...register('location', {
                  maxLength: { value: LOCATION_MAX, message: t('profile.locationMaxLength') },
                })}
              />
              <FieldError id="profile-location-error" error={errors.location} />
            </div>
          </div>

          <div>
            <FieldHeader
              htmlFor="profile-bio"
              label={t('profile.bioLabel')}
              count={watchedBio.length}
              max={BIO_MAX}
            />
            <Textarea
              id="profile-bio"
              rows={4}
              placeholder={
                isStudent ? t('profile.studentBioPlaceholder') : t('profile.bioPlaceholder')
              }
              aria-invalid={Boolean(errors.bio)}
              aria-describedby={errors.bio ? 'profile-bio-error' : undefined}
              {...register('bio', {
                maxLength: { value: BIO_MAX, message: t('profile.bioMaxLength') },
              })}
            />
            <FieldError id="profile-bio-error" error={errors.bio} />
          </div>

          <SocialLinksFields register={register} errors={errors} t={t} />

          <div className="flex flex-col-reverse gap-3 border-t border-mountain pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p role="status" className="inline-flex items-center gap-1.5 text-xs font-medium text-warning">
              {isDirty ? (
                <>
                  <WarningCircle size={15} weight="fill" aria-hidden="true" className="shrink-0" />
                  <span>{t('profile.unsavedChanges')}</span>
                </>
              ) : (
                '\u00A0'
              )}
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                disabled={disabled || !isDirty}
                onClick={handleDiscard}
              >
                <ArrowCounterClockwise size={16} aria-hidden="true" />
                {t('profile.discardBtn')}
              </Button>
              <Button type="submit" disabled={disabled || !isDirty}>
                <Check size={16} weight="bold" aria-hidden="true" />
                {saving ? t('common.saving') : t('profile.saveBtn')}
              </Button>
            </div>
          </div>
        </fieldset>
      </form>
    </section>
  );
};
