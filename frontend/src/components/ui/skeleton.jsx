import * as React from 'react';
import { cn } from '@/lib/utils';

function Skeleton({ className, ...props }) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse rounded-sm bg-recessed', className)}
      {...props}
    />
  );
}

export { Skeleton };
