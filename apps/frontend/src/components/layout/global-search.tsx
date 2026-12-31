'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  ArrowRight,
  Banknote,
  CalendarCheck,
  Calculator,
  FilePlus2,
  FolderOpen,
  Keyboard,
  ReceiptText,
  Search,
  UserPlus,
  Wallet,
} from 'lucide-react';
import type { GlobalSearchResult, GlobalSearchRole } from '@inversiones/shared';
import { globalSearch } from '@/lib/api/search';
import { isMacPlatform, triggerShortcutHandler } from '@/lib/keyboard-shortcuts';
import { useShortcutAction } from '@/lib/use-keyboard-shortcuts';
import { cn } from '@/lib/utils';

const roleLabels: Record<GlobalSearchRole, string> = {
  CLIENT: 'Cliente',
  LOAN: 'Préstamo',
  INVESTOR: 'Inversionista',
  BORROWER: 'Prestatario',
};

interface QuickAction {
  id: string;
  label: string;
  description: string;
  badge: string;
  keywords: string[];
  href?: string;
  action?: () => void;
  icon: typeof Banknote;
}

const QUICK_ACTIONS: QuickAction[] = [
  {
    id: 'action-collect',
    label: 'Cobrar préstamo',
    description: 'Registrar un cobro de cuota',
    badge: 'F4',
    keywords: ['cobrar', 'pago', 'cuota', 'prestamo', 'cobro'],
    href: '/prestamos/cobrar',
    icon: Banknote,
  },
  {
    id: 'action-new-loan',
    label: 'Nuevo préstamo',
    description: 'Crear y desembolsar un préstamo',
    badge: 'F6',
    keywords: ['nuevo', 'crear', 'prestamo', 'desembolso'],
    href: '/prestamos/nuevo',
    icon: FilePlus2,
  },
  {
    id: 'action-cash',
    label: 'Caja del día',
    description: 'Ver movimientos y cuadre diario',
    badge: 'F7',
    keywords: ['caja', 'efectivo', 'entrada', 'salida', 'cuadre'],
    href: '/caja',
    icon: Wallet,
  },
  {
    id: 'action-new-client',
    label: 'Nuevo cliente',
    description: 'Registrar un cliente nuevo',
    badge: 'F8',
    keywords: ['nuevo', 'crear', 'cliente', 'prestatario'],
    href: '/clientes/nuevo',
    icon: UserPlus,
  },
  {
    id: 'action-manual-receipt',
    label: 'Recibo manual',
    description: 'Emitir un comprobante manual',
    badge: 'G R',
    keywords: ['recibo', 'manual', 'comprobante', 'ticket'],
    href: '/recibos',
    icon: ReceiptText,
  },
  {
    id: 'action-payroll',
    label: 'Nómina del 25',
    description: 'Gestionar tarjetas y sobrantes de nómina',
    badge: 'Ir',
    keywords: ['nomina', '25', 'tarjetas', 'cajero', 'sobrantes'],
    href: '/nomina',
    icon: CalendarCheck,
  },
  {
    id: 'action-simulator',
    label: 'Simulador de préstamo',
    description: 'Calcular cuota, interés y amortización',
    badge: 'Ir',
    keywords: ['simulador', 'calcular', 'cuota', 'interes', 'amortizacion'],
    href: '/simulador',
    icon: Calculator,
  },
  {
    id: 'action-documents',
    label: 'Bóveda de documentos',
    description: 'Consultar archivos y contratos PDF',
    badge: 'Ir',
    keywords: ['documentos', 'boveda', 'archivos', 'pdf', 'contratos'],
    href: '/documentos',
    icon: FolderOpen,
  },
  {
    id: 'action-activity',
    label: 'Actividad reciente',
    description: 'Revisar auditoría e historial de movimientos',
    badge: 'Ir',
    keywords: ['actividad', 'auditoria', 'historial', 'movimientos', 'registro'],
    href: '/actividad',
    icon: Activity,
  },
  {
    id: 'action-shortcuts',
    label: 'Ver atajos de teclado',
    description: 'Abrir guía completa de atajos',
    badge: '?',
    keywords: ['atajos', 'teclado', 'ayuda', 'shortcuts', 'guia'],
    action: () => triggerShortcutHandler('open-shortcuts-help'),
    icon: Keyboard,
  },
];

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

type NavigableItem =
  | { kind: 'action'; item: QuickAction }
  | { kind: 'result'; item: GlobalSearchResult };

export function GlobalSearch() {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GlobalSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [mac, setMac] = useState(false);
  const normalizedQuery = query.trim();
  const searchNeedle = normalizeText(normalizedQuery);

  const openAndFocus = useCallback(() => {
    setOpen(true);
    setActiveIndex(0);
    inputRef.current?.focus();
    if (typeof inputRef.current?.select === 'function') {
      inputRef.current.select();
    }
  }, []);

  useShortcutAction('open-global-search', openAndFocus);

  useEffect(() => {
    queueMicrotask(() => {
      setMac(isMacPlatform());
    });
  }, []);

  useEffect(() => {
    if (normalizedQuery.length < 2) return;

    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      try {
        setResults(await globalSearch(normalizedQuery, controller.signal));
      } catch {
        if (!controller.signal.aborted) {
          setSearchError(true);
          setResults([]);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [normalizedQuery]);

  useEffect(() => {
    function closeOnOutsideClick(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function handleShortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openAndFocus();
      }
    }
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', handleShortcut);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', handleShortcut);
    };
  }, [openAndFocus]);

  const matchingActions = useMemo(() => {
    if (!searchNeedle) return QUICK_ACTIONS;
    return QUICK_ACTIONS.filter((action) => {
      const fields = [action.label, action.description, action.badge, ...action.keywords];
      return fields.some((field) => normalizeText(field).includes(searchNeedle));
    });
  }, [searchNeedle]);

  const visibleResults = useMemo(
    () => (normalizedQuery.length >= 2 ? results : []),
    [normalizedQuery, results],
  );

  const navigableItems = useMemo<NavigableItem[]>(() => {
    return [
      ...matchingActions.map((item): NavigableItem => ({ kind: 'action', item })),
      ...visibleResults.map((item): NavigableItem => ({ kind: 'result', item })),
    ];
  }, [matchingActions, visibleResults]);

  const boundedActiveIndex =
    navigableItems.length > 0 ? Math.min(activeIndex, navigableItems.length - 1) : -1;

  const activeItemId =
    boundedActiveIndex >= 0
      ? `global-search-opt-${navigableItems[boundedActiveIndex].item.id}`
      : undefined;

  useEffect(() => {
    if (!open || !activeItemId) return;
    const activeEl = document.getElementById(activeItemId);
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeItemId, open]);

  const executeItem = useCallback(
    (entry: NavigableItem) => {
      setOpen(false);
      inputRef.current?.blur();
      if (entry.kind === 'action') {
        if (entry.item.action) {
          entry.item.action();
        } else if (entry.item.href) {
          router.push(entry.item.href);
        }
        return;
      }
      router.push(entry.item.href);
    },
    [router],
  );

  const showPanel = open;
  const actionOffset = 0;
  const resultOffset = matchingActions.length;

  return (
    <div className="relative w-full max-w-[420px]" ref={containerRef}>
      <div className="flex h-11 items-center gap-2.5 rounded-full bg-card px-4 shadow-soft transition hover:shadow-card focus-within:ring-2 focus-within:ring-primary/25 dark:ring-1 dark:ring-white/5">
        <Search className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <input
          ref={inputRef}
          aria-activedescendant={showPanel ? activeItemId : undefined}
          aria-autocomplete="list"
          aria-controls="global-search-results"
          aria-expanded={showPanel}
          aria-label="Buscar en todo el sistema"
          className="min-w-0 flex-1 bg-transparent text-sm font-medium text-text-primary outline-none placeholder:text-text-muted"
          onChange={(event) => {
            const nextQuery = event.target.value;
            setQuery(nextQuery);
            setSearchError(false);
            setOpen(true);
            setActiveIndex(0);
            if (nextQuery.trim() !== normalizedQuery) {
              setLoading(nextQuery.trim().length >= 2);
            }
            if (nextQuery.trim().length < 2) setResults([]);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              setOpen(false);
              inputRef.current?.blur();
              return;
            }
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              if (!open) {
                setOpen(true);
                setActiveIndex(0);
                return;
              }
              if (navigableItems.length > 0) {
                setActiveIndex((prev) => (prev + 1) % navigableItems.length);
              }
              return;
            }
            if (event.key === 'ArrowUp') {
              event.preventDefault();
              if (!open) {
                setOpen(true);
                setActiveIndex(Math.max(0, navigableItems.length - 1));
                return;
              }
              if (navigableItems.length > 0) {
                setActiveIndex(
                  (prev) => (prev - 1 + navigableItems.length) % navigableItems.length,
                );
              }
              return;
            }
            if (event.key === 'Enter' && open && boundedActiveIndex >= 0) {
              event.preventDefault();
              executeItem(navigableItems[boundedActiveIndex]);
            }
          }}
          placeholder="Buscar cliente, préstamo, cédula..."
          role="combobox"
          type="search"
          value={query}
        />
        <kbd className="hidden h-5 shrink-0 items-center rounded-md bg-surface-subtle px-1.5 text-[11px] font-semibold text-text-muted tabular-nums sm:inline-flex">
          {mac ? '⌘K' : 'Ctrl+K'}
        </kbd>
      </div>

      {showPanel && (
        <section
          className="absolute left-0 right-0 top-13 z-50 overflow-hidden rounded-[1.5rem] border border-border-soft bg-card shadow-modal dark:ring-1 dark:ring-white/5"
          id="global-search-results"
          role="listbox"
        >
          <div className="modal-scroll max-h-[min(68vh,34rem)] overflow-y-auto p-2">
            {matchingActions.length > 0 ? (
              <div className="mb-1">
                <p className="px-3 pb-1.5 pt-2 text-[11px] font-bold uppercase tracking-wider text-text-muted">
                  Acciones rápidas
                </p>
                {matchingActions.map((action, index) => {
                  const flatIndex = actionOffset + index;
                  const isActive = flatIndex === boundedActiveIndex;
                  const Icon = action.icon;
                  return (
                    <button
                      aria-selected={isActive}
                      className={cn(
                        'flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition',
                        isActive ? 'bg-primary-soft' : 'hover:bg-surface-subtle',
                      )}
                      id={`global-search-opt-${action.id}`}
                      key={action.id}
                      onMouseEnter={() => setActiveIndex(flatIndex)}
                      onClick={() => executeItem({ kind: 'action', item: action })}
                      role="option"
                      type="button"
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <span
                          className={cn(
                            'flex size-8 shrink-0 items-center justify-center rounded-xl transition',
                            isActive
                              ? 'bg-action-primary text-action-foreground'
                              : 'bg-surface-subtle text-primary',
                          )}
                        >
                          <Icon className="size-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-text-primary">
                            {action.label}
                          </span>
                          <span className="block truncate text-xs text-text-muted">
                            {action.description}
                          </span>
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        <kbd className="inline-flex h-5 items-center rounded-md border border-border-soft bg-card px-1.5 text-[11px] font-bold text-text-secondary tabular-nums">
                          {action.badge}
                        </kbd>
                        {isActive ? (
                          <ArrowRight className="size-3.5 text-primary" aria-hidden="true" />
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}

            {normalizedQuery.length >= 2 ? (
              <div className={cn(matchingActions.length > 0 && 'mt-1 border-t border-border-soft pt-2')}>
                <p className="px-3 pb-1.5 pt-1 text-[11px] font-bold uppercase tracking-wider text-text-muted">
                  Resultados
                </p>
                {loading ? (
                  <p className="px-3 py-4 text-sm text-text-muted">Buscando...</p>
                ) : searchError ? (
                  <p className="px-3 py-4 text-sm text-text-muted">
                    No se pudo buscar. Intenta de nuevo.
                  </p>
                ) : visibleResults.length === 0 ? (
                  <p className="px-3 py-4 text-sm text-text-muted">No encontramos resultados.</p>
                ) : (
                  visibleResults.map((result, index) => {
                    const flatIndex = resultOffset + index;
                    const isActive = flatIndex === boundedActiveIndex;
                    return (
                      <button
                        aria-selected={isActive}
                        className={cn(
                          'flex w-full items-center justify-between gap-4 rounded-xl px-3 py-2.5 text-left transition',
                          isActive ? 'bg-primary-soft' : 'hover:bg-surface-subtle',
                        )}
                        id={`global-search-opt-${result.id}`}
                        key={result.id}
                        onMouseEnter={() => setActiveIndex(flatIndex)}
                        onClick={() => executeItem({ kind: 'result', item: result })}
                        role="option"
                        type="button"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-text-primary">
                            {result.title}
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-text-muted">
                            {result.description}
                          </span>
                        </span>
                        <span className="flex shrink-0 flex-wrap justify-end gap-1">
                          {result.roles.map((role) => (
                            <span
                              className="rounded-full bg-surface-muted-ui px-2 py-0.5 text-[11px] font-semibold text-text-secondary"
                              key={role}
                            >
                              {roleLabels[role]}
                            </span>
                          ))}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            ) : null}

            {matchingActions.length === 0 && normalizedQuery.length < 2 ? (
              <p className="px-3 py-5 text-center text-sm text-text-muted">
                Escribe al menos 2 caracteres para buscar clientes o préstamos.
              </p>
            ) : null}
          </div>

          <div className="flex items-center justify-between border-t border-border-soft bg-surface-subtle px-4 py-2 text-[11px] text-text-muted">
            <span>↑↓ navegar · Enter abrir</span>
            <span>Esc cerrar</span>
          </div>
        </section>
      )}
    </div>
  );
}
