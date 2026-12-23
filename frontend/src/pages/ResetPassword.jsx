/**
 * @file Reset Password page for route `/reset-password/:token` (public, exempt from forced rotation).
 * Consumes a URL reset token to set a new password and redirects back to `/login`.
 */

import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { ArrowLeft, Key } from '@phosphor-icons/react';
import { authAPI } from '../services/api';
import { useLanguage } from '../context/LanguageContext';
import { getPasswordRules } from '../utils/passwordRules';
import { AuthShell } from '../components/AuthShell';
import { AlertBanner } from '../components/ui/AlertBanner';
import { Button } from '../components/ui/button';
import { FormErrorSummary } from '../components/ui/FormErrorSummary';
import { PasswordInput } from '../components/ui/PasswordInput';
import { PasswordStrengthMeter } from '../components/ui/PasswordStrengthMeter';

/**
 * Renders the token-based password reset form with strength meter and confirmation match.
 * @returns {JSX.Element} Reset Password page layout.
 */
export const ResetPassword = () => {
  const { token } = useParams();
  const navigate = useNavigate();
  const { t, tServer } = useLanguage();
  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, submitCount },
  // Disable auto-focus so FormErrorSummary owns error navigation and focus placement.
  } = useForm({ mode: 'onTouched', shouldFocusError: false });

  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

  const watchedPassword = watch('password', '');

  const onSubmit = async (data) => {
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      const res = await authAPI.resetPassword(token, data.password);
      setSuccess(res.message || 'Password reset successfully.');
      reset();
      // Delay redirect briefly so the user can read the confirmation banner first.
      setTimeout(() => navigate('/login'), 2000);
    } catch (err) {
      // Messages containing "invalid" or "expired" surface a /forgot-password recovery link below.
      setError(
        err.message || 'Password reset failed. The link may be invalid or expired.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title={t('reset.title')}
      subtitle={t('reset.subtitle')}
      asideTitle={t('reset.asideTitle')}
      asideBody={t('reset.asideBody')}
    >
      <div className="mb-5 space-y-4 empty:hidden">
        {success && (
          <AlertBanner variant="success">
            <p>{tServer(success)}</p>
            <p className="mt-1 text-xs">{t('reset.redirecting')}</p>
          </AlertBanner>
        )}

        {error && (
          <AlertBanner variant="error" onDismiss={() => setError('')}>
            <p>{tServer(error)}</p>
            {(error.toLowerCase().includes('invalid') ||
              error.toLowerCase().includes('expired')) && (
              <Link
                to="/forgot-password"
                className="mt-1.5 inline-flex min-h-9 items-center rounded-xs text-xs font-semibold underline underline-offset-2 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-valley-ink"
              >
                {t('reset.requestAnother')}
              </Link>
            )}
          </AlertBanner>
        )}

        <FormErrorSummary
          errors={errors}
          submitCount={submitCount}
          fieldMap={{
            password: 'reset-password',
            confirmPassword: 'reset-confirm-password',
          }}
        />
      </div>

      {!success ? (
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
          <div className="space-y-3">
            <PasswordInput
              id="reset-password"
              label={t('reset.newLabel')}
              autoComplete="new-password"
              placeholder={t('reset.newPlaceholder')}
              disabled={loading}
              error={errors.password}
              registration={register('password', getPasswordRules(t))}
              showLabel={t('auth.showPassword')}
              hideLabel={t('auth.hidePassword')}
            />
            <PasswordStrengthMeter password={watchedPassword} />
          </div>

          <PasswordInput
            id="reset-confirm-password"
            label={t('reset.confirmLabel')}
            autoComplete="new-password"
            placeholder={t('reset.confirmPlaceholder')}
            disabled={loading}
            error={errors.confirmPassword}
            registration={register('confirmPassword', {
              required: t('reset.confirmRequired'),
              validate: (v) => v === watchedPassword || t('reset.mismatch'),
            })}
            showLabel={t('auth.showPassword')}
            hideLabel={t('auth.hidePassword')}
          />

          <Button
            type="submit"
            id="reset-submit-btn"
            size="lg"
            disabled={loading}
            className="w-full"
          >
            <Key size={18} weight="bold" aria-hidden="true" />
            {loading ? t('reset.submitting') : t('reset.submit')}
          </Button>

          <div className="text-center">
            <Link
              to="/login"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xs px-2 text-sm font-medium text-ink-secondary transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-valley-ink sm:min-h-9"
            >
              <ArrowLeft size={14} aria-hidden="true" className="rtl:rotate-180" />
              {t('forgot.backSignIn')}
            </Link>
          </div>
        </form>
      ) : (
        <div>
          <Button asChild variant="outline">
            <Link to="/login">
              <ArrowLeft size={16} aria-hidden="true" className="rtl:rotate-180" />
              {t('reset.goSignIn')}
            </Link>
          </Button>
        </div>
      )}
    </AuthShell>
  );
};
