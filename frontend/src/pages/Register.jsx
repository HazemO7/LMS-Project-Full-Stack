/**
 * @file Student registration page for route `/register` (public access).
 * Creates a new student account with live password strength checks and redirects to sign in.
 */

import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { UserPlus } from '@phosphor-icons/react';
import { authAPI } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { getPasswordRules } from '../utils/passwordRules';
import { AuthShell } from '../components/AuthShell';
import { GoogleSignInButton } from '../components/auth/GoogleSignInButton';
import { AlertBanner } from '../components/ui/AlertBanner';
import { Button } from '../components/ui/button';
import { FormErrorSummary } from '../components/ui/FormErrorSummary';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { PasswordInput } from '../components/ui/PasswordInput';
import { PasswordStrengthMeter } from '../components/ui/PasswordStrengthMeter';

const REGISTER_FIELD_MAP = {
  name: 'register-name',
  email: 'register-email',
  password: 'register-password',
};
const EMAIL_PATTERN = /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;

const useRegisterActions = ({ loginUser, navigate }) => {
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const runAction = async (actionFn, fallbackMessage) => {
    setError('');
    setLoading(true);
    try {
      await actionFn();
    } catch (err) {
      setError(err.message || fallbackMessage);
    } finally {
      setLoading(false);
    }
  };

  const onSubmit = (data) =>
    runAction(async () => {
      // Trim identity fields while forwarding password verbatim so intentional spaces are preserved.
      await authAPI.register({
        name: data.name.trim(),
        email: data.email.trim(),
        password: data.password,
      });
      // Signal Login to show the confirmation banner instead of auto-authenticating.
      navigate('/login', { state: { registered: true } });
    }, 'Registration failed');

  const handleGoogleCredential = (credential) =>
    runAction(async () => {
      const res = await authAPI.googleLogin(credential);
      loginUser(res.token);
      navigate('/courses', { replace: true });
    }, 'Google sign-in failed');

  return { error, setError, loading, onSubmit, handleGoogleCredential };
};

const RegisterStatusBanners = ({ error, errors, submitCount, onDismissError, tServer }) => (
  <div className="mb-5 space-y-4 empty:hidden">
    {error && (
      <AlertBanner variant="error" onDismiss={onDismissError}>
        {tServer(error)}
      </AlertBanner>
    )}
    <FormErrorSummary errors={errors} submitCount={submitCount} fieldMap={REGISTER_FIELD_MAP} />
  </div>
);

const RegisterFieldsForm = ({ register, errors, loading, watchedPassword, onSubmit, t }) => (
  <form onSubmit={onSubmit} noValidate className="space-y-5">
    <div>
      <Label htmlFor="register-name" className="mb-1.5">
        {t('register.nameLabel')}
      </Label>
      <Input
        id="register-name"
        type="text"
        autoComplete="name"
        placeholder={t('register.namePlaceholder')}
        disabled={loading}
        aria-invalid={Boolean(errors.name)}
        aria-describedby={errors.name ? 'register-name-error' : undefined}
        {...register('name', {
          required: t('register.nameRequired'),
          validate: (value) => value.trim().length >= 3 || t('register.nameMin'),
          maxLength: { value: 50, message: t('register.nameMax') },
        })}
      />
      {errors.name && (
        <p id="register-name-error" className="mt-1.5 text-xs font-medium text-danger">
          {errors.name.message}
        </p>
      )}
    </div>

    <div>
      <Label htmlFor="register-email" className="mb-1.5">
        {t('auth.emailLabel')}
      </Label>
      <Input
        id="register-email"
        type="email"
        dir="ltr"
        autoComplete="email"
        placeholder={t('auth.emailPlaceholder')}
        disabled={loading}
        aria-invalid={Boolean(errors.email)}
        aria-describedby={errors.email ? 'register-email-error' : undefined}
        className="text-start rtl:placeholder:text-right"
        {...register('email', {
          required: t('auth.emailRequired'),
          pattern: { value: EMAIL_PATTERN, message: t('auth.emailInvalid') },
        })}
      />
      {errors.email && (
        <p id="register-email-error" className="mt-1.5 text-xs font-medium text-danger">
          {errors.email.message}
        </p>
      )}
    </div>

    <div>
      <PasswordInput
        id="register-password"
        label={t('auth.passwordLabel')}
        autoComplete="new-password"
        placeholder={t('register.passwordPlaceholder')}
        disabled={loading}
        error={errors.password}
        registration={register('password', getPasswordRules(t))}
        showLabel={t('auth.showPassword')}
        hideLabel={t('auth.hidePassword')}
      />
      <div className="mt-3">
        <PasswordStrengthMeter password={watchedPassword} />
      </div>
    </div>

    <Button type="submit" size="lg" disabled={loading} className="w-full">
      <UserPlus size={18} weight="bold" aria-hidden="true" />
      {loading ? t('register.submitting') : t('register.submit')}
    </Button>

    <p className="text-center text-sm text-ink-secondary">
      {t('register.hasAccount')}{' '}
      <Link
        to="/login"
        className="inline-flex min-h-11 items-center rounded-xs px-1 font-semibold text-valley-ink underline-offset-4 transition-colors hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-valley-ink sm:min-h-9"
      >
        {t('register.signInLink')}
      </Link>
    </p>
  </form>
);

/**
 * Renders the student registration form inside AuthShell.
 * @returns {JSX.Element} Register page layout.
 */
export const Register = () => {
  const navigate = useNavigate();
  const { loginUser } = useAuth();
  const { t, tServer } = useLanguage();
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, submitCount },
  // Disable auto-focus so FormErrorSummary owns error navigation and focus placement.
  } = useForm({ mode: 'onTouched', shouldFocusError: false });

  const actions = useRegisterActions({ loginUser, navigate });

  return (
    <AuthShell
      title={t('register.title')}
      subtitle={t('register.subtitle')}
      asideTitle={t('register.asideTitle')}
      asideBody={t('register.asideBody')}
      asidePoints={[t('register.aside1'), t('register.aside2'), t('register.aside3')]}
    >
      <RegisterStatusBanners
        error={actions.error}
        errors={errors}
        submitCount={submitCount}
        onDismissError={() => actions.setError('')}
        tServer={tServer}
      />
      <GoogleSignInButton
        mode="signup"
        showDivider
        disabled={actions.loading}
        onCredential={actions.handleGoogleCredential}
        onError={actions.setError}
      />
      <RegisterFieldsForm
        register={register}
        errors={errors}
        loading={actions.loading}
        watchedPassword={watch('password', '')}
        onSubmit={handleSubmit(actions.onSubmit)}
        t={t}
      />
    </AuthShell>
  );
};
