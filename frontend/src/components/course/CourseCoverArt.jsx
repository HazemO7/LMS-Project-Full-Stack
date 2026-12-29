/**
 * @file Deterministic architectural inline-SVG cover artwork for courses without uploaded thumbnails.
 * Uses the Academic Cobalt, Indigo, Emerald, and Midnight Navy system palette with Warm Gold accents.
 * Language-agnostic schematics keep covers crisp across both English LTR and Arabic RTL catalogs.
 */
import React from 'react';
import { cn } from '@/lib/utils';

const COVER_VARIANTS = [
  {
    gradient: 'linear-gradient(135deg, #0F295C 0%, #1E3A8A 55%, #1D4ED8 100%)',
    paths: (
      <>
        <g stroke="rgba(255,255,255,0.08)" strokeWidth="1">
          <line x1="0" y1="36" x2="420" y2="36" />
          <line x1="0" y1="72" x2="420" y2="72" />
          <line x1="0" y1="108" x2="420" y2="108" />
          <line x1="84" y1="0" x2="84" y2="144" />
          <line x1="168" y1="0" x2="168" y2="144" />
          <line x1="252" y1="0" x2="252" y2="144" />
          <line x1="336" y1="0" x2="336" y2="144" />
        </g>
        <path
          d="M112 72 H164 M256 72 H308"
          stroke="rgba(251,191,36,0.78)"
          strokeWidth="2"
          strokeDasharray="5 4"
        />
        <rect
          x="36"
          y="46"
          width="76"
          height="52"
          rx="8"
          fill="rgba(15,41,92,0.58)"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1.5"
        />
        <rect x="50" y="61" width="38" height="5" rx="2.5" fill="rgba(219,234,254,0.75)" />
        <rect x="50" y="73" width="26" height="4" rx="2" fill="rgba(147,197,253,0.45)" />
        <rect x="50" y="83" width="46" height="4" rx="2" fill="rgba(147,197,253,0.3)" />

        <rect
          x="164"
          y="38"
          width="92"
          height="68"
          rx="10"
          fill="rgba(29,78,216,0.48)"
          stroke="rgba(251,191,36,0.78)"
          strokeWidth="1.6"
        />
        <rect x="180" y="55" width="44" height="5" rx="2.5" fill="#FDE68A" />
        <rect x="180" y="67" width="60" height="4" rx="2" fill="rgba(255,255,255,0.65)" />
        <rect x="180" y="78" width="48" height="4" rx="2" fill="rgba(255,255,255,0.35)" />
        <rect x="180" y="89" width="32" height="4" rx="2" fill="rgba(255,255,255,0.35)" />

        <rect
          x="308"
          y="46"
          width="76"
          height="52"
          rx="8"
          fill="rgba(15,41,92,0.58)"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1.5"
        />
        <rect x="322" y="61" width="32" height="5" rx="2.5" fill="rgba(110,231,183,0.85)" />
        <rect x="322" y="73" width="46" height="4" rx="2" fill="rgba(255,255,255,0.45)" />
        <rect x="322" y="83" width="28" height="4" rx="2" fill="rgba(255,255,255,0.3)" />

        <circle cx="112" cy="72" r="4" fill="#FBBF24" />
        <circle cx="164" cy="72" r="4" fill="#FBBF24" />
        <circle cx="256" cy="72" r="4" fill="#FBBF24" />
        <circle cx="308" cy="72" r="4" fill="#FBBF24" />
      </>
    ),
  },
  {
    gradient: 'linear-gradient(135deg, #1E1B4B 0%, #312E81 52%, #4F46E5 100%)',
    paths: (
      <>
        <g stroke="rgba(255,255,255,0.07)" strokeWidth="1">
          <line x1="0" y1="48" x2="420" y2="48" />
          <line x1="0" y1="96" x2="420" y2="96" />
          <line x1="210" y1="0" x2="210" y2="144" />
        </g>
        <rect
          x="42"
          y="30"
          width="136"
          height="84"
          rx="10"
          fill="rgba(30,27,75,0.62)"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1.5"
        />
        <rect x="56" y="44" width="38" height="6" rx="3" fill="rgba(224,231,255,0.85)" />
        <rect x="56" y="58" width="96" height="4" rx="2" fill="rgba(199,210,254,0.45)" />
        <rect x="56" y="69" width="76" height="4" rx="2" fill="rgba(199,210,254,0.35)" />
        <rect x="56" y="84" width="44" height="16" rx="4" fill="rgba(251,191,36,0.25)" stroke="rgba(251,191,36,0.7)" strokeWidth="1" />
        <rect x="108" y="84" width="54" height="16" rx="4" fill="rgba(255,255,255,0.12)" stroke="rgba(255,255,255,0.24)" strokeWidth="1" />

        <path d="M178 72 H242" stroke="rgba(251,191,36,0.82)" strokeWidth="2" strokeDasharray="4 4" />
        <circle cx="210" cy="72" r="5" fill="#FBBF24" />
        <circle cx="210" cy="72" r="10" fill="none" stroke="rgba(251,191,36,0.35)" strokeWidth="1.4" />

        <rect
          x="242"
          y="30"
          width="136"
          height="84"
          rx="10"
          fill="rgba(30,27,75,0.62)"
          stroke="rgba(199,210,254,0.45)"
          strokeWidth="1.5"
        />
        <rect x="326" y="44" width="38" height="6" rx="3" fill="rgba(224,231,255,0.85)" />
        <rect x="268" y="58" width="96" height="4" rx="2" fill="rgba(199,210,254,0.45)" />
        <rect x="288" y="69" width="76" height="4" rx="2" fill="rgba(199,210,254,0.35)" />
        <rect x="320" y="84" width="44" height="16" rx="4" fill="rgba(251,191,36,0.25)" stroke="rgba(251,191,36,0.7)" strokeWidth="1" />
        <rect x="258" y="84" width="54" height="16" rx="4" fill="rgba(255,255,255,0.12)" stroke="rgba(255,255,255,0.24)" strokeWidth="1" />
      </>
    ),
  },
  {
    gradient: 'linear-gradient(135deg, #064E3B 0%, #065F46 48%, #0F295C 100%)',
    paths: (
      <>
        <g stroke="rgba(255,255,255,0.07)" strokeWidth="1">
          <line x1="0" y1="36" x2="420" y2="36" />
          <line x1="0" y1="72" x2="420" y2="72" />
          <line x1="0" y1="108" x2="420" y2="108" />
        </g>
        <path d="M128 50 L172 72 M128 94 L172 72 M248 72 L292 72" stroke="rgba(251,191,36,0.72)" strokeWidth="1.8" />
        <rect
          x="36"
          y="30"
          width="92"
          height="36"
          rx="7"
          fill="rgba(6,78,59,0.72)"
          stroke="rgba(110,231,183,0.48)"
          strokeWidth="1.4"
        />
        <rect x="48" y="42" width="46" height="4" rx="2" fill="rgba(209,250,229,0.85)" />
        <rect x="48" y="51" width="64" height="4" rx="2" fill="rgba(167,243,208,0.45)" />

        <rect
          x="36"
          y="78"
          width="92"
          height="36"
          rx="7"
          fill="rgba(6,78,59,0.72)"
          stroke="rgba(110,231,183,0.48)"
          strokeWidth="1.4"
        />
        <rect x="48" y="90" width="38" height="4" rx="2" fill="rgba(209,250,229,0.85)" />
        <rect x="48" y="99" width="58" height="4" rx="2" fill="rgba(167,243,208,0.45)" />

        <rect
          x="172"
          y="42"
          width="76"
          height="60"
          rx="10"
          fill="rgba(15,41,92,0.68)"
          stroke="rgba(251,191,36,0.78)"
          strokeWidth="1.6"
        />
        <rect x="186" y="58" width="48" height="5" rx="2.5" fill="#FDE68A" />
        <rect x="186" y="69" width="38" height="4" rx="2" fill="rgba(255,255,255,0.65)" />
        <rect x="186" y="79" width="46" height="4" rx="2" fill="rgba(255,255,255,0.35)" />

        <circle
          cx="332"
          cy="72"
          r="38"
          fill="rgba(15,41,92,0.52)"
          stroke="rgba(110,231,183,0.62)"
          strokeWidth="1.6"
        />
        <circle cx="332" cy="72" r="24" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" strokeDasharray="4 3" />
        <circle cx="332" cy="48" r="4" fill="#34D399" />
        <circle cx="356" cy="72" r="4" fill="#FBBF24" />
        <circle cx="332" cy="96" r="4" fill="#34D399" />
        <circle cx="308" cy="72" r="4" fill="#93C5FD" />
        <circle cx="248" cy="72" r="3.5" fill="#FBBF24" />
        <circle cx="172" cy="72" r="3.5" fill="#FBBF24" />
      </>
    ),
  },
  {
    gradient: 'linear-gradient(135deg, #0B1F47 0%, #153471 55%, #1E40AF 100%)',
    paths: (
      <>
        <g stroke="rgba(255,255,255,0.07)" strokeWidth="1">
          <line x1="0" y1="36" x2="420" y2="36" />
          <line x1="0" y1="108" x2="420" y2="108" />
          <line x1="105" y1="0" x2="105" y2="144" />
          <line x1="315" y1="0" x2="315" y2="144" />
        </g>
        <rect
          x="44"
          y="28"
          width="128"
          height="88"
          rx="10"
          fill="rgba(11,31,71,0.72)"
          stroke="rgba(251,191,36,0.7)"
          strokeWidth="1.5"
        />
        <rect x="60" y="44" width="60" height="6" rx="3" fill="#FDE68A" />
        <line x1="60" y1="60" x2="156" y2="60" stroke="rgba(255,255,255,0.18)" strokeWidth="1" />
        <rect x="60" y="72" width="76" height="4" rx="2" fill="rgba(191,219,254,0.7)" />
        <rect x="60" y="83" width="62" height="4" rx="2" fill="rgba(147,197,253,0.45)" />
        <rect x="60" y="94" width="44" height="4" rx="2" fill="rgba(110,231,183,0.65)" />

        <path d="M172 72 H248" stroke="rgba(251,191,36,0.8)" strokeWidth="2" strokeDasharray="5 4" />
        <circle cx="172" cy="72" r="4" fill="#FBBF24" />
        <circle cx="210" cy="72" r="4.5" fill="#34D399" />
        <circle cx="248" cy="72" r="4" fill="#FBBF24" />

        <rect
          x="248"
          y="28"
          width="128"
          height="88"
          rx="10"
          fill="rgba(11,31,71,0.72)"
          stroke="rgba(110,231,183,0.58)"
          strokeWidth="1.5"
        />
        <rect x="264" y="44" width="52" height="6" rx="3" fill="#6EE7B7" />
        <line x1="264" y1="60" x2="360" y2="60" stroke="rgba(255,255,255,0.18)" strokeWidth="1" />
        <rect x="264" y="72" width="84" height="4" rx="2" fill="rgba(255,255,255,0.6)" />
        <rect x="264" y="83" width="68" height="4" rx="2" fill="rgba(147,197,253,0.45)" />
        <rect x="264" y="94" width="76" height="4" rx="2" fill="rgba(251,191,36,0.55)" />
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
 * Renders a crisp, deterministic Academic Cobalt architectural SVG course cover.
 *
 * @param {object} props Component props.
 * @param {string} [props.seed=''] Stable seed (course ID or title) choosing the diagram variant.
 * @param {string} [props.heightClass='h-40'] Tailwind height utility.
 * @param {string} [props.className=''] Additional wrapper classes.
 * @param {React.ReactNode} [props.children] Optional overlay badges positioned by the caller.
 * @returns {JSX.Element} Architectural cover container.
 */
export const CourseCoverArt = ({ seed = '', heightClass = 'h-40', className = '', children }) => {
  const variant = COVER_VARIANTS[getVariantIndex(seed)];

  return (
    <div
      className={cn(
        'relative flex w-full items-start justify-end overflow-hidden border-b border-mountain/60 p-3',
        heightClass,
        className
      )}
      style={{ backgroundImage: variant.gradient }}
    >
      <div className="cover-art-motion pointer-events-none absolute inset-0">
        <svg
          aria-hidden="true"
          viewBox="0 0 420 144"
          fill="none"
          preserveAspectRatio="xMidYMid slice"
          className="h-full w-full rtl:-scale-x-100"
        >
          {variant.paths}
        </svg>
      </div>

      {children}
    </div>
  );
};
