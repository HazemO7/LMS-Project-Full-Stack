/**
 * @file Split two-column layout shell for authentication pages (login, register, password reset)
 * featuring an atmospheric Academic Cobalt & Gold backdrop and editorial studio aside artwork.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from '@phosphor-icons/react';
import { useLanguage } from '../context/LanguageContext';
import { BrandMark } from './BrandMark';
import authCobaltBg from '../assets/auth-cobalt-bg.webp';

/**
 * Renders the atmospheric auth page wrapper with branded aside artwork and elevated form card.
 *
 * @param {object} props - Component props.
 * @param {string} props.title - Primary heading displayed above the form.
 * @param {string} props.subtitle - Supporting subtitle below the heading.
 * @param {string} props.asideTitle - Heading inside the branded aside panel.
 * @param {string} props.asideBody - Descriptive copy inside the aside panel.
 * @param {string[]} [props.asidePoints=[]] - Optional bullet highlights rendered below the aside body.
 * @param {React.ReactNode} props.children - Form content rendered inside the card body.
 * @returns {React.ReactElement} Two-column auth layout wrapper.
 */
export const AuthShell = ({ title, subtitle, asideTitle, asideBody, asidePoints = [], children }) => {
  const { t } = useLanguage();

  return (
    <section className="auth-page-bg relative flex min-h-[calc(100vh-4rem)] items-center overflow-hidden">
      <svg
        viewBox="0 0 1440 900"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full rtl:-scale-x-100"
      >
        <path
          d="M-80 760 Q 320 420 760 560 T 1560 180"
          stroke="var(--brand-primary)"
          strokeOpacity="0.10"
          strokeWidth="1.5"
        />
        <path
          d="M-60 220 Q 480 40 980 280 T 1540 620"
          stroke="var(--accent-gold)"
          strokeOpacity="0.14"
          strokeWidth="1.2"
        />
        <circle
          cx="1260"
          cy="140"
          r="210"
          stroke="var(--brand-primary)"
          strokeOpacity="0.07"
          strokeWidth="1.2"
        />
      </svg>

      <div className="relative z-10 mx-auto grid w-full max-w-6xl gap-5 px-4 py-5 sm:gap-6 sm:px-6 sm:py-10 lg:grid-cols-12 lg:items-stretch lg:gap-8 lg:px-8 lg:py-14">
        <div className="cobalt-band relative order-2 flex min-h-0 flex-col justify-between overflow-hidden rounded-md border border-cobalt-deep/30 p-5 text-white shadow-[var(--shadow-sheet-md)] sm:p-8 lg:order-1 lg:col-span-5 lg:min-h-[480px] lg:p-10">
          <img
            src={authCobaltBg}
            alt=""
            aria-hidden="true"
            decoding="async"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center rtl:-scale-x-100"
          />
          <div aria-hidden="true" className="auth-aside-scrim pointer-events-none absolute inset-0" />

          <div className="relative z-10">
            <Link
              to="/"
              className="hidden min-h-9 items-center gap-2 rounded-sm border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-blue-50 backdrop-blur-[2px] transition-colors hover:bg-white/20 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white lg:inline-flex"
            >
              <ArrowLeft size={14} aria-hidden="true" className="rtl:rotate-180" />
              {t('auth.backHome')}
            </Link>

            <div className="lg:mt-7">
              <BrandMark invert />
              <h2 className="mt-5 font-display text-2xl font-bold tracking-tight text-white lg:mt-6">
                {asideTitle}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-blue-100">{asideBody}</p>
            </div>
          </div>

          {asidePoints.length > 0 && (
            <ul className="relative z-10 mt-8 space-y-3 border-t border-white/20 pt-5 lg:mt-10 lg:pt-6">
              {asidePoints.map((point) => (
                <li key={point} className="flex items-start gap-2.5 text-sm text-blue-50">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-gold-bright shadow-[0_0_0_3px_rgba(251,191,36,0.20)]" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="order-1 rounded-md border border-mountain bg-surface/98 p-5 shadow-[var(--shadow-sheet-md)] backdrop-blur-xs sm:p-8 lg:order-2 lg:col-span-7 lg:p-10">
          <Link
            to="/"
            className="mb-4 inline-flex min-h-9 items-center gap-1.5 rounded-xs text-xs font-semibold text-cobalt-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt lg:hidden"
          >
            <ArrowLeft size={14} aria-hidden="true" className="rtl:rotate-180" />
            {t('auth.backHome')}
          </Link>
          <div className="mb-6 border-b border-mountain pb-5">
            <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {title}
            </h1>
            <p className="mt-1.5 text-sm text-ink-secondary">{subtitle}</p>
          </div>
          {children}
        </div>
      </div>
    </section>
  );
};
