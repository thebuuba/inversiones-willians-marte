'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { Check, Moon, Palette, Sun } from 'lucide-react';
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

      <div aria-label="Tema visual" className="grid grid-cols-1 gap-4 sm:grid-cols-2" role="radiogroup">
        {options.map(({ value, label, icon: Icon }, index) => {
          const selected = theme === value;
          return (
            <button
              aria-checked={selected}
              className={`min-w-0 rounded-2xl border p-3 text-left text-sm font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                selected
                  ? 'border-primary bg-primary-soft text-primary'
                  : 'border-border-soft bg-surface-subtle text-text-secondary hover:border-primary-border'
              }`}
              key={value}
              onClick={() => selectTheme(value)}
              onKeyDown={(event) => {
                const direction = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 0;
                if (!direction && event.key !== 'Home' && event.key !== 'End') return;
                event.preventDefault();
                const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 : (index + direction + options.length) % options.length;
                selectTheme(options[next].value);
                event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
              }}
              role="radio"
              tabIndex={selected ? 0 : -1}
              type="button"
            >
              <span aria-hidden="true" data-theme={value} className={`flex h-32 overflow-hidden rounded-xl border border-border-soft ${value === 'light' ? 'bg-brand-50' : 'bg-page'}`}>
                <span className={`flex w-12 shrink-0 flex-col gap-2 border-r border-border-soft p-2.5 ${value === 'light' ? 'bg-brand-100' : 'bg-card'}`}>
                  <span className="mb-2 size-5 rounded-full bg-action-primary" />
                  <span className="h-1.5 w-full rounded-full bg-primary/50" />
                  <span className="h-1.5 w-full rounded-full bg-primary/20" />
                  <span className="h-1.5 w-full rounded-full bg-primary/20" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-2 p-3">
                  <span className="h-1.5 w-16 rounded-full bg-primary/50" />
                  <span className="h-6 rounded-lg bg-action-primary" />
                  <span className="grid flex-1 grid-cols-2 gap-2">
                    <span className={`rounded-lg border border-primary/15 ${value === 'light' ? 'bg-brand-100' : 'bg-card'}`} />
                    <span className={`rounded-lg border border-primary/15 ${value === 'light' ? 'bg-brand-100' : 'bg-card'}`} />
                  </span>
                </span>
              </span>
              <span className="mt-3 flex items-center gap-2 px-1">
                <Icon aria-hidden="true" className="size-4" />
                {label}
                <span className={`ml-auto flex size-5 items-center justify-center rounded-full border ${selected ? 'border-primary bg-action-primary text-action-foreground' : 'border-border-soft'}`}>
                  {selected && <Check className="size-3" aria-hidden="true" />}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
