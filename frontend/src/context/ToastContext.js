/**
 * @file Toast notification React context and consumer hook.
 */
import { createContext, useContext } from 'react';

/** Context exposing `addToast` and `dismissToast` notification controls. */
export const ToastContext = createContext(null);

/**
 * Returns the active toast notification controls.
 * @returns {{
 *   addToast: (message: string, variant?: 'success' | 'error' | 'warning' | 'info') => void,
 *   dismissToast: (id: string) => void,
 * }}
 * @throws {Error} When called outside a `ToastProvider`.
 */
export const useToast = () => {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return ctx;
};
