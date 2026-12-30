/**
 * @file Tabbed Account Settings page for route `/profile`.
 * Protected for any authenticated user and exempt from forced password rotation redirects.
 */

import React from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CalendarBlank,
  ChartLineUp,
  ShieldCheck,
  SlidersHorizontal,
  UserCircle,
} from '@phosphor-icons/react';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { getRoleBadgeClass } from '@/utils/roleUtils';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Badge } from '@/components/ui/badge';
import { RouteLoadingBar } from '@/components/ui/RouteLoadingBar';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { ProfileAvatarSection } from '@/components/profile/ProfileAvatarSection';
import { ProfileIdentitySection } from '@/components/profile/ProfileIdentitySection';
import { ProfileEmailSection } from '@/components/profile/ProfileEmailSection';
import { ProfilePasswordSection } from '@/components/profile/ProfilePasswordSection';
import { ProfileConnectedAccountsSection } from '@/components/profile/ProfileConnectedAccountsSection';
import { ProfilePreferencesSection } from '@/components/profile/ProfilePreferencesSection';
import { ProfileActivitySection } from '@/components/profile/ProfileActivitySection';

const VALID_TABS = new Set(['profile', 'security', 'preferences', 'activity']);

const formatMemberSince = (rawDate, lang) => {
  if (!rawDate) return '';
  const date = new Date(rawDate);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar' : 'en-US', {
    year: 'numeric',
    month: 'short',
  }).format(date);
};

const ProfileLoadingSkeleton = ({ label }) => (
  <div role="status" aria-busy="true" aria-label={label}>
    <RouteLoadingBar />
    <section className="border-b border-mountain bg-surface">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-7 sm:px-6 lg:px-8">
        <div className="flex items-center gap-4">
          <Skeleton className="h-14 w-14 shrink-0 rounded-sm" />
          <div className="space-y-2">
            <Skeleton className="h-7 w-48" />
            <Skeleton className="h-4 w-64 max-w-[70vw]" />
          </div>
        </div>
        <Skeleton className="h-8 w-28 rounded-sm" />
      </div>
    </section>
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <Skeleton className="h-12 w-full max-w-md rounded-sm" />
      <div className="grid gap-6 lg:grid-cols-12 lg:items-start lg:gap-8">
        <Skeleton className="h-80 rounded-md lg:col-span-4" />
        <Skeleton className="h-96 rounded-md lg:col-span-8" />
      </div>
    </div>
  </div>
);

const ForcePasswordBanner = ({ show, t }) => {
  if (!show) return null;
  return (
    <AlertBanner variant="warning" className="mb-6">
      <strong className="block font-semibold">{t('profile.forcePwBannerTitle')}</strong>
      <span className="mt-0.5 block text-xs">{t('profile.forcePwBannerBody')}</span>
    </AlertBanner>
  );
};

const ProfileStatusBadges = ({ currentUser, t }) => {
  const roleBadgeClass = getRoleBadgeClass(currentUser?.role);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {currentUser?.role && (
        <Badge className={`border-0 ring-1 ${roleBadgeClass}`}>
          {t(`role.${currentUser.role}`)}
        </Badge>
      )}
      {Boolean(currentUser?.hasGoogleLinked) && (
        <Badge variant="success">{t('profile.googleLabel')}</Badge>
      )}
      {Boolean(currentUser?.pendingEmail) && (
        <Badge variant="warning">{t('profile.pendingEmailBadge')}</Badge>
      )}
    </div>
  );
};

const ProfileIdentitySummary = ({ currentUser, memberSince, t }) => (
  <div className="flex min-w-0 items-center gap-4">
    <UserAvatar name={currentUser?.name} avatar={currentUser?.avatar} size="lg" />
    <div className="min-w-0">
      <h1 dir="auto" className="truncate font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
        {currentUser?.name || t('profile.title')}
      </h1>
      <p dir="ltr" className="mt-0.5 truncate font-mono text-xs text-ink-secondary text-start sm:text-sm">
        {currentUser?.email || t('profile.subtitle')}
      </p>
      {memberSince && (
        <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-ink-muted">
          <CalendarBlank size={14} weight="duotone" aria-hidden="true" />
          {t('profile.memberSince', { date: memberSince })}
        </p>
      )}
    </div>
  </div>
);

const ProfileHeroHeader = ({ currentUser, lang, t }) => {
  const memberSince = formatMemberSince(currentUser?.createdAt, lang);
  return (
    <section className="border-b border-mountain bg-surface">
      <div className="mx-auto flex max-w-5xl flex-col justify-between gap-5 px-4 py-7 sm:flex-row sm:items-center sm:px-6 lg:px-8">
        <ProfileIdentitySummary currentUser={currentUser} memberSince={memberSince} t={t} />
        <ProfileStatusBadges currentUser={currentUser} t={t} />
      </div>
    </section>
  );
};

/**
 * Renders the authenticated user's tabbed Account Settings page.
 * Focuses exclusively on password change while forced rotation (`mustChangePassword`) is active.
 * @returns {JSX.Element}
 */
export const Profile = () => {
  const { currentUser, userLoading, refreshUser, setCurrentUser, logoutUser } = useAuth();
  const { lang, t } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();

  // Only block with a skeleton on initial hydration so background refreshes keep active forms mounted.
  if (userLoading && !currentUser) {
    return <ProfileLoadingSkeleton label={t('common.loading')} />;
  }

  const mustRotatePw = Boolean(currentUser?.mustChangePassword);
  const rawTab = searchParams.get('tab');
  const activeTab = VALID_TABS.has(rawTab) ? rawTab : 'profile';

  const handleTabChange = (nextTab) => {
    const nextParams = new URLSearchParams(searchParams);
    if (nextTab === 'profile') nextParams.delete('tab');
    else nextParams.set('tab', nextTab);
    setSearchParams(nextParams, { replace: true });
  };

  return (
    <div className="content-reveal">
      <ProfileHeroHeader currentUser={currentUser} lang={lang} t={t} />

      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        {mustRotatePw ? (
          <div className="mx-auto max-w-xl">
            <ForcePasswordBanner show t={t} />
            <ProfilePasswordSection
              currentUser={currentUser}
              logoutUser={logoutUser}
              mustRotatePw
            />
          </div>
        ) : (
          <Tabs value={activeTab} onValueChange={handleTabChange}>
            <TabsList aria-label={t('profile.tabsAria')} className="mb-6 flex w-full justify-start overflow-x-auto sm:w-auto">
              <TabsTrigger value="profile">
                <UserCircle size={16} weight="duotone" aria-hidden="true" />
                {t('profile.tabProfile')}
              </TabsTrigger>
              <TabsTrigger value="security">
                <ShieldCheck size={16} weight="duotone" aria-hidden="true" />
                {t('profile.tabSecurity')}
              </TabsTrigger>
              <TabsTrigger value="preferences">
                <SlidersHorizontal size={16} weight="duotone" aria-hidden="true" />
                {t('profile.tabPreferences')}
              </TabsTrigger>
              <TabsTrigger value="activity">
                <ChartLineUp size={16} weight="duotone" aria-hidden="true" />
                {t('profile.tabActivity')}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="profile" className="mt-0">
              <div className="grid gap-6 lg:grid-cols-12 lg:items-start lg:gap-8">
                <ProfileAvatarSection
                  currentUser={currentUser}
                  mustRotatePw={mustRotatePw}
                  refreshUser={refreshUser}
                  setCurrentUser={setCurrentUser}
                />
                <ProfileIdentitySection
                  currentUser={currentUser}
                  mustRotatePw={mustRotatePw}
                  refreshUser={refreshUser}
                  setCurrentUser={setCurrentUser}
                  onSwitchToSecurity={() => handleTabChange('security')}
                />
              </div>
            </TabsContent>

            <TabsContent value="security" className="mt-0">
              <div className="grid gap-6 lg:grid-cols-12 lg:items-start lg:gap-8">
                <ProfileEmailSection
                  currentUser={currentUser}
                  mustRotatePw={mustRotatePw}
                  refreshUser={refreshUser}
                  setCurrentUser={setCurrentUser}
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
            </TabsContent>

            <TabsContent value="preferences" className="mt-0">
              <ProfilePreferencesSection />
            </TabsContent>

            <TabsContent value="activity" className="mt-0">
              <ProfileActivitySection currentUser={currentUser} />
            </TabsContent>
          </Tabs>
        )}
      </div>
    </div>
  );
};
