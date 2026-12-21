/**
 * @file Light/dark theme React context and consumer hook.
 */
import { createContext, useContext } from 'react';

/** Context holding active color theme (`'light'` or `'dark'`), `isDark` flag, and toggle callback. */
export const ThemeContext = createContext(null);

/**
 * Returns the active theme context value.
 * @returns {{ theme: 'light' | 'dark', isDark: boolean, toggleTheme: () => void }}
 * @throws {Error} When called outside a `ThemeProvider`.
 */
export const useTheme = () => {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return ctx;
};
