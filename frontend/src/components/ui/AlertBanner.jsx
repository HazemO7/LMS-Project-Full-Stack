/**
 * @file Accessible status and alert banner built on Refined Academic Cobalt semantic tokens.
 */
import React from 'react';
import { CheckCircle, Info, Warning, WarningCircle, X } from '@phosphor-icons/react';
import { useLanguage } from '@/context/LanguageContext';
import { cn } from '@/lib/utils';

const VARIANT_STYLES = {
  error: {
    container: 'border-danger-border bg-danger-bg text-danger',
    Icon: WarningCircle,
    role: 'alert',
  },
  success: {
    container: 'border-success-border bg-success-bg text-success',
    Icon: CheckCircle,
    role: 'status',
  },
  warning: {
    container: 'border-warning-border bg-warning-bg text-warning',
    Icon: Warning,
    role: 'alert',
  },
  info: {
    container: 'border-info-border bg-info-bg text-info',
    Icon: Info,
    role: 'status',
  },
};

export const AlertBanner = ({
  variant = 'info',
  children,
  onDismiss,
  className = '',
}) => {
  const { t } = useLanguage();
  const style = VARIANT_STYLES[variant] || VARIANT_STYLES.info;
  const { Icon } = style;

  return (
    <div
      role={style.role}
      className={cn(
        'flex items-start gap-3 rounded-md border px-4 py-3 text-sm leading-relaxed shadow-[0_1px_2px_rgba(15,23,42,0.04)]',
        style.container,
        className
      )}
    >
      <Icon size={18} weight="fill" aria-hidden="true" className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t('common.dismiss')}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xs opacity-75 transition-opacity hover:opacity-100 focus-visible:outline-2 focus-visible:outline-valley-ink"
        >
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
};
