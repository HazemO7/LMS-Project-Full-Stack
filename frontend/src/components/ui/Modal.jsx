/**
 * @file Accessible modal dialog primitive with scroll lock, focus trap, focus restore, and Escape dismissal.
 */
import React, { useEffect, useId, useRef } from 'react';
import { X } from '@phosphor-icons/react';
import { useLanguage } from '../../context/LanguageContext';

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Moves focus to the first interactive element inside the dialog, falling back to the panel itself.
 *
 * @param {HTMLElement} panel - Dialog container element.
 */
const focusFirstElement = (panel) => {
  const focusable = panel.querySelectorAll(FOCUSABLE_SELECTOR);
  if (focusable.length > 0) {
    focusable[0].focus();
  } else {
    panel.focus();
  }
};

/**
 * Keeps keyboard Tab / Shift+Tab navigation trapped within the open dialog panel.
 *
 * @param {KeyboardEvent} e - Keydown event for the Tab key.
 * @param {HTMLElement|null} panel - Dialog container element.
 */
const trapTabNavigation = (e, panel) => {
  if (!panel) return;
  const focusable = Array.from(panel.querySelectorAll(FOCUSABLE_SELECTOR));
  if (focusable.length === 0) {
    e.preventDefault();
    panel.focus();
    return;
  }

  const first = focusable[0];
  const last = focusable[focusable.length - 1];

  // Pull focus back inside the modal if it somehow landed outside (e.g. browser chrome or programmatic focus).
  if (!panel.contains(document.activeElement)) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
    return;
  }

  if (e.shiftKey) {
    if (document.activeElement === first || document.activeElement === panel) {
      e.preventDefault();
      last.focus();
    }
  } else if (document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
};

/**
 * Accessible modal overlay that locks body scrolling, traps Tab focus,
 * restores the previously focused element on close, and closes on Escape or backdrop mousedown.
 *
 * @param {object} props - Component props.
 * @param {boolean} props.open - Controls modal visibility and active side effects.
 * @param {() => void} props.onClose - Callback invoked on close button, Escape, or backdrop press.
 * @param {string} props.title - Dialog heading linked via `aria-labelledby`.
 * @param {string} [props.description] - Optional descriptive subtitle under the heading.
 * @param {React.ReactNode} props.children - Scrollable dialog body content.
 * @param {string} [props.maxWidthClass='max-w-lg'] - Tailwind max-width class for the panel.
 * @returns {React.ReactElement|null} Modal dialog tree, or null when closed.
 */
export const Modal = ({
  open,
  onClose,
  title,
  description,
  children,
  maxWidthClass = 'max-w-lg',
}) => {
  const { t } = useLanguage();
  const titleId = useId();
  const panelRef = useRef(null);

  useEffect(() => {
    if (!open) return;

    // Remember the trigger element and lock background scroll while the dialog is open.
    const previouslyFocused = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Defer focus to the next macrotask so newly mounted children exist in the DOM.
    const focusTimer = window.setTimeout(() => {
      if (panelRef.current) focusFirstElement(panelRef.current);
    }, 0);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'Tab') {
        trapTabNavigation(e, panelRef.current);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B3B3C]/65 p-4"
      // Use mousedown instead of click so dragging text out of the dialog does not accidentally dismiss it.
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`flex max-h-[calc(100vh-2rem)] w-full flex-col ${maxWidthClass} overflow-hidden rounded-xl border border-[#99F6E4] bg-white shadow-xl outline-none`}
      >
        <div className="h-1 shrink-0 w-full bg-gradient-to-r from-[#0D9488] to-[#F59E0B]" />
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[#CCFBF1] bg-[#F0FDFA] px-6 py-4">
          <div>
            <h2
              id={titleId}
              className="font-display text-lg font-semibold text-[#0D2E2F]"
            >
              {title}
            </h2>
            {description && (
              <p className="mt-1 text-sm text-[#335C5D]">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.closeModal')}
            className="rounded-lg p-1.5 text-[#335C5D] transition-colors hover:bg-[#CCFBF1] hover:text-[#0D2E2F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9488]"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
};
