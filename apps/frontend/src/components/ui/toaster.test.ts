import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) =>
  new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(new URL(path, import.meta.url)));

const toasterSource = read('./toaster.tsx');
const globalsSource = read('../../app/globals.css');
const printerSource = read('../../lib/desktop-printer.ts');
const shortcutsProviderSource = read('../layout/keyboard-shortcuts-provider.tsx');
const appShellSource = read('../layout/app-shell.tsx');

test('Toaster follows Polymet IWM tokens, clean Spanish UTF-8, and avoids forbidden utilities', () => {
  assert.doesNotMatch(
    toasterSource,
    /#[\da-f]{3,8}\b|\bbg-(?:black|text-primary)\b|\b(?:alert|confirm|prompt)\s*\(|\uFFFD|Ã[\u0080-\u00bf]/i,
    'toaster.tsx must not contain raw hex colors, prohibited bg utilities, blocking dialogs, or encoding artifacts',
  );

  for (const token of [
    'fixed right-4 top-[calc(4.5rem+env(safe-area-inset-top))] z-[70]',
    'lg:right-8 lg:top-[88px]',
    'print:hidden',
    'pointer-events-none',
    'pointer-events-auto',
    'iwm-toast-card',
    'iwm-toast-enter',
    'iwm-toast-exit',
    'iwm-toast-bar',
    'rounded-2xl',
    'border-border-soft',
    'bg-card/95',
    'text-text-primary',
    'shadow-modal',
    'backdrop-blur-md',
    'dark:ring-1 dark:ring-white/10',
    'bg-state-success-bg text-state-success',
    'bg-primary-soft text-primary',
    'bg-state-warning-bg text-state-warning',
    'bg-state-danger-bg text-state-danger',
    'bg-state-success-dot',
    'bg-primary',
    'bg-state-warning-dot',
    'bg-state-danger-dot',
    'Cerrar notificación',
    "role={item.tone === 'error' ? 'alert' : 'status'}",
    "aria-live={item.tone === 'error' ? 'assertive' : 'polite'}",
    'onMouseEnter={() => pauseToast(item.id)}',
    'onMouseLeave={() => resumeToast(item.id)}',
    'onFocus={() => pauseToast(item.id)}',
    'onBlur={() => resumeToast(item.id)}',
  ]) {
    assert.ok(toasterSource.includes(token), `Missing required Toaster snippet: ${token}`);
  }
});

test('globals.css defines toast animations with prefers-reduced-motion support', () => {
  for (const rule of [
    '@keyframes iwm-toast-in',
    '@keyframes iwm-toast-out',
    '@keyframes iwm-toast-progress',
    '.iwm-toast-enter',
    '.iwm-toast-exit',
    '.iwm-toast-bar',
    '.iwm-toast-card:hover .iwm-toast-bar',
    '.iwm-toast-card:focus-within .iwm-toast-bar',
    'animation-play-state: paused;',
    '@media (prefers-reduced-motion: reduce)',
  ]) {
    assert.ok(globalsSource.includes(rule), `Missing globals.css toast rule: ${rule}`);
  }
});

test('desktop print toasts forward to shared toast store and duplicate renderer is removed', () => {
  assert.match(printerSource, /import \{ dismissToast, showToast \} from '\.\/toast';/);
  assert.match(
    printerSource,
    /showToast\(tone, message, \{\s*id: 'desktop-print',\s*icon: 'printer',\s*durationMs: TOAST_CLEAR_MS\[tone\],\s*\}\);/,
  );
  assert.match(printerSource, /dismissToast\('desktop-print'\);/);

  assert.doesNotMatch(shortcutsProviderSource, /printToast|subscribePrintToast|clearPrintToast/);
  assert.match(shortcutsProviderSource, /goPending \? \(/);
});

test('AppShell mounts Toaster right next to KeyboardShortcutsProvider', () => {
  assert.match(appShellSource, /import \{ Toaster \} from '@\/components\/ui\/toaster';/);
  assert.match(
    appShellSource,
    /<KeyboardShortcutsProvider onToggleSidebar=\{toggleSidebarCollapsed\} \/>\s*<Toaster \/>/,
  );
});
