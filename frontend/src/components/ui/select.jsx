/**
 * @file Lightweight native `<select>` primitive aligned with `Input` tokens and WCAG 1.4.11 borders.
 */
import * as React from 'react';
import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const selectVariants = cva(
  'flex w-full cursor-pointer rounded-sm border border-strong bg-surface text-start text-ink transition-colors focus-visible:outline-none focus-visible:border-cobalt focus-visible:ring-2 focus-visible:ring-cobalt/20 dark:focus-visible:border-cobalt-ink dark:focus-visible:ring-cobalt-ink/25 aria-[invalid=true]:border-danger aria-[invalid=true]:bg-danger-bg/40 aria-[invalid=true]:focus-visible:ring-danger/25 disabled:cursor-not-allowed disabled:bg-recessed disabled:opacity-60',
  {
    variants: {
      size: {
        default: 'min-h-11 px-3.5 py-2 text-sm',
        sm: 'min-h-11 px-3 py-1.5 text-xs font-semibold sm:min-h-9',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  }
);

const Select = React.forwardRef(({ className, size, children, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(selectVariants({ size, className }))}
    {...props}
  >
    {children}
  </select>
));
Select.displayName = 'Select';

export { Select, selectVariants };
