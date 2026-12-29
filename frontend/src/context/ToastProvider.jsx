/**
 * @file Toast notification provider rendering an accessible `aria-live="polite"` stack
 * styled with Refined Academic Cobalt semantic tokens for native Light and Dark mode parity.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle, Info, Warning, WarningCircle, X } from '@phosphor-icons/react';
import { ToastContext } from './ToastContext';
import { useLanguage } from './LanguageContext';

const VARIANT_STYLES = {
  success: {
    container: 'border-success-border bg-surface text-success',
    icon: CheckCircle,
    iconClass: 'text-success',
  },
  error: {
    container: 'border-danger-border bg-surface text-danger',
    icon: WarningCircle,
    iconClass: 'text-danger',
  },
  warning: {
    container: 'border-warning-border bg-surface text-warning',
    icon: Warning,
    iconClass: 'text-warning',
  },
  info: {
    container: 'border-info-border bg-surface text-info',
    icon: Info,
    iconClass: 'text-info',
  },
};

export const ToastProvider = ({ children }) => {
  const { t } = useLanguage();
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());

  const dismissToast = useCallback((id) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const addToast = useCallback((message, variant = 'info') => {
    if (!message) return;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const duration = variant === 'error' ? 5500 : 4000;

    setToasts((prev) => [...prev.slice(-3), { id, message, variant }]);

    const timer = window.setTimeout(() => {
      timersRef.current.delete(id);
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, duration);
    timersRef.current.set(id, timer);
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  return (
    <ToastContext.Provider value={{ addToast, dismissToast }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed bottom-4 end-4 z-50 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2"
      >
        {toasts.map((toast) => {
          const style = VARIANT_STYLES[toast.variant] || VARIANT_STYLES.info;
          const VariantIcon = style.icon;
          return (
            <div
              key={toast.id}
              role="status"
              className={`pointer-events-auto flex items-start gap-2.5 rounded-md border p-3.5 text-sm shadow-[var(--shadow-sheet-md)] ${style.container}`}
            >
              <VariantIcon
                size={18}
                weight="fill"
                aria-hidden="true"
                className={`mt-0.5 shrink-0 ${style.iconClass}`}
              />
              <p className="min-w-0 flex-1 text-xs font-medium leading-relaxed text-ink sm:text-sm">
                {toast.message}
              </p>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label={t('common.dismiss')}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xs text-ink-muted transition-colors hover:bg-recessed hover:text-ink focus-visible:outline-2 focus-visible:outline-valley-ink"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};
