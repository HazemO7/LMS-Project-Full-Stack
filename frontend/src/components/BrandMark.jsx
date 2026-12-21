/**
 * @file Foundry SVG emblem and optional wordmark component.
 */
import React, { useId } from 'react';

/**
 * Renders the Foundry geometric logo mark and optional wordmark.
 *
 * @param {object} [props] - Component props.
 * @param {string} [props.className=''] - Extra utility classes applied to the outer wrapper.
 * @param {boolean} [props.invert=false] - Uses lighter strokes and white wordmark for dark surfaces.
 * @param {boolean} [props.showWordmark=true] - Whether to render the "Foundry" text alongside the icon.
 * @returns {React.ReactElement} Inline brand mark element.
 */
export const BrandMark = ({ className = '', invert = false, showWordmark = true }) => {
  // Unique gradient ID prevents <defs> collisions when multiple BrandMarks mount on one page.
  const gradId = useId();
  const topColor = invert ? '#165E61' : '#115E59';
  const bottomColor = invert ? '#0D3B3D' : '#0B3B3C';
  const wordmarkColor = invert ? 'text-white' : 'text-[#0B3B3C]';

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width="32"
        height="32"
        viewBox="0 0 36 36"
        fill="none"
        aria-hidden="true"
        className="shrink-0 drop-shadow-xs"
      >
        <defs>
          <linearGradient id={gradId} x1="6" y1="2" x2="30" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={topColor} />
            <stop offset="100%" stopColor={bottomColor} />
          </linearGradient>
        </defs>
        <rect
          x="1"
          y="1"
          width="34"
          height="34"
          rx="9"
          fill={`url(#${gradId})`}
          stroke="#2DD4BF"
          strokeOpacity={invert ? '0.4' : '0.28'}
          strokeWidth="1"
        />
        <path d="M10.5 11.5L12.5 9.5H15.5V26.5H10.5V11.5Z" fill="#FFFFFF" />
        <path d="M15.5 9.5H25.75L23.25 14H15.5V9.5Z" fill="#2DD4BF" />
        <path d="M15.5 16.5H22.75L20.5 20.5H15.5V16.5Z" fill="#CCFBF1" />
        <path d="M23.5 21.25L26.25 24L23.5 26.75L20.75 24L23.5 21.25Z" fill="#F59E0B" />
      </svg>
      {showWordmark && (
        <span
          dir="ltr"
          className={`font-display text-[19px] font-extrabold leading-none tracking-[-0.03em] ${wordmarkColor}`}
        >
          Foundry
        </span>
      )}
    </span>
  );
};
