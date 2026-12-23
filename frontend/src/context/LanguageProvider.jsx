/**
 * @file Localization provider persisting language preference in `localStorage` (`foundry_lang`),
 * defaulting to Arabic (`'ar'`) with RTL layout, syncing Radix `DirectionProvider`, and exposing helpers.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { DirectionProvider } from '@radix-ui/react-direction';
import { LanguageContext } from './LanguageContext';
import {
  TRANSLATIONS,
  formatPluralCount,
  translateServerError,
} from '../i18n/translations';

const STORAGE_KEY = 'foundry_lang';

const readStoredLanguage = () => {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'ar';
  } catch {
    return 'ar';
  }
};

export const LanguageProvider = ({ children }) => {
  const [lang, setLang] = useState(readStoredLanguage);
  const isRtl = lang === 'ar';
  const dir = isRtl ? 'rtl' : 'ltr';

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // Ignore storage write errors in restricted browsing contexts.
    }
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    document.title =
      lang === 'ar'
        ? 'Foundry — منصة التعليم الهندسي والتقني'
        : 'Foundry — Engineering & Technical Learning';
  }, [lang, dir]);

  const toggleLanguage = useCallback(() => {
    setLang((prev) => (prev === 'ar' ? 'en' : 'ar'));
  }, []);

  const t = useCallback(
    (key, params = {}) => {
      const dict = TRANSLATIONS[lang] || TRANSLATIONS.ar;
      let text = dict[key] ?? TRANSLATIONS.en[key] ?? key;
      Object.entries(params).forEach(([paramKey, paramValue]) => {
        text = text.replaceAll(`{{${paramKey}}}`, String(paramValue));
      });
      return text;
    },
    [lang]
  );

  const formatCount = useCallback(
    (count, noun) => formatPluralCount(count, noun, lang),
    [lang]
  );

  const tServer = useCallback(
    (message, fallbackKey) => translateServerError(message, lang, fallbackKey),
    [lang]
  );

  return (
    <DirectionProvider dir={dir}>
      <LanguageContext.Provider
        value={{ lang, setLang, toggleLanguage, isRtl, t, formatCount, tServer }}
      >
        {children}
      </LanguageContext.Provider>
    </DirectionProvider>
  );
};
