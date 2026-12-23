'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Printer, X } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import {
  clearPrintToast,
  subscribePrintToast,
  type PrintToast,
} from '@/lib/desktop-printer';
import {
  focusPageSearchInput,
  GO_TO_SHORTCUTS,
  hasOpenModal,
  hasShortcutHandler,
  isEditableTarget,
  triggerShortcutHandler,
} from '@/lib/keyboard-shortcuts';
import { useShortcutAction } from '@/lib/use-keyboard-shortcuts';
import { KeyboardShortcutsModal } from '@/components/layout/keyboard-shortcuts-modal';

const GO_MODE_TIMEOUT_MS = 1800;

interface KeyboardShortcutsProviderProps {
  onToggleSidebar?: () => void;
}

function findSubmittableForm(): HTMLFormElement | null {
  if (typeof document === 'undefined') return null;

  const active = document.activeElement;
  if (active instanceof HTMLElement) {
    const activeForm = active.closest('form');
    if (activeForm instanceof HTMLFormElement) return activeForm;
  }

  const modalForms = Array.from(
    document.querySelectorAll<HTMLFormElement>('dialog[open] form, [role="dialog"] form'),
  ).filter((form) => form.getClientRects().length > 0);

  return modalForms.length === 1 ? modalForms[0] : null;
}

function isFormSubmitDisabled(form: HTMLFormElement): boolean {
  const submitButton = form.querySelector<HTMLButtonElement | HTMLInputElement>(
    'button[type="submit"], input[type="submit"], button:not([type])',
  );
  return Boolean(submitButton?.disabled);
}

export function KeyboardShortcutsProvider({
  onToggleSidebar,
}: KeyboardShortcutsProviderProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';

  const [helpOpen, setHelpOpen] = useState(false);
  const [goPending, setGoPending] = useState(false);
  const [printToast, setPrintToast] = useState<PrintToast | null>(null);

  useEffect(() => subscribePrintToast(setPrintToast), []);

  const goPendingRef = useRef(false);
  const goTimerRef = useRef<number | null>(null);
  const toggleSidebarRef = useRef(onToggleSidebar);
  const pathnameRef = useRef(pathname);
  const isAdminRef = useRef(isAdmin);

  useEffect(() => {
    toggleSidebarRef.current = onToggleSidebar;
    pathnameRef.current = pathname;
    isAdminRef.current = isAdmin;
  });

  const clearGoMode = useCallback(() => {
    if (goTimerRef.current !== null) {
      window.clearTimeout(goTimerRef.current);
      goTimerRef.current = null;
    }
    goPendingRef.current = false;
    setGoPending(false);
  }, []);

  const enterGoMode = useCallback(() => {
    if (goTimerRef.current !== null) {
      window.clearTimeout(goTimerRef.current);
    }
    goPendingRef.current = true;
    setGoPending(true);
    goTimerRef.current = window.setTimeout(() => {
      goTimerRef.current = null;
      goPendingRef.current = false;
      setGoPending(false);
    }, GO_MODE_TIMEOUT_MS);
  }, []);

  useShortcutAction('open-shortcuts-help', () => {
    clearGoMode();
    setHelpOpen((prev) => !prev);
  });

  useShortcutAction('toggle-sidebar', () => {
    toggleSidebarRef.current?.();
  });

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.isComposing || event.defaultPrevented) return;

      const mod = event.metaKey || event.ctrlKey;
      const key = event.key;
      const lower = key.toLowerCase();

      // Modifier chords (Ctrl / Cmd without Alt)
      if (mod && !event.altKey) {
        if (key === 'Enter') {
          clearGoMode();
          if (triggerShortcutHandler('submit')) {
            event.preventDefault();
            return;
          }
          const form = findSubmittableForm();
          if (form && !isFormSubmitDisabled(form)) {
            event.preventDefault();
            form.requestSubmit();
          }
          return;
        }

        if (lower === 'p') {
          clearGoMode();
          if (triggerShortcutHandler('print')) {
            event.preventDefault();
          }
          return;
        }

        if (key === '/') {
          event.preventDefault();
          clearGoMode();
          setHelpOpen((prev) => !prev);
          return;
        }

        if (lower === 'b' && !event.shiftKey) {
          event.preventDefault();
          clearGoMode();
          toggleSidebarRef.current?.();
          return;
        }

        return;
      }

      // Function keys (work even inside search inputs when no extra modifiers are held)
      if (!event.altKey && !event.ctrlKey && !event.metaKey) {
        switch (key) {
          case 'F1':
            event.preventDefault();
            clearGoMode();
            setHelpOpen((prev) => !prev);
            return;
          case 'F2':
            event.preventDefault();
            clearGoMode();
            if (!triggerShortcutHandler('search') && !focusPageSearchInput()) {
              triggerShortcutHandler('open-global-search');
            }
            return;
          case 'F3':
            event.preventDefault();
            clearGoMode();
            triggerShortcutHandler('open-global-search');
            return;
          case 'F4':
            event.preventDefault();
            clearGoMode();
            router.push('/prestamos/cobrar');
            return;
          case 'F6':
            event.preventDefault();
            clearGoMode();
            router.push('/prestamos/nuevo');
            return;
          case 'F7':
            event.preventDefault();
            clearGoMode();
            if (pathnameRef.current === '/caja') {
              if (!triggerShortcutHandler('cash-in')) {
                router.push('/caja');
              }
            } else {
              router.push('/caja');
            }
            return;
          case 'F8':
            event.preventDefault();
            clearGoMode();
            router.push('/clientes/nuevo');
            return;
          case 'F9':
            event.preventDefault();
            clearGoMode();
            router.push('/inversionistas/pago');
            return;
          default:
            break;
        }
      }

      // Inside open receipt modals (outside editable fields, no modifiers)
      if (
        !isEditableTarget(event.target) &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        hasOpenModal()
      ) {
        if (lower === 'p' && hasShortcutHandler('print')) {
          event.preventDefault();
          triggerShortcutHandler('print');
          return;
        }
        if (lower === 'd' && hasShortcutHandler('download-pdf')) {
          event.preventDefault();
          triggerShortcutHandler('download-pdf');
          return;
        }
      }

      // Single-key shortcuts (only outside inputs, without open modals or modifiers)
      if (
        isEditableTarget(event.target) ||
        hasOpenModal() ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      ) {
        if (goPendingRef.current && key === 'Escape') {
          clearGoMode();
        }
        return;
      }

      // Active G chord navigation mode
      if (goPendingRef.current) {
        if (key === 'Shift' || key === 'Control' || key === 'Alt' || key === 'Meta') {
          return;
        }
        clearGoMode();
        if (key === 'Escape') {
          event.preventDefault();
          return;
        }
        const target = GO_TO_SHORTCUTS.find((item) => item.key === lower);
        if (target && (isAdminRef.current || !target.adminOnly)) {
          event.preventDefault();
          router.push(target.href);
        }
        return;
      }

      if (key === '?' || (event.shiftKey && key === '/')) {
        event.preventDefault();
        setHelpOpen(true);
        return;
      }

      if (key === '/') {
        event.preventDefault();
        if (!triggerShortcutHandler('search') && !focusPageSearchInput()) {
          triggerShortcutHandler('open-global-search');
        }
        return;
      }

      if (lower === 'g' && !event.shiftKey) {
        event.preventDefault();
        enterGoMode();
        return;
      }

      if (lower === 'n' && !event.shiftKey) {
        if (triggerShortcutHandler('new')) {
          event.preventDefault();
        }
        return;
      }

      // Caja contextual shortcuts (no-op unless /caja registered a handler)
      if (lower === 'i' && !event.shiftKey) {
        if (triggerShortcutHandler('cash-in')) event.preventDefault();
        return;
      }
      if (lower === 'e' && !event.shiftKey) {
        if (triggerShortcutHandler('cash-out')) event.preventDefault();
        return;
      }
      if (lower === 'h' && !event.shiftKey) {
        if (triggerShortcutHandler('cash-today')) event.preventDefault();
        return;
      }
      if (key === '[') {
        if (triggerShortcutHandler('cash-prev-day')) event.preventDefault();
        return;
      }
      if (key === ']') {
        if (triggerShortcutHandler('cash-next-day')) event.preventDefault();
      }
    }

    function handleWindowBlur() {
      if (goPendingRef.current) {
        clearGoMode();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('blur', handleWindowBlur);
      if (goTimerRef.current !== null) {
        window.clearTimeout(goTimerRef.current);
        goTimerRef.current = null;
      }
    };
  }, [clearGoMode, enterGoMode, router]);

  return (
    <>
      <KeyboardShortcutsModal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        isAdmin={isAdmin}
      />

      {printToast ? (
        <div
          key={printToast.id}
          role={printToast.tone === 'error' ? 'alert' : 'status'}
          aria-live={printToast.tone === 'error' ? 'assertive' : 'polite'}
          className={`fixed right-5 z-50 flex max-w-sm items-center gap-2.5 rounded-2xl border px-4 py-3 text-xs font-semibold shadow-modal dark:ring-1 dark:ring-white/5 ${
            goPending ? 'bottom-16' : 'bottom-5'
          } ${
            printToast.tone === 'success'
              ? 'border-state-success/25 bg-state-success-bg text-state-success'
              : printToast.tone === 'error'
                ? 'border-state-danger/25 bg-state-danger-bg text-state-danger'
                : 'border-border-soft bg-card text-text-primary'
          }`}
        >
          {printToast.tone === 'success' ? (
            <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
          ) : printToast.tone === 'error' ? (
            <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
          ) : (
            <Printer className="size-4 shrink-0 text-primary" aria-hidden="true" />
          )}
          <span className="min-w-0 leading-snug">{printToast.message}</span>
          <button
            type="button"
            onClick={clearPrintToast}
            aria-label="Cerrar notificación de impresión"
            className="ml-1 inline-flex size-6 shrink-0 items-center justify-center rounded-full opacity-70 transition hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {goPending ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex flex-wrap items-center gap-2 rounded-full border border-border-soft bg-card px-4 py-2 text-xs font-semibold text-text-primary shadow-modal dark:ring-1 dark:ring-white/5"
        >
          <span className="inline-flex items-center gap-1.5 text-primary">
            <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-primary-border bg-primary-soft px-1.5 text-[11px] font-bold text-primary">
              G
            </kbd>
            Ir a…
          </span>
          <span className="text-text-muted">
            I Inicio · P Préstamos · C Clientes · J Caja · O Cobranza · V Inversionistas
          </span>
          <button
            type="button"
            onClick={clearGoMode}
            aria-label="Cancelar navegación rápida"
            className="ml-1 rounded-full bg-surface-subtle px-2 py-0.5 text-[11px] font-semibold text-text-muted transition hover:text-text-primary"
          >
            Esc
          </button>
        </div>
      ) : null}
    </>
  );
}
