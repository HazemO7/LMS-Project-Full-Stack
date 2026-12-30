/**
 * @file Tabbed Account Settings page for route `/profile`.
 * Protected for any authenticated user and exempt from forced password rotation redirects.
 */

import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ChartLineUp,
  ShieldCheck,
  SlidersHorizontal,
  UserCircle,
} from '@phosphor-icons/react';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  ForcePasswordBanner,
  ProfileHeroHeader,
  ProfileLoadingSkeleton,
} from '@/components/profile/ProfileHeroHeader';
import { ProfileAvatarSection } from '@/components/profile/ProfileAvatarSection';
import { ProfileIdentitySection } from '@/components/profile/ProfileIdentitySection';
import { ProfileEmailSection } from '@/components/profile/ProfileEmailSection';
import { ProfilePasswordSection } from '@/components/profile/ProfilePasswordSection';
import { ProfileConnectedAccountsSection } from '@/components/profile/ProfileConnectedAccountsSection';
import { ProfilePreferencesSection } from '@/components/profile/ProfilePreferencesSection';
import { ProfileActivitySection } from '@/components/profile/ProfileActivitySection';

const VALID_TABS = new Set(['profile', 'security', 'preferences', 'activity']);

const ProfileTabsContent = ({
  activeTab,
  currentUser,
  identityDirty,
  onIdentityDirtyChange,
  refreshUser,
  setCurrentUser,
  logoutUser,
  onSwitchTab,
  t,
}) => (
  <>
    <TabsList aria-label={t('profile.tabsAria')} className="mb-6 grid w-full grid-cols-2 gap-1 sm:inline-flex sm:w-auto sm:flex-nowrap">
      <TabsTrigger value="profile">
        <UserCircle size={16} weight="duotone" aria-hidden="true" />
        <span>{t('profile.tabProfile')}</span>
        {identityDirty && activeTab !== 'profile' && (
          <>
            <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-warning" />
            <span className="sr-only">{t('profile.unsavedTabIndicator')}</span>
          </>
        )}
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

    <TabsContent value="profile" forceMount className="mt-0 data-[state=inactive]:hidden">
      <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start lg:gap-8">
        <ProfileAvatarSection currentUser={currentUser} mustRotatePw={false} refreshUser={refreshUser} setCurrentUser={setCurrentUser} />
        <ProfileIdentitySection
          currentUser={currentUser}
          mustRotatePw={false}
          refreshUser={refreshUser}
          setCurrentUser={setCurrentUser}
          onSwitchToSecurity={() => onSwitchTab('security')}
          onDirtyChange={onIdentityDirtyChange}
        />
      </div>
    </TabsContent>

    <TabsContent value="security" className="mt-0">
      <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start lg:gap-8">
        <ProfileEmailSection currentUser={currentUser} mustRotatePw={false} refreshUser={refreshUser} setCurrentUser={setCurrentUser} />
        <ProfilePasswordSection currentUser={currentUser} logoutUser={logoutUser} mustRotatePw={false} />
        <ProfileConnectedAccountsSection currentUser={currentUser} mustRotatePw={false} refreshUser={refreshUser} setCurrentUser={setCurrentUser} />
      </div>
    </TabsContent>

    <TabsContent value="preferences" className="mt-0">
      <ProfilePreferencesSection />
    </TabsContent>

    <TabsContent value="activity" className="mt-0">
      <ProfileActivitySection currentUser={currentUser} />
    </TabsContent>
  </>
);

const resolveActiveTab = (searchParams) => {
  const rawTab = searchParams.get('tab');
  return VALID_TABS.has(rawTab) ? rawTab : 'profile';
};

const buildTabSearchParams = (searchParams, nextTab) => {
  const nextParams = new URLSearchParams(searchParams);
  if (nextTab === 'profile') nextParams.delete('tab');
  else nextParams.set('tab', nextTab);
  return nextParams;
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
  const [identityDirty, setIdentityDirty] = useState(false);

  if (userLoading && !currentUser) {
    return <ProfileLoadingSkeleton label={t('common.loading')} />;
  }

  const mustRotatePw = Boolean(currentUser?.mustChangePassword);
  const activeTab = resolveActiveTab(searchParams);

  const handleTabChange = (nextTab) => {
    setSearchParams(buildTabSearchParams(searchParams, nextTab), { replace: true });
  };

  return (
    <div className="content-reveal">
      <ProfileHeroHeader currentUser={currentUser} lang={lang} t={t} />
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        {mustRotatePw ? (
          <div className="mx-auto max-w-xl">
            <ForcePasswordBanner show t={t} />
            <ProfilePasswordSection currentUser={currentUser} logoutUser={logoutUser} mustRotatePw />
          </div>
        ) : (
          <Tabs value={activeTab} onValueChange={handleTabChange}>
            <ProfileTabsContent
              activeTab={activeTab}
              currentUser={currentUser}
              identityDirty={identityDirty}
              onIdentityDirtyChange={setIdentityDirty}
              refreshUser={refreshUser}
              setCurrentUser={setCurrentUser}
              logoutUser={logoutUser}
              onSwitchTab={handleTabChange}
              t={t}
            />
          </Tabs>
        )}
      </div>
    </div>
  );
};
