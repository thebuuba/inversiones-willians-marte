'use client';

import { useEffect } from 'react';
import { useAuth } from '@/lib/auth-context';
import { checkSyncHead, getSyncStatus, triggerSyncNow, type SyncStatus } from '@/lib/api/sync';
import { revalidateClientCache } from '@/lib/client-cache';
import {
  checkForDesktopUpdate,
  getDesktopUpdateSnapshot,
  hasTauriUpdaterBridge,
} from '@/lib/desktop-updater';
import {
  broadcastDataChanged,
  DESKTOP_ACTIVE_POLL_MS,
  DESKTOP_IDLE_POLL_MS,
  getDesktopSyncSnapshot,
  headSignature,
  isDesktopRuntime,
  publishDesktopSyncStatus,
  recordHeadPoll,
  shouldSkipRecentHeadPoll,
  subscribeDataChanged,
  WEB_MAX_BACKOFF_MS,
  WEB_POLL_DEDUP_MS,
  WEB_POLL_INTERVAL_MS,
} from '@/lib/live-sync';

const DESKTOP_NUDGE_DEBOUNCE_MS = 1_500;
const DESKTOP_UPDATE_CHECK_COOLDOWN_MS = 3 * 60_000;
const DESKTOP_UPDATE_SKIP_STATES = new Set(['checking', 'downloading', 'installing', 'available']);
const WEB_NUDGE_DEBOUNCE_MS = 400;
const AUTH_CHANGED_EVENT = 'auth-changed';
const PROFILE_REFRESH_COOLDOWN_MS = 15_000;

export function LiveSyncWatcher() {
  const { user, token, loading } = useAuth();
  const authenticated = Boolean(user && token && !loading);

  useEffect(() => {
    if (!authenticated) {
      if (isDesktopRuntime()) publishDesktopSyncStatus(null);
      return;
    }

    const isVisible = () => typeof document === 'undefined' || document.visibilityState === 'visible';
    const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;

    const createProfileRefreshSignal = (isActive: () => boolean) => {
      let lastSignalAt = -Infinity;
      let lastSignature: string | undefined;
      let pendingSignature: string | undefined;
      let pending = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const flush = () => {
        timer = undefined;
        if (!isActive() || !pending) return;
        const signature = pendingSignature;
        pending = false;
        if (signature !== undefined && signature === lastSignature) return;
        lastSignalAt = Date.now();
        lastSignature = signature;
        try {
          window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
        } catch {
          // Ignore dispatch failures in restricted webviews.
        }
      };
      return {
        signal: (signature?: string) => {
          if (!isActive() || typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
          if (!pending && signature !== undefined && signature === lastSignature) return;
          pendingSignature = signature;
          pending = true;
          // Retain the last change during the cooldown, even when subsequent polls return 304.
          if (timer !== undefined) return;
          const delay = Math.max(0, PROFILE_REFRESH_COOLDOWN_MS - (Date.now() - lastSignalAt));
          if (delay === 0) flush();
          else timer = setTimeout(flush, delay);
        },
        cancel: () => {
          if (timer !== undefined) clearTimeout(timer);
          timer = undefined;
          pending = false;
        },
      };
    };

    if (isDesktopRuntime()) {
      let active = true;
      let inFlight = false;
      let pendingNudge = false;
      let pendingNudgeForce = false;
      let lastNudgeAt = -Infinity;
      let lastUpdateCheckAt = -Infinity;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const initialDesktopStatus = getDesktopSyncSnapshot();
      let lastObservedSyncedAt: string | null | undefined = initialDesktopStatus
        ? initialDesktopStatus.lastSyncedAt
        : undefined;
      const { signal: signalProfileRefresh, cancel: cancelProfileRefresh } = createProfileRefreshSignal(() => active);

      const maybeCheckForUpdates = (force = false) => {
        if (!active || !isVisible() || !isOnline() || !hasTauriUpdaterBridge()) return;
        const updateState = getDesktopUpdateSnapshot()?.state;
        if (updateState && DESKTOP_UPDATE_SKIP_STATES.has(updateState)) return;
        const now = Date.now();
        if (!force && now - lastUpdateCheckAt < DESKTOP_UPDATE_CHECK_COOLDOWN_MS) return;
        lastUpdateCheckAt = now;
        void checkForDesktopUpdate(false);
      };

      const clearTimer = () => {
        if (timer !== undefined) {
          clearTimeout(timer);
          timer = undefined;
        }
      };

      const reschedule = () => {
        if (!active) return;
        clearTimer();
        const delay = isVisible() ? DESKTOP_ACTIVE_POLL_MS : DESKTOP_IDLE_POLL_MS;
        timer = setTimeout(() => {
          void poll();
        }, delay);
      };

      const publishFailure = () => {
        if (!active) return;
        const previous = getDesktopSyncSnapshot();
        if (!previous) return;
        publishDesktopSyncStatus(
          {
            ...previous,
            online: false,
            syncing: false,
            lastError: 'No pudimos consultar la sincronización. Revisa la conexión local.',
          },
          { notifyOnChange: false },
        );
      };

      const pollWith = async (request: () => Promise<SyncStatus>) => {
        if (!active || inFlight) return;
        inFlight = true;
        try {
          const next = await request();
          if (active) {
            const previousSyncedAt = lastObservedSyncedAt;
            publishDesktopSyncStatus(next);
            lastObservedSyncedAt = next.lastSyncedAt;
            if (
              previousSyncedAt !== undefined
              && next.lastSyncedAt !== null
              && next.lastSyncedAt !== previousSyncedAt
            ) {
              signalProfileRefresh(next.lastSyncedAt);
            }
          }
        } catch {
          publishFailure();
        } finally {
          inFlight = false;
        }
      };

      const flushPendingNudge = () => {
        if (!active || !pendingNudge) return;
        const force = pendingNudgeForce;
        pendingNudge = false;
        pendingNudgeForce = false;
        void nudge({ force });
      };

      const poll = async () => {
        await pollWith(() => getSyncStatus({ active: isVisible() }));
        if (pendingNudge && isVisible()) {
          flushPendingNudge();
          return;
        }
        pendingNudge = false;
        pendingNudgeForce = false;
        reschedule();
      };

      const nudge = async (options?: { force?: boolean }) => {
        if (!active || !isVisible()) return;
        if (inFlight) {
          pendingNudge = true;
          if (options?.force) pendingNudgeForce = true;
          return;
        }
        const now = Date.now();
        if (!options?.force && now - lastNudgeAt < DESKTOP_NUDGE_DEBOUNCE_MS) {
          if (timer === undefined) reschedule();
          return;
        }
        lastNudgeAt = now;
        clearTimer();
        await pollWith(async () => {
          try {
            return await triggerSyncNow();
          } catch {
            return getSyncStatus({ active: true });
          }
        });
        if (pendingNudge && isVisible()) {
          flushPendingNudge();
          return;
        }
        pendingNudge = false;
        pendingNudgeForce = false;
        reschedule();
      };

      const handleFocus = () => {
        void nudge();
        maybeCheckForUpdates();
      };
      const handleOnline = () => {
        void nudge({ force: true });
        maybeCheckForUpdates();
      };
      const handleVisibilityChange = () => {
        if (isVisible()) {
          void nudge();
          maybeCheckForUpdates();
        } else {
          reschedule();
        }
      };
      const handleOffline = () => {
        void poll();
      };

      const unsubscribe = subscribeDataChanged((message) => {
        if (message.source !== 'remote') return;
        revalidateClientCache();
        signalProfileRefresh(message.signature);
      });

      void poll();
      window.addEventListener('focus', handleFocus);
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
      document.addEventListener('visibilitychange', handleVisibilityChange);

      return () => {
        active = false;
        clearTimer();
        cancelProfileRefresh();
        unsubscribe();
        window.removeEventListener('focus', handleFocus);
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      };
    }

    let active = true;
    let stopped = false;
    let inFlight = false;
    let failures = 0;
    let lastNudgeAt = 0;
    let lastSignature: string | undefined;
    let lastEtag: string | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const { signal: signalProfileRefresh, cancel: cancelProfileRefresh } = createProfileRefreshSignal(() => active);

    const clearTimer = () => {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
    };

    const pollHead = async (force = false) => {
      if (stopped || inFlight || !isVisible() || !isOnline()) return;
      if (!force && shouldSkipRecentHeadPoll(WEB_POLL_DEDUP_MS)) return;

      inFlight = true;
      recordHeadPoll();
      try {
        const result = await checkSyncHead(lastEtag);
        if (!active) return;
        if (result.notModified) {
          failures = 0;
          if (result.etag) lastEtag = result.etag;
        } else if (result.head) {
          failures = 0;
          if (result.etag) lastEtag = result.etag;
          const signature = headSignature(result.head);
          if (lastSignature !== undefined && signature !== lastSignature) {
            revalidateClientCache();
            broadcastDataChanged('remote', signature);
            signalProfileRefresh(signature);
          }
          lastSignature = signature;
        }
      } catch (error) {
        if (!active) return;
        const status = (error as { response?: { status?: number } })?.response?.status;
        if (status === 401 || status === 403 || status === 404) {
          stopped = true;
          return;
        }
        failures = Math.min(failures + 1, 5);
      } finally {
        inFlight = false;
      }
    };

    const schedule = () => {
      if (!active || stopped || !isVisible()) return;
      clearTimer();
      const delay = failures === 0
        ? WEB_POLL_INTERVAL_MS
        : Math.min(WEB_POLL_INTERVAL_MS * 2 ** failures, WEB_MAX_BACKOFF_MS);
      timer = setTimeout(() => {
        void pollHead(false).finally(schedule);
      }, delay);
    };

    const nudge = (options?: { resetFailures?: boolean; force?: boolean }) => {
      if (!isVisible()) {
        clearTimer();
        return;
      }
      const now = Date.now();
      if (!options?.force && now - lastNudgeAt < WEB_NUDGE_DEBOUNCE_MS) {
        if (timer === undefined) schedule();
        return;
      }
      lastNudgeAt = now;
      if (options?.resetFailures) failures = 0;
      clearTimer();
      void pollHead(true).finally(schedule);
    };

    const handleFocus = () => {
      nudge({ resetFailures: true, force: true });
    };
    const handleOnline = () => {
      nudge({ resetFailures: true, force: true });
    };
    const handleVisibilityChange = () => {
      if (isVisible()) {
        nudge({ resetFailures: true, force: true });
      } else {
        clearTimer();
      }
    };

    const unsubscribe = subscribeDataChanged((message) => {
      if (message.signature) lastSignature = message.signature;
      revalidateClientCache();
      if (message.source === 'remote') signalProfileRefresh(message.signature);
    });

    if (isVisible()) {
      void pollHead(true).finally(schedule);
    }

    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      active = false;
      clearTimer();
      cancelProfileRefresh();
      unsubscribe();
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [authenticated, token]);

  return null;
}
