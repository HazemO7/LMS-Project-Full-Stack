/**
 * @file Global architectural footer styled in Refined Academic Cobalt tokens with auth-aware navigation.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowSquareOut, GithubLogo } from '@phosphor-icons/react';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { canAuthorCourses } from '@/utils/roleUtils';
import { getPrefetchProps } from '@/routes/routeLoaders';
import { BrandMark } from './BrandMark';

const footerLinkClass =
  'inline-flex min-h-11 items-center text-sm text-ink-secondary transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-valley-ink sm:min-h-0 sm:py-1';

const FooterLinkColumn = ({ title, links }) => (
  <div>
    <h2 className="font-display text-xs font-semibold uppercase tracking-wider text-ink-muted">{title}</h2>
    <ul className="mt-3 space-y-1 sm:space-y-2">
      {links.map((item) => (
        <li key={item.to}>
          <Link to={item.to} className={footerLinkClass} {...getPrefetchProps(item.to)}>
            {item.label}
          </Link>
        </li>
      ))}
    </ul>
  </div>
);

const FooterBottomBar = ({ t }) => (
  <div className="mt-10 flex flex-col items-start justify-between gap-4 border-t border-mountain pt-6 sm:flex-row sm:items-center">
    <p className="text-xs text-ink-muted">
      {t('footer.copyright', { year: new Date().getFullYear() })}
    </p>
    <a
      href="https://github.com/HazemO7"
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-11 items-center gap-1.5 text-xs font-medium text-ink-secondary transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-valley-ink sm:min-h-0 sm:py-1"
    >
      <GithubLogo size={16} aria-hidden="true" />
      <span>{t('footer.builtBy')}</span>
      <ArrowSquareOut size={13} aria-hidden="true" className="opacity-70" />
      <span className="sr-only">{t('footer.opensNewTab')}</span>
    </a>
  </div>
);

export const Footer = () => {
  const { userToken, currentUser } = useAuth();
  const { t } = useLanguage();
  const canCreate = canAuthorCourses(currentUser);

  const platformLinks = [
    { to: '/courses', label: t('footer.catalog') },
    ...(userToken ? [{ to: '/profile', label: t('footer.settings') }] : []),
    ...(canCreate ? [{ to: '/course/new', label: t('footer.publish') }] : []),
  ];
  const academyLinks = [
    { to: '/about', label: t('footer.about') },
    { to: '/contact', label: t('footer.contact') },
  ];
  const accessLinks = !userToken
    ? [
        { to: '/login', label: t('footer.signIn') },
        { to: '/register', label: t('footer.createAccount') },
        { to: '/forgot-password', label: t('footer.resetPassword') },
      ]
    : [
        { to: '/profile', label: t('nav.profile') },
        { to: '/courses', label: t('nav.courses') },
        { to: '/contact', label: t('nav.contact') },
      ];

  return (
    <footer className="border-t border-mountain bg-surface text-ink">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
        <div className="grid gap-8 md:grid-cols-12">
          <div className="md:col-span-5">
            <Link
              to="/"
              className="inline-block rounded-xs focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-valley-ink"
            >
              <BrandMark />
            </Link>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-ink-secondary text-pretty">
              {t('footer.tagline')}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 sm:gap-8 md:col-span-7">
            <FooterLinkColumn title={t('footer.platform')} links={platformLinks} />
            <FooterLinkColumn title={t('footer.academy')} links={academyLinks} />
            <FooterLinkColumn title={t('footer.access')} links={accessLinks} />
          </div>
        </div>

        <FooterBottomBar t={t} />
      </div>
    </footer>
  );
};
