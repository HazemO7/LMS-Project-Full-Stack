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

const UnlinkGoogleControl = ({ disabled, hasPassword, busy, onConfirm, t }) => (
  <div className="flex flex-col items-stretch gap-2 sm:items-end">
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={disabled || !hasPassword || busy}>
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
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshWarning, setRefreshWarning] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const isLinked = Boolean(currentUser?.hasGoogleLinked);
  const hasPassword = currentUser?.hasPassword !== false;

  useEffect(() => {
    let active = true;
    authAPI.getProviders().then((res) => {
      if (active) {
        setGoogleEnabled(Boolean(res?.google?.enabled && res?.google?.clientId));
      }
    });
    return () => {
      active = false;
    };
  }, []);

  if (!googleEnabled && !isLinked) {
    return null;
  }

  const syncUserAfterMutation = async (mutationRes) => {
    if (mutationRes?.data && typeof mutationRes.data === 'object' && typeof setCurrentUser === 'function') {
      setCurrentUser(mutationRes.data);
      setRefreshWarning(false);
      return true;
    }
    const refreshed = await refreshUser();
    setRefreshWarning(!refreshed);
    return Boolean(refreshed);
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

  const handleLink = async (credential) => {
    if (mustRotatePw) return;
    setBusy(true);
    setError('');
    setSuccess('');
    setRefreshWarning(false);
    try {
      const res = await authAPI.linkGoogle(credential);
      await syncUserAfterMutation(res);
      const message = t('profile.googleLinkedSuccess');
      setSuccess(message);
      addToast(message, 'success');
    } catch (err) {
      setError(err.message || 'Failed to link Google account');
    } finally {
      setBusy(false);
    }
  };

  const handleUnlink = async () => {
    if (mustRotatePw || !hasPassword) return;
    setBusy(true);
    setError('');
    setSuccess('');
    setRefreshWarning(false);
    try {
      const res = await authAPI.unlinkGoogle();
      await syncUserAfterMutation(res);
      const message = t('profile.googleUnlinkedSuccess');
      setSuccess(message);
      addToast(message, 'success');
    } catch (err) {
      setError(err.message || 'Failed to unlink Google account');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-labelledby="profile-connected-heading"
      className="rounded-md border border-mountain bg-surface p-6 shadow-[var(--shadow-sheet-sm)] sm:p-7 lg:col-span-12"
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

      <div className="mt-4 space-y-3 empty:hidden">
        {error && (
          <AlertBanner variant="error" onDismiss={() => setError('')}>
            {tServer(error)}
          </AlertBanner>
        )}
        {success && (
          <AlertBanner variant="success" onDismiss={() => setSuccess('')}>
            {success}
          </AlertBanner>
        )}
        {refreshWarning && (
          <AlertBanner variant="warning">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{t('profile.refreshSyncWarning')}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={refreshing}
                onClick={handleRetryRefresh}
              >
                {t('common.retry')}
              </Button>
            </div>
          </AlertBanner>
        )}
      </div>

      <div className="mt-5 flex flex-col gap-4 rounded-sm border border-mountain bg-recessed/50 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-mountain bg-surface text-ink">
            <GoogleLogo size={20} weight="bold" aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-semibold text-ink">{t('profile.googleLabel')}</p>
            <p className="mt-0.5 text-xs text-ink-secondary">
              {isLinked ? t('profile.googleConnectedDesc') : t('profile.googleNotConnectedDesc')}
            </p>
          </div>
        </div>

        <div className="w-full sm:w-auto sm:min-w-[240px]">
          {isLinked ? (
            <UnlinkGoogleControl
              disabled={mustRotatePw}
              hasPassword={hasPassword}
              busy={busy}
              onConfirm={handleUnlink}
              t={t}
            />
          ) : (
            <GoogleSignInButton
              mode="link"
              disabled={mustRotatePw || busy}
              onCredential={handleLink}
              onError={setError}
            />
          )}
        </div>
      </div>
    </section>
  );
};
