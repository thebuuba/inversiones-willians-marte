'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Banknote,
  Bell,
  CheckCheck,
  ClipboardCheck,
  FileText,
  Handshake,
  Landmark,
  PhoneCall,
  Wallet,
} from 'lucide-react';
import type { NotificationItem, NotificationKind, TaskPriority } from '@inversiones/shared';
import { getNotifications, markNotificationsRead } from '@/lib/api/notifications';
import { subscribeClientCacheInvalidation } from '@/lib/client-cache';
import { formatRelativeDate } from '@/lib/date-format';
import { toast } from '@/lib/toast';

type FilterMode = 'ALL' | 'UNREAD' | 'URGENT';

const priorityTone: Record<TaskPriority, string> = {
  URGENT: 'bg-state-danger-bg text-state-danger',
  HIGH: 'bg-state-warning-bg text-state-warning',
  MEDIUM: 'bg-state-info-bg text-state-info',
  LOW: 'bg-state-neutral-bg text-state-neutral',
};

const priorityLabel: Record<TaskPriority, string> = {
  URGENT: 'Urgente',
  HIGH: 'Alta',
  MEDIUM: 'Media',
  LOW: 'Baja',
};

const kindIcon: Record<NotificationKind, typeof Bell> = {
  INVESTOR_WITHDRAWAL: Landmark,
  INVESTOR_INTEREST: Banknote,
  PAYMENT_PROMISE: Handshake,
  COLLECTION: PhoneCall,
  TASK: ClipboardCheck,
  LOAN_REQUEST: FileText,
  PAYROLL_CHANGE: Wallet,
};

const RELEVANT_CACHE_KEYS = [
  'investors',
  'loans',
  'payments',
  'requests',
  'payroll',
  'cobranza:tasks',
];

function isRelevantInvalidation(keyOrPrefix: string) {
  return RELEVANT_CACHE_KEYS.some(
    (candidate) => keyOrPrefix === candidate || keyOrPrefix.startsWith(`${candidate}:`),
  );
}

interface NotificationSnapshot {
  items: NotificationItem[];
  loading: boolean;
  error: boolean;
}

type Listener = (state: NotificationSnapshot) => void;

const store = {
  items: [] as NotificationItem[],
  loading: true,
  generation: 0,
  error: false,
  fetchedAt: 0,
  inFlight: null as Promise<void> | null,
  timer: null as number | null,
  focusHandler: null as (() => void) | null,
  listeners: new Set<Listener>(),
};

function notifyListeners() {
  const snapshot: NotificationSnapshot = {
    items: store.items,
    loading: store.loading,
    error: store.error,
  };
  store.listeners.forEach((listener) => listener(snapshot));
}

export function clearNotificationsStore() {
  store.generation += 1;
  store.items = [];
  store.error = false;
  store.fetchedAt = 0;
  store.loading = false;
  store.inFlight = null;
  notifyListeners();
}

subscribeClientCacheInvalidation((event) => {
  if (event.type === 'clear') clearNotificationsStore();
  else if (
    store.listeners.size > 0 &&
    (event.type === 'revalidate' ||
      (event.type === 'key' && isRelevantInvalidation(event.key)) ||
      (event.type === 'prefix' && isRelevantInvalidation(event.prefix)))
  ) {
    void refreshSharedNotifications(false);
  }
});

async function refreshSharedNotifications(force = false) {
  if (typeof document !== 'undefined' && document.hidden && !force) return;
  if (store.inFlight) return store.inFlight;
  const generation = store.generation;
  store.inFlight = getNotifications()
    .then((items) => {
      if (generation !== store.generation) return;
      store.items = items;
      store.error = false;
      store.fetchedAt = Date.now();
    })
    .catch(() => {
      if (generation === store.generation) store.error = true;
      // Keep the previous list during a temporary backend outage.
    })
    .finally(() => {
      if (generation !== store.generation) return;
      store.loading = false;
      store.inFlight = null;
      notifyListeners();
    });
  return store.inFlight;
}

function markSharedRead(keys: string[]) {
  const keySet = new Set(keys);
  store.generation += 1;
  store.inFlight = null;
  store.items = store.items.map((item) =>
    keySet.has(item.key) ? { ...item, read: true } : item,
  );
  notifyListeners();
}

function subscribeNotifications(listener: Listener) {
  store.listeners.add(listener);
  listener({ items: store.items, loading: store.loading, error: store.error });
  if (store.listeners.size === 1) {
    queueMicrotask(() => void refreshSharedNotifications(true));
    store.timer = window.setInterval(() => void refreshSharedNotifications(false), 60_000);
    store.focusHandler = () => {
      if (Date.now() - store.fetchedAt > 15_000) {
        void refreshSharedNotifications(false);
      }
    };
    window.addEventListener('focus', store.focusHandler);
  }
  return () => {
    store.listeners.delete(listener);
    if (store.listeners.size === 0) {
      if (store.timer !== null) {
        window.clearInterval(store.timer);
        store.timer = null;
      }
      if (store.focusHandler) {
        window.removeEventListener('focus', store.focusHandler);
        store.focusHandler = null;
      }
    }
  };
}

export function NotificationCenter() {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const [{ items, loading, error }, setState] = useState<NotificationSnapshot>({
    items: store.items,
    loading: store.loading,
    error: store.error,
  });
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<FilterMode>('ALL');
  const [markingAll, setMarkingAll] = useState(false);

  const unread = useMemo(() => items.filter((item) => !item.read), [items]);
  const urgent = useMemo(
    () => items.filter((item) => item.priority === 'URGENT'),
    [items],
  );
  const filteredItems = useMemo(() => {
    if (filter === 'UNREAD') return unread;
    if (filter === 'URGENT') return urgent;
    return items;
  }, [filter, items, unread, urgent]);

  useEffect(() => subscribeNotifications(setState), []);

  useEffect(() => {
    function close(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);

  async function markRead(keys: string[], showBulkFeedback = false) {
    if (keys.length === 0) return;
    if (showBulkFeedback) setMarkingAll(true);
    markSharedRead(keys);
    try {
      await markNotificationsRead(keys);
    } catch {
      if (showBulkFeedback) {
        toast.error('No se pudieron marcar las notificaciones como leídas.');
      }
      await refreshSharedNotifications(true);
    } finally {
      if (showBulkFeedback) setMarkingAll(false);
    }
  }

  async function openItem(item: NotificationItem) {
    await markRead([item.key]);
    setOpen(false);
    router.push(item.href);
  }

  const hasUnread = unread.length > 0;
  const badgeText = unread.length > 9 ? '9+' : String(unread.length);

  return (
    <div className="relative" ref={containerRef}>
      <button
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={
          hasUnread ? `${unread.length} notificaciones sin leer` : 'Notificaciones'
        }
        className={`relative flex h-10 w-10 items-center justify-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-accent ${
          hasUnread
            ? 'iwm-bell-blink bg-rose-500/12 text-rose-600 hover:bg-rose-500/20 dark:text-rose-400'
            : 'text-text-secondary hover:bg-surface-muted-ui hover:text-text-primary'
        }`}
        onClick={() => {
          setOpen((value) => !value);
          void refreshSharedNotifications(true);
        }}
        type="button"
      >
        <Bell
          className={`h-[18px] w-[18px] ${hasUnread ? 'iwm-bell-ring' : ''}`}
          aria-hidden="true"
        />
        {hasUnread ? (
          <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center">
            <span
              aria-hidden="true"
              className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-500/70"
            />
            <span className="relative inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-none text-white tabular-nums ring-2 ring-page">
              {badgeText}
            </span>
          </span>
        ) : null}
      </button>

      {open ? (
        <section
          aria-label="Centro de notificaciones"
          className="absolute right-0 top-12 z-50 w-[min(400px,calc(100vw-2rem))] overflow-hidden rounded-[20px] border border-border-soft bg-card shadow-modal"
          role="dialog"
        >
          <header className="border-b border-border-soft px-5 py-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-text-primary">Notificaciones</h2>
                <p className="mt-0.5 text-xs text-text-muted tabular-nums">
                  {hasUnread ? `${unread.length} sin leer` : 'Todo revisado'}
                </p>
              </div>
              {hasUnread ? (
                <button
                  className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-primary transition hover:bg-primary-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-accent disabled:opacity-50"
                  disabled={markingAll}
                  onClick={() => void markRead(unread.map((item) => item.key), true)}
                  type="button"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  {markingAll ? 'Marcando...' : 'Marcar como leídas'}
                </button>
              ) : null}
            </div>

            <div className="mt-3 flex items-center gap-1.5" role="tablist" aria-label="Filtrar notificaciones">
              {(
                [
                  { id: 'ALL', label: 'Todas', count: items.length },
                  { id: 'UNREAD', label: 'Sin leer', count: unread.length },
                  { id: 'URGENT', label: 'Urgentes', count: urgent.length },
                ] as const
              ).map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    aria-selected={active}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-accent ${
                      active
                        ? 'bg-primary-soft text-primary'
                        : 'bg-surface-subtle text-text-secondary hover:bg-surface-muted-ui hover:text-text-primary'
                    }`}
                    key={tab.id}
                    onClick={() => setFilter(tab.id)}
                    role="tab"
                    type="button"
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`rounded-full px-1.5 text-[10px] font-bold tabular-nums ${
                        active
                          ? 'bg-primary/15 text-primary'
                          : 'bg-card text-text-muted'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </header>

          <div className="max-h-[min(70vh,34rem)] overflow-y-auto">
            {loading ? (
              <div className="space-y-3 p-5" aria-busy="true">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div key={idx} className="h-14 animate-pulse rounded-xl bg-surface-muted-ui" />
                ))}
              </div>
            ) : error && items.length === 0 ? (
              <div className="m-4 rounded-2xl border border-state-danger/25 bg-state-danger-bg px-4 py-5 text-center text-state-danger">
                <AlertTriangle className="mx-auto h-6 w-6" aria-hidden="true" />
                <p className="mt-2 text-xs font-semibold">
                  No se pudieron cargar las notificaciones
                </p>
                <button
                  className="mt-3 inline-flex h-8 items-center justify-center rounded-xl bg-card px-3.5 text-xs font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle"
                  onClick={() => void refreshSharedNotifications(true)}
                  type="button"
                >
                  Reintentar
                </button>
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <CheckCheck className="mx-auto h-8 w-8 text-state-success" aria-hidden="true" />
                <p className="mt-2 text-sm font-semibold text-text-primary">
                  {filter === 'UNREAD'
                    ? 'No tienes notificaciones sin leer'
                    : filter === 'URGENT'
                      ? 'No hay notificaciones urgentes'
                      : 'No hay pendientes'}
                </p>
              </div>
            ) : (
              filteredItems.map((item) => {
                const Icon = kindIcon[item.kind] ?? ClipboardCheck;
                return (
                  <button
                    className={`flex w-full items-start gap-3 border-b border-border-soft px-5 py-3.5 text-left transition last:border-0 hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-accent ${
                      item.read ? 'bg-card' : 'bg-primary-soft/40'
                    }`}
                    key={item.key}
                    onClick={() => void openItem(item)}
                    type="button"
                  >
                    <span
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${priorityTone[item.priority]}`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start gap-2">
                        <span className="line-clamp-2 flex-1 text-sm font-semibold text-text-primary">
                          {item.title}
                        </span>
                        {!item.read ? (
                          <span
                            aria-label="Sin leer"
                            className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-rose-500"
                          />
                        ) : null}
                      </span>
                      <span className="mt-1 line-clamp-2 block text-xs leading-relaxed text-text-muted">
                        {item.description}
                      </span>
                      <span className="mt-2 flex items-center gap-2">
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${priorityTone[item.priority]}`}
                        >
                          {priorityLabel[item.priority]}
                        </span>
                        <span className="text-[11px] font-medium text-text-muted tabular-nums">
                          {formatRelativeDate(item.createdAt)}
                        </span>
                      </span>
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}
