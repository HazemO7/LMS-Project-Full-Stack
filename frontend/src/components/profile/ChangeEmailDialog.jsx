/**
 * @file Scrollable modal dialog for requesting a verified account email change.
 */
import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { usersAPI } from '@/services/api';
import { AlertBanner } from '@/components/ui/AlertBanner';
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
import { getErrorMessage, isSameSession, readSessionToken } from './profileSession';

const EMAIL_CHANGE_FIELD_MAP = {
  newEmail: 'change-email-input',
  currentPassword: 'change-email-password',
};

const EMAIL_PATTERN = /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;

const normalizeEmail = (value) => String(value || '').trim().toLowerCase();

const isDifferentEmail = (rawValue, currentEmail, t) => {
  const next = normalizeEmail(rawValue);
  if (!next) return true;
  return next !== normalizeEmail(currentEmail) || t('profile.newEmailSame');
};

const useChangeEmailForm = ({ onOpenChange, onRequested }) => {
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

  const closeDialog = (nextOpen) => {
    if (!nextOpen && submitting) return;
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
      closeDialog(false);
    } catch (err) {
      if (isSameSession(tokenSnapshot)) {
        setDialogError(getErrorMessage(err, 'Failed to request email change'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return {
    submitting,
    dialogError,
    setDialogError,
    register,
    handleSubmit,
    errors,
    submitCount,
    closeDialog,
    onSubmit,
  };
};

/**
 * Renders the Change Email dialog with password confirmation and inline validation.
 */
export const ChangeEmailDialog = ({ open, onOpenChange, currentEmail, onRequested, t, tServer }) => {
  const {
    submitting,
    dialogError,
    setDialogError,
    register,
    handleSubmit,
    errors,
    submitCount,
    closeDialog,
    onSubmit,
  } = useChangeEmailForm({ onOpenChange, onRequested });

  return (
    <Dialog open={open} onOpenChange={closeDialog}>
      <DialogContent
        showClose={!submitting}
        closeLabel={t('common.close')}
        className="flex max-h-[calc(100vh-2rem)] flex-col"
      >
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
            <FormErrorSummary errors={errors} submitCount={submitCount} fieldMap={EMAIL_CHANGE_FIELD_MAP} />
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
            <Button type="button" variant="outline" disabled={submitting} onClick={() => closeDialog(false)}>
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
