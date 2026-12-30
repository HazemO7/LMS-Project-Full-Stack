/**
 * @file Profile password change section using React Hook Form, shared password rules,
 * last-updated timestamp metadata, and one-click setup link for Google-only accounts.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { Key, PaperPlaneTilt } from '@phosphor-icons/react';
import { authAPI } from '@/services/api';
import { useLanguage } from '@/context/LanguageContext';
import { getPasswordRules } from '@/utils/passwordRules';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Button } from '@/components/ui/button';
import { FormErrorSummary } from '@/components/ui/FormErrorSummary';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { PasswordStrengthMeter } from '@/components/ui/PasswordStrengthMeter';

const PASSWORD_FIELD_MAP = {
  currentPassword: 'current-password',
  newPassword: 'new-password',
  confirmPassword: 'confirm-new-password',
};

const formatDateLabel = (rawDate, lang) => {
  if (!rawDate) return '';
  const date = new Date(rawDate);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
};

const PasswordStatusAlerts = ({ passwordError, passwordSuccess, errors, submitCount, onDismissError, tServer }) => (
  <div className="mt-4 space-y-3 empty:hidden">
    {passwordError && (
      <AlertBanner variant="error" onDismiss={onDismissError}>
        {tServer(passwordError)}
      </AlertBanner>
    )}
    {passwordSuccess && <AlertBanner variant="success">{passwordSuccess}</AlertBanner>}
    <FormErrorSummary errors={errors} submitCount={submitCount} fieldMap={PASSWORD_FIELD_MAP} />
  </div>
);

const PasswordFieldsForm = ({ onSubmit, register, errors, passwordSaving, watchedNewPassword, mustRotatePw, t }) => (
  <form onSubmit={onSubmit} noValidate className="mt-5 space-y-4">
    <PasswordInput
      id="current-password"
      label={t('profile.currentPw')}
      autoComplete="current-password"
      disabled={passwordSaving}
      error={errors.currentPassword}
      registration={register('currentPassword', { required: t('profile.currentPwRequired') })}
      showLabel={t('auth.showPassword')}
      hideLabel={t('auth.hidePassword')}
    />

    <div className="space-y-3">
      <PasswordInput
        id="new-password"
        label={t('profile.newPw')}
        autoComplete="new-password"
        disabled={passwordSaving}
        error={errors.newPassword}
        registration={register('newPassword', getPasswordRules(t))}
        showLabel={t('auth.showPassword')}
        hideLabel={t('auth.hidePassword')}
      />
      <PasswordStrengthMeter password={watchedNewPassword} />
    </div>

    <PasswordInput
      id="confirm-new-password"
      label={t('profile.confirmPw')}
      autoComplete="new-password"
      disabled={passwordSaving}
      error={errors.confirmPassword}
      registration={register('confirmPassword', {
        required: t('reset.confirmRequired'),
        validate: (v) => v === watchedNewPassword || t('reset.mismatch'),
      })}
      showLabel={t('auth.showPassword')}
      hideLabel={t('auth.hidePassword')}
    />

    <Button
      type="submit"
      variant={mustRotatePw ? 'default' : 'ink'}
      disabled={passwordSaving}
      className="w-full"
    >
      <Key size={16} weight="bold" aria-hidden="true" />
      {passwordSaving ? t('profile.updatingPw') : t('profile.updatePwBtn')}
    </Button>
  </form>
);

const GoogleOnlyPasswordNotice = ({ email, t, tServer }) => {
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [sendError, setSendError] = useState('');

  const handleSendSetupLink = async () => {
    if (!email || sending) return;
    setSending(true);
    setSendError('');
    setSent(false);
    try {
      await authAPI.forgotPassword(email);
      setSent(true);
    } catch (err) {
      setSendError(err?.message || 'Request failed. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mt-5 space-y-4">
      <AlertBanner variant="info">
        <strong className="block font-semibold">{t('profile.noLocalPwTitle')}</strong>
        <span className="mt-0.5 block text-xs">{t('profile.noLocalPwBody')}</span>
      </AlertBanner>
      {sent && <AlertBanner variant="success">{t('profile.setupLinkSent')}</AlertBanner>}
      {sendError && (
        <AlertBanner variant="error" onDismiss={() => setSendError('')}>
          {tServer(sendError)}
        </AlertBanner>
      )}
      <div className="space-y-2">
        <Button
          type="button"
          disabled={!email || sending}
          onClick={handleSendSetupLink}
          className="w-full"
        >
          <PaperPlaneTilt size={16} weight="bold" aria-hidden="true" className="rtl:-scale-x-100" />
          {sending ? t('profile.sendingSetupLink') : t('profile.sendSetupLinkBtn')}
        </Button>
        <Button asChild variant="outline" className="w-full">
          <Link to="/forgot-password">
            <Key size={16} weight="bold" aria-hidden="true" />
            {t('profile.openRecoveryPage')}
          </Link>
        </Button>
      </div>
    </div>
  );
};

/**
 * Renders the password rotation form and handles post-change sign-out and redirect to login.
 *
 * @param {object} props
 * @param {object|null} [props.currentUser] - Authenticated user document.
 * @param {(options?: { skipApi?: boolean }) => void} props.logoutUser - AuthContext logout helper.
 * @param {boolean} [props.mustRotatePw=false] - Promotes this card first on mobile when rotation is forced.
 * @returns {React.ReactElement}
 */
export const ProfilePasswordSection = ({ currentUser = null, logoutUser, mustRotatePw = false }) => {
  const { lang, t, tServer } = useLanguage();
  const navigate = useNavigate();
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const isMountedRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const {
    register,
    handleSubmit,
    watch,
    reset: resetPasswordForm,
    formState: { errors, submitCount },
  // Disable RHF auto-focus so FormErrorSummary owns focus placement on validation failure.
  } = useForm({ mode: 'onTouched', shouldFocusError: false });

  const handlePasswordSubmit = async (data) => {
    setPasswordSaving(true);
    setPasswordError('');
    setPasswordSuccess('');
    try {
      await authAPI.changePassword({ currentPassword: data.currentPassword, newPassword: data.newPassword });
      setPasswordSuccess(t('profile.pwUpdatedMsg'));
      resetPasswordForm();
      setTimeout(() => {
        if (isMountedRef.current) {
          try {
            sessionStorage.setItem('foundry_just_logged_out', 'password_changed');
          } catch {
            // Ignore restricted storage environments.
          }
        }
        // Skip the logout API call because changing the password invalidates the current session server-side.
        logoutUser({ skipApi: true });
        if (isMountedRef.current) {
          navigate('/login', { replace: true, state: { passwordChanged: true } });
        }
      }, 1500);
    } catch (err) {
      setPasswordError(err.message || 'Failed to change password.');
    } finally {
      setPasswordSaving(false);
    }
  };

  const isPasswordless = Boolean(currentUser && currentUser.hasPassword === false);
  const lastChangedLabel = formatDateLabel(currentUser?.passwordChangedAt, lang);

  return (
    <section
      aria-labelledby="profile-password-heading"
      className={`min-w-0 rounded-md border bg-surface p-6 shadow-[var(--shadow-sheet-sm)] sm:p-7 ${
        mustRotatePw
          ? 'border-warning-border ring-1 ring-warning-border'
          : 'border-mountain lg:col-span-6'
      }`}
    >
      <h2 id="profile-password-heading" className="font-display text-lg font-semibold text-ink">
        {t('profile.securityTitle')}
      </h2>
      <p className="mt-1 text-xs text-ink-secondary">{t('profile.securityNote')}</p>
      {lastChangedLabel && !isPasswordless && (
        <p className="mt-2 font-mono-tabular text-[11px] text-ink-muted">
          {t('profile.lastPwChanged', { date: lastChangedLabel })}
        </p>
      )}
      {isPasswordless ? (
        <GoogleOnlyPasswordNotice email={currentUser?.email || ''} t={t} tServer={tServer} />
      ) : (
        <>
          <PasswordStatusAlerts
            passwordError={passwordError}
            passwordSuccess={passwordSuccess}
            errors={errors}
            submitCount={submitCount}
            onDismissError={() => setPasswordError('')}
            tServer={tServer}
          />
          <PasswordFieldsForm
            onSubmit={handleSubmit(handlePasswordSubmit)}
            register={register}
            errors={errors}
            passwordSaving={passwordSaving}
            watchedNewPassword={watch('newPassword', '')}
            mustRotatePw={mustRotatePw}
            t={t}
          />
        </>
      )}
    </section>
  );
};
