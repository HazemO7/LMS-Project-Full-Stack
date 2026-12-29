# UI Components

## Overview
Reusable, accessible UI primitives under `frontend/src/components/ui` providing alert banners, breadcrumb navigation, confirmation dialogs, accessible form error summaries, focus-trapped modals, pagination controls, password inputs, and password strength meters.

## Interface
- `[AlertBanner.jsx:AlertBanner]`: Exported React component accepting `{ variant = 'info', children, onDismiss, className = '' }`.
- `[Breadcrumb.jsx:Breadcrumb]`: Exported React component accepting `{ items = [], ariaLabel, invert = false, className = '' }`.
- `[ConfirmDialog.jsx:ConfirmDialog]`: Exported React component accepting `{ open, onClose, onConfirm, title, message, confirmLabel, loading = false, danger = true }`.
- `[FormErrorSummary.jsx:FormErrorSummary]`: Exported React component accepting `{ errors = {}, fieldMap = {}, submitCount = 0 }`.
- `[Modal.jsx:Modal]`: Exported React component wrapping Radix `Dialog`, accepting `{ open, onClose, title, description, children, maxWidthClass = 'max-w-lg' }`.
- `[Pagination.jsx:Pagination]`: Exported React component accepting `{ page, totalPages, onPageChange, ariaLabel, prevLabel, nextLabel, pageOfLabel, className = '' }`.
- `[PasswordInput.jsx:PasswordInput]`: Exported React component accepting `{ id, label, labelExtra = null, autoComplete, placeholder, disabled = false, error, registration, showLabel, hideLabel }`.
- `[PasswordStrengthMeter.jsx:PasswordStrengthMeter]`: Exported React component accepting `{ password = '', showChecklist = true }`.
- `[RouteLoadingBar.jsx:RouteLoadingBar]` & `[RouteLoadingBar.jsx:PageLoadingSkeleton]`: Indeterminate top route progress bar and architectural page skeleton fallback.
- `[select.jsx:Select]`: Lightweight native `<select>` wrapper matching `Input` focus/error/disabled tokens and `border-strong` WCAG 1.4.11 contrast (`size`: `'default' | 'sm'`).
- `[skeleton.jsx:Skeleton]`: Directional LTR/RTL shimmer skeleton block (`prefers-reduced-motion`-safe).
- `[SmoothImage.jsx:SmoothImage]`: Progressive image wrapper rendering a shimmer underlay and fading in once loaded (handles cached images via callback ref).

## Invariants
- `[AlertBanner.jsx:VARIANT_STYLES]` & `[AlertBanner.jsx:AlertBanner]`: Unknown `variant` falls back to `VARIANT_STYLES.info`; `'error'` and `'warning'` set `role="alert"` while `'success'` and `'info'` set `role="status"`; dismiss `<button type="button">` (`aria-label={t('common.dismiss')}`) renders only when `onDismiss` is truthy; decorative icons set `aria-hidden="true"`.
- `[Breadcrumb.jsx:Breadcrumb]`: Returns `null` when `!items.length`; renders `<nav aria-label={ariaLabel}>` with `<ol>` and `CaretRight` separators (`aria-hidden="true"`, `rtl:rotate-180`) for `idx > 0`; renders `<span>` with `aria-current="page"` on the last item (or `<span>` without link when `!item.to`), otherwise `<Link to={item.to}>`; wraps every `item.label` in `<bdi>`.
- `[ConfirmDialog.jsx:ConfirmDialog]`: Wraps `Modal` with `maxWidthClass="max-w-md"`, renders the `Warning` icon (`aria-hidden="true"`) only when `danger` is truthy, disables both cancel and confirm buttons when `loading` is truthy, and displays `t('common.working')` while loading or `confirmLabel || t('common.delete')` otherwise.
- `[FormErrorSummary.jsx:FormErrorSummary]`: Filters errors to truthy `err?.message`, returns `null` when `submitCount === 0 || entries.length === 0`, renders with `role="alert"`, `tabIndex={-1}`, and `WarningCircle` (`aria-hidden="true"`), and resolves each target ID to `fieldMap[field] || field`.
- `[Modal.jsx:Modal]`: Delegates dialog semantics, Escape handling, scroll locking, backdrop close, and focus trap/restoration to Radix `Dialog` (`./dialog.jsx`).
- `[select.jsx:Select]`: Forwards refs cleanly for `react-hook-form`, uses `cva` size variants (`'default' | 'sm'`), and preserves native accessible keyboard/screen-reader behavior.
- `[Pagination.jsx:Pagination]`: Returns `null` when `totalPages <= 1`; renders `<nav aria-label={ariaLabel}>` with `min-h-[44px]` touch targets and `aria-hidden="true"` `rtl:rotate-180` icons; disables previous button when `page <= 1` (clamping click to `Math.max(1, page - 1)`) and disables next button when `page >= totalPages` (clamping click to `Math.min(totalPages, page + 1)`).
- `[PasswordInput.jsx:PasswordInput]`: Defaults `visible` state to `false` (`type="password"` when false, `"text"` when true); wraps input/button in `dir="ltr"`; binds `<label htmlFor={id}>` to `<input id={id}>` with `aria-invalid={Boolean(error)}`, `aria-describedby={error ? `${id}-error` : undefined}`, and `...registration`; renders `<p id={`${id}-error`}>` only when `error?.message` is truthy; visibility toggle button sets `aria-label={visible ? hideLabel : showLabel}` and `aria-pressed={visible}`.
- `[PasswordStrengthMeter.jsx:PasswordStrengthMeter]` & `[PasswordStrengthMeter.jsx:getStrengthMeta]`: Computes `score` from `getPasswordChecks(password, t)` (`../../utils/passwordRules`), maps `<= 2` to `pw.weak`, `3` to `pw.fair`, `4` to `pw.good`, and `> 4` to `pw.strong` across 5 bar steps, renders the bar and `aria-live="polite"` label only when `password.length > 0`, and renders the checklist only when `showChecklist` is truthy.

## Side Effects
- `[FormErrorSummary.jsx:FormErrorSummary]`: Focuses `containerRef.current` via `useEffect` when `submitCount > prevSubmitCountRef.current` with non-empty errors (mutating `prevSubmitCountRef.current`), and error anchor clicks prevent default and move DOM focus via `document.getElementById(targetId)?.focus()`.
- `[Modal.jsx:Modal]`: While `open` is `true`, sets `document.body.style.overflow = 'hidden'`, schedules `window.setTimeout(..., 0)` to focus the first focusable element, and registers a `window` `'keydown'` listener (`Escape` closes, `Tab` traps focus); cleanup clears the timer, restores prior `overflow`, removes the listener, and restores focus to `previouslyFocused`.

## Verification
- Run: `npm run lint && npm run build` (from `frontend/`)
