/**
 * @file Hero section and 4-tile live platform snapshot strip for the About page.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Books,
  Compass,
  GlobeHemisphereWest,
  Stack,
  UsersThree,
} from '@phosphor-icons/react';
import heroStudioImg from '@/assets/hero-slide-studio.jpg';
import { Button } from '@/components/ui/button';
import { SmoothImage } from '@/components/ui/SmoothImage';
import { getPrefetchProps } from '@/routes/routeLoaders';
import { buildPlatformStats, resolveCatalogDisplay } from './aboutData';

const STAT_ICONS = {
  books: Books,
  users: UsersThree,
  stack: Stack,
  globe: GlobeHemisphereWest,
};

const FloatingCapabilityChip = ({ icon, toneClass, label, value, positionClass, isNumeric }) => {
  const ChipIcon = icon;
  return (
    <div
      className={`absolute z-10 hidden max-w-[17rem] items-center gap-2.5 rounded-xl border border-mountain/85 bg-surface/95 px-3 py-2 shadow-[var(--shadow-sheet-md)] backdrop-blur-sm sm:flex ${positionClass}`}
    >
      <span
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${toneClass}`}
      >
        <ChipIcon size={16} weight="duotone" aria-hidden="true" />
      </span>
      <div className="min-w-0 leading-tight">
        <p className="text-[10px] leading-tight font-medium text-ink-muted">{label}</p>
        <p className={`text-xs leading-snug font-bold text-ink ${isNumeric ? 'tabular-nums' : ''}`}>
          {value}
        </p>
      </div>
    </div>
  );
};

const PlatformSnapshotStrip = ({ courseCount, formatCount, t }) => {
  const stats = buildPlatformStats({ courseCount, formatCount, t });

  return (
    <dl className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:mt-12 lg:grid-cols-4">
      {stats.map((stat) => {
        const Icon = STAT_ICONS[stat.iconName] || Books;
        return (
          <div
            key={stat.label}
            className="relative flex items-center gap-3.5 overflow-hidden rounded-md border border-mountain bg-surface px-4 py-3.5 shadow-[var(--shadow-sheet-sm)] sm:px-5 sm:py-4"
          >
            <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-[3px] ${stat.barClass}`} />
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border ${stat.toneClass}`}
            >
              <Icon size={18} weight="duotone" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <dt className="text-xs font-medium text-ink-muted">{stat.label}</dt>
              <dd
                className={`text-sm font-semibold text-ink ${stat.isNumeric ? 'tabular-nums' : ''}`}
              >
                {stat.value}
              </dd>
            </div>
          </div>
        );
      })}
    </dl>
  );
};

export const AboutHeroSection = ({ courseCount, formatCount, t }) => {
  const catalogLabel = resolveCatalogDisplay(courseCount, formatCount, t);

  return (
    <section className="border-b border-mountain bg-gradient-to-b from-[#EBF2FF]/90 via-[#F4F7FC] to-canvas dark:from-[#0E1B36] dark:via-[#0D162B] dark:to-canvas">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8 lg:py-14">
        <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-6">
            <p className="inline-flex items-center gap-2 rounded-full border border-valley-line bg-cobalt-soft px-3 py-1 text-xs font-semibold text-cobalt-ink">
              <Compass size={14} weight="duotone" aria-hidden="true" />
              <span>{t('about.eyebrow')}</span>
            </p>
            <h1 className="mt-4 font-display text-3xl font-bold text-ink text-balance sm:text-4xl lg:text-[2.65rem] ltr:tracking-[-0.025em] ltr:leading-[1.1] rtl:leading-[1.28]">
              {t('about.title')}
            </h1>
            <p className="mt-5 max-w-[60ch] text-base leading-relaxed text-ink-secondary">
              {t('about.p1')}
            </p>
            <p className="mt-4 max-w-[60ch] text-base leading-relaxed text-ink-secondary">
              {t('about.p2')}
            </p>

            <div className="mt-6 grid grid-cols-1 gap-2.5 sm:mt-8 sm:flex sm:flex-wrap sm:gap-3">
              <Button asChild variant="default" size="lg" className="w-full justify-center sm:w-auto">
                <Link to="/courses" {...getPrefetchProps('/courses')}>
                  {t('about.browse')}
                  <ArrowRight size={16} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="w-full justify-center sm:w-auto">
                <Link to="/contact" {...getPrefetchProps('/contact')}>
                  {t('about.contact')}
                </Link>
              </Button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative">
              <div className="architectural-frame rounded-xl border border-mountain p-2.5 shadow-[var(--shadow-sheet-md)] sm:p-3">
                <SmoothImage
                  src={heroStudioImg}
                  alt={t('about.heroVisualAlt')}
                  loading="eager"
                  fetchPriority="high"
                  wrapperClassName="aspect-[16/10] w-full rounded-lg bg-recessed"
                  className="h-full w-full object-cover"
                />
              </div>

              <FloatingCapabilityChip
                icon={GlobeHemisphereWest}
                toneClass="border-success-border bg-success-bg text-success"
                label={t('about.chipTopLabel')}
                value={t('about.chipTopValue')}
                positionClass="-top-3 end-3"
              />
              <FloatingCapabilityChip
                icon={Books}
                toneClass="border-valley-line bg-cobalt-soft text-cobalt-ink"
                label={t('about.chipBottomLabel')}
                value={catalogLabel}
                positionClass="-bottom-3 start-3"
                isNumeric={courseCount > 0}
              />
            </div>
          </div>
        </div>

        <PlatformSnapshotStrip courseCount={courseCount} formatCount={formatCount} t={t} />
      </div>
    </section>
  );
};
