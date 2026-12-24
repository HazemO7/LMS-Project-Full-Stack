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
import { ProfileIdentitySection } from '../components/profile/ProfileIdentitySection';
import { ProfilePasswordSection } from '../components/profile/ProfilePasswordSection';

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
  const { currentUser, userLoading, refreshUser, logoutUser } = useAuth();
  const { t } = useLanguage();

  // Only block with a spinner on initial hydration so background refreshes keep the form mounted.
  if (userLoading && !currentUser) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div
          className="h-7 w-7 animate-spin rounded-full border-2 border-mountain border-t-cobalt"
          role="status"
          aria-label={t('common.loading')}
        />
      </div>
    );
  }

  // AppShell redirects users with mustChangePassword here; propagate it to banner and sections.
  const mustRotatePw = Boolean(currentUser?.mustChangePassword);
  const roleBadgeClass = getRoleBadgeClass(currentUser?.role);

  return (
    <div>
      <section className="cobalt-band border-b border-cobalt-deep/25">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-4 px-4 py-8 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-sm border border-white/25 bg-white/15 text-white">
              <UserCircle size={28} weight="duotone" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                {t('profile.title')}
              </h1>
              <p className="text-sm text-blue-100">{t('profile.subtitle')}</p>
            </div>
          </div>

          {currentUser?.role && (
            <div className="inline-flex items-center gap-2 rounded-sm border border-white/25 bg-white/12 px-3.5 py-2 text-white">
              <ShieldCheck size={16} weight="duotone" aria-hidden="true" className="text-gold-bright" />
              <span className="text-xs font-medium text-blue-100">{t('profile.roleLabel')}</span>
              <span className="inline-flex rounded-xs bg-surface p-0.5 shadow-xs">
                <span className={`rounded-xs px-2 py-0.5 text-xs font-semibold ring-1 ${roleBadgeClass}`}>
                  {t(`role.${currentUser.role}`)}
                </span>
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
          <ProfilePasswordSection logoutUser={logoutUser} mustRotatePw={mustRotatePw} />
        </div>
      </div>
    </div>
  );
};
