/**
 * @file Indeterminate top route-loading progress bar and architectural page skeleton fallback.
 */
import React from 'react';
import { Skeleton } from './skeleton';

/**
 * Renders a subtle fixed top indeterminate progress bar during route transitions or hydration.
 * Pass `label` only when rendered standalone; omit when paired with a `role="status"` skeleton wrapper.
 *
 * @param {object} props
 * @param {string} [props.label] - Accessible status label for standalone usage.
 * @returns {JSX.Element}
 */
export function RouteLoadingBar({ label }) {
  const statusProps = label
    ? { role: 'status', 'aria-label': label }
    : { 'aria-hidden': 'true' };

  return (
    <div
      {...statusProps}
      className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-cobalt-soft/70 dark:bg-cobalt-soft/40"
    >
      <div className="route-loading-bar-indicator" />
    </div>
  );
}

const PageSkeletonHeader = () => (
  <div className="border-b border-mountain bg-surface">
    <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-7 sm:px-6 lg:px-8">
      <div className="min-w-0 space-y-2.5">
        <Skeleton className="h-3.5 w-32" />
        <Skeleton className="h-8 w-64 max-w-[75vw]" />
        <Skeleton className="h-4 w-80 max-w-[85vw]" />
      </div>
      <div className="flex items-center gap-2.5">
        <Skeleton className="h-10 w-28" />
        <Skeleton className="hidden h-10 w-28 sm:block" />
      </div>
    </div>
  </div>
);

const PageSkeletonCard = () => (
  <div className="overflow-hidden rounded-md border border-mountain bg-surface shadow-[var(--shadow-sheet-sm)]">
    <Skeleton className="h-40 w-full rounded-none" />
    <div className="space-y-3 p-5">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-5 w-4/5" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-2/3" />
    </div>
  </div>
);

/**
 * Renders a top progress bar paired with a layout-matched page skeleton to replace blank spinners.
 *
 * @param {object} props
 * @param {string} props.label - Localized screen-reader loading status text.
 * @returns {JSX.Element}
 */
export function PageLoadingSkeleton({ label }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className="min-h-[65vh]">
      <RouteLoadingBar />
      <PageSkeletonHeader />
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((item) => (
            <PageSkeletonCard key={item} />
          ))}
        </div>
      </div>
    </div>
  );
}
