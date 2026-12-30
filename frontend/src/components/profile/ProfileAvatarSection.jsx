/**
 * @file Profile photo (avatar) upload and removal section backed by dual-mode storage.
 */
import React, { useRef, useState } from 'react';
import { Camera, Trash, UploadSimple } from '@phosphor-icons/react';
import { usersAPI } from '@/services/api';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/context/ToastContext';
import { AlertBanner } from '@/components/ui/AlertBanner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { isSameSession, runSessionMutation } from './profileSession';

const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

const validateAvatarFile = (file, t) => {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) return t('profile.avatarInvalidType');
  if (file.size > MAX_AVATAR_BYTES) return t('profile.avatarTooLarge');
  return '';
};

const AvatarStatusAlerts = ({ error, onDismissError, uploading, progress, t, tServer }) => (
  <div className="mt-4 space-y-3 empty:hidden">
    {error && <AlertBanner variant="error" onDismiss={onDismissError}>{tServer(error)}</AlertBanner>}
    {uploading && (
      <div role="status" className="space-y-1.5 rounded-sm border border-mountain bg-recessed/60 p-3">
        <div className="flex items-center justify-between text-xs font-medium text-ink-secondary">
          <span>{t('profile.avatarUploading')}</span>
          <span className="font-mono-tabular">{Math.round(progress)}%</span>
        </div>
        <Progress value={progress} aria-label={t('profile.avatarUploading')} />
      </div>
    )}
  </div>
);

const useAvatarActions = ({ hasAvatar, locked, setCurrentUser, refreshUser, t, addToast }) => {
  const [status, setStatus] = useState('idle');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const isBusy = locked || status !== 'idle';

  const runAvatarMutation = (nextStatus, actionFn, successKey, fallbackError) =>
    runSessionMutation({
      actionFn,
      setCurrentUser,
      refreshUser,
      onStart: () => {
        setError('');
        setProgress(0);
        setStatus(nextStatus);
      },
      onSuccess: () => addToast(t(successKey), 'success'),
      onError: setError,
      onFinish: () => {
        setStatus('idle');
        setProgress(0);
      },
      fallbackError,
    });

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || isBusy) return;
    const validationError = validateAvatarFile(file, t);
    if (validationError) {
      setError(validationError);
      return;
    }
    runAvatarMutation(
      'uploading',
      (tokenSnapshot) =>
        usersAPI.uploadAvatar(file, (pct) => {
          if (isSameSession(tokenSnapshot)) setProgress(pct);
        }),
      'profile.avatarUpdated',
      'Failed to upload file'
    );
  };

  const handleRemove = () => {
    if (!hasAvatar || isBusy) return;
    runAvatarMutation('removing', usersAPI.deleteAvatar, 'profile.avatarRemoved', 'Failed to remove profile photo');
  };

  return { status, isBusy, progress, error, setError, handleFileChange, handleRemove };
};

const getUploadLabel = (status, hasAvatar, t) => {
  if (status === 'uploading') return t('profile.avatarUploading');
  if (hasAvatar) return t('profile.avatarChangeBtn');
  return t('profile.avatarUploadBtn');
};

const RemoveAvatarDialog = ({ disabled, removing, onConfirm, t }) => (
  <AlertDialog>
    <AlertDialogTrigger asChild>
      <Button
        type="button"
        variant="ghost"
        disabled={disabled}
        className="w-full text-danger hover:bg-danger-bg hover:text-danger"
      >
        <Trash size={16} aria-hidden="true" />
        {removing ? t('profile.avatarRemoving') : t('profile.avatarRemoveBtn')}
      </Button>
    </AlertDialogTrigger>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{t('profile.avatarRemoveDialogTitle')}</AlertDialogTitle>
        <AlertDialogDescription>{t('profile.avatarRemoveDialogBody')}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
        <AlertDialogAction onClick={onConfirm}>{t('profile.avatarRemoveConfirmBtn')}</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
);

const AvatarUploadControls = ({ fileInputRef, disabled, hasAvatar, status, onFileChange, onRemove, t }) => {
  const uploadLabel = getUploadLabel(status, hasAvatar, t);

  return (
    <div className="flex w-full flex-col gap-2">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        disabled={disabled}
        onChange={onFileChange}
      />
      <Button type="button" variant="outline" disabled={disabled} onClick={() => fileInputRef.current?.click()} className="w-full">
        <UploadSimple size={16} weight="bold" aria-hidden="true" />
        {uploadLabel}
      </Button>
      {hasAvatar && (
        <RemoveAvatarDialog
          disabled={disabled}
          removing={status === 'removing'}
          onConfirm={onRemove}
          t={t}
        />
      )}
    </div>
  );
};

/**
 * Allows uploading, replacing, or removing the authenticated user's custom avatar photo.
 */
export const ProfileAvatarSection = ({ currentUser, mustRotatePw = false, refreshUser, setCurrentUser }) => {
  const { t, tServer } = useLanguage();
  const { addToast } = useToast();
  const fileInputRef = useRef(null);
  const hasAvatar = Boolean(currentUser?.avatar);
  const actions = useAvatarActions({
    hasAvatar,
    locked: mustRotatePw,
    setCurrentUser,
    refreshUser,
    t,
    addToast,
  });

  return (
    <section
      aria-labelledby="profile-avatar-heading"
      className="min-w-0 rounded-md border border-mountain bg-surface p-6 shadow-[var(--shadow-sheet-sm)] sm:p-7 lg:col-span-4"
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
        <UserAvatar name={currentUser?.name} avatar={currentUser?.avatar} size="xl" className="shadow-xs" />
        <p className="text-xs leading-relaxed text-ink-muted">{t('profile.avatarHint')}</p>
        <AvatarUploadControls
          fileInputRef={fileInputRef}
          disabled={actions.isBusy}
          hasAvatar={hasAvatar}
          status={actions.status}
          onFileChange={actions.handleFileChange}
          onRemove={actions.handleRemove}
          t={t}
        />
      </div>

      <AvatarStatusAlerts
        error={actions.error}
        onDismissError={() => actions.setError('')}
        uploading={actions.status === 'uploading'}
        progress={actions.progress}
        t={t}
        tServer={tServer}
      />
    </section>
  );
};
