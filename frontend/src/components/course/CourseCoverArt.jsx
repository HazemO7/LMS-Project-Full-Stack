/**
 * @file Default cover artwork for courses without uploaded thumbnails.
 * Uses bundled Nano Banana editorial photography resolved by exact seeded title,
 * topic keywords, or a deterministic fallback hash. All covers stay text-free
 * across both English LTR and Arabic RTL catalogs.
 */
import React from 'react';
import { cn } from '@/lib/utils';
import { resolveCourseCover } from './courseCoverRegistry';

/**
 * Renders a bundled Nano Banana editorial photo cover matched by seeded title,
 * topic keywords, or a deterministic fallback hash.
 *
 * @param {object} props Component props.
 * @param {string} [props.seed=''] Stable seed (course ID or title) used for deterministic fallback selection.
 * @param {string} [props.title=''] Course title used for exact/keyword cover lookup and image alt text.
 * @param {string} [props.heightClass='h-40'] Tailwind height utility.
 * @param {string} [props.className=''] Additional wrapper classes.
 * @param {React.ReactNode} [props.children] Optional overlay badges positioned by the caller.
 * @returns {JSX.Element} Default course cover container.
 */
export const CourseCoverArt = ({
  seed = '',
  title = '',
  heightClass = 'h-40',
  className = '',
  children,
}) => {
  const coverSrc = resolveCourseCover({ title, seed });

  return (
    <div
      className={cn(
        'relative flex w-full items-start justify-end overflow-hidden border-b border-mountain/60 bg-recessed p-3',
        heightClass,
        className
      )}
    >
      <img
        src={coverSrc}
        alt={title || ''}
        loading="lazy"
        className="cover-art-motion pointer-events-none absolute inset-0 h-full w-full object-cover"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/25 via-transparent to-slate-950/15"
      />
      {children}
    </div>
  );
};
