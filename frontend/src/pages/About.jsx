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
      toneClass: 'bg-cobalt-soft text-cobalt-ink',
      title: t('about.f1Title'),
      description: t('about.f1Body'),
    },
    {
      icon: LockKey,
      toneClass: 'bg-indigo-soft text-indigo-ink',
      title: t('about.f2Title'),
      description: t('about.f2Body'),
    },
    {
      icon: Path,
      toneClass: 'bg-success-bg text-success',
      title: t('about.f3Title'),
      description: t('about.f3Body'),
    },
  ];

  return (
    <div className="bg-canvas text-ink">
      {/* Airy architectural split hero + light-framed Getting Started card */}
      <section className="border-b border-mountain bg-surface">
        <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-8 sm:gap-10 sm:px-6 sm:py-12 lg:grid-cols-12 lg:gap-12 lg:px-8 lg:py-16">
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

            <div className="mt-6 grid grid-cols-1 gap-2.5 sm:mt-8 sm:flex sm:flex-wrap sm:gap-3">
              <Button asChild variant="default" size="lg" className="w-full justify-center sm:w-auto">
                <Link to="/courses">
                  {t('about.browse')}
                  <ArrowRight size={16} weight="bold" aria-hidden="true" className="rtl:rotate-180" />
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="w-full justify-center sm:w-auto">
                <Link to="/contact">{t('about.contact')}</Link>
              </Button>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="architectural-frame rounded-lg border border-mountain p-3 shadow-[var(--shadow-sheet-md)]">
              <aside className="rounded-md border border-mountain bg-surface p-5 text-ink shadow-[var(--shadow-sheet-sm)] sm:p-7">
                <h2 className="font-display text-lg font-bold text-ink">
                  {t('about.guideTitle')}
                </h2>
                <ol className="mt-5 divide-y divide-mountain">
                  {[1, 2, 3, 4].map((step) => (
                    <li key={step} className="flex items-start gap-3.5 py-3.5 first:pt-0 last:pb-0">
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-xs border border-valley-line bg-cobalt-soft font-mono-tabular text-xs font-bold text-cobalt-ink">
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
          </div>
        </div>
      </section>

      {/* Horizontal Platform Architecture Specification Ledger */}
      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <div className="divide-y divide-mountain overflow-hidden rounded-md border border-mountain bg-surface shadow-[var(--shadow-sheet-sm)]">
          {architectureItems.map((item) => {
            const ItemIcon = item.icon;
            return (
              <div
                key={item.title}
                className="grid items-start gap-4 p-5 sm:px-8 sm:py-7 lg:grid-cols-12 lg:items-center lg:gap-8"
              >
                <div className="flex items-center gap-4 lg:col-span-4">
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-sm ${item.toneClass}`}
                  >
                    <ItemIcon size={22} weight="duotone" aria-hidden="true" />
                  </span>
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
