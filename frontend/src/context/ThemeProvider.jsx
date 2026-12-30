/**
 * @file Theme provider managing dark study mode via the `.dark` class on `<html>`
 * and persisting preference in `localStorage` (`foundry_theme`).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ThemeContext } from './ThemeContext';

// Persisted theme preference; defaults to `'light'` when unset or when storage is unavailable.
const THEME_STORAGE_KEY = 'foundry_theme';

/**
 * Provides light/dark study mode state and toggles `document.documentElement.classList`.
 * @param {{ children: React.ReactNode }} props
 * @returns {React.ReactElement}
 */
export const ThemeProvider = ({ children }) => {
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage write errors in restricted environments
    }
  }, [theme]);

  const setThemePreference = useCallback((nextTheme) => {
    if (nextTheme !== 'light' && nextTheme !== 'dark') return;
    setTheme(nextTheme);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  return (
    <ThemeContext.Provider
      value={{ theme, isDark: theme === 'dark', setTheme: setThemePreference, toggleTheme }}
    >
      {children}
    </ThemeContext.Provider>
  );
};
