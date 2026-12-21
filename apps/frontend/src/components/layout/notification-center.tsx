'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, CheckCheck, ClipboardCheck, Landmark, PhoneCall } from 'lucide-react';
import type { NotificationItem } from '@inversiones/shared';
import { getNotifications, markNotificationsRead } from '@/lib/api/notifications';
import { subscribeClientCacheInvalidation } from '@/lib/client-cache';

const priorityTone = {
  URGENT: 'bg-state-danger-bg text-state-danger',
  HIGH: 'bg-state-warning-bg text-state-warning',
  MEDIUM: 'bg-state-info-bg text-state-info',
  LOW: 'bg-state-neutral-bg text-state-neutral',
} as const;

type Listener = (state: { items: NotificationItem[]; loading: boolean }) => void;

const store = {
  items: [] as NotificationItem[],
  loading: true,
  generation: 0,
  error: false,
  fetchedAt: 0,
  inFlight: null as Promise<void> | null,
  timer: null as number | null,
  listeners: new Set<Listener>(),
};

function notifyListeners() {
  const snapshot = { items: store.items, loading: store.loading };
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
    (event.type === 'revalidate' || (event.type === 'key' && event.key === 'investors')) &&
    store.listeners.size > 0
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
  store.items = store.items.map((item) =>
    keys.includes(item.key) ? { ...item, read: true } : item,
  );
  notifyListeners();
}

function subscribeNotifications(listener: Listener) {
  store.listeners.add(listener);
  listener({ items: store.items, loading: store.loading });
  if (store.listeners.size === 1) {
    queueMicrotask(() => void refreshSharedNotifications(true));
    store.timer = window.setInterval(() => void refreshSharedNotifications(false), 60_000);
  }
  return () => {
    store.listeners.delete(listener);
    if (store.listeners.size === 0 && store.timer !== null) {
      window.clearInterval(store.timer);
      store.timer = null;
    }
  };
}

export function NotificationCenter() {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const [{ items, loading }, setState] = useState<{ items: NotificationItem[]; loading: boolean }>({
    items: store.items,
    loading: store.loading,
  });
  const [open, setOpen] = useState(false);
  const unread = items.filter((item) => !item.read);

  useEffect(() => subscribeNotifications(setState), []);

  useEffect(() => {
    function close(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);

  async function markRead(keys: string[]) {
    if (keys.length === 0) return;
    markSharedRead(keys);
    await markNotificationsRead(keys).catch(() => void refreshSharedNotifications(true));
  }

  async function openItem(item: NotificationItem) {
    await markRead([item.key]);
    setOpen(false);
    router.push(item.href);
  }

  return (
    <div className="relative" ref={containerRef}>
      <button
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`${unread.length} notificaciones nuevas`}
        className="relative flex h-10 w-10 items-center justify-center rounded-full text-text-secondary transition hover:bg-surface-muted-ui hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-accent"
        onClick={() => {
          setOpen((value) => !value);
          void refreshSharedNotifications(true);
        }}
        type="button"
      >
        <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
        {unread.length > 0 ? (
          <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-page" />
        ) : null}
      </button>

      {open ? (
        <section
          aria-label="Centro de notificaciones"
          className="absolute right-0 top-12 z-50 w-[min(390px,calc(100vw-2rem))] overflow-hidden rounded-[1.5rem] border border-border-soft bg-card shadow-modal"
          role="dialog"
        >
          <header className="flex items-center justify-between border-b border-border-soft px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-text-primary">Notificaciones</h2>
              <p className="mt-0.5 text-xs text-text-muted">
                {unread.length > 0 ? `${unread.length} nuevas` : 'Todo revisado'}
              </p>
            </div>
            {unread.length > 0 ? (
              <button
                className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-primary hover:bg-primary-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-accent"
                onClick={() => void markRead(unread.map((item) => item.key))}
                type="button"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Marcar todas
              </button>
            ) : null}
          </header>

          <div className="max-h-[min(70vh,34rem)] overflow-y-auto">
            {loading ? (
              <div className="space-y-3 p-5" aria-busy="true">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div key={idx} className="h-14 animate-pulse rounded-xl bg-surface-muted-ui" />
                ))}
              </div>
            ) : items.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <CheckCheck className="mx-auto h-8 w-8 text-state-success" />
                <p className="mt-2 text-sm font-semibold text-text-primary">No hay pendientes</p>
              </div>
            ) : (
              items.map((item) => {
                const Icon =
                  item.kind === 'INVESTOR_WITHDRAWAL'
                    ? Landmark
                    : item.kind === 'COLLECTION'
                      ? PhoneCall
                      : ClipboardCheck;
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
                            aria-label="Nueva"
                            className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent-lime"
                          />
                        ) : null}
                      </span>
                      <span className="mt-1 line-clamp-2 block text-xs leading-relaxed text-text-muted">
                        {item.description}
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
