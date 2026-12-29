/**
 * @file Login page for route `/login` (public access).
 * Authenticates users, preserves post-redirect destinations, and surfaces lockout/attempt warnings.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { SignIn } from '@phosphor-icons/react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { authAPI } from '../services/api';
import { AuthShell } from '../components/AuthShell';
import { GoogleSignInButton } from '../components/auth/GoogleSignInButton';
import { AlertBanner } from '../components/ui/AlertBanner';
import { Button } from '../components/ui/button';
import { FormErrorSummary } from '../components/ui/FormErrorSummary';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { PasswordInput } from '../components/ui/PasswordInput';

const LOGIN_FIELD_MAP = { email: 'login-email', password: 'login-password' };
const EMAIL_PATTERN = /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;

const clearLogoutMarker = () => {
  try {
    sessionStorage.removeItem('foundry_just_logged_out');
  } catch {
    // Ignore restricted storage environments.
  }
};

const formatRemainingTime = (lockedUntil) => {
  const difference = new Date(lockedUntil).getTime() - Date.now();
  if (difference <= 0) return null;
  const minutes = Math.floor((difference / 1000 / 60) % 60);
  const seconds = Math.floor((difference / 1000) % 60);
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
};

const useLockoutCountdown = (lockedUntil, onExpire) => {
  const [countdown, setCountdown] = useState('');

  useEffect(() => {
    if (!lockedUntil) return undefined;
    const update = () => {
      const next = formatRemainingTime(lockedUntil);
      if (!next) {
        setCountdown('');
        onExpire();
        return;
      }
      setCountdown(next);
    };
    const initialTimer = setTimeout(update, 0);
    const interval = setInterval(update, 1000);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [lockedUntil, onExpire]);

  return lockedUntil ? countdown : '';
};

const isAttemptedPasswordFailure = (err, includeAttempts) => {
  if (!includeAttempts) return false;
  return err.status === 401 && err.remainingAttempts !== undefined;
};

const applyAuthError = (err, setters, fallbackMessage, includeAttempts) => {
  setters.setError(err.message || fallbackMessage);
  if (isAttemptedPasswordFailure(err, includeAttempts)) {
    setters.setRemainingAttempts(err.remainingAttempts);
  }
  if (err.status === 423 && err.lockedUntil) {
    setters.setLockedUntil(err.lockedUntil);
  }
};

const useLoginActions = ({ fromPath, loginUser, navigate }) => {
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [remainingAttempts, setRemainingAttempts] = useState(null);
  const [lockedUntil, setLockedUntil] = useState(null);

  const handleLockoutExpire = useCallback(() => {
    setLockedUntil(null);
    setError('');
  }, []);

  const runSignIn = async (requestFn, fallbackMessage, includeAttempts) => {
    setError('');
    setRemainingAttempts(null);
    setLoading(true);
    try {
      const res = await requestFn();
      loginUser(res.token);
      navigate(fromPath, { replace: true });
    } catch (err) {
      applyAuthError(err, { setError, setRemainingAttempts, setLockedUntil }, fallbackMessage, includeAttempts);
    } finally {
      setLoading(false);
    }
  };

  return {
    error,
    setError,
    loading,
    remainingAttempts,
    lockedUntil,
    handleLockoutExpire,
    onSubmit: (data) => runSignIn(() => authAPI.login(data), 'Login failed', true),
    handleGoogleCredential: (credential) =>
      runSignIn(() => authAPI.googleLogin(credential), 'Google sign-in failed', false),
  };
};

const AttemptWarning = ({ remainingAttempts, t }) => {
  if (remainingAttempts === null) return null;
  const label =
    remainingAttempts === 1
      ? t('login.attemptRemainingOne')
      : t('login.attemptsRemaining', { count: remainingAttempts });
  return <span className="mt-1 block text-xs font-medium tabular-nums">{label}</span>;
};

const shouldShowRedirectNotice = (flags) => {
  if (!flags.redirectedFromProtected) return false;
  if (flags.justRegistered) return false;
  return !flags.passwordChanged;
};

const LoginStatusBanners = ({ flags, error, remainingAttempts, lockedUntil, countdown, errors, submitCount, onDismissError, t, tServer }) => {
  const showRedirectNotice = shouldShowRedirectNotice(flags);
  return (
    <div className="mb-5 space-y-4 empty:hidden">
      {flags.justRegistered && <AlertBanner variant="success">{t('login.justRegistered')}</AlertBanner>}
      {flags.passwordChanged && <AlertBanner variant="success">{t('login.passwordChanged')}</AlertBanner>}
      {showRedirectNotice && <AlertBanner variant="info">{t('login.redirected')}</AlertBanner>}
      {error && !lockedUntil && (
        <AlertBanner variant="error" onDismiss={onDismissError}>
          <span>{tServer(error)}</span>
          <AttemptWarning remainingAttempts={remainingAttempts} t={t} />
        </AlertBanner>
      )}
      {lockedUntil && (
        <AlertBanner variant="warning">
          <p className="font-semibold">{t('login.lockedTitle')}</p>
          <p className="mt-0.5">
            {t('login.lockedBody')}{' '}
            <span dir="ltr" className="font-mono-tabular font-semibold">
              {countdown}
            </span>
            .
          </p>
        </AlertBanner>
      )}
      <FormErrorSummary errors={errors} submitCount={submitCount} fieldMap={LOGIN_FIELD_MAP} />
    </div>
  );
};

const LoginCredentialsForm = ({ register, errors, loading, isLocked, onSubmit, t }) => (
  <form onSubmit={onSubmit} noValidate className="space-y-5">
    <div>
      <Label htmlFor="login-email" className="mb-1.5">
        {t('auth.emailLabel')}
      </Label>
      <Input
        id="login-email"
        type="email"
        dir="ltr"
        autoComplete="email"
        placeholder={t('auth.emailPlaceholder')}
        disabled={loading}
        aria-invalid={Boolean(errors.email)}
        aria-describedby={errors.email ? 'login-email-error' : undefined}
        className="text-start rtl:placeholder:text-right"
        {...register('email', {
          required: t('auth.emailRequired'),
          pattern: { value: EMAIL_PATTERN, message: t('auth.emailInvalid') },
        })}
      />
      {errors.email && (
        <p id="login-email-error" className="mt-1.5 text-xs font-medium text-danger">
          {errors.email.message}
        </p>
      )}
    </div>

    <PasswordInput
      id="login-password"
      label={t('auth.passwordLabel')}
      labelExtra={
        <Link
          to="/forgot-password"
          className="inline-flex min-h-11 items-center rounded-xs px-1 text-xs font-semibold text-valley-ink transition-colors hover:text-ink hover:underline hover:underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-valley-ink sm:min-h-9"
        >
          {t('login.forgot')}
        </Link>
      }
      autoComplete="current-password"
      placeholder={t('login.passwordPlaceholder')}
      disabled={loading}
      error={errors.password}
      registration={register('password', { required: t('auth.passwordRequired') })}
      showLabel={t('auth.showPassword')}
      hideLabel={t('auth.hidePassword')}
    />

    <Button type="submit" size="lg" disabled={loading || isLocked} className="w-full">
      <SignIn size={18} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
      {loading ? t('login.submitting') : t('login.submit')}
    </Button>

    <p className="text-center text-sm text-ink-secondary">
      {t('login.newUser')}{' '}
      <Link
        to="/register"
        className="inline-flex min-h-11 items-center rounded-xs px-1 font-semibold text-valley-ink underline-offset-4 transition-colors hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-valley-ink sm:min-h-9"
      >
        {t('login.createOne')}
      </Link>
    </p>
  </form>
);

const readLoginRouteState = (state) => ({
  fromPath: state?.from?.pathname || '/courses',
  redirectedFromProtected: Boolean(state?.from),
  justRegistered: Boolean(state?.registered),
  passwordChanged: Boolean(state?.passwordChanged),
});

/**
 * Renders the sign-in form with remaining-attempt feedback and HTTP 423 lockout countdown.
 * @returns {JSX.Element} Login page layout.
 */
export const Login = () => {
  const { loginUser } = useAuth();
  const { t, tServer } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const {
    register,
    handleSubmit,
    formState: { errors, submitCount },
  // Disable auto-focus so FormErrorSummary owns error navigation and focus placement.
  } = useForm({ mode: 'onTouched', shouldFocusError: false });

  const flags = readLoginRouteState(location.state);
  const auth = useLoginActions({ fromPath: flags.fromPath, loginUser, navigate });
  const countdown = useLockoutCountdown(auth.lockedUntil, auth.handleLockoutExpire);
  const isLocked = Boolean(auth.lockedUntil);

  // Clear the logout marker once /login mounts so redirects don't flash a stale protected-route notice.
  useEffect(() => {
    clearLogoutMarker();
  }, []);

  return (
    <AuthShell
      title={t('login.title')}
      subtitle={t('login.subtitle')}
      asideTitle={t('login.asideTitle')}
      asideBody={t('login.asideBody')}
      asidePoints={[t('login.aside1'), t('login.aside2'), t('login.aside3')]}
    >
      <LoginStatusBanners
        flags={flags}
        error={auth.error}
        remainingAttempts={auth.remainingAttempts}
        lockedUntil={auth.lockedUntil}
        countdown={countdown}
        errors={errors}
        submitCount={submitCount}
        onDismissError={() => auth.setError('')}
        t={t}
        tServer={tServer}
      />
      <GoogleSignInButton
        mode="signin"
        showDivider
        disabled={auth.loading || isLocked}
        onCredential={auth.handleGoogleCredential}
        onError={auth.setError}
      />
      <LoginCredentialsForm
        register={register}
        errors={errors}
        loading={auth.loading}
        isLocked={isLocked}
        onSubmit={handleSubmit(auth.onSubmit)}
        t={t}
      />
    </AuthShell>
  );
};
