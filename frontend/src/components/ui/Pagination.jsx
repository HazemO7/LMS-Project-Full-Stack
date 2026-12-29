/**
 * @file Shared pagination navigation controls with RTL-aware arrow icons.
 */
import React from 'react';
import { ArrowLeft, ArrowRight } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';
import { Button } from './button';

export const Pagination = ({
  page,
  totalPages,
  onPageChange,
  ariaLabel,
  prevLabel,
  nextLabel,
  pageOfLabel,
  className = '',
}) => {
  if (totalPages <= 1) return null;

  return (
    <nav
      aria-label={ariaLabel}
      className={cn('flex items-center justify-center gap-2 sm:gap-3', className)}
    >
      <Button
        type="button"
        variant="outline"
        disabled={page <= 1}
        onClick={() => onPageChange(Math.max(1, page - 1))}
        className="px-2.5 text-xs sm:px-4 sm:text-sm"
      >
        <ArrowLeft size={15} aria-hidden="true" className="rtl:rotate-180" />
        {prevLabel}
      </Button>

      <span className="font-mono-tabular inline-flex min-h-11 items-center whitespace-nowrap rounded-sm border border-mountain bg-surface px-2.5 py-2 text-xs font-semibold text-ink shadow-[var(--shadow-sheet-sm)] sm:px-3.5">
        {pageOfLabel}
      </span>

      <Button
        type="button"
        variant="outline"
        disabled={page >= totalPages}
        onClick={() => onPageChange(Math.min(totalPages, page + 1))}
        className="px-2.5 text-xs sm:px-4 sm:text-sm"
      >
        {nextLabel}
        <ArrowRight size={15} aria-hidden="true" className="rtl:rotate-180" />
      </Button>
    </nav>
  );
};
