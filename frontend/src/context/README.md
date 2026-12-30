# Context Providers

## Overview
React Context definitions, hooks, and providers under `frontend/src/context` managing JWT authentication state, bilingual (`ar`/`en`) localization state, light/dark theme state, and toast notification state.

## Interface
- `[AuthContext.js:AuthContext]`: Exported React context initialized with `createContext(null)`.
- `[AuthContext.js:useAuth]`: Exported hook returning `AuthContext` value (`{ userToken, currentUser, userLoading, loginUser, logoutUser, refreshUser, setCurrentUser }`).
- `[AuthProvider.jsx:AuthProvider]`: Exported provider component (`{ children }`) exposing `{ userToken, currentUser, userLoading, loginUser, logoutUser, refreshUser, setCurrentUser }`.
- `[LanguageContext.js:LanguageContext]`: Exported React context initialized with `createContext(null)`.
- `[LanguageContext.js:useLanguage]`: Exported hook returning `LanguageContext` value (`{ lang, setLang, toggleLanguage, isRtl, t, formatCount, tServer }`).
- `[LanguageProvider.jsx:LanguageProvider]`: Exported provider component (`{ children }`) exposing `{ lang, setLang, toggleLanguage, isRtl, t, formatCount, tServer }`.
- `[ThemeContext.js:ThemeContext]`: Exported React context initialized with `createContext(null)`.
- `[ThemeContext.js:useTheme]`: Exported hook returning `ThemeContext` value (`{ theme, isDark, setTheme, toggleTheme }`).
- `[ThemeProvider.jsx:ThemeProvider]`: Exported provider component (`{ children }`) exposing `{ theme, isDark, setTheme, toggleTheme }`.
- `[ToastContext.js:ToastContext]`: Exported React context initialized with `createContext(null)`.
- `[ToastContext.js:useToast]`: Exported hook returning `ToastContext` value (`{ addToast, dismissToast }`).
- `[ToastProvider.jsx:ToastProvider]`: Exported provider component (`{ children }`) exposing `{ addToast, dismissToast }` and rendering the toast notification container.

## Invariants
- `[AuthContext.js:useAuth]`, `[LanguageContext.js:useLanguage]`, `[ThemeContext.js:useTheme]`, & `[ToastContext.js:useToast]`: Throw `Error('useAuth must be used within an AuthProvider')`, `Error('useLanguage must be used within a LanguageProvider')`, `Error('useTheme must be used within ThemeProvider')`, and `Error('useToast must be used within ToastProvider')` when consumed outside their respective providers.
- `[AuthProvider.jsx:AuthProvider]`: Initializes `userLoading` to `Boolean(localStorage.getItem('token'))`; tracks a monotonic `authGenRef` and `tokenRef` so stale `refreshUser()` / `useEffect` responses or 401 errors cannot overwrite or clear a newer session after `loginUser`, `logoutUser`, or cross-tab `'storage'` changes; treats unchanged-token `loginUser` calls via `refreshUser()` and ignores unchanged `'storage'` events instead of resetting `currentUser` and stalling `userLoading`; makes best-effort attempts via `clearQuizDrafts()` to remove `foundry_quiz_draft_*` `sessionStorage` keys when observing `clearStoredSession`, `loginUser` token changes, or `handleStorage` token changes (ignoring storage errors so auth transitions never fail). In `logoutUser(options = {})`, snapshots `localStorage.getItem('token')` before clearing `'token'` and React state inside `try/finally`, calling `authAPI.logout(tokenSnapshot)` unless `options?.skipApi` is truthy.
- `[LanguageProvider.jsx:LanguageProvider]`: Initializes `lang` to `'en'` only when `localStorage.getItem('foundry_lang') === 'en'` (defaulting to `'ar'`), derives `isRtl = lang === 'ar'`, and resolves translation keys via `dict[key] ?? TRANSLATIONS.en[key] ?? key` (where `dict = TRANSLATIONS[lang] || TRANSLATIONS.ar`) with `{{paramKey}}` token replacement.
- `[ThemeProvider.jsx:ThemeProvider]`: Initializes `theme` to `'dark'` only when `localStorage.getItem('foundry_theme') === 'dark'` (defaulting to `'light'`, including when `localStorage` throws), exposes `setTheme` accepting strictly `'light' | 'dark'`, and derives `isDark = theme === 'dark'`.
- `[ToastProvider.jsx:ToastProvider]`: Consumes `useLanguage()` for `t('common.dismiss')`; returns early in `addToast` when `!message`; caps active toasts at 4 items via `prev.slice(-3)`; sets auto-dismiss timeout to `5500ms` when `variant === 'error'` and `4000ms` otherwise; falls back to `VARIANT_STYLES.info` for unknown variants.

## Side Effects
- `[AuthProvider.jsx:AuthProvider]`: Reads/writes/removes `'token'` in `localStorage`, removes matching `'foundry_quiz_draft_*'` entries from `sessionStorage` on session clear or token change, attaches/removes a `window` `'storage'` listener (`e.key === 'token' || e.key === null`) to synchronize cross-tab logout and account switches, calls `usersAPI.getMe()` in `refreshUser` and `useEffect` (when `userToken` is truthy), and calls `authAPI.logout(tokenSnapshot)` (ignoring rejections via `.catch(() => {})`) in `logoutUser` unless `skipApi` is true.
- `[LanguageProvider.jsx:LanguageProvider]`: Reads/writes `'foundry_lang'` in `localStorage` and mutates `document.documentElement.lang`, `document.documentElement.dir` (`'rtl'` or `'ltr'`), and `document.title`.
- `[ThemeProvider.jsx:ThemeProvider]`: Reads/writes `'foundry_theme'` in `localStorage` inside `try/catch` and toggles `'dark'` on `document.documentElement.classList`.
- `[ToastProvider.jsx:ToastProvider]`: Schedules `window.setTimeout` in `addToast`, clears timers via `window.clearTimeout` in `dismissToast` and unmount `useEffect`, and renders a fixed `aria-live="polite"` toast container with `role="status"` items in the DOM.

## Verification
- Run: `npm run lint && npm run build` (from `frontend/`)
