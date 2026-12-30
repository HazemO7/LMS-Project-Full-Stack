/**
 * @file Public email verification landing page for route `/verify-email/:token`.
 * Deduplicates verification calls across React StrictMode double-mounts via a module-level map.
 */
import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle, CircleNotch, WarningCircle } from '@phosphor-icons/react';
import { usersAPI } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { AuthShell } from '@/components/AuthShell';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Button } from '@/components/ui/button';

const verificationPromises = new Map();

const verifyTokenOnce = (token) => {
  if (!token) {
    return Promise.reject(new Error('Invalid or expired verification link.'));
  }
  if (!verificationPromises.has(token)) {
    const requestPromise = usersAPI.verifyEmailChange(token);
    requestPromise.catch(() => {
      if (verificationPromises.get(token) === requestPromise) {
        verificationPromises.delete(token);
      }
    });
    verificationPromises.set(token, requestPromise);
  }
  return verificationPromises.get(token);
};

const VerifyEmailPendingState = ({ t }) => (
  <div role="status" className="flex flex-col items-center rounded-sm bg-recessed p-8 text-center">
    <CircleNotch size={32} weight="bold" aria-hidden="true" className="animate-spin text-cobalt-ink" />
    <p className="mt-4 font-display text-base font-semibold text-ink">{t('verifyEmail.verifying')}</p>
    <p className="mt-1 text-xs text-ink-secondary">{t('verifyEmail.verifyingNote')}</p>
  </div>
);

const VerifyEmailSuccessState = ({ email, isSignedIn, t }) => (
  <div className="space-y-5">
    <AlertBanner variant="success">{t('verifyEmail.successBanner')}</AlertBanner>
    <div className="rounded-sm border border-mountain bg-recessed/60 p-6 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-sm border border-success-border bg-success-bg text-success">
        <CheckCircle size={26} weight="duotone" aria-hidden="true" />
      </div>
      <h2 className="mt-4 font-display text-lg font-semibold text-ink">
        {t('verifyEmail.successTitle')}
      </h2>
      {email && (
        <p dir="ltr" className="mt-2 font-mono text-sm font-medium text-cobalt-ink">
          {email}
        </p>
      )}
      <p className="mt-2 text-sm text-ink-secondary">{t('verifyEmail.successBody')}</p>
      <Button asChild className="mt-6 w-full sm:w-auto">
        <Link to={isSignedIn ? '/profile?tab=security' : '/login'}>
          {isSignedIn ? t('verifyEmail.goToProfile') : t('verifyEmail.goToSignIn')}
        </Link>
      </Button>
    </div>
  </div>
);

const VerifyEmailErrorState = ({ error, isSignedIn, t, tServer }) => (
  <div className="space-y-5">
    <AlertBanner variant="error">{tServer(error)}</AlertBanner>
    <div className="rounded-sm border border-mountain bg-recessed/60 p-6 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-sm border border-danger-border bg-danger-bg text-danger">
        <WarningCircle size={26} weight="duotone" aria-hidden="true" />
      </div>
      <h2 className="mt-4 font-display text-lg font-semibold text-ink">
        {t('verifyEmail.errorTitle')}
      </h2>
      <p className="mt-2 text-sm text-ink-secondary">{t('verifyEmail.errorBody')}</p>
      <Button asChild variant="outline" className="mt-6 w-full sm:w-auto">
        <Link to={isSignedIn ? '/profile?tab=security' : '/login'}>
          <ArrowLeft size={16} aria-hidden="true" className="rtl:rotate-180" />
          {isSignedIn ? t('verifyEmail.goToProfile') : t('verifyEmail.goToSignIn')}
        </Link>
      </Button>
    </div>
  </div>
);

const useVerifyEmailState = (token, userToken, refreshUser) => {
  const [state, setState] = useState({ status: 'pending', email: '', error: '' });

  useEffect(() => {
    let active = true;
    verifyTokenOnce(token)
      .then((res) => {
        if (!active) return;
        setState({ status: 'success', email: res?.email || '', error: '' });
        if (userToken) refreshUser();
      })
      .catch((err) => {
        if (!active) return;
        setState({
          status: 'error',
          email: '',
          error: err?.message || 'Invalid or expired verification link.',
        });
      });
    return () => {
      active = false;
    };
  }, [token, userToken, refreshUser]);

  return state;
};

const VerifyEmailBody = ({ state, isSignedIn, t, tServer }) => {
  if (state.status === 'pending') return <VerifyEmailPendingState t={t} />;
  if (state.status === 'success') {
    return <VerifyEmailSuccessState email={state.email} isSignedIn={isSignedIn} t={t} />;
  }
  return (
    <VerifyEmailErrorState
      error={state.error}
      isSignedIn={isSignedIn}
      t={t}
      tServer={tServer}
    />
  );
};

/**
 * Confirms a pending email change using the URL token parameter and refreshes the active session if signed in.
 * @returns {React.ReactElement}
 */
export const VerifyEmail = () => {
  const { token } = useParams();
  const { userToken, refreshUser } = useAuth();
  const { t, tServer } = useLanguage();
  const state = useVerifyEmailState(token, userToken, refreshUser);

  return (
    <AuthShell
      title={t('verifyEmail.title')}
      subtitle={t('verifyEmail.subtitle')}
      asideTitle={t('verifyEmail.asideTitle')}
      asideBody={t('verifyEmail.asideBody')}
      asidePoints={[t('verifyEmail.aside1'), t('verifyEmail.aside2')]}
    >
      <VerifyEmailBody
        state={state}
        isSignedIn={Boolean(userToken)}
        t={t}
        tServer={tServer}
      />
    </AuthShell>
  );
};
