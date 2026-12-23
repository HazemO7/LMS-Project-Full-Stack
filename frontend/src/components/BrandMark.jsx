/**
 * @file Foundry geometric Chamfered Foundry Die emblem and wordmark lockup.
 */
import React, { useId } from 'react';
import { cn } from '@/lib/utils';

const SIZE_MAP = {
  sm: { icon: 26, text: 'text-lg', gap: 'gap-2' },
  md: { icon: 30, text: 'text-xl', gap: 'gap-2.5' },
  lg: { icon: 34, text: 'text-2xl', gap: 'gap-3' },
};

export const BrandMark = ({ className = '', invert = false, showWordmark = true, size = 'md' }) => {
  const foilId = useId();
  const { icon, text, gap } = SIZE_MAP[size] || SIZE_MAP.md;

  return (
    <span dir="ltr" className={cn('inline-flex items-center select-none', gap, className)}>
      <svg
        width={icon}
        height={icon}
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id={foilId} x1="14" y1="3" x2="29" y2="19" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F4DA84" />
            <stop offset="55%" stopColor="#DFB94C" />
            <stop offset="100%" stopColor="#B38B1D" />
          </linearGradient>
        </defs>
        {/* Outer chamfered monolith die plate (anodized bezel in dark/inverted surfaces) */}
        <path
          d="M5.5 3.5H21.3L28.5 10.7V26.5C28.5 27.6 27.6 28.5 26.5 28.5H5.5C4.4 28.5 3.5 27.6 3.5 26.5V5.5C3.5 4.4 4.4 3.5 5.5 3.5Z"
          strokeWidth="1"
          className={
            invert
              ? 'fill-[#1D222C] stroke-[#3A4252]'
              : 'fill-[#0E0F12] stroke-[#0E0F12] dark:fill-[#1D222C] dark:stroke-[#3A4252]'
          }
        />
        {/* Folded gold-foil corner dog-ear flap echoing .chamfer-cta */}
        <path
          d="M21.5 3L29 10.5H22.9C22.13 10.5 21.5 9.87 21.5 9.1V3Z"
          fill={`url(#${foilId})`}
        />
        {/* Precision-milled chalk-white F spine and top bar (4px uniform stroke) */}
        <path d="M8 8.5H19.7V12.5H12V24H8Z" fill="#F7F7F5" />
        {/* Cantilevered gold-foil mid-bar (1.8px negative-space channel, 45° bevel) */}
        <path d="M13.8 15H19.7L16.3 19H13.8Z" fill={`url(#${foilId})`} />
      </svg>
      {showWordmark && (
        <span
          className={cn(
            'font-display font-extrabold leading-none tracking-[-0.035em]',
            text,
            invert ? 'text-[#F3F3EE]' : 'text-ink'
          )}
        >
          Foundry
        </span>
      )}
    </span>
  );
};
