/**
 * @file Profile connected accounts section for explicitly linking or unlinking Google Sign-In.
 */
import React, { useEffect, useState } from 'react';
import { GoogleLogo, LinkBreak } from '@phosphor-icons/react';
import { authAPI } from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { GoogleSignInButton } from '../auth/GoogleSignInButton';
import { AlertBanner } from '../ui/AlertBanner';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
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
} from '../ui/alert-dialog';

const hasUserPayload = (res) =>
  Boolean(res?.data) && typeof res.data === 'object';

const applyMutationSync = async (mutationRes, setCurrentUser, refreshUser) => {
  if (typeof setCurrentUser === 'function' && hasUserPayload(mutationRes)) {
    setCurrentUser(mutationRes.data);
    return true;
  }
  return Boolean(await refreshUser());
};

const useGoogleProviderEnabled = () => {
  const [googleEnabled, setGoogleEnabled] = useState(false);

  useEffect(() => {
    let active = true;
    authAPI.getProviders().then((res) => {
      if (!active) return;
      const enabled = Boolean(res?.google?.enabled) && Boolean(res?.google?.clientId);
      setGoogleEnabled(enabled);
    });
    return () => {
      active = false;
    };
  }, []);

  return googleEnabled;
};

const useConnectedAccountHandlers = ({ mustRotatePw, hasPassword, refreshUser, setCurrentUser, t, addToast }) => {
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshWarning, setRefreshWarning] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const runAccountMutation = async (actionFn, successKey, fallbackError) => {
    setBusy(true);
    setError('');
    setSuccess('');
    setRefreshWarning(false);
    try {
      const res = await actionFn();
      const synced = await applyMutationSync(res, setCurrentUser, refreshUser);
      setRefreshWarning(!synced);
      const message = t(successKey);
      setSuccess(message);
      addToast(message, 'success');
    } catch (err) {
      setError(err.message || fallbackError);
    } finally {
      setBusy(false);
    }
  };

  const handleRetryRefresh = async () => {
    setRefreshing(true);
    try {
      const refreshed = await refreshUser();
      setRefreshWarning(!refreshed);
    } finally {
      setRefreshing(false);
    }
  };

  const handleLink = (credential) => {
    if (mustRotatePw) return undefined;
    return runAccountMutation(
      () => authAPI.linkGoogle(credential),
      'profile.googleLinkedSuccess',
      'Failed to link Google account'
    );
  };

  const handleUnlink = () => {
    if (mustRotatePw || !hasPassword) return undefined;
    return runAccountMutation(
      () => authAPI.unlinkGoogle(),
      'profile.googleUnlinkedSuccess',
      'Failed to unlink Google account'
    );
  };

  return {
    busy,
    refreshing,
    refreshWarning,
    error,
    setError,
    success,
    setSuccess,
    handleRetryRefresh,
    handleLink,
    handleUnlink,
  };
};

const UnlinkGoogleControl = ({ disabled, hasPassword, busy, onConfirm, t }) => {
  const blockedByState = disabled || busy;
  const isUnlinkDisabled = blockedByState || !hasPassword;
  return (
  <div className="flex flex-col items-stretch gap-2 sm:items-end">
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={isUnlinkDisabled}>
          <LinkBreak size={15} weight="bold" aria-hidden="true" />
          {busy ? t('profile.unlinkingGoogle') : t('profile.unlinkGoogleBtn')}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('profile.unlinkDialogTitle')}</AlertDialogTitle>
          <AlertDialogDescription>{t('profile.unlinkDialogBody')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>{t('profile.unlinkConfirmBtn')}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    {!hasPassword && (
      <p className="text-xs text-ink-muted sm:text-end">{t('profile.unlinkRequiresPassword')}</p>
    )}
  </div>
  );
};

const ConnectedAccountAlerts = ({ state, t, tServer }) => (
  <div className="mt-4 space-y-3 empty:hidden">
    {state.error && (
      <AlertBanner variant="error" onDismiss={() => state.setError('')}>
        {tServer(state.error)}
      </AlertBanner>
    )}
    {state.success && (
      <AlertBanner variant="success" onDismiss={() => state.setSuccess('')}>
        {state.success}
      </AlertBanner>
    )}
    {state.refreshWarning && (
      <AlertBanner variant="warning">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>{t('profile.refreshSyncWarning')}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={state.refreshing}
            onClick={state.handleRetryRefresh}
          >
            {t('common.retry')}
          </Button>
        </div>
      </AlertBanner>
    )}
  </div>
);

const GoogleProviderCard = ({ isLinked, hasPassword, mustRotatePw, state, t }) => (
  <div className="mt-5 flex min-w-0 flex-col gap-4 rounded-sm border border-mountain bg-recessed/50 p-4 sm:flex-row sm:items-center sm:justify-between">
    <div className="flex min-w-0 items-start gap-3">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-mountain bg-surface text-ink">
        <GoogleLogo size={20} weight="bold" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-ink">{t('profile.googleLabel')}</p>
        <p className="mt-0.5 text-xs text-ink-secondary">
          {isLinked ? t('profile.googleConnectedDesc') : t('profile.googleNotConnectedDesc')}
        </p>
      </div>
    </div>

    <div className="w-full min-w-0 max-w-full sm:w-auto sm:min-w-[240px]">
      {isLinked ? (
        <UnlinkGoogleControl
          disabled={mustRotatePw}
          hasPassword={hasPassword}
          busy={state.busy}
          onConfirm={state.handleUnlink}
          t={t}
        />
      ) : (
        <GoogleSignInButton
          mode="link"
          disabled={mustRotatePw || state.busy}
          onCredential={state.handleLink}
          onError={state.setError}
        />
      )}
    </div>
  </div>
);

/**
 * Displays Google Sign-In link/unlink controls inside Account Settings when Google is
 * enabled on the backend or already linked to the user's account.
 *
 * @param {object} props - Component props.
 * @param {object|null} props.currentUser - Authenticated user document.
 * @param {boolean} props.mustRotatePw - Disables mutations during forced password rotation.
 * @param {() => Promise<object|null>} props.refreshUser - Reloads AuthContext user profile.
 * @param {(user: object) => void} [props.setCurrentUser] - Updates AuthContext user directly from mutation responses.
 * @returns {React.ReactElement | null}
 */
export const ProfileConnectedAccountsSection = ({
  currentUser,
  mustRotatePw,
  refreshUser,
  setCurrentUser,
}) => {
  const { t, tServer } = useLanguage();
  const { addToast } = useToast();
  const googleEnabled = useGoogleProviderEnabled();
  const isLinked = Boolean(currentUser?.hasGoogleLinked);
  const hasPassword = currentUser?.hasPassword !== false;

  const state = useConnectedAccountHandlers({
    mustRotatePw,
    hasPassword,
    refreshUser,
    setCurrentUser,
    t,
    addToast,
  });

  if (!googleEnabled && !isLinked) return null;

  return (
    <section
      aria-labelledby="profile-connected-heading"
      className="min-w-0 overflow-hidden rounded-md border border-mountain bg-surface p-6 shadow-[var(--shadow-sheet-sm)] sm:p-7 lg:col-span-12"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="profile-connected-heading" className="font-display text-lg font-semibold text-ink">
            {t('profile.connectedTitle')}
          </h2>
          <p className="mt-1 text-xs text-ink-secondary">{t('profile.connectedSubtitle')}</p>
        </div>
        <Badge variant={isLinked ? 'success' : 'default'}>
          {isLinked ? t('profile.connectedBadge') : t('profile.notConnectedBadge')}
        </Badge>
      </div>
      <ConnectedAccountAlerts state={state} t={t} tServer={tServer} />
      <GoogleProviderCard
        isLinked={isLinked}
        hasPassword={hasPassword}
        mustRotatePw={mustRotatePw}
        state={state}
        t={t}
      />
    </section>
  );
};
