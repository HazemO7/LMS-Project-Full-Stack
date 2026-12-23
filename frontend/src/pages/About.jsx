/**
 * @file About page for route `/about` (public access, Read mode monograph).
 * Presents Foundry's learning model, getting-started sequence, and platform architecture ledger.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Books, LockKey, Path } from '@phosphor-icons/react';
import { useLanguage } from '@/context/LanguageContext';
import { Button } from '@/components/ui/button';

export const About = () => {
  const { t } = useLanguage();

  const architectureItems = [
    {
      icon: Books,
      title: t('about.f1Title'),
      description: t('about.f1Body'),
    },
    {
      icon: LockKey,
      title: t('about.f2Title'),
      description: t('about.f2Body'),
    },
    {
      icon: Path,
      title: t('about.f3Title'),
      description: t('about.f3Body'),
    },
  ];

  return (
    <div className="bg-canvas text-ink">
      {/* Calm Read-mode monograph header + Getting Started Ledger */}
      <section className="border-b border-mountain">
        <div className="mx-auto grid max-w-6xl items-start gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:px-8 lg:py-16">
          <div className="lg:col-span-7">
            <h1 className="font-display text-3xl font-bold text-ink text-balance sm:text-4xl ltr:tracking-[-0.02em] ltr:leading-[1.12] rtl:leading-[1.3]">
              {t('about.title')}
            </h1>
            <p className="mt-5 max-w-[65ch] text-base leading-relaxed text-ink-secondary">
              {t('about.p1')}
            </p>
            <p className="mt-4 max-w-[65ch] text-base leading-relaxed text-ink-secondary">
              {t('about.p2')}
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg" className="border-0 chamfer-cta">
                <Link to="/courses">
                  {t('about.browse')}
                  <ArrowRight size={16} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg">
                <Link to="/contact">{t('about.contact')}</Link>
              </Button>
            </div>
          </div>

          <aside className="rounded-sm border border-mountain bg-surface p-6 shadow-[var(--shadow-sheet-sm)] sm:p-7 lg:col-span-5">
            <h2 className="font-display text-lg font-bold text-ink">
              {t('about.guideTitle')}
            </h2>
            <ol className="mt-5 divide-y divide-mountain">
              {[1, 2, 3, 4].map((step) => (
                <li key={step} className="flex items-start gap-3.5 py-3.5 first:pt-0 last:pb-0">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-xs border border-gold/60 bg-gold-soft font-mono-tabular text-xs font-bold text-gold-ink">
                    {step}
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-ink">
                      {t(`about.guide${step}Title`)}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">
                      {t(`about.guide${step}Body`)}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </aside>
        </div>
      </section>

      {/* Horizontal Platform Architecture Specification Ledger */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="divide-y divide-mountain border-y border-mountain">
          {architectureItems.map((item) => {
            const ItemIcon = item.icon;
            return (
              <div
                key={item.title}
                className="grid items-start gap-4 py-7 lg:grid-cols-12 lg:gap-8"
              >
                <div className="flex items-center gap-3 lg:col-span-4">
                  <ItemIcon
                    size={22}
                    weight="duotone"
                    aria-hidden="true"
                    className="shrink-0 text-valley-ink"
                  />
                  <h2 className="font-display text-lg font-bold text-ink">
                    {item.title}
                  </h2>
                </div>
                <p className="max-w-[65ch] text-sm leading-relaxed text-ink-secondary sm:text-base lg:col-span-8">
                  {item.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
