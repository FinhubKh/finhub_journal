import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { useAuth } from './AuthContext';
import { storageGet, storageSet } from '../lib/storage';

const ThemeContext = createContext(null);

const THEME_KEY = 'nxuu_theme';

function getInitialTheme() {
  if (typeof window === 'undefined') return 'dark';
  const saved = storageGet('local', THEME_KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  // System defaults to dark mode unless user explicitly selects light
  return 'dark';
}

function applyThemeToDocument(theme) {
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(getInitialTheme);
  const auth = useAuth();
  const isAuthenticated = Boolean(auth?.isAuthenticated);

  // Apply the chosen or default theme for all users, regardless of auth status
  const effectiveTheme = theme;

  useEffect(() => {
    applyThemeToDocument(effectiveTheme);
    if (isAuthenticated) {
      storageSet('local', THEME_KEY, theme);
    }
  }, [theme, isAuthenticated, effectiveTheme]);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const setTheme = useCallback((newTheme) => {
    if (newTheme === 'dark' || newTheme === 'light') {
      setThemeState(newTheme);
    }
  }, []);

  return (
    <ThemeContext.Provider value={{ theme: effectiveTheme, userTheme: theme, isDark: effectiveTheme === 'dark', toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    // Fallback if accessed outside ThemeProvider
    return {
      theme: 'light',
      isDark: false,
      toggleTheme: () => {},
      setTheme: () => {},
    };
  }
  return ctx;
}
