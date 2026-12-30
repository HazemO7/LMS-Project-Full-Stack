/**
 * @file Dedicated account email verification section with Change Email modal,
 * Google-link guard, pending status banner, resend cooldown, and cancel control.
 */
import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { ArrowClockwise, EnvelopeSimple, X } from '@phosphor-icons/react';
import { usersAPI } from '@/services/api';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/context/ToastContext';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormErrorSummary } from '@/components/ui/FormErrorSummary';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { applyUserSync, isSameSession, readSessionToken } from './profileSession';

const EMAIL_CHANGE_FIELD_MAP = {
  newEmail: 'change-email-input',
  currentPassword: 'change-email-password',
};

const EMAIL_PATTERN = /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;

const formatExpiryTime = (rawDate, lang) => {
  if (!rawDate) return '';
  const date = new Date(rawDate);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
};

const isDifferentEmail = (rawValue, currentEmail, t) => {
  const normalized = String(rawValue || '').trim().toLowerCase();
  const current = String(currentEmail || '').trim().toLowerCase();
  if (normalized && current && normalized === current) return t('profile.newEmailSame');
  return true;
};

const PendingEmailBanner = ({
  pendingEmail,
  pendingExpire,
  resending,
  cancelling,
  disabled,
  lang,
  onResend,
  onCancel,
  t,
}) => (
  <AlertBanner variant="warning" className="mt-4">
    <strong className="block text-sm font-semibold">{t('profile.pendingEmailTitle')}</strong>
    <p className="mt-1 text-xs leading-relaxed">
      {t('profile.pendingEmailBody', {
        email: pendingEmail,
        expiry: formatExpiryTime(pendingExpire, lang) || '—',
      })}
    </p>
    <div className="mt-3 flex flex-wrap gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled || resending || cancelling}
        onClick={onResend}
        className="bg-surface"
      >
        <ArrowClockwise size={14} weight="bold" aria-hidden="true" />
        {resending ? t('profile.resendingVerification') : t('profile.resendVerificationBtn')}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={disabled || resending || cancelling}
        onClick={onCancel}
        className="text-danger hover:bg-danger-bg hover:text-danger"
      >
        <X size={14} weight="bold" aria-hidden="true" />
        {cancelling ? t('profile.cancellingEmailChange') : t('profile.cancelEmailChangeBtn')}
      </Button>
    </div>
  </AlertBanner>
);

const ChangeEmailDialog = ({ open, onOpenChange, currentEmail, onRequested, t, tServer }) => {
  const [submitting, setSubmitting] = useState(false);
  const [dialogError, setDialogError] = useState('');

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, submitCount },
  } = useForm({
    mode: 'onTouched',
    shouldFocusError: false,
    defaultValues: { newEmail: '', currentPassword: '' },
  });

  const handleDialogOpenChange = (nextOpen) => {
    if (!nextOpen) {
      reset({ newEmail: '', currentPassword: '' });
      setDialogError('');
    }
    onOpenChange(nextOpen);
  };

  const onSubmit = async (data) => {
    const tokenSnapshot = readSessionToken();
    setSubmitting(true);
    setDialogError('');
    try {
      const res = await usersAPI.requestEmailChange({
        newEmail: data.newEmail.trim(),
        currentPassword: data.currentPassword,
      });
      if (!isSameSession(tokenSnapshot)) return;
      await onRequested(res, tokenSnapshot);
      reset({ newEmail: '', currentPassword: '' });
      onOpenChange(false);
    } catch (err) {
      if (isSameSession(tokenSnapshot)) {
        setDialogError(err?.message || 'Failed to request email change');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent closeLabel={t('common.close')} className="flex max-h-[calc(100vh-2rem)] flex-col">
        <DialogHeader className="shrink-0">
          <DialogTitle>{t('profile.changeEmailDialogTitle')}</DialogTitle>
          <DialogDescription>{t('profile.changeEmailDialogBody')}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
          <div className="space-y-3 empty:hidden">
            {dialogError && (
              <AlertBanner variant="error" onDismiss={() => setDialogError('')}>
                {tServer(dialogError)}
              </AlertBanner>
            )}
            <FormErrorSummary
              errors={errors}
              submitCount={submitCount}
              fieldMap={EMAIL_CHANGE_FIELD_MAP}
            />
          </div>

          <div>
            <Label htmlFor="change-email-input" className="mb-1.5">
              {t('profile.newEmailLabel')}
            </Label>
            <Input
              id="change-email-input"
              type="email"
              dir="ltr"
              autoComplete="email"
              placeholder={t('profile.newEmailPlaceholder')}
              disabled={submitting}
              aria-invalid={Boolean(errors.newEmail)}
              aria-describedby={errors.newEmail ? 'change-email-input-error' : undefined}
              className="text-start rtl:placeholder:text-right"
              {...register('newEmail', {
                required: t('profile.newEmailRequired'),
                pattern: { value: EMAIL_PATTERN, message: t('auth.emailInvalid') },
                validate: (val) => isDifferentEmail(val, currentEmail, t),
              })}
            />
            {errors.newEmail && (
              <p id="change-email-input-error" className="mt-1.5 text-xs font-medium text-danger">
                {errors.newEmail.message}
              </p>
            )}
          </div>

          <PasswordInput
            id="change-email-password"
            label={t('profile.confirmPasswordForEmail')}
            autoComplete="current-password"
            disabled={submitting}
            error={errors.currentPassword}
            registration={register('currentPassword', { required: t('profile.currentPwRequired') })}
            showLabel={t('auth.showPassword')}
            hideLabel={t('auth.hidePassword')}
          />

          <DialogFooter className="border-t-0 px-0 pb-0 pt-2 sm:px-0 sm:pb-0">
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => handleDialogOpenChange(false)}
            >
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? t('profile.sendingVerification') : t('profile.sendVerificationBtn')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

const useEmailChangeActions = ({ setCurrentUser, refreshUser, t, addToast }) => {
  const [resending, setResending] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const notifyVerificationSent = (res) => {
    const msg = res?.emailDeliveryMocked
      ? t('profile.emailVerificationMockNote')
      : t('profile.emailVerificationSent');
    setInfoMsg(msg);
    addToast(t('profile.emailVerificationSent'), 'success');
  };

  const handleRequested = async (res, tokenSnapshot) => {
    if (!isSameSession(tokenSnapshot)) return;
    setError('');
    await applyUserSync(res, setCurrentUser, refreshUser, tokenSnapshot);
    notifyVerificationSent(res);
  };

  const handleResend = async () => {
    const tokenSnapshot = readSessionToken();
    setError('');
    setInfoMsg('');
    setResending(true);
    try {
      const res = await usersAPI.resendEmailChange();
      if (!isSameSession(tokenSnapshot)) return;
      await applyUserSync(res, setCurrentUser, refreshUser, tokenSnapshot);
      notifyVerificationSent(res);
    } catch (err) {
      if (isSameSession(tokenSnapshot)) {
        setError(err?.message || 'Failed to resend verification email');
      }
    } finally {
      setResending(false);
    }
  };

  const handleCancel = async () => {
    const tokenSnapshot = readSessionToken();
    setError('');
    setInfoMsg('');
    setCancelling(true);
    try {
      const res = await usersAPI.cancelEmailChange();
      if (!isSameSession(tokenSnapshot)) return;
      await applyUserSync(res, setCurrentUser, refreshUser, tokenSnapshot);
      addToast(t('profile.emailChangeCancelled'), 'success');
    } catch (err) {
      if (isSameSession(tokenSnapshot)) {
        setError(err?.message || 'Failed to cancel pending email change');
      }
    } finally {
      setCancelling(false);
    }
  };

  return {
    resending,
    cancelling,
    error,
    setError,
    infoMsg,
    setInfoMsg,
    handleRequested,
    handleResend,
    handleCancel,
  };
};

const EmailSectionAlerts = ({ actions, hasGoogleLinked, isPasswordless, t, tServer }) => (
  <div className="mt-4 space-y-3 empty:hidden">
    {actions.error && (
      <AlertBanner variant="error" onDismiss={() => actions.setError('')}>
        {tServer(actions.error)}
      </AlertBanner>
    )}
    {actions.infoMsg && (
      <AlertBanner variant="info" onDismiss={() => actions.setInfoMsg('')}>
        {actions.infoMsg}
      </AlertBanner>
    )}
    {hasGoogleLinked && (
      <AlertBanner variant="info">
        {isPasswordless
          ? t('profile.googleEmailGuardPasswordless')
          : t('profile.googleEmailGuard')}
      </AlertBanner>
    )}
  </div>
);

/**
 * Displays the user's verified email status, pending change management, and Change Email modal.
 *
 * @param {object} props
 * @param {object|null} props.currentUser - Authenticated user document.
 * @param {boolean} props.mustRotatePw - Disables changes during forced password rotation.
 * @param {() => Promise<object|null>} props.refreshUser - Fallback AuthContext refresh callback.
 * @param {(user: object) => void} [props.setCurrentUser] - Updates AuthContext user directly.
 * @returns {React.ReactElement}
 */
export const ProfileEmailSection = ({
  currentUser,
  mustRotatePw = false,
  refreshUser,
  setCurrentUser,
}) => {
  const { lang, t, tServer } = useLanguage();
  const { addToast } = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);
  const actions = useEmailChangeActions({ setCurrentUser, refreshUser, t, addToast });

  const hasGoogleLinked = Boolean(currentUser?.hasGoogleLinked);
  const isPasswordless = currentUser?.hasPassword === false;
  const hasPending = Boolean(currentUser?.pendingEmail);
  const canOpenDialog = !mustRotatePw && !hasGoogleLinked && !isPasswordless;

  return (
    <section
      aria-labelledby="profile-email-heading"
      className="rounded-md border border-mountain bg-surface p-6 shadow-[var(--shadow-sheet-sm)] sm:p-7 lg:col-span-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="profile-email-heading" className="font-display text-lg font-semibold text-ink">
            {t('profile.emailSectionTitle')}
          </h2>
          <p className="mt-1 text-xs text-ink-secondary">{t('profile.emailSectionSubtitle')}</p>
        </div>
        <Badge variant={hasPending ? 'warning' : 'success'}>
          {hasPending ? t('profile.pendingEmailBadge') : t('profile.verifiedBadge')}
        </Badge>
      </div>

      <EmailSectionAlerts
        actions={actions}
        hasGoogleLinked={hasGoogleLinked}
        isPasswordless={isPasswordless}
        t={t}
        tServer={tServer}
      />

      <div className="mt-5 rounded-sm border border-mountain bg-recessed/50 p-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-mountain bg-surface text-cobalt-ink">
            <EnvelopeSimple size={20} weight="duotone" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-ink-secondary">{t('profile.currentEmailLabel')}</p>
            <p dir="ltr" className="mt-0.5 truncate font-mono text-sm font-semibold text-ink text-start">
              {currentUser?.email || '—'}
            </p>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          disabled={!canOpenDialog}
          onClick={() => setDialogOpen(true)}
          className="mt-4 w-full"
        >
          <EnvelopeSimple size={16} weight="bold" aria-hidden="true" />
          {t('profile.changeEmailBtn')}
        </Button>
      </div>

      {hasPending && (
        <PendingEmailBanner
          pendingEmail={currentUser.pendingEmail}
          pendingExpire={currentUser.pendingEmailExpire}
          resending={actions.resending}
          cancelling={actions.cancelling}
          disabled={mustRotatePw}
          lang={lang}
          onResend={actions.handleResend}
          onCancel={actions.handleCancel}
          t={t}
        />
      )}

      <ChangeEmailDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        currentEmail={currentUser?.email || ''}
        onRequested={actions.handleRequested}
        t={t}
        tServer={tServer}
      />
    </section>
  );
};
