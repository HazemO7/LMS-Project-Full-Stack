/**
 * @file Sticky architectural navigation bar built on Refined Academic Cobalt tokens,
 * Radix DropdownMenu (reducing staff header clutter), Tooltip, and RTL-aware Sheet drawer.
 */
import React, { useState } from 'react';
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
import { cn } from '@/lib/utils';
import { getPrefetchProps } from '@/routes/routeLoaders';
import { BrandMark } from './BrandMark';
import { CommandSearchModal, NavbarSearchTrigger } from './CommandSearchModal';
import { getInitials, getNavPermissions, runSheetTransition } from './navbarHelpers';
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

const UserAvatar = ({ name, iconSize = 18 }) => {
  const initials = getInitials(name);
  if (initials) {
    return (
      <span
        aria-hidden="true"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xs bg-cobalt font-display text-xs font-bold text-on-cobalt"
      >
        {initials}
      </span>
    );
  }
  return (
    <UserCircle size={iconSize} weight="duotone" aria-hidden="true" className="shrink-0 text-cobalt-ink" />
  );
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
      <NavLink to="/about" className={linkCls} onClick={onNavigate} {...getPrefetchProps('/about')}>
        {t('nav.about')}
      </NavLink>
      <NavLink to="/contact" className={linkCls} onClick={onNavigate} {...getPrefetchProps('/contact')}>
        {t('nav.contact')}
      </NavLink>
    </>
  );
};

const AccountMenu = ({ currentUser, roleLabel, permissions, onLogout, t }) => {
  const profileLabel = currentUser?.name || t('nav.profile');

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-sm border border-mountain bg-recessed/60 py-1.5 ps-1.5 pe-3 text-sm font-semibold text-ink transition-colors hover:bg-recessed focus-visible:outline-2 focus-visible:outline-valley-ink"
        >
          <UserAvatar name={currentUser?.name} iconSize={20} />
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
          <Link to="/profile" {...getPrefetchProps('/profile')}>
            <UserCircle size={16} weight="duotone" aria-hidden="true" />
            {t('nav.profile')}
          </Link>
        </DropdownMenuItem>
        {permissions.canCreateCourse && (
          <>
            <DropdownMenuItem asChild>
              <Link to="/instructor" {...getPrefetchProps('/instructor')}>
                <ChalkboardTeacher size={16} weight="duotone" aria-hidden="true" />
                {t('nav.instructorStudio')}
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link to="/course/new" {...getPrefetchProps('/course/new')}>
                <Plus size={16} weight="bold" aria-hidden="true" />
                {t('nav.createCourse')}
              </Link>
            </DropdownMenuItem>
          </>
        )}
        {permissions.canAccessAdmin && (
          <DropdownMenuItem asChild>
            <Link to="/admin" {...getPrefetchProps('/admin')}>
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
  onOpenSearch,
  userToken,
  currentUser,
  roleLabel,
  permissions,
  onLogout,
  t,
}) => (
  <div className="hidden shrink-0 items-center gap-2 lg:flex">
    <NavbarSearchTrigger onOpen={onOpenSearch} t={t} />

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
          {...getPrefetchProps('/login')}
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
          <Link to="/register" {...getPrefetchProps('/register')}>{t('nav.createAccount')}</Link>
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

const TabletUtilityCapsule = ({
  langLabel,
  langAriaLabel,
  themeAriaLabel,
  isDark,
  onLanguageToggle,
  onThemeToggle,
}) => (
  <div className="hidden items-center rounded-sm border border-mountain bg-recessed/70 p-0.5 sm:inline-flex">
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

    <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-mountain" />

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
  </div>
);

const MobileDrawerPreferences = ({
  isDark,
  themeAriaLabel,
  langAriaLabel,
  onThemeToggle,
  onLanguageToggle,
  t,
}) => (
  <div className="border-t border-mountain pt-4">
    <p className="mb-2.5 text-xs font-semibold text-ink-muted">{t('nav.preferences')}</p>
    <div className="grid grid-cols-2 gap-2">
      <button
        type="button"
        onClick={onThemeToggle}
        aria-label={themeAriaLabel}
        aria-pressed={isDark}
        className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-sm border border-mountain bg-recessed/60 px-3 text-xs font-semibold text-ink transition-colors hover:border-strong hover:bg-recessed focus-visible:outline-2 focus-visible:outline-valley-ink"
      >
        {isDark ? (
          <Sun size={16} weight="duotone" aria-hidden="true" />
        ) : (
          <Moon size={16} weight="duotone" aria-hidden="true" />
        )}
        <span>{isDark ? t('nav.themeLightShort') : t('nav.themeDarkShort')}</span>
      </button>

      <button
        type="button"
        onClick={onLanguageToggle}
        aria-label={langAriaLabel}
        className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-sm border border-mountain bg-recessed/60 px-3 text-xs font-semibold text-ink transition-colors hover:border-strong hover:bg-recessed focus-visible:outline-2 focus-visible:outline-valley-ink"
      >
        <Globe size={16} weight="duotone" aria-hidden="true" />
        <span>{t('nav.switchLangLabel')}</span>
      </button>
    </div>
  </div>
);

const MobileDrawerFooter = ({ userToken, currentUser, roleLabel, onClose, onLogout, t }) => (
  <div className="border-t border-mountain pt-4">
    {!userToken ? (
      <div className="grid grid-cols-2 gap-2">
        <Button asChild variant="outline">
          <Link to="/login" onClick={onClose} {...getPrefetchProps('/login')}>{t('nav.signIn')}</Link>
        </Button>
        <Button asChild>
          <Link to="/register" onClick={onClose} {...getPrefetchProps('/register')}>{t('nav.createAccount')}</Link>
        </Button>
      </div>
    ) : (
      <div className="flex flex-col gap-2">
        <Link
          to="/profile"
          onClick={onClose}
          {...getPrefetchProps('/profile')}
          className="flex min-h-11 items-center justify-between gap-2 rounded-sm border border-mountain bg-recessed/70 px-3 py-2 text-sm font-medium text-ink"
        >
          <span className="inline-flex min-w-0 items-center gap-2.5">
            <UserAvatar name={currentUser?.name} iconSize={18} />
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
  onOpenSearch,
  userToken,
  currentUser,
  roleLabel,
  permissions,
  onLogout,
  t,
}) => (
  <div className="flex shrink-0 items-center gap-1.5 sm:gap-2 lg:hidden">
    <NavbarSearchTrigger compact onOpen={onOpenSearch} t={t} />

    <TabletUtilityCapsule
      langLabel={langLabel}
      langAriaLabel={langAriaLabel}
      themeAriaLabel={themeAriaLabel}
      isDark={isDark}
      onLanguageToggle={onLanguageToggle}
      onThemeToggle={onThemeToggle}
    />

    <Sheet open={mobileOpen} onOpenChange={onOpenChange}>
      <SheetTrigger asChild>
        <button
          type="button"
          aria-label={mobileOpen ? t('nav.closeMenu') : t('nav.openMenu')}
          className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-sm border border-strong bg-surface text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition-colors hover:bg-recessed focus-visible:outline-2 focus-visible:outline-valley-ink sm:h-10 sm:w-10"
        >
          <List size={20} aria-hidden="true" />
        </button>
      </SheetTrigger>
      <SheetContent
        side={isRtl ? 'start' : 'end'}
        closeLabel={t('nav.closeMenu')}
        className="justify-between overflow-y-auto"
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
                <NavLink to="/instructor" className={mobileLinkClass} onClick={onClose} {...getPrefetchProps('/instructor')}>
                  <ChalkboardTeacher size={18} weight="duotone" aria-hidden="true" />
                  {t('nav.instructorStudio')}
                </NavLink>
                <NavLink to="/course/new" className={mobileLinkClass} onClick={onClose} {...getPrefetchProps('/course/new')}>
                  <Plus size={18} weight="bold" aria-hidden="true" />
                  {t('nav.createCourse')}
                </NavLink>
              </>
            )}
            {permissions.canAccessAdmin && (
              <NavLink to="/admin" className={mobileLinkClass} onClick={onClose} {...getPrefetchProps('/admin')}>
                <ShieldCheck size={18} weight="duotone" aria-hidden="true" />
                {t('nav.adminConsole')}
              </NavLink>
            )}
          </nav>

          <MobileDrawerPreferences
            isDark={isDark}
            themeAriaLabel={themeAriaLabel}
            langAriaLabel={langAriaLabel}
            onThemeToggle={onThemeToggle}
            onLanguageToggle={onLanguageToggle}
            t={t}
          />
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
  const { lang, isRtl, toggleLanguage, formatCount, t } = useLanguage();
  const { isDark, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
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
      <header className="sticky top-0 z-40 h-14 overflow-x-clip border-b border-mountain bg-surface/95 shadow-[0_1px_3px_rgba(15,23,42,0.04)] backdrop-blur-sm sm:h-16 lg:h-[72px]">
        <div className="relative z-10 mx-auto flex h-full max-w-7xl items-center justify-between gap-2 px-3.5 sm:gap-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-6 lg:gap-10">
            <Link
              to="/"
              onClick={closeMobile}
              className="shrink-0 rounded-xs focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-valley-ink"
            >
              <BrandMark className="[&_svg]:h-[26px] [&_svg]:w-[26px] [&_span]:text-lg sm:[&_svg]:h-[30px] sm:[&_svg]:w-[30px] sm:[&_span]:text-xl" />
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
            onOpenSearch={() => setSearchOpen(true)}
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
            onOpenSearch={() => setSearchOpen(true)}
            userToken={userToken}
            currentUser={currentUser}
            roleLabel={roleLabel}
            permissions={permissions}
            onLogout={handleLogout}
            t={t}
          />
        </div>
      </header>
      <CommandSearchModal
        open={searchOpen}
        onOpenChange={setSearchOpen}
        userToken={userToken}
        permissions={permissions}
        onToggleTheme={handleThemeToggle}
        onToggleLanguage={handleLanguageToggle}
        formatCount={formatCount}
        t={t}
      />
    </TooltipProvider>
  );
};
