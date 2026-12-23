/**
 * @file Forgot Password page for route `/forgot-password` (public, exempt from forced rotation).
 * Sends password-reset email requests with account-enumeration-safe feedback.
 */

import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { ArrowLeft, EnvelopeOpen, PaperPlaneTilt } from '@phosphor-icons/react';
import { authAPI } from '../services/api';
import { useLanguage } from '../context/LanguageContext';
import { AuthShell } from '../components/AuthShell';
import { AlertBanner } from '../components/ui/AlertBanner';
import { Button } from '../components/ui/button';
import { FormErrorSummary } from '../components/ui/FormErrorSummary';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';

/**
 * Renders the email request form for initiating a password reset.
 * @param {Object} props
 * @param {Function} props.register - React Hook Form register helper.
 * @param {Object} props.errors - React Hook Form errors map.
 * @param {boolean} props.loading - Whether a reset email request is pending.
 * @param {Function} props.onSubmit - Form submit handler.
 * @param {Function} props.t - Translation function.
 * @returns {JSX.Element} Forgot password form.
 */
const ForgotPasswordForm = ({ register, errors, loading, onSubmit, t }) => (
  <form onSubmit={onSubmit} noValidate className="space-y-5">
    <div>
      <Label htmlFor="forgot-email" className="mb-1.5">
        {t('auth.emailLabel')}
      </Label>
      <Input
        id="forgot-email"
        type="email"
        dir="ltr"
        autoComplete="email"
        placeholder={t('auth.emailPlaceholder')}
        disabled={loading}
        aria-invalid={Boolean(errors.email)}
        aria-describedby={errors.email ? 'forgot-email-error' : undefined}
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
        <p id="forgot-email-error" className="mt-1.5 text-xs font-medium text-danger">
          {errors.email.message}
        </p>
      )}
    </div>

    <Button
      type="submit"
      id="forgot-submit-btn"
      size="lg"
      disabled={loading}
      className="w-full"
    >
      <PaperPlaneTilt size={18} weight="bold" aria-hidden="true" className="rtl:-scale-x-100" />
      {loading ? t('forgot.submitting') : t('forgot.submit')}
    </Button>

    <p className="text-center text-sm text-ink-secondary">
      {t('forgot.remembered')}{' '}
      <Link
        to="/login"
        className="inline-flex min-h-11 items-center rounded-xs px-1 font-semibold text-valley-ink underline-offset-4 transition-colors hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-valley-ink sm:min-h-9"
      >
        {t('forgot.backSignIn')}
      </Link>
    </p>
  </form>
);

/**
 * Renders the confirmation card shown after a reset email request succeeds.
 * @param {Object} props
 * @param {Function} props.t - Translation function.
 * @returns {JSX.Element} Check-your-inbox confirmation state.
 */
const ForgotPasswordSentCard = ({ t }) => (
  <div className="rounded-sm bg-recessed p-6 text-center">
    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-sm border border-success-border bg-success-bg text-success">
      <EnvelopeOpen size={24} weight="duotone" aria-hidden="true" />
    </div>
    <h2 className="mt-4 font-display text-lg font-semibold text-ink">
      {t('forgot.inboxTitle')}
    </h2>
    <p className="mt-2 text-sm text-ink-secondary">
      {t('forgot.inboxBodyPrefix')} <strong className="font-semibold text-ink">{t('forgot.inboxDuration')}</strong>{' '}
      {t('forgot.inboxBodySuffix')}
    </p>
    <p className="mt-2 text-xs text-ink-muted">{t('forgot.inboxSpam')}</p>
    <Button asChild variant="outline" className="mt-6">
      <Link to="/login">
        <ArrowLeft size={16} aria-hidden="true" className="rtl:rotate-180" />
        {t('forgot.backSignIn')}
      </Link>
    </Button>
  </div>
);

/**
 * Renders the Forgot Password page inside AuthShell.
 * @returns {JSX.Element} Forgot Password page layout.
 */
export const ForgotPassword = () => {
  const { t, tServer } = useLanguage();
  const {
    register,
    handleSubmit,
    formState: { errors, submitCount },
  // Disable auto-focus so FormErrorSummary owns error navigation and focus placement.
  } = useForm({ mode: 'onTouched', shouldFocusError: false });

  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

  const onSubmit = async (data) => {
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      const res = await authAPI.forgotPassword(data.email.trim());
      // Keep fallback message account-agnostic so callers cannot enumerate registered emails.
      setSuccess(
        res.message || 'If an account exists, a password reset email has been sent.'
      );
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title={t('forgot.title')}
      subtitle={t('forgot.subtitle')}
      asideTitle={t('forgot.asideTitle')}
      asideBody={t('forgot.asideBody')}
      asidePoints={[t('forgot.aside1'), t('forgot.aside2')]}
    >
      <div className="mb-5 space-y-4 empty:hidden">
        {success && <AlertBanner variant="success">{tServer(success)}</AlertBanner>}
        {error && (
          <AlertBanner variant="error" onDismiss={() => setError('')}>
            {tServer(error)}
          </AlertBanner>
        )}
        <FormErrorSummary
          errors={errors}
          submitCount={submitCount}
          fieldMap={{ email: 'forgot-email' }}
        />
      </div>

      {success ? (
        <ForgotPasswordSentCard t={t} />
      ) : (
        <ForgotPasswordForm
          register={register}
          errors={errors}
          loading={loading}
          onSubmit={handleSubmit(onSubmit)}
          t={t}
        />
      )}
    </AuthShell>
  );
};
