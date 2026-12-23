/**
 * @file Split two-column layout shell for authentication pages (login, register, password reset).
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from '@phosphor-icons/react';
import { useLanguage } from '../context/LanguageContext';
import { BrandMark } from './BrandMark';

/**
 * Renders the branded left aside panel alongside the authentication form card.
 *
 * @param {object} props - Component props.
 * @param {string} props.title - Primary heading displayed above the form.
 * @param {string} props.subtitle - Supporting subtitle below the heading.
 * @param {string} props.asideTitle - Heading inside the dark branded aside panel.
 * @param {string} props.asideBody - Descriptive copy inside the aside panel.
 * @param {string[]} [props.asidePoints=[]] - Optional bullet highlights rendered below the aside body.
 * @param {React.ReactNode} props.children - Form content rendered inside the card body.
 * @returns {React.ReactElement} Two-column auth layout wrapper.
 */
export const AuthShell = ({ title, subtitle, asideTitle, asideBody, asidePoints = [], children }) => {
  const { t } = useLanguage();

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 sm:px-6 lg:grid-cols-12 lg:items-stretch lg:gap-8 lg:px-8 lg:py-16">
      <div className="relative flex flex-col justify-between overflow-hidden rounded-sm border border-[#2D3340] bg-[#13161C] p-8 text-[#F3F3EE] shadow-[var(--shadow-sheet-sm)] lg:col-span-5 lg:p-10">
        <svg
          viewBox="0 0 420 520"
          fill="none"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full rtl:-scale-x-100"
        >
          <path d="M-20 420L210 140L440 280" stroke="#2D3340" strokeOpacity="0.35" strokeWidth="1" />
          <path d="M210 140L280 -20" stroke="#2D3340" strokeOpacity="0.3" strokeWidth="1" />
          <path d="M120 540L265 215L440 85" stroke="#DFB94C" strokeOpacity="0.28" strokeWidth="1" />
        </svg>

        <div className="relative z-10">
          <Link
            to="/"
            className="inline-flex min-h-11 items-center gap-2 rounded-xs py-1.5 text-xs font-medium text-[#C2C7D1] transition-colors hover:text-[#DFB94C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8BC0F5] sm:min-h-9"
          >
            <ArrowLeft size={14} aria-hidden="true" className="rtl:rotate-180" />
            {t('auth.backHome')}
          </Link>

          <div className="mt-6">
            <BrandMark invert />
            <h2 className="mt-6 font-display text-2xl font-bold tracking-tight text-[#F3F3EE]">
              {asideTitle}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#C2C7D1]">{asideBody}</p>
          </div>
        </div>

        {asidePoints.length > 0 && (
          <ul className="relative z-10 mt-8 space-y-3 border-t border-[#2D3340] pt-6">
            {asidePoints.map((point) => (
              <li key={point} className="flex items-start gap-2.5 text-sm text-[#C2C7D1]">
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-xs bg-gold" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-sm border border-mountain bg-surface p-6 shadow-[var(--shadow-sheet-sm)] sm:p-8 lg:col-span-7 lg:p-10">
        <div className="mb-6 border-b border-mountain pb-5">
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            {title}
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary">{subtitle}</p>
        </div>
        {children}
      </div>
    </div>
  );
};
