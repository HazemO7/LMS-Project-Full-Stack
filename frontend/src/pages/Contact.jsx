/**
 * @file Contact page for route `/contact` (public access).
 * Airy architectural header above elevated support info and preview inquiry form cards.
 */
import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { EnvelopeSimple, PaperPlaneTilt } from '@phosphor-icons/react';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/context/ToastContext';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Button } from '@/components/ui/button';
import { FormErrorSummary } from '@/components/ui/FormErrorSummary';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

const ContactInfoColumn = ({ t }) => (
  <aside className="rounded-md border border-mountain bg-surface p-5 shadow-[var(--shadow-sheet-sm)] sm:p-6 lg:col-span-5">
    <div className="flex items-center gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm bg-cobalt-soft text-cobalt-ink">
        <EnvelopeSimple size={20} weight="duotone" aria-hidden="true" />
      </span>
      <h2 className="font-display text-base font-bold text-ink">{t('contact.supportTitle')}</h2>
    </div>
    <p className="mt-4 max-w-[46ch] text-sm leading-relaxed text-ink-secondary">
      {t('contact.supportBody')}
    </p>
  </aside>
);

const ContactField = ({ id, errorId, label, error, children }) => (
  <div className="space-y-1.5">
    <Label htmlFor={id}>{label}</Label>
    {children}
    {error && (
      <p id={errorId} className="text-xs font-medium text-danger">
        {error.message}
      </p>
    )}
  </div>
);

const ContactFormBody = ({ register, errors, onSubmit, t }) => (
  <form onSubmit={onSubmit} noValidate className="mt-4 space-y-5">
    <div className="grid gap-5 sm:grid-cols-2">
      <ContactField
        id="contact-name"
        errorId="contact-name-error"
        label={t('contact.nameLabel')}
        error={errors.name}
      >
        <Input
          id="contact-name"
          type="text"
          required
          placeholder={t('contact.namePlaceholder')}
          aria-invalid={Boolean(errors.name)}
          aria-describedby={errors.name ? 'contact-name-error' : undefined}
          {...register('name', { required: t('register.nameRequired') })}
        />
      </ContactField>

      <ContactField
        id="contact-email"
        errorId="contact-email-error"
        label={t('contact.emailLabel')}
        error={errors.email}
      >
        <Input
          id="contact-email"
          type="email"
          dir="ltr"
          required
          placeholder={t('contact.emailPlaceholder')}
          aria-invalid={Boolean(errors.email)}
          aria-describedby={errors.email ? 'contact-email-error' : undefined}
          className="text-start rtl:placeholder:text-right"
          {...register('email', {
            required: t('auth.emailRequired'),
            pattern: {
              value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
              message: t('auth.emailInvalid'),
            },
          })}
        />
      </ContactField>
    </div>

    <ContactField
      id="contact-message"
      errorId="contact-message-error"
      label={t('contact.messageLabel')}
      error={errors.message}
    >
      <Textarea
        id="contact-message"
        rows={5}
        required
        placeholder={t('contact.messagePlaceholder')}
        aria-invalid={Boolean(errors.message)}
        aria-describedby={errors.message ? 'contact-message-error' : undefined}
        {...register('message', { required: t('contact.messageRequired') })}
      />
    </ContactField>

    <Button type="submit" size="lg" className="w-full">
      <PaperPlaneTilt
        size={16}
        weight="bold"
        aria-hidden="true"
        className="rtl:-scale-x-100"
      />
      {t('contact.sendBtn')}
    </Button>

    <p className="text-center text-xs text-ink-muted">{t('contact.previewNotice')}</p>
  </form>
);

export const Contact = () => {
  const { t } = useLanguage();
  const { addToast } = useToast();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, submitCount },
  // Disable auto-focus so FormErrorSummary owns error navigation and focus placement.
  } = useForm({ mode: 'onTouched', shouldFocusError: false });
  const [submitted, setSubmitted] = useState(false);

  // Preview-only handler: acknowledges submission locally without calling a backend endpoint.
  const onSubmit = () => {
    setSubmitted(true);
    addToast(t('contact.sentSuccess'), 'success');
    reset();
  };

  return (
    <div className="bg-canvas text-ink">
      <section className="border-b border-mountain bg-surface">
        <div className="mx-auto max-w-5xl px-4 py-7 sm:px-6 sm:py-9 lg:px-8 lg:py-10">
          <h1 className="font-display text-2xl font-bold text-ink text-balance sm:text-3xl ltr:tracking-[-0.02em]">
            {t('contact.title')}
          </h1>
          <p className="mt-2 max-w-[56ch] text-sm leading-relaxed text-ink-secondary sm:text-base">
            {t('contact.subtitle')}
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8 lg:py-14">
        <div className="grid items-start gap-6 sm:gap-8 lg:grid-cols-12 lg:gap-10">
          <ContactInfoColumn t={t} />

          <div className="rounded-md border border-mountain bg-surface p-5 shadow-[var(--shadow-sheet-sm)] sm:p-8 lg:col-span-7">
            <div className="space-y-4">
              {submitted && (
                <AlertBanner variant="success" onDismiss={() => setSubmitted(false)}>
                  {t('contact.sentSuccess')}
                </AlertBanner>
              )}

              <FormErrorSummary
                errors={errors}
                submitCount={submitCount}
                fieldMap={{
                  name: 'contact-name',
                  email: 'contact-email',
                  message: 'contact-message',
                }}
              />
            </div>

            <ContactFormBody
              register={register}
              errors={errors}
              onSubmit={handleSubmit(onSubmit)}
              t={t}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
