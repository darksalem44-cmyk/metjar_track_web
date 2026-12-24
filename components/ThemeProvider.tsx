'use client';

import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore } from 'react';

type Theme = 'light' | 'dark';

interface ThemeValue {
  theme: Theme;
  toggle: () => void;
}

const ThemeContext = createContext<ThemeValue | null>(null);

const STORAGE_KEY = 'theme_mode';
const DARK_QUERY = '(prefers-color-scheme: dark)';

/** ما اختاره المستخدم من الزر، أو null ما دام يتبع النظام. */
function storedChoice(): Theme | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === 'dark' || stored === 'light' ? stored : null;
  } catch {
    return null;
  }
}

function subscribeToSystem(onChange: () => void): () => void {
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

const systemTheme = (): Theme => (window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light');
const noUpdates = () => () => {};

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [choice, setChoice] = useState<Theme | null>(storedChoice);
  const system = useSyncExternalStore(subscribeToSystem, systemTheme, () => 'light' as const);
  const theme = choice ?? system;
  // المظهر المحفوظ لا يعرفه الخادم: لا يُرسم شيء قبل اكتمال الترطيب
  const hydrated = useSyncExternalStore(noUpdates, () => true, () => false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  // يُحفظ عند الضغط فقط: من لم يلمس الزر يبقى مظهره مع نظام جهازه
  const toggle = useCallback(() => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    setChoice(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // التخزين المحلي غير متاح: يبقى الاختيار لهذه الجلسة
    }
  }, [theme]);

  if (!hydrated) return null;

  return (
    <ThemeContext.Provider value={{ theme, toggle }}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
