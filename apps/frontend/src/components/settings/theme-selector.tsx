'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { Moon, Palette, Sun } from 'lucide-react';
import { parseThemePreference, type ThemePreference } from '@/lib/theme';

const options = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Oscuro', icon: Moon },
] as const;

const themeChangeEvent = 'themechange';

function getThemePreference(): ThemePreference {
  return parseThemePreference(localStorage.getItem('theme'));
}

function subscribeToTheme(onChange: () => void) {
  window.addEventListener(themeChangeEvent, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(themeChangeEvent, onChange);
    window.removeEventListener('storage', onChange);
  };
}

export function ThemeSelector() {
  const theme = useSyncExternalStore<ThemePreference>(subscribeToTheme, getThemePreference, () => 'light');

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  function selectTheme(preference: ThemePreference) {
    localStorage.setItem('theme', preference);
    window.dispatchEvent(new Event(themeChangeEvent));
  }

  return (
    <section className="rounded-panel border border-border-soft/70 bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5">
      <div className="mb-5 flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
          <Palette className="size-5" aria-hidden="true" />
        </span>
        <div>
          <h2 className="text-[15px] font-bold text-text-primary">Apariencia</h2>
          <p className="mt-1 text-xs font-medium text-text-secondary">
            Elige cómo se muestra el sistema en este dispositivo.
          </p>
        </div>
      </div>

      <div aria-label="Tema visual" className="grid grid-cols-2 gap-2" role="radiogroup">
        {options.map(({ value, label, icon: Icon }) => {
          const selected = theme === value;
          return (
            <button
              aria-checked={selected}
              className={`flex min-h-12 items-center justify-center gap-2 rounded-full border text-sm font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                selected
                  ? 'border-primary bg-primary-soft text-primary'
                  : 'border-border-soft bg-surface-subtle text-text-secondary hover:border-primary-border'
              }`}
              key={value}
              onClick={() => selectTheme(value)}
              role="radio"
              type="button"
            >
              <Icon aria-hidden="true" className="h-5 w-5" />
              {label}
            </button>
          );
        })}
      </div>
    </section>
  );
}
