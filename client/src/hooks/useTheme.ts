import { useEffect, useState } from 'react';
import { getTheme, setTheme, type ThemeMode } from '../lib/identity';

export function useTheme() {
  const [theme, setThemeState] = useState<ThemeMode>(() => getTheme());

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('light', theme === 'light');
    root.classList.toggle('dark', theme === 'dark');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#eef1fb' : '#03050f');
    setTheme(theme);
  }, [theme]);

  const toggle = () => setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  return { theme, toggle };
}
