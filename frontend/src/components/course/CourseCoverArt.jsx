/**
 * @file Deterministic geometric cover artwork for courses without uploaded thumbnails.
 * Uses the Academic Cobalt & Gold harmonious gradient family with crisp vector drafting strokes.
 */
import React from 'react';
import { BookOpen } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';

const COVER_VARIANTS = [
  {
    gradient: 'linear-gradient(135deg, #1E3A8A 0%, #2563EB 100%)',
    paths: (
      <>
        <path d="M0 144L142 18L268 144" stroke="rgba(255,255,255,0.22)" strokeWidth="1.5" />
        <path d="M142 18L420 112" stroke="rgba(251,191,36,0.62)" strokeWidth="1.6" />
        <circle cx="338" cy="40" r="28" stroke="rgba(255,255,255,0.18)" strokeWidth="1.3" />
      </>
    ),
  },
  {
    gradient: 'linear-gradient(135deg, #312E81 0%, #4F46E5 100%)',
    paths: (
      <>
        <rect x="272" y="20" width="112" height="84" rx="8" stroke="rgba(255,255,255,0.20)" strokeWidth="1.5" />
        <line x1="0" y1="104" x2="420" y2="34" stroke="rgba(251,191,36,0.58)" strokeWidth="1.6" />
        <path d="M28 16L112 144" stroke="rgba(255,255,255,0.16)" strokeWidth="1.3" />
      </>
    ),
  },
  {
    gradient: 'linear-gradient(135deg, #065F46 0%, #059669 100%)',
    paths: (
      <>
        <polygon points="72,144 210,16 348,144" stroke="rgba(255,255,255,0.22)" strokeWidth="1.5" />
        <polygon points="138,144 210,64 282,144" stroke="rgba(251,191,36,0.60)" strokeWidth="1.6" />
        <circle cx="76" cy="42" r="20" stroke="rgba(255,255,255,0.16)" strokeWidth="1.3" />
      </>
    ),
  },
  {
    gradient: 'linear-gradient(135deg, #0F295C 0%, #1E40AF 100%)',
    paths: (
      <>
        <path d="M0 116L180 28L420 124" stroke="rgba(255,255,255,0.20)" strokeWidth="1.5" />
        <path d="M104 144L180 28L276 144" stroke="rgba(251,191,36,0.56)" strokeWidth="1.6" />
        <circle cx="348" cy="96" r="26" stroke="rgba(255,255,255,0.16)" strokeWidth="1.3" />
      </>
    ),
  },
];

const getVariantIndex = (seed) => {
  const str = String(seed || 'foundry');
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return hash % COVER_VARIANTS.length;
};

/**
 * Renders a crisp, deterministic Academic Cobalt & Gold geometric course cover placeholder.
 *
 * @param {object} props Component props.
 * @param {string} [props.seed=''] Stable seed (course ID or title) choosing the gradient variant.
 * @param {string} [props.heightClass='h-36'] Tailwind height utility.
 * @param {string} [props.className=''] Additional wrapper classes.
 * @param {React.ReactNode} [props.children] Optional bottom overlay badges/labels.
 * @returns {JSX.Element} Geometric cover container.
 */
export const CourseCoverArt = ({ seed = '', heightClass = 'h-36', className = '', children }) => {
  const variant = COVER_VARIANTS[getVariantIndex(seed)];

  return (
    <div
      className={cn(
        'relative flex w-full items-end justify-between overflow-hidden border-b border-mountain/60 p-3.5',
        heightClass,
        className
      )}
      style={{ backgroundImage: variant.gradient }}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 420 144"
        fill="none"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full rtl:-scale-x-100"
      >
        {variant.paths}
      </svg>

      {!children ? (
        <span
          aria-hidden="true"
          className="relative z-10 m-auto flex h-12 w-12 items-center justify-center rounded-sm border border-white/25 bg-white/12 text-white backdrop-blur-[2px]"
        >
          <BookOpen size={24} weight="duotone" />
        </span>
      ) : (
        children
      )}
    </div>
  );
};
