import * as React from 'react';
import { cn } from '@/lib/utils';

const Textarea = React.forwardRef(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'flex min-h-24 w-full rounded-sm border border-strong bg-surface px-3.5 py-2.5 text-sm text-ink transition-colors',
      'placeholder:text-ink-muted',
      'focus-visible:outline-none focus-visible:border-cobalt focus-visible:ring-2 focus-visible:ring-cobalt/20 dark:focus-visible:border-cobalt-ink dark:focus-visible:ring-cobalt-ink/25',
      'aria-[invalid=true]:border-danger aria-[invalid=true]:bg-danger-bg/40 aria-[invalid=true]:focus-visible:ring-danger/25',
      'disabled:cursor-not-allowed disabled:bg-recessed disabled:opacity-60',
      className
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export { Textarea };
