/**
 * @file Appearance (Light/Dark) and Language/Direction (Arabic RTL / English LTR) preference cards.
 */
import React from 'react';
import { Moon, Sun } from '@phosphor-icons/react';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/context/ThemeContext';
import { runSheetTransition } from '@/components/navbarHelpers';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

const PreferenceOptionCard = ({ active, title, description, icon, onSelect, activeLabel }) => (
  <button
    type="button"
    role="radio"
    aria-checked={active}
    onClick={onSelect}
    className={cn(
      'flex min-h-24 w-full cursor-pointer flex-col items-start justify-between gap-3 rounded-sm border p-4 text-start transition-colors',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt',
      active
        ? 'border-valley-line bg-cobalt-soft/60 ring-1 ring-valley-line'
        : 'border-mountain bg-recessed/40 hover:border-strong hover:bg-recessed/80'
    )}
  >
    <div className="flex w-full items-start justify-between gap-2">
      <span
        className={cn(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border',
          active
            ? 'border-valley-line bg-surface text-cobalt-ink'
            : 'border-mountain bg-surface text-ink-secondary'
        )}
      >
        {icon}
      </span>
      {active && <Badge variant="cobalt">{activeLabel}</Badge>}
    </div>
    <div>
      <p className="text-sm font-semibold text-ink">{title}</p>
      <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">{description}</p>
    </div>
  </button>
);

/**
 * Renders persisted appearance and interface language preference controls inside Account Settings.
 * @returns {React.ReactElement}
 */
export const ProfilePreferencesSection = () => {
  const { lang, setLang, t } = useLanguage();
  const { theme, setTheme } = useTheme();

  const selectTheme = (nextTheme) => {
    if (theme === nextTheme) return;
    runSheetTransition(() => setTheme(nextTheme));
  };

  const selectLang = (nextLang) => {
    if (lang === nextLang) return;
    runSheetTransition(() => setLang(nextLang));
  };

  return (
    <div className="space-y-6">
      <section
        aria-labelledby="profile-appearance-heading"
        className="rounded-md border border-mountain bg-surface p-6 shadow-[var(--shadow-sheet-sm)] sm:p-7"
      >
        <h2 id="profile-appearance-heading" className="font-display text-lg font-semibold text-ink">
          {t('profile.appearanceTitle')}
        </h2>
        <p className="mt-1 text-xs text-ink-secondary">{t('profile.appearanceSubtitle')}</p>

        <div
          role="radiogroup"
          aria-labelledby="profile-appearance-heading"
          className="mt-5 grid gap-4 sm:grid-cols-2"
        >
          <PreferenceOptionCard
            active={theme === 'light'}
            title={t('profile.themeLightTitle')}
            description={t('profile.themeLightDesc')}
            icon={<Sun size={18} weight="duotone" aria-hidden="true" />}
            activeLabel={t('profile.activeBadge')}
            onSelect={() => selectTheme('light')}
          />
          <PreferenceOptionCard
            active={theme === 'dark'}
            title={t('profile.themeDarkTitle')}
            description={t('profile.themeDarkDesc')}
            icon={<Moon size={18} weight="duotone" aria-hidden="true" />}
            activeLabel={t('profile.activeBadge')}
            onSelect={() => selectTheme('dark')}
          />
        </div>
      </section>

      <section
        aria-labelledby="profile-language-heading"
        className="rounded-md border border-mountain bg-surface p-6 shadow-[var(--shadow-sheet-sm)] sm:p-7"
      >
        <h2 id="profile-language-heading" className="font-display text-lg font-semibold text-ink">
          {t('profile.languageTitle')}
        </h2>
        <p className="mt-1 text-xs text-ink-secondary">{t('profile.languageSubtitle')}</p>

        <div
          role="radiogroup"
          aria-labelledby="profile-language-heading"
          className="mt-5 grid gap-4 sm:grid-cols-2"
        >
          <PreferenceOptionCard
            active={lang === 'ar'}
            title={t('profile.langArabicTitle')}
            description={t('profile.langArabicDesc')}
            icon={<span aria-hidden="true" className="font-display text-sm font-bold leading-none">ع</span>}
            activeLabel={t('profile.activeBadge')}
            onSelect={() => selectLang('ar')}
          />
          <PreferenceOptionCard
            active={lang === 'en'}
            title={t('profile.langEnglishTitle')}
            description={t('profile.langEnglishDesc')}
            icon={<span aria-hidden="true" className="font-mono text-xs font-bold leading-none">EN</span>}
            activeLabel={t('profile.activeBadge')}
            onSelect={() => selectLang('en')}
          />
        </div>
      </section>
    </div>
  );
};
