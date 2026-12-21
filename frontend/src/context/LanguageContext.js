/**
 * @file Localization (EN/AR) and RTL direction React context and consumer hook.
 */
import { createContext, useContext } from 'react';

/** Context holding active language, RTL flag, translation helpers, and server error mapper. */
export const LanguageContext = createContext(null);

/**
 * Returns the active localization context value.
 * @returns {{
 *   lang: 'ar' | 'en',
 *   setLang: Function,
 *   toggleLanguage: () => void,
 *   isRtl: boolean,
 *   t: (key: string, params?: Record<string, string | number>) => string,
 *   formatCount: (count: number, noun: string) => string,
 *   tServer: (message: string, fallbackKey?: string) => string,
 * }}
 * @throws {Error} When called outside a `LanguageProvider`.
 */
export const useLanguage = () => {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
};
