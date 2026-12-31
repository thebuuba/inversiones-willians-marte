'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import type { SyncStatus } from '@/lib/api/sync';
import {
  getDesktopSyncSnapshot,
  isDesktopRuntime,
  publishDesktopSyncStatus,
  subscribeDesktopSyncStatus,
} from '@/lib/live-sync';
import {
  getDesktopUpdateSnapshot,
  hasTauriUpdaterBridge,
  subscribeDesktopUpdateStatus,
  type DesktopUpdateStatus,
} from '@/lib/desktop-updater';
import { SyncCenterModal } from './sync-center-modal';

export function describeSyncPill(status: SyncStatus): { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' | 'syncing' } {
  if (status.conflictCount > 0) return { label: `${status.conflictCount} conflicto${status.conflictCount === 1 ? '' : 's'}`, tone: 'danger' };
  if (status.syncing) return { label: 'Sincronizando...', tone: 'syncing' };
  if (!status.linked) return { label: 'Modo local', tone: 'neutral' };
  if (!status.online) return { label: status.pendingCount > 0 ? `Sin internet · ${status.pendingCount} pendiente${status.pendingCount === 1 ? '' : 's'}` : 'Sin internet · Local', tone: 'warning' };
  if (status.pendingCount > 0) return { label: `${status.pendingCount} pendiente${status.pendingCount === 1 ? '' : 's'}`, tone: 'warning' };
  return { label: 'Sincronizado', tone: 'success' };
}

const tones = {
  success: 'bg-state-success-bg text-state-success',
  warning: 'bg-state-warning-bg text-state-warning',
  danger: 'bg-state-danger-bg text-state-danger',
  neutral: 'bg-surface-subtle text-text-secondary',
  syncing: 'bg-surface-subtle text-primary',
};

export function SyncStatusPill() {
  const { user, token, loading } = useAuth();
  const authenticated = Boolean(user && token && !loading);
  const [status, setStatus] = useState<SyncStatus | null>(() => (isDesktopRuntime() ? getDesktopSyncSnapshot() : null));
  const [updateStatus, setUpdateStatus] = useState<DesktopUpdateStatus | null>(() =>
    isDesktopRuntime() && hasTauriUpdaterBridge() ? getDesktopUpdateSnapshot() : null,
  );
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!authenticated || !isDesktopRuntime()) return;
    let active = true;
    const unsubscribe = subscribeDesktopSyncStatus((next) => {
      if (active) setStatus(next);
    });
    const unsubscribeUpdate = hasTauriUpdaterBridge()
      ? subscribeDesktopUpdateStatus((next) => {
          if (active) setUpdateStatus(next);
        })
      : () => undefined;
    queueMicrotask(() => {
      if (!active) return;
      setStatus(getDesktopSyncSnapshot());
      if (hasTauriUpdaterBridge()) {
        setUpdateStatus(getDesktopUpdateSnapshot());
      }
    });
    return () => {
      active = false;
      unsubscribe();
      unsubscribeUpdate();
    };
  }, [authenticated, token]);

  if (!authenticated || !isDesktopRuntime() || !status?.desktopMode) return null;
  const { label, tone } = describeSyncPill(status);
  const updateBadge =
    updateStatus?.state === 'available'
      ? updateStatus.version
        ? `v${updateStatus.version}`
        : 'Actualización'
      : updateStatus?.state === 'downloading'
        ? `${updateStatus.progress ?? 0}%`
        : updateStatus?.state === 'installing'
          ? 'Instalando…'
          : null;
  const ariaLabel = updateBadge
    ? `Abrir centro de sincronización: ${label} · Actualización disponible (${updateBadge})`
    : `Abrir centro de sincronización: ${label}`;
  return <>
    <button type="button" aria-label={ariaLabel} aria-haspopup="dialog" onClick={() => setOpen(true)}
      className={`inline-flex h-10 min-w-0 items-center gap-2 rounded-full px-3 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${tones[tone]}`}>
      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full bg-current ${tone === 'syncing' ? 'motion-safe:animate-pulse' : ''}`} />
      <span className="max-w-32 truncate tabular-nums sm:max-w-none">{label}</span>
      {updateBadge && (
        <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-bold text-primary tabular-nums">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-action-primary" />
          {updateBadge}
        </span>
      )}
    </button>
    {open && <SyncCenterModal status={status} onStatusChange={(next) => publishDesktopSyncStatus(next)} onClose={() => setOpen(false)} />}
  </>;
}
