/**
 * @file Sticky global navigation bar with role-aware links, theme/language toggles, and mobile drawer.
 */
import React, { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { ChalkboardTeacher, Globe, List, Moon, Plus, ShieldCheck, SignOut, Sun, UserCircle, X } from '@phosphor-icons/react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { canAuthorCourses, isAdminOrSuper } from '../utils/roleUtils';
import { BrandMark } from './BrandMark';

const EMPTY_NAV_PERMISSIONS = { canCreateCourse: false, canAccessAdmin: false };

/**
 * Computes which privileged navigation links are visible for the active session.
 * Mirrors ProtectedRoute by withholding authoring and admin links while a forced password rotation is pending.
 *
 * @param {string|null} userToken - Active JWT token from AuthContext.
 * @param {object|null} currentUser - Authenticated user profile document.
 * @returns {{ canCreateCourse: boolean, canAccessAdmin: boolean }} Link visibility flags.
 */
const getNavPermissions = (userToken, currentUser) => {
  if (!userToken) return EMPTY_NAV_PERMISSIONS;
  if (!currentUser) return EMPTY_NAV_PERMISSIONS;
  // Suppress privileged links until a temporary password is rotated, matching ProtectedRoute.
  if (currentUser.mustChangePassword) return EMPTY_NAV_PERMISSIONS;
  return {
    canCreateCourse: canAuthorCourses(currentUser),
    canAccessAdmin: isAdminOrSuper(currentUser),
  };
};

const navLinkClass = ({ isActive }) =>
  `inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488] xl:gap-1.5 xl:px-3 xl:text-sm ${
    isActive
      ? 'bg-[#CCFBF1] text-[#0F766E] font-semibold'
      : 'text-[#335C5D] hover:bg-[#F0FDFA] hover:text-[#0B3B3C]'
  }`;

const PrimaryNavLinks = ({ canCreateCourse, canAccessAdmin, onNavigate, t }) => (
  <>
    <NavLink to="/" end className={navLinkClass} onClick={onNavigate}>
      {t('nav.home')}
    </NavLink>
    <NavLink to="/courses" className={navLinkClass} onClick={onNavigate}>
      {t('nav.courses')}
    </NavLink>
    <NavLink to="/about" className={navLinkClass} onClick={onNavigate}>
      {t('nav.about')}
    </NavLink>
    <NavLink to="/contact" className={navLinkClass} onClick={onNavigate}>
      {t('nav.contact')}
    </NavLink>
    {canCreateCourse && (
      <NavLink to="/instructor" className={navLinkClass} onClick={onNavigate}>
        <ChalkboardTeacher size={15} weight="duotone" aria-hidden="true" className="shrink-0 lg:hidden xl:block" />
        {t('nav.instructorStudio')}
      </NavLink>
    )}
    {canCreateCourse && (
      <NavLink to="/course/new" className={navLinkClass} onClick={onNavigate}>
        <Plus size={15} weight="bold" aria-hidden="true" className="shrink-0 lg:hidden xl:block" />
        {t('nav.createCourse')}
      </NavLink>
    )}
    {canAccessAdmin && (
      <NavLink to="/admin" className={navLinkClass} onClick={onNavigate}>
        <ShieldCheck size={15} weight="duotone" aria-hidden="true" className="shrink-0 lg:hidden xl:block" />
        {t('nav.adminConsole')}
      </NavLink>
    )}
  </>
);

const getProfileLabel = (currentUser, t) => currentUser?.name || t('nav.profile');

const getProfileTitle = (profileLabel, roleLabel) =>
  roleLabel ? `${profileLabel} (${roleLabel})` : undefined;

const DesktopAuthControls = ({ userToken, currentUser, roleLabel, onLogout, t }) => {
  if (!userToken) {
    return (
      <>
        <Link
          to="/login"
          className="inline-flex min-h-[40px] items-center whitespace-nowrap rounded-lg px-2 py-2 text-[13px] font-medium text-[#335C5D] transition-colors hover:bg-[#F0FDFA] hover:text-[#0B3B3C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488] xl:px-3 xl:text-sm"
        >
          {t('nav.signIn')}
        </Link>
        <Link
          to="/register"
          className="inline-flex min-h-[40px] items-center whitespace-nowrap rounded-lg bg-[#0F766E] px-2.5 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#115E59] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488] focus-visible:ring-offset-2 xl:px-4 xl:text-sm"
        >
          {t('nav.createAccount')}
        </Link>
      </>
    );
  }

  const profileLabel = getProfileLabel(currentUser, t);

  return (
    <>
      <Link
        to="/profile"
        title={getProfileTitle(profileLabel, roleLabel)}
        className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-2 py-1.5 text-[13px] font-medium text-[#0D2E2F] transition-colors hover:border-[#5EEAD4] hover:bg-[#CCFBF1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488] xl:gap-2 xl:px-3 xl:text-sm"
      >
        <UserCircle size={18} weight="duotone" aria-hidden="true" className="shrink-0 text-[#0D9488]" />
        <span className="max-w-[5rem] truncate xl:max-w-[10rem]">{profileLabel}</span>
        {roleLabel && (
          <span className="hidden rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[11px] font-semibold text-[#92400E] ring-1 ring-[#FDE68A] xl:inline">
            {roleLabel}
          </span>
        )}
      </Link>
      <button
        type="button"
        onClick={onLogout}
        aria-label={t('nav.signOut')}
        title={t('nav.signOut')}
        className="inline-flex min-h-[38px] w-[38px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#CCFBF1] bg-white px-0 py-1.5 text-[13px] font-medium text-[#335C5D] transition-colors hover:border-[#FECACA] hover:bg-[#FEF2F2] hover:text-[#DC2626] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488] xl:w-auto xl:px-3 xl:text-sm"
      >
        <SignOut size={16} aria-hidden="true" className="shrink-0 rtl:rotate-180" />
        <span className="hidden xl:inline">{t('nav.signOut')}</span>
      </button>
    </>
  );
};

const MobileAuthControls = ({ userToken, currentUser, roleLabel, onClose, onLogout, t }) => {
  if (!userToken) {
    return (
      <div className="grid grid-cols-2 gap-2">
        <Link
          to="/login"
          onClick={onClose}
          className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3 py-2.5 text-center text-sm font-medium text-[#0D2E2F]"
        >
          {t('nav.signIn')}
        </Link>
        <Link
          to="/register"
          onClick={onClose}
          className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[#0F766E] px-3 py-2.5 text-center text-sm font-semibold text-white hover:bg-[#115E59]"
        >
          {t('nav.createAccount')}
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <Link
        to="/profile"
        onClick={onClose}
        className="flex items-center justify-between rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-3 py-2.5 text-sm font-medium text-[#0D2E2F]"
      >
        <span className="inline-flex items-center gap-2">
          <UserCircle size={18} weight="duotone" aria-hidden="true" className="text-[#0D9488]" />
          {currentUser?.name || t('nav.profile')}
        </span>
        {roleLabel && (
          <span className="rounded bg-[#FEF3C7] px-2 py-0.5 text-xs font-semibold text-[#92400E] ring-1 ring-[#FDE68A]">
            {roleLabel}
          </span>
        )}
      </Link>
      <button
        type="button"
        onClick={onLogout}
        className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-sm font-medium text-[#DC2626]"
      >
        <SignOut size={16} aria-hidden="true" className="rtl:rotate-180" />
        {t('nav.signOut')}
      </button>
    </div>
  );
};

const ThemeToggle = ({ isDark, onToggle, ariaLabel, compact = false }) => (
  <button
    type="button"
    onClick={onToggle}
    aria-label={ariaLabel}
    aria-pressed={isDark}
    className={`inline-flex items-center justify-center rounded-lg border border-[#99F6E4] bg-[#F0FDFA] text-[#0F766E] transition-colors hover:bg-[#CCFBF1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488] ${
      compact ? 'h-11 w-11' : 'min-h-[38px] w-[38px]'
    }`}
  >
    {isDark ? (
      <Sun size={16} weight="duotone" aria-hidden="true" />
    ) : (
      <Moon size={16} weight="duotone" aria-hidden="true" />
    )}
  </button>
);

const LanguageToggle = ({ langLabel, onToggle, ariaLabel, compact = false }) => (
  <button
    type="button"
    onClick={onToggle}
    aria-label={ariaLabel}
    className={`inline-flex items-center justify-center whitespace-nowrap rounded-lg border border-[#99F6E4] bg-[#F0FDFA] font-semibold text-[#0F766E] transition-colors hover:bg-[#CCFBF1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488] ${
      compact ? 'h-11 min-w-11 gap-1 px-3 text-xs' : 'min-h-[38px] gap-1 px-2 py-1.5 text-[13px] xl:gap-1.5 xl:px-3 xl:text-sm'
    }`}
  >
    <Globe size={15} weight="duotone" aria-hidden="true" />
    <span>{langLabel}</span>
  </button>
);

const MobileDrawer = ({ open, permissions, authProps, onClose, onLogout, t }) => {
  if (!open) return null;
  return (
    <div className="border-t border-[#CCFBF1] bg-white px-4 py-4 lg:hidden">
      <nav className="flex flex-col gap-1" aria-label={t('nav.mobileAria')}>
        <PrimaryNavLinks
          canCreateCourse={permissions.canCreateCourse}
          canAccessAdmin={permissions.canAccessAdmin}
          onNavigate={onClose}
          t={t}
        />
      </nav>
      <div className="mt-4 border-t border-[#CCFBF1] pt-4">
        <MobileAuthControls {...authProps} onClose={onClose} onLogout={onLogout} t={t} />
      </div>
    </div>
  );
};

/**
 * Renders the top navigation header with responsive desktop links, theme/language switchers,
 * account controls, and an Escape-dismissible mobile drawer.
 *
 * @returns {React.ReactElement} Sticky header navigation landmark.
 */
export const Navbar = () => {
  const { userToken, currentUser, logoutUser } = useAuth();
  const { lang, toggleLanguage, t } = useLanguage();
  const { isDark, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();

  const permissions = getNavPermissions(userToken, currentUser);
  const roleLabel = currentUser?.role ? t(`role.${currentUser.role}`) : '';
  const langLabel = lang === 'ar' ? t('nav.switchToEnglish') : t('nav.switchToArabic');
  const themeAriaLabel = isDark ? t('nav.themeLightAria') : t('nav.themeDarkAria');

  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const closeMobile = () => setMobileOpen(false);
  const handleLogout = () => {
    closeMobile();
    // Signal ProtectedRoute not to save the departing protected URL as a post-login redirect.
    sessionStorage.setItem('foundry_just_logged_out', '1');
    logoutUser();
    navigate('/login', { replace: true });
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#99F6E4] border-t-2 border-t-[#0F766E] bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-4 xl:px-8">
        <div className="flex items-center gap-3 xl:gap-8">
          <Link
            to="/"
            onClick={closeMobile}
            className="shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
          >
            <BrandMark />
          </Link>
          <nav className="hidden items-center gap-0.5 lg:flex xl:gap-1" aria-label={t('nav.mainAria')}>
            <PrimaryNavLinks
              canCreateCourse={permissions.canCreateCourse}
              canAccessAdmin={permissions.canAccessAdmin}
              t={t}
            />
          </nav>
        </div>

        <div className="hidden shrink-0 items-center gap-1.5 lg:flex xl:gap-2">
          <ThemeToggle isDark={isDark} onToggle={toggleTheme} ariaLabel={themeAriaLabel} />
          <LanguageToggle langLabel={langLabel} onToggle={toggleLanguage} ariaLabel={t('nav.switchAria')} />
          <DesktopAuthControls
            userToken={userToken}
            currentUser={currentUser}
            roleLabel={roleLabel}
            onLogout={handleLogout}
            t={t}
          />
        </div>

        <div className="flex items-center gap-2 lg:hidden">
          <ThemeToggle isDark={isDark} onToggle={toggleTheme} ariaLabel={themeAriaLabel} compact />
          <LanguageToggle
            langLabel={langLabel}
            onToggle={toggleLanguage}
            ariaLabel={t('nav.switchAria')}
            compact
          />
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? t('nav.closeMenu') : t('nav.openMenu')}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#99F6E4] bg-[#F0FDFA] text-[#0B3B3C] transition-colors hover:bg-[#CCFBF1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
          >
            {mobileOpen ? <X size={20} aria-hidden="true" /> : <List size={20} aria-hidden="true" />}
          </button>
        </div>
      </div>

      <MobileDrawer
        open={mobileOpen}
        permissions={permissions}
        authProps={{ userToken, currentUser, roleLabel }}
        onClose={closeMobile}
        onLogout={handleLogout}
        t={t}
      />
    </header>
  );
};
