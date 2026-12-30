/**
 * @file Dedicated account email verification section with Change Email modal,
 * Google-link guard, pending status banner, resend cooldown, and cancel control.
 */
import React, { useEffect, useState } from 'react';
import { ArrowClockwise, EnvelopeSimple, X } from '@phosphor-icons/react';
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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChangeEmailDialog } from './ChangeEmailDialog';
import { applyUserSync, isSameSession, runSessionMutation } from './profileSession';

const RESEND_COOLDOWN_MS = 60 * 1000;

const calcCooldownSeconds = (requestedAt, nowMs) => {
  if (!requestedAt) return 0;
  const endMs = new Date(requestedAt).getTime() + RESEND_COOLDOWN_MS;
  if (Number.isNaN(endMs) || endMs <= nowMs) return 0;
  return Math.min(60, Math.ceil((endMs - nowMs) / 1000));
};

const useResendCooldown = (requestedAt) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const remaining = calcCooldownSeconds(requestedAt, nowMs);

  useEffect(() => {
    if (!requestedAt) return undefined;
    const endMs = new Date(requestedAt).getTime() + RESEND_COOLDOWN_MS;
    if (Number.isNaN(endMs) || endMs <= Date.now()) return undefined;
    const id = setInterval(() => {
      const next = Date.now();
      setNowMs(next);
      if (next >= endMs) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [requestedAt]);

  return remaining;
};

const canRequestEmailChange = (mustRotatePw, hasGoogleLinked, isPasswordless) => {
  if (mustRotatePw || hasGoogleLinked) return false;
  return !isPasswordless;
};

const formatExpiryTime = (rawDate, lang) => {
  if (!rawDate) return '';
  const date = new Date(rawDate);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
};

const CancelEmailChangeDialog = ({ disabled, cancelling, onConfirm, t }) => (
  <AlertDialog>
    <AlertDialogTrigger asChild>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={disabled}
        className="text-danger hover:bg-danger-bg hover:text-danger"
      >
        <X size={14} weight="bold" aria-hidden="true" />
        {cancelling ? t('profile.cancellingEmailChange') : t('profile.cancelEmailChangeBtn')}
      </Button>
    </AlertDialogTrigger>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{t('profile.cancelEmailDialogTitle')}</AlertDialogTitle>
        <AlertDialogDescription>{t('profile.cancelEmailDialogBody')}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
        <AlertDialogAction onClick={onConfirm}>{t('profile.cancelEmailConfirmBtn')}</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
);

const getResendLabel = (busyMode, cooldownSeconds, t) => {
  if (busyMode === 'resending') return t('profile.resendingVerification');
  if (cooldownSeconds > 0) return t('profile.resendCooldownBtn', { seconds: cooldownSeconds });
  return t('profile.resendVerificationBtn');
};

const PendingEmailBanner = ({
  pendingEmail,
  pendingExpire,
  requestedAt,
  busyMode,
  disabled,
  lang,
  onResend,
  onCancel,
  t,
}) => {
  const cooldownSeconds = useResendCooldown(requestedAt);
  const locked = disabled || busyMode !== 'idle';
  return (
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
          disabled={locked || cooldownSeconds > 0}
          onClick={onResend}
          className="bg-surface"
        >
          <ArrowClockwise size={14} weight="bold" aria-hidden="true" />
          {getResendLabel(busyMode, cooldownSeconds, t)}
        </Button>
        <CancelEmailChangeDialog
          disabled={locked}
          cancelling={busyMode === 'cancelling'}
          onConfirm={onCancel}
          t={t}
        />
      </div>
    </AlertBanner>
  );
};

const CurrentEmailCard = ({ email, canOpenDialog, onOpenDialog, t }) => (
  <div className="mt-5 rounded-sm border border-mountain bg-recessed/50 p-4">
    <div className="flex items-start gap-3">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-mountain bg-surface text-cobalt-ink">
        <EnvelopeSimple size={20} weight="duotone" aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-ink-secondary">{t('profile.currentEmailLabel')}</p>
        <p className="mt-0.5 break-all font-mono text-sm font-semibold text-ink text-start">
          <bdi dir="ltr">{email || '—'}</bdi>
        </p>
      </div>
    </div>
    <Button type="button" variant="outline" disabled={!canOpenDialog} onClick={onOpenDialog} className="mt-4 w-full">
      <EnvelopeSimple size={16} weight="bold" aria-hidden="true" />
      {t('profile.changeEmailBtn')}
    </Button>
  </div>
);

const EmailSectionAlerts = ({ error, infoMsg, onClearError, onClearInfo, hasGoogleLinked, isPasswordless, t, tServer }) => (
  <div className="mt-4 space-y-3 empty:hidden">
    {error && <AlertBanner variant="error" onDismiss={onClearError}>{tServer(error)}</AlertBanner>}
    {infoMsg && <AlertBanner variant="info" onDismiss={onClearInfo}>{infoMsg}</AlertBanner>}
    {hasGoogleLinked && (
      <AlertBanner variant="info">
        {isPasswordless ? t('profile.googleEmailGuardPasswordless') : t('profile.googleEmailGuard')}
      </AlertBanner>
    )}
  </div>
);

const useEmailChangeActions = ({ setCurrentUser, refreshUser, t, addToast }) => {
  const [busyMode, setBusyMode] = useState('idle');
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const notifySent = (res) => {
    setInfoMsg(res?.emailDeliveryMocked ? t('profile.emailVerificationMockNote') : t('profile.emailVerificationSent'));
    addToast(t('profile.emailVerificationSent'), 'success');
  };

  const runAction = (mode, actionFn, onSuccess, fallbackError) =>
    runSessionMutation({
      actionFn,
      setCurrentUser,
      refreshUser,
      onStart: () => {
        setError('');
        setInfoMsg('');
        setBusyMode(mode);
      },
      onSuccess,
      onError: setError,
      onFinish: () => setBusyMode('idle'),
      fallbackError,
    });

  const handleRequested = async (res, tokenSnapshot) => {
    setError('');
    await applyUserSync(res, setCurrentUser, refreshUser, tokenSnapshot);
    if (!isSameSession(tokenSnapshot)) return;
    notifySent(res);
  };

  const handleResend = () => runAction('resending', usersAPI.resendEmailChange, notifySent, 'Failed to resend verification email');
  const handleCancel = () =>
    runAction('cancelling', usersAPI.cancelEmailChange, () => addToast(t('profile.emailChangeCancelled'), 'success'), 'Failed to cancel pending email change');

  return { busyMode, error, setError, infoMsg, setInfoMsg, handleRequested, handleResend, handleCancel };
};

/**
 * Displays the user's verified email status, pending change management, and Change Email modal.
 */
export const ProfileEmailSection = ({ currentUser, mustRotatePw = false, refreshUser, setCurrentUser }) => {
  const { lang, t, tServer } = useLanguage();
  const { addToast } = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);
  const actions = useEmailChangeActions({ setCurrentUser, refreshUser, t, addToast });

  const {
    email = '',
    hasGoogleLinked,
    hasPassword,
    pendingEmail,
    pendingEmailExpire,
    pendingEmailRequestedAt,
  } = currentUser || {};
  const googleLinked = Boolean(hasGoogleLinked);
  const isPasswordless = hasPassword === false;
  const hasPending = Boolean(pendingEmail);

  return (
    <section
      aria-labelledby="profile-email-heading"
      className="min-w-0 rounded-md border border-mountain bg-surface p-6 shadow-[var(--shadow-sheet-sm)] sm:p-7 lg:col-span-6"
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
        error={actions.error}
        infoMsg={actions.infoMsg}
        onClearError={() => actions.setError('')}
        onClearInfo={() => actions.setInfoMsg('')}
        hasGoogleLinked={googleLinked}
        isPasswordless={isPasswordless}
        t={t}
        tServer={tServer}
      />

      <CurrentEmailCard
        email={email}
        canOpenDialog={canRequestEmailChange(mustRotatePw, googleLinked, isPasswordless)}
        onOpenDialog={() => setDialogOpen(true)}
        t={t}
      />

      {hasPending && (
        <PendingEmailBanner
          pendingEmail={pendingEmail}
          pendingExpire={pendingEmailExpire}
          requestedAt={pendingEmailRequestedAt}
          busyMode={actions.busyMode}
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
        currentEmail={email}
        onRequested={actions.handleRequested}
        t={t}
        tServer={tServer}
      />
    </section>
  );
};
