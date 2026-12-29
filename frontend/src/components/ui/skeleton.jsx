import * as React from 'react';
import { cn } from '@/lib/utils';

function Skeleton({ className, ...props }) {
  return (
    <div
      aria-hidden="true"
      className={cn('skeleton-shimmer rounded-sm', className)}
      {...props}
    />
  );
}

export { Skeleton };
