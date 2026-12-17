'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { getSyncStatus, type SyncStatus } from '@/lib/api/sync';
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
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!authenticated) return;
    let active = true;
    let inFlight = false;
    async function refresh() {
      if (inFlight) return;
      inFlight = true;
      try {
        const next = await getSyncStatus();
        if (active) setStatus(next);
      } catch {
        // Preserve the last known desktop status; never show a false synced state.
        if (active) setStatus((previous) => previous ? { ...previous, online: false, syncing: false, lastError: 'No pudimos consultar la sincronización. Revisa la conexión local.' } : null);
      } finally { inFlight = false; }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 20_000);
    window.addEventListener('online', refresh);
    window.addEventListener('offline', refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('online', refresh);
      window.removeEventListener('offline', refresh);
    };
  }, [authenticated, token]);

  if (!authenticated || !status?.desktopMode) return null;
  const { label, tone } = describeSyncPill(status);
  return <>
    <button type="button" aria-label={`Abrir centro de sincronización: ${label}`} aria-haspopup="dialog" onClick={() => setOpen(true)}
      className={`inline-flex h-10 min-w-0 items-center gap-2 rounded-full px-3 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${tones[tone]}`}>
      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full bg-current ${tone === 'syncing' ? 'motion-safe:animate-pulse' : ''}`} />
      <span className="max-w-32 truncate tabular-nums sm:max-w-none">{label}</span>
    </button>
    {open && <SyncCenterModal status={status} onStatusChange={setStatus} onClose={() => setOpen(false)} />}
  </>;
}
