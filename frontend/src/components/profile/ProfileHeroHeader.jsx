/**
 * @file Profile hero header, status badges, loading skeleton, and forced-rotation banner.
 */
import React from 'react';
import { CalendarBlank } from '@phosphor-icons/react';
import { getRoleBadgeClass } from '@/utils/roleUtils';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Badge } from '@/components/ui/badge';
import { RouteLoadingBar } from '@/components/ui/RouteLoadingBar';
import { Skeleton } from '@/components/ui/skeleton';
import { UserAvatar } from '@/components/ui/UserAvatar';

const formatMemberSince = (rawDate, lang) => {
  if (!rawDate) return '';
  const date = new Date(rawDate);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar' : 'en-US', {
    year: 'numeric',
    month: 'short',
  }).format(date);
};

export const ProfileLoadingSkeleton = ({ label }) => (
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

export const ForcePasswordBanner = ({ show, t }) => {
  if (!show) return null;
  return (
    <AlertBanner variant="warning" className="mb-6">
      <strong className="block font-semibold">{t('profile.forcePwBannerTitle')}</strong>
      <span className="mt-0.5 block text-xs">{t('profile.forcePwBannerBody')}</span>
    </AlertBanner>
  );
};

const ProfileStatusBadges = ({ currentUser, t }) => {
  const { role, hasGoogleLinked, pendingEmail } = currentUser || {};
  const roleBadgeClass = getRoleBadgeClass(role);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {role && (
        <Badge className={`border-0 ring-1 ${roleBadgeClass}`}>
          {t(`role.${role}`)}
        </Badge>
      )}
      {Boolean(hasGoogleLinked) && (
        <Badge variant="success">{t('profile.googleLabel')}</Badge>
      )}
      {Boolean(pendingEmail) && (
        <Badge variant="warning">{t('profile.pendingEmailBadge')}</Badge>
      )}
    </div>
  );
};

const ProfileIdentitySummary = ({ currentUser, memberSince, t }) => {
  const { name, email, avatar } = currentUser || {};
  return (
    <div className="flex min-w-0 items-center gap-4">
      <UserAvatar name={name} avatar={avatar} size="lg" decorative />
      <div className="min-w-0">
        <h1 dir="auto" className="truncate font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          {name || t('profile.title')}
        </h1>
        <p className="mt-0.5 truncate font-mono text-xs text-ink-secondary text-start sm:text-sm">
          {email ? <bdi dir="ltr">{email}</bdi> : t('profile.subtitle')}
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
};

export const ProfileHeroHeader = ({ currentUser, lang, t }) => {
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
