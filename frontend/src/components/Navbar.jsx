/**
 * @file Sticky architectural navigation bar built on Folded Sheet tokens,
 * Radix DropdownMenu (reducing staff header clutter), Tooltip, and RTL-aware Sheet drawer.
 */
import React, { useState } from 'react';
import { flushSync } from 'react-dom';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  CaretDown,
  ChalkboardTeacher,
  Globe,
  List,
  Moon,
  Plus,
  ShieldCheck,
  SignOut,
  Sun,
  UserCircle,
} from '@phosphor-icons/react';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/context/ThemeContext';
import { canAuthorCourses, isAdminOrSuper } from '@/utils/roleUtils';
import { cn } from '@/lib/utils';
import { BrandMark } from './BrandMark';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

const EMPTY_NAV_PERMISSIONS = { canCreateCourse: false, canAccessAdmin: false };

const getNavPermissions = (userToken, currentUser) => {
  const isAuthenticatedActiveUser = Boolean(userToken) && Boolean(currentUser);
  if (!isAuthenticatedActiveUser) return EMPTY_NAV_PERMISSIONS;
  if (currentUser.mustChangePassword) return EMPTY_NAV_PERMISSIONS;
  return {
    canCreateCourse: canAuthorCourses(currentUser),
    canAccessAdmin: isAdminOrSuper(currentUser),
  };
};

const canUseSheetTransition = () => {
  if (typeof window === 'undefined') return false;
  if (typeof document === 'undefined') return false;
  if (!document.startViewTransition) return false;
  return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
};

const runSheetTransition = (callback) => {
  if (!canUseSheetTransition()) {
    callback();
    return;
  }
  try {
    const transition = document.startViewTransition(() => {
      flushSync(callback);
    });
    // Rapid consecutive theme/language toggles abort the previous transition by design.
    transition?.ready?.catch(() => {});
    transition?.finished?.catch(() => {});
  } catch {
    callback();
  }
};

const getInitials = (name) => {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

const desktopLinkClass = ({ isActive }) =>
  cn(
    'relative inline-flex min-h-9 items-center whitespace-nowrap rounded-xs px-3 py-1.5 text-sm font-medium transition-colors',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt',
    isActive
      ? 'bg-cobalt-soft font-semibold text-cobalt-ink'
      : 'text-ink-secondary hover:bg-recessed/70 hover:text-ink'
  );

const mobileLinkClass = ({ isActive }) =>
  cn(
    'flex min-h-11 w-full items-center gap-2.5 rounded-sm px-3.5 py-2.5 text-sm font-medium transition-colors',
    'focus-visible:outline-2 focus-visible:outline-cobalt',
    isActive
      ? 'bg-cobalt-soft font-semibold text-cobalt-ink ring-1 ring-valley-line'
      : 'text-ink-secondary hover:bg-recessed hover:text-ink'
  );

const PublicLinks = ({ mobile = false, onNavigate, t }) => {
  const linkCls = mobile ? mobileLinkClass : desktopLinkClass;
  return (
    <>
      <NavLink to="/" end className={linkCls} onClick={onNavigate}>
        {t('nav.home')}
      </NavLink>
      <NavLink to="/courses" className={linkCls} onClick={onNavigate}>
        {t('nav.courses')}
      </NavLink>
      <NavLink to="/about" className={linkCls} onClick={onNavigate}>
        {t('nav.about')}
      </NavLink>
      <NavLink to="/contact" className={linkCls} onClick={onNavigate}>
        {t('nav.contact')}
      </NavLink>
    </>
  );
};

const AccountMenu = ({ currentUser, roleLabel, permissions, onLogout, t }) => {
  const profileLabel = currentUser?.name || t('nav.profile');
  const initials = getInitials(currentUser?.name);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-sm border border-mountain bg-recessed/60 py-1.5 ps-1.5 pe-3 text-sm font-semibold text-ink transition-colors hover:bg-recessed focus-visible:outline-2 focus-visible:outline-valley-ink"
        >
          {initials ? (
            <span
              aria-hidden="true"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xs bg-cobalt font-display text-xs font-bold text-on-cobalt"
            >
              {initials}
            </span>
          ) : (
            <UserCircle size={20} weight="duotone" aria-hidden="true" className="shrink-0 text-cobalt-ink" />
          )}
          <span className="max-w-[9rem] truncate">{profileLabel}</span>
          <CaretDown size={13} aria-hidden="true" className="shrink-0 text-ink-muted" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="flex items-center justify-between gap-2 font-normal">
          <span className="truncate text-sm font-semibold text-ink">{profileLabel}</span>
          {roleLabel && <Badge variant="gold">{roleLabel}</Badge>}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/profile">
            <UserCircle size={16} weight="duotone" aria-hidden="true" />
            {t('nav.profile')}
          </Link>
        </DropdownMenuItem>
        {permissions.canCreateCourse && (
          <>
            <DropdownMenuItem asChild>
              <Link to="/instructor">
                <ChalkboardTeacher size={16} weight="duotone" aria-hidden="true" />
                {t('nav.instructorStudio')}
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link to="/course/new">
                <Plus size={16} weight="bold" aria-hidden="true" />
                {t('nav.createCourse')}
              </Link>
            </DropdownMenuItem>
          </>
        )}
        {permissions.canAccessAdmin && (
          <DropdownMenuItem asChild>
            <Link to="/admin">
              <ShieldCheck size={16} weight="duotone" aria-hidden="true" />
              {t('nav.adminConsole')}
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={(e) => {
            e.preventDefault();
            onLogout();
          }}
          className="text-danger focus:bg-danger-bg focus:text-danger"
        >
          <SignOut size={16} aria-hidden="true" className="rtl:rotate-180" />
          {t('nav.signOut')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

const DesktopUtilityControls = ({
  langLabel,
  langAriaLabel,
  themeAriaLabel,
  isDark,
  onLanguageToggle,
  onThemeToggle,
  userToken,
  currentUser,
  roleLabel,
  permissions,
  onLogout,
  t,
}) => (
  <div className="hidden shrink-0 items-center gap-2 lg:flex">
    <div className="inline-flex items-center rounded-sm border border-mountain bg-recessed/70 p-0.5">
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={onLanguageToggle}
            title={langAriaLabel}
            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xs px-2.5 text-xs font-semibold text-ink transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-valley-ink"
          >
            <Globe size={15} weight="duotone" aria-hidden="true" className="text-ink-secondary" />
            <span>{langLabel}</span>
            <span className="sr-only"> — {langAriaLabel}</span>
          </button>
        </TooltipTrigger>
        <TooltipContent>{langAriaLabel}</TooltipContent>
      </Tooltip>

      <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-mountain" />

      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={onThemeToggle}
            aria-label={themeAriaLabel}
            aria-pressed={isDark}
            title={themeAriaLabel}
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xs text-ink transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-valley-ink"
          >
            {isDark ? (
              <Sun size={16} weight="duotone" aria-hidden="true" />
            ) : (
              <Moon size={16} weight="duotone" aria-hidden="true" />
            )}
          </button>
        </TooltipTrigger>
        <TooltipContent>{themeAriaLabel}</TooltipContent>
      </Tooltip>
    </div>

    {!userToken ? (
      <div className="flex items-center gap-2">
        <NavLink
          to="/login"
          className={({ isActive }) =>
            cn(
              'inline-flex min-h-10 items-center whitespace-nowrap rounded-xs px-3 py-2 text-sm font-medium transition-colors',
              'focus-visible:outline-2 focus-visible:outline-valley-ink',
              isActive
                ? 'bg-valley font-semibold text-valley-ink'
                : 'text-ink-secondary hover:bg-recessed hover:text-ink'
            )
          }
        >
          {t('nav.signIn')}
        </NavLink>
        <Button asChild size="sm" className="min-h-10 px-4">
          <Link to="/register">{t('nav.createAccount')}</Link>
        </Button>
      </div>
    ) : (
      <AccountMenu
        currentUser={currentUser}
        roleLabel={roleLabel}
        permissions={permissions}
        onLogout={onLogout}
        t={t}
      />
    )}
  </div>
);

const MobileDrawerFooter = ({ userToken, currentUser, roleLabel, onClose, onLogout, t }) => {
  const initials = getInitials(currentUser?.name);
  return (
    <div className="border-t border-mountain pt-4">
      {!userToken ? (
        <div className="grid grid-cols-2 gap-2">
          <Button asChild variant="outline">
            <Link to="/login" onClick={onClose}>{t('nav.signIn')}</Link>
          </Button>
          <Button asChild>
            <Link to="/register" onClick={onClose}>{t('nav.createAccount')}</Link>
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <Link
            to="/profile"
            onClick={onClose}
            className="flex min-h-11 items-center justify-between gap-2 rounded-sm border border-mountain bg-recessed/70 px-3 py-2 text-sm font-medium text-ink"
          >
            <span className="inline-flex min-w-0 items-center gap-2.5">
              {initials ? (
                <span
                  aria-hidden="true"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xs bg-cobalt font-display text-xs font-bold text-on-cobalt"
                >
                  {initials}
                </span>
              ) : (
                <UserCircle size={18} weight="duotone" aria-hidden="true" className="shrink-0 text-cobalt-ink" />
              )}
              <span className="truncate">{currentUser?.name || t('nav.profile')}</span>
            </span>
            {roleLabel && <Badge variant="gold">{roleLabel}</Badge>}
          </Link>
          <Button
            type="button"
            variant="outline"
            onClick={onLogout}
            className="border-danger-border bg-danger-bg text-danger hover:bg-danger-bg/80"
          >
            <SignOut size={16} aria-hidden="true" className="rtl:rotate-180" />
            {t('nav.signOut')}
          </Button>
        </div>
      )}
    </div>
  );
};

const MobileControlsDrawer = ({
  mobileOpen,
  onOpenChange,
  onClose,
  isRtl,
  isDark,
  langLabel,
  langAriaLabel,
  themeAriaLabel,
  onLanguageToggle,
  onThemeToggle,
  userToken,
  currentUser,
  roleLabel,
  permissions,
  onLogout,
  t,
}) => (
  <div className="flex items-center gap-1.5 lg:hidden">
    <button
      type="button"
      onClick={onThemeToggle}
      aria-label={themeAriaLabel}
      aria-pressed={isDark}
      className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-sm border border-strong bg-surface text-ink transition-colors hover:bg-recessed focus-visible:outline-2 focus-visible:outline-valley-ink"
    >
      {isDark ? (
        <Sun size={18} weight="duotone" aria-hidden="true" />
      ) : (
        <Moon size={18} weight="duotone" aria-hidden="true" />
      )}
    </button>

    <button
      type="button"
      onClick={onLanguageToggle}
      className="inline-flex h-11 min-w-11 cursor-pointer items-center justify-center gap-1 rounded-sm border border-strong bg-surface px-2.5 text-xs font-semibold text-ink transition-colors hover:bg-recessed focus-visible:outline-2 focus-visible:outline-valley-ink"
    >
      <Globe size={16} weight="duotone" aria-hidden="true" />
      <span>{langLabel}</span>
      <span className="sr-only"> — {langAriaLabel}</span>
    </button>

    <Sheet open={mobileOpen} onOpenChange={onOpenChange}>
      <SheetTrigger asChild>
        <button
          type="button"
          aria-label={mobileOpen ? t('nav.closeMenu') : t('nav.openMenu')}
          className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-sm border border-strong bg-surface text-ink transition-colors hover:bg-recessed focus-visible:outline-2 focus-visible:outline-valley-ink"
        >
          <List size={20} aria-hidden="true" />
        </button>
      </SheetTrigger>
      <SheetContent
        side={isRtl ? 'start' : 'end'}
        closeLabel={t('nav.closeMenu')}
        className="justify-between"
      >
        <div className="space-y-5">
          <SheetHeader>
            <SheetTitle>
              <BrandMark />
            </SheetTitle>
          </SheetHeader>

          <nav className="flex flex-col gap-1" aria-label={t('nav.mobileAria')}>
            <PublicLinks mobile onNavigate={onClose} t={t} />
            {permissions.canCreateCourse && (
              <>
                <NavLink to="/instructor" className={mobileLinkClass} onClick={onClose}>
                  <ChalkboardTeacher size={18} weight="duotone" aria-hidden="true" />
                  {t('nav.instructorStudio')}
                </NavLink>
                <NavLink to="/course/new" className={mobileLinkClass} onClick={onClose}>
                  <Plus size={18} weight="bold" aria-hidden="true" />
                  {t('nav.createCourse')}
                </NavLink>
              </>
            )}
            {permissions.canAccessAdmin && (
              <NavLink to="/admin" className={mobileLinkClass} onClick={onClose}>
                <ShieldCheck size={18} weight="duotone" aria-hidden="true" />
                {t('nav.adminConsole')}
              </NavLink>
            )}
          </nav>
        </div>

        <MobileDrawerFooter
          userToken={userToken}
          currentUser={currentUser}
          roleLabel={roleLabel}
          onClose={onClose}
          onLogout={onLogout}
          t={t}
        />
      </SheetContent>
    </Sheet>
  </div>
);

export const Navbar = () => {
  const { userToken, currentUser, logoutUser } = useAuth();
  const { lang, isRtl, toggleLanguage, t } = useLanguage();
  const { isDark, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();

  const permissions = getNavPermissions(userToken, currentUser);
  const roleLabel = currentUser?.role ? t(`role.${currentUser.role}`) : '';
  const langLabel = lang === 'ar' ? t('nav.switchToEnglish') : t('nav.switchToArabic');
  const themeAriaLabel = isDark ? t('nav.themeLightAria') : t('nav.themeDarkAria');
  const langAriaLabel = t('nav.switchAria');

  const closeMobile = () => setMobileOpen(false);
  const handleLogout = () => {
    closeMobile();
    sessionStorage.setItem('foundry_just_logged_out', '1');
    logoutUser();
    navigate('/login', { replace: true });
  };

  const handleThemeToggle = () => runSheetTransition(toggleTheme);
  const handleLanguageToggle = () => runSheetTransition(toggleLanguage);

  return (
    <TooltipProvider delayDuration={200}>
      <header className="sticky top-0 z-40 h-16 overflow-x-clip border-b border-mountain bg-surface/95 shadow-[0_1px_3px_rgba(15,23,42,0.04)] backdrop-blur-sm lg:h-[72px]">
        <div className="relative z-10 mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6 lg:gap-10">
            <Link
              to="/"
              onClick={closeMobile}
              className="shrink-0 rounded-xs focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-valley-ink"
            >
              <BrandMark />
            </Link>

            <nav className="hidden items-center gap-1 lg:flex" aria-label={t('nav.mainAria')}>
              <PublicLinks t={t} />
            </nav>
          </div>

          <DesktopUtilityControls
            langLabel={langLabel}
            langAriaLabel={langAriaLabel}
            themeAriaLabel={themeAriaLabel}
            isDark={isDark}
            onLanguageToggle={handleLanguageToggle}
            onThemeToggle={handleThemeToggle}
            userToken={userToken}
            currentUser={currentUser}
            roleLabel={roleLabel}
            permissions={permissions}
            onLogout={handleLogout}
            t={t}
          />

          <MobileControlsDrawer
            mobileOpen={mobileOpen}
            onOpenChange={setMobileOpen}
            onClose={closeMobile}
            isRtl={isRtl}
            isDark={isDark}
            langLabel={langLabel}
            langAriaLabel={langAriaLabel}
            themeAriaLabel={themeAriaLabel}
            onLanguageToggle={handleLanguageToggle}
            onThemeToggle={handleThemeToggle}
            userToken={userToken}
            currentUser={currentUser}
            roleLabel={roleLabel}
            permissions={permissions}
            onLogout={handleLogout}
            t={t}
          />
        </div>
      </header>
    </TooltipProvider>
  );
};
