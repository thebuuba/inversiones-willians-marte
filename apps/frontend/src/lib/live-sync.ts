import { revalidateClientCache } from './client-cache.ts';
import type { SyncHead, SyncStatus } from './api/sync.ts';

export const SYNC_CHANNEL_NAME = 'iwm-sync';
export const LAST_HEAD_POLL_STORAGE_KEY = 'iwm:last-head-poll';
export const WEB_POLL_INTERVAL_MS = 10_000;
export const WEB_POLL_DEDUP_MS = 5_000;
export const WEB_MAX_BACKOFF_MS = 30_000;
export const DESKTOP_ACTIVE_POLL_MS = 1_200;
export const DESKTOP_IDLE_POLL_MS = 10_000;

const TAB_ID =
  typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function'
    ? globalThis.crypto.randomUUID()
    : `tab-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export interface SyncBroadcastMessage {
  source: 'mutation' | 'remote';
  signature?: string;
  at: number;
  tabId?: string;
}

export function isDesktopRuntime(): boolean {
  return process.env.NEXT_PUBLIC_DESKTOP === 'true';
}

export function headSignature(head: SyncHead): string {
  const counts = head.counts ?? {};
  const sortedCounts = Object.keys(counts)
    .sort()
    .reduce<Record<string, number>>((accumulator, key) => {
      accumulator[key] = counts[key];
      return accumulator;
    }, {});

  return `${head.latestMutationAt ?? ''}|${JSON.stringify(sortedCounts)}`;
}

export function broadcastDataChanged(
  source: 'mutation' | 'remote' = 'mutation',
  signature?: string,
): void {
  if (typeof BroadcastChannel === 'undefined') return;

  let channel: BroadcastChannel | null = null;
  try {
    channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
    const message: SyncBroadcastMessage = { source, signature, at: Date.now(), tabId: TAB_ID };
    channel.postMessage(message);
  } catch {
    // BroadcastChannel is optional (SSR, tests and restricted webviews).
  } finally {
    try {
      channel?.close();
    } catch {
      // Ignore close failures; the message was already dispatched.
    }
  }
}

export function subscribeDataChanged(onMessage: (message: SyncBroadcastMessage) => void): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => undefined;

  let channel: BroadcastChannel | null = null;
  try {
    channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
  } catch {
    return () => undefined;
  }

  const listener = (event: MessageEvent<unknown>) => {
    const data = event.data as Partial<SyncBroadcastMessage> | null;
    if (!data || (data.source !== 'mutation' && data.source !== 'remote')) return;
    if (typeof data.tabId === 'string' && data.tabId === TAB_ID) return;
    onMessage({
      source: data.source,
      signature: typeof data.signature === 'string' ? data.signature : undefined,
      at: typeof data.at === 'number' ? data.at : Date.now(),
    });
  };

  channel.addEventListener('message', listener);

  return () => {
    try {
      channel?.removeEventListener('message', listener);
      channel?.close();
    } catch {
      // Ignore cleanup failures.
    }
  };
}

export function shouldSkipRecentHeadPoll(
  minGapMs = WEB_POLL_DEDUP_MS,
  now = Date.now(),
): boolean {
  try {
    const raw = localStorage.getItem(LAST_HEAD_POLL_STORAGE_KEY);
    if (raw === null) return false;

    const timestamp = Number(raw);
    if (!Number.isFinite(timestamp)) return false;

    const elapsed = now - timestamp;
    return elapsed >= 0 && elapsed < minGapMs;
  } catch {
    return false;
  }
}

export function recordHeadPoll(now = Date.now()): void {
  try {
    localStorage.setItem(LAST_HEAD_POLL_STORAGE_KEY, String(now));
  } catch {
    // localStorage may be unavailable (SSR, private mode or restricted webviews).
  }
}

type DesktopSyncListener = (status: SyncStatus | null) => void;

let desktopSyncStatus: SyncStatus | null = null;
let lastObservedSyncedAt: string | null | undefined;
const listeners = new Set<DesktopSyncListener>();

function notifyDesktopSyncListeners() {
  listeners.forEach((listener) => {
    listener(desktopSyncStatus);
  });
}

export function getDesktopSyncSnapshot(): SyncStatus | null {
  return desktopSyncStatus;
}

export function subscribeDesktopSyncStatus(listener: DesktopSyncListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function publishDesktopSyncStatus(
  next: SyncStatus | null,
  options?: { notifyOnChange?: boolean },
): void {
  if (next === null) {
    desktopSyncStatus = null;
    lastObservedSyncedAt = undefined;
    notifyDesktopSyncListeners();
    return;
  }

  const syncedAt = next.lastSyncedAt;
  const changed =
    options?.notifyOnChange !== false &&
    lastObservedSyncedAt !== undefined &&
    syncedAt !== null &&
    syncedAt !== lastObservedSyncedAt;

  desktopSyncStatus = next;
  lastObservedSyncedAt = syncedAt;
  notifyDesktopSyncListeners();

  if (changed && syncedAt !== null) {
    revalidateClientCache();
    broadcastDataChanged('remote', syncedAt);
  }
}

export function resetLiveSyncStore(): void {
  desktopSyncStatus = null;
  lastObservedSyncedAt = undefined;
  listeners.clear();
}
