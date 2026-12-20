'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '@/lib/auth-context';
import {
  DEFAULT_CLOUD_API_URL, discardSyncOutboxItem, getSyncOutbox, getSyncStatus,
  linkCloudAccount, retrySyncOutboxItem, triggerSyncNow, unlinkCloudAccount,
  type SyncOutboxItem, type SyncStatus,
} from '@/lib/api/sync';
import {
  checkForDesktopUpdate,
  getDesktopUpdateSnapshot,
  hasTauriUpdaterBridge,
  installDesktopUpdate,
  subscribeDesktopUpdateStatus,
  type DesktopUpdateStatus,
} from '@/lib/desktop-updater';

const actionClass = 'rounded-full bg-primary text-text-inverse px-4 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50';
const secondaryClass = 'rounded-full bg-surface-subtle px-4 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50';
const inputClass = 'mt-1 w-full rounded-full border border-border-soft/70 bg-surface-subtle px-4 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
const itemLabels = { PENDING: 'Pendiente', CONFLICT: 'Conflicto', FAILED: 'Fallido', SYNCING: 'Sincronizando', SYNCED: 'Sincronizado' };

function relativeTime(value: string) {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return 'Fecha no disponible';
  const minutes = Math.round((timestamp - Date.now()) / 60_000);
  const formatter = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
  if (Math.abs(minutes) < 60) return formatter.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  return Math.abs(hours) < 24 ? formatter.format(hours, 'hour') : formatter.format(Math.round(hours / 24), 'day');
}

export function SyncCenterModal({ status, onStatusChange, onClose }: {
  status: SyncStatus;
  onStatusChange: (status: SyncStatus) => void;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const admin = user?.role === 'ADMIN';
  const dialogRef = useRef<HTMLDialogElement>(null);
  const mutationRef = useRef(false);
  const mountedRef = useRef(false);
  const [outbox, setOutbox] = useState<SyncOutboxItem[] | null>(null);
  const [queueError, setQueueError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [queueAttempt, setQueueAttempt] = useState(0);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [form, setForm] = useState({ cloudApiUrl: DEFAULT_CLOUD_API_URL, username: '', password: '' });
  const [updateStatus, setUpdateStatus] = useState<DesktopUpdateStatus | null>(() =>
    hasTauriUpdaterBridge() ? getDesktopUpdateSnapshot() : null,
  );
  const [updateBusy, setUpdateBusy] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => { mountedRef.current = false; dialog?.close(); };
  }, []);

  useEffect(() => {
    let active = true;
    void getSyncOutbox().then((items) => {
      if (!active) return;
      setOutbox(items.filter((item) => ['PENDING', 'CONFLICT', 'FAILED'].includes(item.status)));
      setQueueError('');
    }).catch(() => {
      if (active) setQueueError('No pudimos cargar la cola de cambios. Inténtalo de nuevo.');
    });
    return () => { active = false; };
  }, [status, queueAttempt]);

  useEffect(() => {
    if (!hasTauriUpdaterBridge()) return;
    let active = true;
    const unsubscribe = subscribeDesktopUpdateStatus((next) => {
      if (active) setUpdateStatus(next);
    });
    queueMicrotask(() => {
      if (active) setUpdateStatus(getDesktopUpdateSnapshot());
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  async function handleCheckUpdates() {
    if (updateBusy) return;
    setUpdateBusy(true);
    try {
      await checkForDesktopUpdate(true);
    } finally {
      if (mountedRef.current) setUpdateBusy(false);
    }
  }

  async function handleInstallUpdate() {
    if (updateBusy) return;
    setUpdateBusy(true);
    try {
      await installDesktopUpdate();
    } finally {
      if (mountedRef.current) setUpdateBusy(false);
    }
  }

  async function runAction(action: () => Promise<unknown>) {
    if (mutationRef.current) return;
    mutationRef.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
      if (!mountedRef.current) return;
      setConfirmation(null);
      setForm((previous) => ({ ...previous, password: '' }));
      const next = await getSyncStatus();
      if (mountedRef.current) onStatusChange(next);
    } catch {
      if (mountedRef.current) setError('No pudimos completar la operación. Revisa la conexión y los datos e inténtalo de nuevo.');
    } finally {
      mutationRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  }

  function handleLink(event: FormEvent) {
    event.preventDefault();
    if (!admin) return;
    void runAction(async () => {
      const result = await linkCloudAccount({ ...form, cloudApiUrl: form.cloudApiUrl.trim(), username: form.username.trim() });
      if (!result.linked) throw new Error('Cloud link unsuccessful');
    });
  }

  const connectionLabel = status.syncing ? 'Sincronizando...' : !status.linked ? 'Solo modo local' : !status.online ? 'Sin internet · Trabajando local' : status.conflictCount || status.failedCount ? 'En línea · Requiere atención' : status.pendingCount ? 'En línea · Cambios pendientes' : 'En línea · Sincronizado';
  const connectionTone = status.conflictCount || status.failedCount ? 'bg-state-danger-bg text-state-danger' : !status.online || status.pendingCount ? 'bg-state-warning-bg text-state-warning' : status.linked && !status.syncing ? 'bg-state-success-bg text-state-success' : 'bg-surface-subtle text-text-secondary';
  const syncedDate = status.lastSyncedAt ? new Date(status.lastSyncedAt) : null;
  const showAppUpdates = hasTauriUpdaterBridge() || updateStatus !== null;
  const updateInFlight =
    updateBusy ||
    updateStatus?.state === 'checking' ||
    updateStatus?.state === 'downloading' ||
    updateStatus?.state === 'installing';
  const updateProgress = updateStatus?.progress ?? 0;

  return <dialog ref={dialogRef} aria-labelledby="sync-center-title"
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onClick={(event) => { if (event.target === event.currentTarget) {
      const rect = event.currentTarget.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose();
    } }}
    className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-[20px] bg-card p-0 text-text-primary shadow-modal dark:ring-1 dark:ring-white/5 backdrop:bg-page/80">
    <header className="iwm-client-hero-gradient flex items-center justify-between gap-4 p-5 text-text-inverse">
      <h2 id="sync-center-title" className="text-lg font-bold">Centro de sincronización</h2>
      <button type="button" onClick={onClose} className={secondaryClass + ' text-text-primary'} aria-label="Cerrar centro de sincronización">Cerrar</button>
    </header>
    <div className="space-y-6 p-5">
      <section aria-label="Estado de conexión" className="space-y-3">
        <p role="status" className={`inline-flex rounded-full px-3 py-2 text-xs font-semibold tabular-nums ${connectionTone}`}>{connectionLabel}</p>
        {status.linked && <dl className="space-y-2 text-sm"><div><dt className="text-text-muted">Servidor en la nube</dt><dd className="break-all">{status.cloudApiUrl}</dd></div><div><dt className="text-text-muted">Usuario de la nube</dt><dd className="break-all">{status.cloudUsername}</dd></div></dl>}
        <p className="text-xs text-text-muted">Última sincronización: <span className="tabular-nums">{syncedDate && Number.isFinite(syncedDate.getTime()) ? new Intl.DateTimeFormat('es-DO', { dateStyle: 'medium', timeStyle: 'short' }).format(syncedDate) : 'Sin sincronizaciones todavía'}</span></p>
        {status.lastError && <p role="alert" className="rounded-panel bg-state-danger-bg p-4 text-sm text-state-danger">{status.lastError}</p>}
        {error && <p role="alert" className="rounded-panel bg-state-danger-bg p-4 text-sm text-state-danger">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy || status.syncing || !status.linked} onClick={() => void runAction(triggerSyncNow)} className={actionClass}>Sincronizar ahora</button>
          {admin && status.linked && <button type="button" disabled={busy || status.syncing} onClick={() => setConfirmation('unlink')} className={secondaryClass}>Desvincular nube</button>}
        </div>
        {admin && confirmation === 'unlink' && <div className="space-y-3 rounded-panel bg-surface-subtle p-4">
          <p className="text-sm">¿Desvincular esta oficina de la nube? Tus datos locales se conservan; los cambios nuevos no se sincronizarán.</p>
          <div className="flex flex-wrap gap-2"><button type="button" disabled={busy} className={actionClass} onClick={() => void runAction(unlinkCloudAccount)}>Confirmar desvinculación</button><button type="button" disabled={busy} className={secondaryClass} onClick={() => setConfirmation(null)}>Cancelar</button></div>
        </div>}
        {admin && !status.linked && <form onSubmit={handleLink} aria-busy={busy} className="space-y-4 rounded-panel border border-border-soft/70 bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
          <h3 className="font-bold">Vincular con la nube</h3>
          <fieldset disabled={busy} className="space-y-3">
            <label className="block text-sm font-semibold">URL del servidor en la nube<input required type="url" value={form.cloudApiUrl} onChange={(event) => setForm({ ...form, cloudApiUrl: event.target.value })} className={inputClass} /></label>
            <label className="block text-sm font-semibold">Usuario de la nube<input required autoComplete="username" value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} className={inputClass} /></label>
            <label className="block text-sm font-semibold">Contraseña<input required type="password" autoComplete="current-password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} className={inputClass} /></label>
          </fieldset>
          <p className="text-xs text-text-muted">La vinculación descargará los datos de la nube en esta oficina.</p>
          <button type="submit" disabled={busy} className={actionClass}>{busy ? 'Descargando datos desde la nube...' : 'Vincular con la nube'}</button>
        </form>}
      </section>
      {showAppUpdates && (
        <section aria-labelledby="app-updates-title" className="space-y-3 rounded-panel border border-border-soft/70 bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="app-updates-title" className="font-bold">Actualizaciones de la aplicación</h3>
            {updateStatus?.currentVersion && (
              <span className="inline-flex rounded-full bg-surface-subtle px-3 py-1 text-xs font-semibold text-text-secondary tabular-nums">
                Versión actual: v{updateStatus.currentVersion}
              </span>
            )}
          </div>
          {updateStatus?.state === 'available' && (
            <div className="space-y-2 rounded-panel bg-primary-soft p-4">
              <p className="text-sm font-semibold text-primary">
                Actualización disponible ({updateStatus.version ? `v${updateStatus.version}` : 'nueva versión'})
              </p>
              {updateStatus.notes && (
                <p className="text-xs leading-relaxed text-text-secondary">{updateStatus.notes}</p>
              )}
            </div>
          )}
          {updateStatus?.state === 'downloading' && (
            <div role="status" className="space-y-2 rounded-panel bg-surface-subtle p-4">
              <div className="flex items-center justify-between gap-2 text-sm font-semibold">
                <span>Descargando actualización ({updateStatus.version ? `v${updateStatus.version}` : 'nueva versión'})…</span>
                <span className="text-primary tabular-nums">{updateProgress}%</span>
              </div>
              <div aria-hidden="true" className="h-2 w-full overflow-hidden rounded-full bg-card">
                <div className="h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${updateProgress}%` }} />
              </div>
            </div>
          )}
          {updateStatus?.state === 'installing' && (
            <p role="status" className="rounded-panel bg-primary-soft p-4 text-sm font-semibold text-primary">
              Instalando actualización ({updateStatus.version ? `v${updateStatus.version}` : 'nueva versión'})… La aplicación se reiniciará automáticamente.
            </p>
          )}
          {updateStatus?.state === 'up_to_date' && (
            <p role="status" className="rounded-panel bg-state-success-bg p-4 text-sm font-semibold text-state-success">
              Tu aplicación está al día{updateStatus.currentVersion ? ` (v${updateStatus.currentVersion})` : ''}.
            </p>
          )}
          {updateStatus?.state === 'checking' && (
            <p role="status" className="rounded-panel bg-surface-subtle p-4 text-sm text-text-secondary">
              Buscando actualizaciones…
            </p>
          )}
          {(updateStatus?.state === 'error' || updateStatus?.state === 'check_error') && (
            <p role="alert" className="rounded-panel bg-state-danger-bg p-4 text-sm text-state-danger">
              {updateStatus.error ?? 'No se pudo completar la verificación de actualizaciones.'}
            </p>
          )}
          {(!updateStatus || updateStatus.state === 'idle') && (
            <p className="text-xs text-text-muted">
              La aplicación busca nuevas versiones automáticamente al iniciar y cada 4 horas.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {(updateStatus?.state === 'available' || updateStatus?.state === 'error') && (
              <button
                type="button"
                disabled={updateInFlight}
                onClick={() => void handleInstallUpdate()}
                className={actionClass}
              >
                {updateStatus.state === 'error' ? 'Reintentar actualización' : 'Actualizar ahora'}
              </button>
            )}
            <button
              type="button"
              disabled={updateInFlight}
              onClick={() => void handleCheckUpdates()}
              className={secondaryClass}
            >
              {updateStatus?.state === 'checking' ? 'Buscando…' : 'Buscar actualizaciones'}
            </button>
          </div>
        </section>
      )}
      <section aria-labelledby="sync-queue-title" className="space-y-4">
        <h3 id="sync-queue-title" className="font-bold">Cola de cambios y conflictos</h3>
        {queueError ? <div role="alert" className="space-y-3 rounded-panel bg-state-danger-bg p-4 text-sm text-state-danger"><p>{queueError}</p><button type="button" onClick={() => setQueueAttempt((value) => value + 1)} className={secondaryClass}>Reintentar carga</button></div>
          : outbox === null ? <div role="status" aria-label="Cargando cambios" className="h-24 motion-safe:animate-pulse rounded-panel bg-surface-subtle" />
          : outbox.length === 0 ? <p className="rounded-panel bg-surface-subtle p-5 text-sm text-text-secondary">Todos tus cambios están al día.</p>
          : <ul className="space-y-3">{outbox.map((item) => <li key={item.id} className="space-y-3 rounded-panel border border-border-soft/70 bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
            <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${item.status === 'PENDING' ? 'bg-state-warning-bg text-state-warning' : 'bg-state-danger-bg text-state-danger'}`}>{itemLabels[item.status]}</span>
            <p className="break-words text-sm font-semibold">{item.summary || `${item.method} ${item.path}`}</p>
            <time dateTime={item.createdAt} className="text-xs text-text-muted tabular-nums">{relativeTime(item.createdAt)}</time>
            {item.lastError && <p className="break-words text-sm text-state-danger">{item.lastError}</p>}
            {admin && (item.status === 'CONFLICT' || item.status === 'FAILED') && <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy || status.syncing} className={secondaryClass} onClick={() => void runAction(() => retrySyncOutboxItem(item.id))}>Reintentar</button>
              <button type="button" disabled={busy || status.syncing} className={secondaryClass + ' text-state-danger'} onClick={() => setConfirmation(item.id)}>Descartar</button>
            </div>}
            {admin && confirmation === item.id && <div className="space-y-3"><p className="text-sm text-state-warning">Este cambio dejará de enviarse a la nube. Revisa el movimiento antes de descartarlo.</p><button type="button" disabled={busy} className={secondaryClass + ' text-state-danger'} onClick={() => void runAction(() => discardSyncOutboxItem(item.id))}>Confirmar descarte</button><button type="button" disabled={busy} className={secondaryClass} onClick={() => setConfirmation(null)}>Cancelar</button></div>}
          </li>)}</ul>}
      </section>
    </div>
  </dialog>;
}
