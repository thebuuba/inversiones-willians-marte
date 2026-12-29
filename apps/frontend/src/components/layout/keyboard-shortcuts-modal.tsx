'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Search, X } from 'lucide-react';
import { hasAnyPermission, hasPermission, type PermissionKey, type UserPermissions } from '@inversiones/shared';
import {
  formatKeyToken,
  GO_TO_SHORTCUTS,
  isMacPlatform,
  SHORTCUT_GROUPS,
  type ShortcutDocItem,
} from '@/lib/keyboard-shortcuts';
import { canAccessRoute } from '@/lib/use-permissions';

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
  isAdmin?: boolean;
  permissions?: Partial<UserPermissions> | null;
  role?: string | null;
}

const SHORTCUT_KEY_PERMISSIONS: Record<string, readonly PermissionKey[]> = {
  F3: ['clients.view', 'loans.view', 'investors.view'],
  F4: ['payments.create'],
  F6: ['loans.create'],
  F7: ['cash.view'],
  F8: ['clients.create'],
  F9: ['investors.payInterest'],
  I: ['cash.createMovement'],
  E: ['cash.createMovement'],
  H: ['cash.view'],
  '[': ['cash.view'],
  ']': ['cash.view'],
};

function normalizeForSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function ShortcutKeycap({ token, mac }: { token: string; mac: boolean }) {
  return (
    <kbd className="inline-flex min-w-[26px] items-center justify-center rounded-lg border border-border-soft bg-card px-2 py-0.5 text-[11px] font-bold text-text-primary shadow-soft tabular-nums">
      {formatKeyToken(token, mac)}
    </kbd>
  );
}

function ShortcutCombo({
  keys,
  mac,
  isSequence,
}: {
  keys: string[];
  mac: boolean;
  isSequence: boolean;
}) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      {keys.map((key, index) => (
        <span className="inline-flex items-center gap-1" key={`${key}-${index}`}>
          {index > 0 ? (
            isSequence ? (
              <span className="text-[10px] font-semibold uppercase tracking-wide text-text-muted">
                luego
              </span>
            ) : (
              <span className="text-[11px] font-semibold text-text-muted" aria-hidden="true">
                +
              </span>
            )
          ) : null}
          <ShortcutKeycap token={key} mac={mac} />
        </span>
      ))}
    </span>
  );
}

function matchesQuery(item: ShortcutDocItem, groupTitle: string, query: string, mac: boolean): boolean {
  if (!query) return true;
  const haystacks = [
    item.label,
    item.description ?? '',
    groupTitle,
    ...item.keys,
    ...item.keys.map((k) => formatKeyToken(k, mac)),
    ...(item.altKeys ?? []),
    ...(item.altKeys ?? []).map((k) => formatKeyToken(k, mac)),
  ];
  return haystacks.some((part) => normalizeForSearch(part).includes(query));
}

export function KeyboardShortcutsModal({
  open,
  onClose,
  isAdmin = false,
  permissions,
  role,
}: KeyboardShortcutsModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [mac, setMac] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    queueMicrotask(() => {
      setMac(isMacPlatform());
    });
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
      queueMicrotask(() => {
        setQuery('');
        searchInputRef.current?.focus();
      });
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  const normalizedQuery = normalizeForSearch(query);

  const filteredGroups = useMemo(() => {
    const resolvedRole = role ?? (isAdmin ? 'ADMIN' : undefined);
    const hasAccessToItem = (groupId: string, item: ShortcutDocItem): boolean => {
      if (groupId === 'navigation') {
        const navKey = item.keys[1]?.toLowerCase();
        const target = GO_TO_SHORTCUTS.find((entry) => entry.key === navKey);
        if (target) {
          if (permissions) {
            return canAccessRoute(target.href, permissions, resolvedRole);
          }
          return isAdmin || !target.adminOnly;
        }
      }
      if (groupId === 'cash' && permissions && !hasPermission(permissions, 'cash.view', resolvedRole)) {
        return false;
      }
      if (item.adminOnly && !isAdmin) {
        if (!permissions) return false;
        if (!hasAnyPermission(permissions, ['users.manage', 'settings.manage', 'backup.manage'], resolvedRole)) {
          return false;
        }
      }
      if (permissions && item.keys.length === 1) {
        const required = SHORTCUT_KEY_PERMISSIONS[item.keys[0]];
        if (required && !hasAnyPermission(permissions, required, resolvedRole)) {
          return false;
        }
      }
      return true;
    };

    return SHORTCUT_GROUPS.map((group) => {
      const items = group.items.filter((item) => {
        if (!hasAccessToItem(group.id, item)) return false;
        return matchesQuery(item, group.title, normalizedQuery, mac);
      });
      return { ...group, items };
    }).filter((group) => group.items.length > 0);
  }, [isAdmin, mac, normalizedQuery, permissions, role]);

  const totalVisible = useMemo(
    () => filteredGroups.reduce((sum, group) => sum + group.items.length, 0),
    [filteredGroups],
  );

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="keyboard-shortcuts-title"
      aria-modal="true"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="m-auto w-[min(94vw,860px)] max-h-[88vh] overflow-hidden rounded-[20px] border border-border-soft bg-card p-0 text-text-primary shadow-modal backdrop:bg-page/60 backdrop:backdrop-blur-xs dark:ring-1 dark:ring-white/5"
    >
      <div className="flex max-h-[88vh] flex-col">
        <header className="iwm-client-hero-gradient flex items-center justify-between gap-4 px-6 py-5 text-white">
          <div className="flex min-w-0 items-center gap-3.5">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/20">
              <Keyboard className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="keyboard-shortcuts-title"
                className="truncate text-lg font-extrabold leading-tight tracking-tight"
              >
                Atajos de teclado
              </h2>
              <p className="mt-0.5 truncate text-xs font-medium text-white/85">
                {mac ? 'macOS / Escritorio' : 'Windows / Escritorio'} · Navegación y operación rápida
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar guía de atajos"
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </header>

        <div className="border-b border-border-soft bg-card px-6 py-3.5">
          <label className="relative flex h-10 items-center gap-2.5 rounded-xl border border-border-soft bg-surface-subtle px-3.5 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
            <Search className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar atajo… (ej. cobrar, imprimir, caja)"
              aria-label="Buscar atajo de teclado"
              className="min-w-0 flex-1 bg-transparent text-sm font-medium text-text-primary outline-none placeholder:text-text-muted"
            />
            {query ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  searchInputRef.current?.focus();
                }}
                aria-label="Limpiar búsqueda de atajos"
                className="rounded-full p-1 text-text-muted transition hover:bg-card hover:text-text-primary"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </label>
        </div>

        <div className="modal-scroll flex-1 overflow-y-auto px-6 py-5">
          {filteredGroups.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-border-soft bg-surface-subtle px-6 py-12 text-center">
              <Keyboard className="mb-3 size-8 text-text-muted" aria-hidden="true" />
              <p className="text-sm font-bold text-text-primary">
                No se encontraron atajos para &ldquo;{query.trim()}&rdquo;
              </p>
              <p className="mt-1 text-xs text-text-muted">
                Prueba con palabras como cobrar, préstamo, imprimir o caja.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  searchInputRef.current?.focus();
                }}
                className="mt-4 inline-flex h-9 items-center rounded-xl bg-primary px-4 text-xs font-bold text-text-inverse transition hover:bg-primary-hover"
              >
                Limpiar filtro
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredGroups.map((group) => {
                const isSequenceGroup = group.id === 'navigation';
                return (
                  <section
                    key={group.id}
                    aria-label={group.title}
                    className="rounded-2xl border border-border-soft bg-surface-subtle p-4"
                  >
                    <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-text-secondary">
                      {group.title}
                    </h3>
                    <ul className="space-y-2.5">
                      {group.items.map((item) => (
                        <li
                          key={`${group.id}-${item.label}-${item.keys.join('-')}`}
                          className="flex items-center justify-between gap-3 rounded-xl bg-card px-3 py-2 shadow-soft dark:ring-1 dark:ring-white/5"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold leading-snug text-text-primary">
                              {item.label}
                            </p>
                            {item.description ? (
                              <p className="mt-0.5 text-[11px] text-text-muted">
                                {item.description}
                              </p>
                            ) : null}
                          </div>
                          <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                            <ShortcutCombo
                              keys={item.keys}
                              mac={mac}
                              isSequence={isSequenceGroup}
                            />
                            {item.altKeys && item.altKeys.length > 0 ? (
                              <>
                                <span className="px-0.5 text-[10px] font-semibold text-text-muted">
                                  o
                                </span>
                                <ShortcutCombo
                                  keys={item.altKeys}
                                  mac={mac}
                                  isSequence={false}
                                />
                              </>
                            ) : null}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
            </div>
          )}
        </div>

        <footer className="flex items-center justify-between gap-3 border-t border-border-soft bg-surface-subtle px-6 py-3 text-xs text-text-muted">
          <span className="flex items-center gap-1.5">
            Pulsa <ShortcutKeycap token="Esc" mac={mac} /> para cerrar
          </span>
          <span className="font-semibold tabular-nums">
            {totalVisible} {totalVisible === 1 ? 'atajo disponible' : 'atajos disponibles'}
          </span>
        </footer>
      </div>
    </dialog>
  );
}
