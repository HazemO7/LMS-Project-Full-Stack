/**
 * @file Profile settings page for route `/profile`.
 * Protected for any authenticated user and exempt from forced password rotation redirects.
 */

import React from 'react';
import { ShieldCheck, UserCircle } from '@phosphor-icons/react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { getRoleBadgeClass } from '../utils/roleUtils';
import { AlertBanner } from '../components/ui/AlertBanner';
import { RouteLoadingBar } from '../components/ui/RouteLoadingBar';
import { Skeleton } from '../components/ui/skeleton';
import { ProfileIdentitySection } from '../components/profile/ProfileIdentitySection';
import { ProfilePasswordSection } from '../components/profile/ProfilePasswordSection';
import { ProfileConnectedAccountsSection } from '../components/profile/ProfileConnectedAccountsSection';

const ProfileCardSkeleton = () => (
  <div className="space-y-4 rounded-md border border-mountain bg-surface p-6 shadow-[var(--shadow-sheet-sm)] sm:p-7 lg:col-span-6">
    <Skeleton className="h-5 w-40" />
    <Skeleton className="h-3.5 w-60 max-w-full" />
    <div className="space-y-3 pt-2">
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
    </div>
    <Skeleton className="mt-2 h-11 w-full" />
  </div>
);

const ProfileLoadingSkeleton = ({ label }) => (
  <div role="status" aria-busy="true" aria-label={label}>
    <RouteLoadingBar />
    <section className="border-b border-mountain bg-surface">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-4 px-4 py-7 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3.5">
          <Skeleton className="h-11 w-11 shrink-0 rounded-sm" />
          <div className="space-y-2">
            <Skeleton className="h-7 w-44" />
            <Skeleton className="h-4 w-64 max-w-[70vw]" />
          </div>
        </div>
        <Skeleton className="h-9 w-32 rounded-sm" />
      </div>
    </section>
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <div className="grid gap-6 lg:grid-cols-12 lg:items-start lg:gap-8">
        <ProfileCardSkeleton />
        <ProfileCardSkeleton />
      </div>
    </div>
  </div>
);

/**
 * Displays a non-dismissible warning banner when forced password rotation is required.
 * @param {Object} props
 * @param {boolean} props.show - Whether the user must change their password before continuing.
 * @param {Function} props.t - Translation function.
 * @returns {JSX.Element|null} Warning banner or `null` when rotation is not required.
 */
const ForcePasswordBanner = ({ show, t }) => {
  if (!show) return null;
  return (
    <AlertBanner variant="warning" className="mb-6">
      <strong className="block font-semibold">{t('profile.forcePwBannerTitle')}</strong>
      <span className="mt-0.5 block text-xs">{t('profile.forcePwBannerBody')}</span>
    </AlertBanner>
  );
};

/**
 * Renders the authenticated user's profile identity and password settings page.
 * @returns {JSX.Element} Profile page layout.
 */
export const Profile = () => {
  const { currentUser, userLoading, refreshUser, setCurrentUser, logoutUser } = useAuth();
  const { t } = useLanguage();

  // Only block with a skeleton on initial hydration so background refreshes keep the form mounted.
  if (userLoading && !currentUser) {
    return <ProfileLoadingSkeleton label={t('common.loading')} />;
  }

  // AppShell redirects users with mustChangePassword here; propagate it to banner and sections.
  const mustRotatePw = Boolean(currentUser?.mustChangePassword);
  const roleBadgeClass = getRoleBadgeClass(currentUser?.role);

  return (
    <div className="content-reveal">
      <section className="border-b border-mountain bg-surface">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-4 px-4 py-7 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm border border-valley-line bg-cobalt-soft text-cobalt-ink">
              <UserCircle size={26} weight="duotone" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                {t('profile.title')}
              </h1>
              <p className="mt-0.5 text-sm text-ink-secondary">{t('profile.subtitle')}</p>
            </div>
          </div>

          {currentUser?.role && (
            <div className="inline-flex items-center gap-2 rounded-sm border border-mountain bg-recessed/70 px-3.5 py-2 text-ink">
              <ShieldCheck size={16} weight="duotone" aria-hidden="true" className="text-cobalt-ink" />
              <span className="text-xs font-medium text-ink-secondary">{t('profile.roleLabel')}</span>
              <span className={`rounded-xs px-2 py-0.5 text-xs font-semibold ring-1 ${roleBadgeClass}`}>
                {t(`role.${currentUser.role}`)}
              </span>
            </div>
          )}
        </div>
      </section>

      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <ForcePasswordBanner show={mustRotatePw} t={t} />
        <div className="grid gap-6 lg:grid-cols-12 lg:items-start lg:gap-8">
          <ProfileIdentitySection
            currentUser={currentUser}
            mustRotatePw={mustRotatePw}
            refreshUser={refreshUser}
          />
          <ProfilePasswordSection
            currentUser={currentUser}
            logoutUser={logoutUser}
            mustRotatePw={mustRotatePw}
          />
          <ProfileConnectedAccountsSection
            currentUser={currentUser}
            mustRotatePw={mustRotatePw}
            refreshUser={refreshUser}
            setCurrentUser={setCurrentUser}
          />
        </div>
      </div>
    </div>
  );
};
