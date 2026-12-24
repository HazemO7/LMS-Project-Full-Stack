import * as React from 'react';
import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 whitespace-nowrap rounded-xs border px-2 py-0.5 text-xs font-semibold leading-snug transition-colors',
  {
    variants: {
      variant: {
        default: 'border-mountain bg-recessed text-ink-secondary',
        cobalt: 'border-valley-line bg-cobalt-soft text-cobalt-ink',
        indigo: 'border-indigo/25 bg-indigo-soft text-indigo-ink',
        gold: 'border-gold/45 bg-gold-soft text-gold-ink',
        valley: 'border-valley-line bg-valley text-valley-ink',
        success: 'border-success-border bg-success-bg text-success',
        warning: 'border-warning-border bg-warning-bg text-warning',
        destructive: 'border-danger-border bg-danger-bg text-danger',
        outline: 'border-strong bg-transparent text-ink',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

function Badge({ className, variant, ...props }) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
