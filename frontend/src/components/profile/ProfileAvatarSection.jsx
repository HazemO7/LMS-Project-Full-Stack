/**
 * @file Profile photo (avatar) upload and removal section backed by dual-mode storage.
 */
import React, { useRef, useState } from 'react';
import { Camera, Trash, UploadSimple } from '@phosphor-icons/react';
import { usersAPI } from '@/services/api';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/context/ToastContext';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { UserAvatar } from '@/components/ui/UserAvatar';

const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

const isSameSession = (tokenSnapshot) => {
  if (!tokenSnapshot) return false;
  try {
    return localStorage.getItem('token') === tokenSnapshot;
  } catch {
    return false;
  }
};

const applyUserSync = async (res, setCurrentUser, refreshUser, tokenSnapshot) => {
  if (!isSameSession(tokenSnapshot)) return;
  if (typeof setCurrentUser === 'function' && res?.data && typeof res.data === 'object') {
    setCurrentUser(res.data);
    return;
  }
  await refreshUser();
};

const validateAvatarFile = (file, t) => {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return t('profile.avatarInvalidType');
  }
  if (file.size > MAX_AVATAR_BYTES) {
    return t('profile.avatarTooLarge');
  }
  return '';
};

const AvatarStatusAlerts = ({ error, onDismissError, uploading, progress, t, tServer }) => (
  <div className="mt-4 space-y-3 empty:hidden">
    {error && (
      <AlertBanner variant="error" onDismiss={onDismissError}>
        {tServer(error)}
      </AlertBanner>
    )}
    {uploading && (
      <div className="space-y-1.5 rounded-sm border border-mountain bg-recessed/60 p-3">
        <div className="flex items-center justify-between text-xs font-medium text-ink-secondary">
          <span>{t('profile.avatarUploading')}</span>
          <span className="font-mono-tabular">{Math.round(progress)}%</span>
        </div>
        <Progress value={progress} />
      </div>
    )}
  </div>
);

/**
 * Allows uploading, replacing, or removing the authenticated user's custom avatar photo.
 *
 * @param {object} props
 * @param {object|null} props.currentUser - Authenticated user record.
 * @param {boolean} props.mustRotatePw - Disables mutations while password rotation is forced.
 * @param {() => Promise<object|null>} props.refreshUser - Fallback AuthContext reload helper.
 * @param {(user: object) => void} [props.setCurrentUser] - Updates AuthContext user directly.
 * @returns {React.ReactElement}
 */
export const ProfileAvatarSection = ({
  currentUser,
  mustRotatePw = false,
  refreshUser,
  setCurrentUser,
}) => {
  const { t, tServer } = useLanguage();
  const { addToast } = useToast();
  const fileInputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');

  const busy = mustRotatePw || uploading || removing;
  const hasAvatar = Boolean(currentUser?.avatar);

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || busy) return;

    const validationError = validateAvatarFile(file, t);
    if (validationError) {
      setError(validationError);
      return;
    }

    setError('');
    setProgress(0);
    setUploading(true);
    const tokenSnapshot = localStorage.getItem('token');
    try {
      const res = await usersAPI.uploadAvatar(file, (pct) => {
        if (isSameSession(tokenSnapshot)) setProgress(pct);
      });
      if (!isSameSession(tokenSnapshot)) return;
      await applyUserSync(res, setCurrentUser, refreshUser, tokenSnapshot);
      addToast(t('profile.avatarUpdated'), 'success');
    } catch (err) {
      if (isSameSession(tokenSnapshot)) {
        setError(err?.message || 'Failed to upload file');
      }
    } finally {
      setUploading(false);
      setProgress(0);
    }
  };

  const handleRemove = async () => {
    if (!hasAvatar || busy) return;
    setError('');
    setRemoving(true);
    const tokenSnapshot = localStorage.getItem('token');
    try {
      const res = await usersAPI.deleteAvatar();
      if (!isSameSession(tokenSnapshot)) return;
      await applyUserSync(res, setCurrentUser, refreshUser, tokenSnapshot);
      addToast(t('profile.avatarRemoved'), 'success');
    } catch (err) {
      if (isSameSession(tokenSnapshot)) {
        setError(err?.message || 'Failed to remove profile photo');
      }
    } finally {
      setRemoving(false);
    }
  };

  return (
    <section
      aria-labelledby="profile-avatar-heading"
      className="rounded-md border border-mountain bg-surface p-6 shadow-[var(--shadow-sheet-sm)] sm:p-7 lg:col-span-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="profile-avatar-heading" className="font-display text-lg font-semibold text-ink">
            {t('profile.avatarTitle')}
          </h2>
          <p className="mt-1 text-xs text-ink-secondary">{t('profile.avatarSubtitle')}</p>
        </div>
        <Camera size={20} weight="duotone" aria-hidden="true" className="shrink-0 text-cobalt-ink" />
      </div>

      <div className="mt-6 flex flex-col items-center gap-4 rounded-sm border border-mountain bg-recessed/50 p-6 text-center">
        <UserAvatar
          name={currentUser?.name}
          avatar={currentUser?.avatar}
          size="xl"
          className="shadow-xs"
        />
        <p className="text-xs leading-relaxed text-ink-muted">{t('profile.avatarHint')}</p>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          disabled={busy}
          onChange={handleFileChange}
        />

        <div className="flex w-full flex-col gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="w-full"
          >
            <UploadSimple size={16} weight="bold" aria-hidden="true" />
            {uploading
              ? t('profile.avatarUploading')
              : hasAvatar
              ? t('profile.avatarChangeBtn')
              : t('profile.avatarUploadBtn')}
          </Button>
          {hasAvatar && (
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={handleRemove}
              className="w-full text-danger hover:bg-danger-bg hover:text-danger"
            >
              <Trash size={16} aria-hidden="true" />
              {removing ? t('profile.avatarRemoving') : t('profile.avatarRemoveBtn')}
            </Button>
          )}
        </div>
      </div>

      <AvatarStatusAlerts
        error={error}
        onDismissError={() => setError('')}
        uploading={uploading}
        progress={progress}
        t={t}
        tServer={tServer}
      />
    </section>
  );
};
