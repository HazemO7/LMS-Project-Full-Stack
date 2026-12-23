import * as React from 'react';
import * as ProgressPrimitive from '@radix-ui/react-progress';
import { cn } from '@/lib/utils';

const Progress = React.forwardRef(
  ({ className, value = 0, indicatorClassName, ...props }, ref) => {
    const safeValue = Math.max(0, Math.min(100, Number(value) || 0));
    return (
      <ProgressPrimitive.Root
        ref={ref}
        value={safeValue}
        className={cn(
          'relative h-2 w-full overflow-hidden rounded-xs border border-mountain bg-recessed',
          className
        )}
        {...props}
      >
        <ProgressPrimitive.Indicator
          className={cn(
            'h-full w-full bg-gold transition-[width] duration-200 ease-out',
            indicatorClassName
          )}
          style={{ width: `${safeValue}%` }}
        />
      </ProgressPrimitive.Root>
    );
  }
);
Progress.displayName = ProgressPrimitive.Root.displayName;

export { Progress };
