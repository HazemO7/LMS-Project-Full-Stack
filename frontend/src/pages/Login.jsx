/**
 * @file Login page for route `/login` (public access).
 * Authenticates users, preserves post-redirect destinations, and surfaces lockout/attempt warnings.
 */

import React, { useState, useEffect } from 'react';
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

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [remainingAttempts, setRemainingAttempts] = useState(null);
  const [lockedUntil, setLockedUntil] = useState(null);

  const handleLockoutExpire = React.useCallback(() => {
    setLockedUntil(null);
    setError('');
  }, []);
  const countdown = useLockoutCountdown(lockedUntil, handleLockoutExpire);

  // Navigation state flags forwarded by ProtectedRoute, Register, and Profile password changes.
  const fromPath = location.state?.from?.pathname || '/courses';
  const redirectedFromProtected = Boolean(location.state?.from);
  const justRegistered = Boolean(location.state?.registered);
  const passwordChanged = Boolean(location.state?.passwordChanged);

  // Clear the logout marker once /login mounts so redirects don't flash a stale protected-route notice.
  useEffect(() => {
    clearLogoutMarker();
  }, []);

  const onSubmit = async (data) => {
    setError('');
    setRemainingAttempts(null);
    setLoading(true);
    try {
      const res = await authAPI.login(data);
      loginUser(res.token);
      navigate(fromPath, { replace: true });
    } catch (err) {
      setError(err.message || 'Login failed');
      // Backend returns HTTP 401 with remainingAttempts before locking, and HTTP 423 with lockedUntil.
      if (err.status === 401 && err.remainingAttempts !== undefined) {
        setRemainingAttempts(err.remainingAttempts);
      }
      if (err.status === 423 && err.lockedUntil) {
        setLockedUntil(err.lockedUntil);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleCredential = async (credential) => {
    setError('');
    setRemainingAttempts(null);
    setLoading(true);
    try {
      const res = await authAPI.googleLogin(credential);
      loginUser(res.token);
      navigate(fromPath, { replace: true });
    } catch (err) {
      setError(err.message || 'Google sign-in failed');
      if (err.status === 423 && err.lockedUntil) {
        setLockedUntil(err.lockedUntil);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title={t('login.title')}
      subtitle={t('login.subtitle')}
      asideTitle={t('login.asideTitle')}
      asideBody={t('login.asideBody')}
      asidePoints={[t('login.aside1'), t('login.aside2'), t('login.aside3')]}
    >
      <div className="mb-5 space-y-4 empty:hidden">
        {justRegistered && (
          <AlertBanner variant="success">{t('login.justRegistered')}</AlertBanner>
        )}

        {passwordChanged && (
          <AlertBanner variant="success">{t('login.passwordChanged')}</AlertBanner>
        )}

        {redirectedFromProtected && !justRegistered && !passwordChanged && (
          <AlertBanner variant="info">{t('login.redirected')}</AlertBanner>
        )}

        {error && !lockedUntil && (
          <AlertBanner variant="error" onDismiss={() => setError('')}>
            <span>{tServer(error)}</span>
            {remainingAttempts !== null && (
              <span className="mt-1 block text-xs font-medium tabular-nums">
                {remainingAttempts === 1
                  ? t('login.attemptRemainingOne')
                  : t('login.attemptsRemaining', { count: remainingAttempts })}
              </span>
            )}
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

        <FormErrorSummary
          errors={errors}
          submitCount={submitCount}
          fieldMap={{ email: 'login-email', password: 'login-password' }}
        />
      </div>

      <GoogleSignInButton
        mode="signin"
        showDivider
        disabled={loading || Boolean(lockedUntil)}
        onCredential={handleGoogleCredential}
        onError={setError}
      />

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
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
              pattern: {
                value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
                message: t('auth.emailInvalid'),
              },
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
          registration={register('password', {
            required: t('auth.passwordRequired'),
          })}
          showLabel={t('auth.showPassword')}
          hideLabel={t('auth.hidePassword')}
        />

        <Button
          type="submit"
          size="lg"
          disabled={loading || Boolean(lockedUntil)}
          className="w-full"
        >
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
    </AuthShell>
  );
};
