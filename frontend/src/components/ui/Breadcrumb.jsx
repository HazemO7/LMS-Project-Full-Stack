/**
 * @file Hierarchical navigation breadcrumb component with RTL support.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { CaretRight } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';

export const Breadcrumb = ({ items = [], ariaLabel, invert = false, className = '' }) => {
  if (!items.length) return null;

  const linkClass = invert
    ? 'text-blue-100 hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-white rounded-xs'
    : 'text-cobalt-ink hover:text-cobalt dark:hover:text-cobalt-ink dark:hover:underline focus-visible:outline-2 focus-visible:outline-cobalt rounded-xs';
  const currentClass = invert ? 'font-semibold text-white' : 'font-semibold text-ink';
  const sepClass = invert ? 'text-blue-200/60' : 'text-ink-muted';

  return (
    <nav aria-label={ariaLabel} className={className}>
      <ol className="flex flex-wrap items-center gap-1.5 text-xs font-medium">
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <li key={`${item.label}-${idx}`} className="inline-flex items-center gap-1.5">
              {idx > 0 && (
                <CaretRight
                  size={12}
                  weight="bold"
                  aria-hidden="true"
                  className={cn('shrink-0 rtl:rotate-180', sepClass)}
                />
              )}
              {isLast || !item.to ? (
                <span aria-current={isLast ? 'page' : undefined} className={currentClass}>
                  <bdi>{item.label}</bdi>
                </span>
              ) : (
                <Link to={item.to} className={cn('py-1 transition-colors', linkClass)}>
                  <bdi>{item.label}</bdi>
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
};
