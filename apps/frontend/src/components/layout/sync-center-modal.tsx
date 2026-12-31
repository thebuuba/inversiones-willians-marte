'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cloud,
  CloudOff,
  Download,
  Loader2,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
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

const actionClass = 'inline-flex items-center justify-center gap-2 rounded-full bg-action-primary text-action-foreground px-4 py-2 text-sm font-semibold shadow-soft transition hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50';
const secondaryClass = 'inline-flex items-center justify-center gap-2 rounded-full bg-surface-subtle px-4 py-2 text-sm font-semibold text-text-primary transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50';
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

function formatReleaseNotes(notes: string): string {
  const clean = notes.trim();
  if (clean.length <= 220) return clean;
  return `${clean.slice(0, 217).trimEnd()}…`;
}

function getUpdateIconTone(state: DesktopUpdateStatus['state'] | undefined): string {
  switch (state) {
    case 'available':
    case 'downloading':
    case 'installing':
      return 'bg-primary-soft text-primary';
    case 'up_to_date':
      return 'bg-state-success-bg text-state-success';
    case 'error':
    case 'check_error':
      return 'bg-state-danger-bg text-state-danger';
    default:
      return 'bg-surface-subtle text-text-secondary';
  }
}

export function SyncCenterModal({ status, onStatusChange, onClose }: {
  status: SyncStatus;
  onStatusChange: (status: SyncStatus) => void;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const admin = user?.role === 'ADMIN' || Boolean(user?.permissions?.['backup.manage']);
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
      if (!active) return;
      const snapshot = getDesktopUpdateSnapshot();
      setUpdateStatus(snapshot);
      if (!snapshot || snapshot.state === 'idle' || snapshot.state === 'check_error') {
        void checkForDesktopUpdate(false);
      }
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
  const heroStatusDot = status.conflictCount || status.failedCount ? 'bg-state-danger-dot' : !status.online || status.pendingCount ? 'bg-state-warning-dot' : status.linked ? 'bg-white' : 'bg-white/60';
  const syncedDate = status.lastSyncedAt ? new Date(status.lastSyncedAt) : null;
  const formattedSyncedAt = syncedDate && Number.isFinite(syncedDate.getTime())
    ? new Intl.DateTimeFormat('es-DO', { dateStyle: 'medium', timeStyle: 'short' }).format(syncedDate)
    : 'Sin sincronizaciones todavía';
  const showAppUpdates = hasTauriUpdaterBridge() || updateStatus !== null;
  const updateState = updateStatus?.state;
  const updateInFlight =
    updateBusy ||
    updateState === 'checking' ||
    updateState === 'downloading' ||
    updateState === 'installing';
  const updateProgress = updateStatus?.progress ?? 0;
  const targetVersionLabel = updateStatus?.version ? `v${updateStatus.version}` : 'nueva versión';
  const hasVersionJump = Boolean(
    updateStatus?.currentVersion &&
    updateStatus?.version &&
    (updateState === 'available' || updateState === 'downloading' || updateState === 'installing'),
  );

  function renderUpdateHeaderIcon() {
    switch (updateState) {
      case 'available':
        return <Sparkles className="size-5" aria-hidden="true" />;
      case 'downloading':
        return <Download className="size-5 motion-safe:animate-pulse" aria-hidden="true" />;
      case 'installing':
        return <Loader2 className="size-5 motion-safe:animate-spin" aria-hidden="true" />;
      case 'up_to_date':
        return <CheckCircle2 className="size-5" aria-hidden="true" />;
      case 'error':
      case 'check_error':
        return <AlertTriangle className="size-5" aria-hidden="true" />;
      case 'checking':
        return <RefreshCw className="size-5 motion-safe:animate-spin" aria-hidden="true" />;
      default:
        return <RefreshCw className="size-5" aria-hidden="true" />;
    }
  }

  return <dialog ref={dialogRef} aria-labelledby="sync-center-title"
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onClick={(event) => { if (event.target === event.currentTarget) {
      const rect = event.currentTarget.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose();
    } }}
    className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-[20px] bg-card p-0 text-text-primary shadow-modal dark:ring-1 dark:ring-white/5 backdrop:bg-page/80">
    <header className="iwm-client-hero-gradient flex items-center justify-between gap-4 px-5 py-4 text-white">
      <div className="flex min-w-0 items-center gap-3.5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-white">
          {status.linked && status.online
            ? <Cloud className="size-5" aria-hidden="true" />
            : <CloudOff className="size-5" aria-hidden="true" />}
        </span>
        <div className="min-w-0">
          <h2 id="sync-center-title" className="truncate text-lg font-bold tracking-tight">Centro de sincronización</h2>
          <span role="status" className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-white/95 tabular-nums">
            <span className={`size-1.5 rounded-full ${heroStatusDot}`} aria-hidden="true" />
            {connectionLabel}
          </span>
        </div>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Cerrar centro de sincronización"
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </header>
    <div className="space-y-6 p-5">
      <section aria-label="Estado de conexión" className="space-y-4">
        <div className="rounded-2xl bg-surface-subtle p-4">
          <dl className={`grid gap-3 text-sm ${status.linked ? 'sm:grid-cols-2' : ''}`}>
            {status.linked && (
              <>
                <div className="min-w-0 sm:col-span-2">
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">Servidor en la nube</dt>
                  <dd className="mt-0.5 break-all font-medium text-text-primary">{status.cloudApiUrl}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">Usuario de la nube</dt>
                  <dd className="mt-0.5 break-all font-medium text-text-primary">{status.cloudUsername}</dd>
                </div>
              </>
            )}
            <div className="min-w-0">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">Última sincronización</dt>
              <dd className="mt-0.5 font-medium text-text-primary tabular-nums">{formattedSyncedAt}</dd>
            </div>
          </dl>
        </div>
        {status.lastError && <p role="alert" className="rounded-2xl bg-state-danger-bg p-4 text-sm text-state-danger">{status.lastError}</p>}
        {error && <p role="alert" className="rounded-2xl bg-state-danger-bg p-4 text-sm text-state-danger">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy || status.syncing || !status.linked} onClick={() => void runAction(triggerSyncNow)} className={actionClass}>
            <RefreshCw className={`size-4 ${status.syncing ? 'motion-safe:animate-spin' : ''}`} aria-hidden="true" />
            Sincronizar ahora
          </button>
          {admin && status.linked && <button type="button" disabled={busy || status.syncing} onClick={() => setConfirmation('unlink')} className={secondaryClass}>Desvincular nube</button>}
        </div>
        {admin && confirmation === 'unlink' && <div className="space-y-3 rounded-2xl bg-surface-subtle p-4">
          <p className="text-sm text-text-secondary">¿Desvincular esta oficina de la nube? Tus datos locales se conservan; los cambios nuevos no se sincronizarán.</p>
          <div className="flex flex-wrap gap-2"><button type="button" disabled={busy} className={actionClass} onClick={() => void runAction(unlinkCloudAccount)}>Confirmar desvinculación</button><button type="button" disabled={busy} className={secondaryClass} onClick={() => setConfirmation(null)}>Cancelar</button></div>
        </div>}
        {admin && !status.linked && <form onSubmit={handleLink} aria-busy={busy} className="space-y-4 rounded-panel border border-border-soft/70 bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
          <h3 className="text-[15px] font-bold tracking-tight">Vincular con la nube</h3>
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
        <section aria-labelledby="app-updates-title" className="space-y-4 rounded-panel border border-border-soft/70 bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className={`flex size-10 shrink-0 items-center justify-center rounded-2xl ${getUpdateIconTone(updateState)}`}>
                {renderUpdateHeaderIcon()}
              </span>
              <h3 id="app-updates-title" className="text-[15px] font-bold tracking-tight text-text-primary">Actualizaciones de la aplicación</h3>
            </div>
            {hasVersionJump && updateStatus ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary tabular-nums">
                v{updateStatus.currentVersion}
                <ArrowRight className="size-3" aria-hidden="true" />
                v{updateStatus.version}
              </span>
            ) : updateStatus?.currentVersion ? (
              <span className="inline-flex rounded-full bg-surface-subtle px-3 py-1 text-xs font-bold text-text-secondary tabular-nums">
                v{updateStatus.currentVersion}
              </span>
            ) : null}
          </div>
          {updateState === 'available' && updateStatus && (
            <div className="space-y-2 rounded-2xl border border-primary/20 bg-primary-soft/70 p-4">
              <p className="text-sm font-bold text-primary">
                Actualización disponible ({targetVersionLabel})
              </p>
              {updateStatus.notes && (
                <p className="whitespace-pre-line text-xs leading-relaxed text-text-secondary">
                  {formatReleaseNotes(updateStatus.notes)}
                </p>
              )}
            </div>
          )}
          {updateState === 'downloading' && (
            <div role="status" className="space-y-2.5 rounded-2xl bg-surface-subtle p-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-semibold text-text-primary">
                  Descargando actualización ({targetVersionLabel})…
                </span>
                <span className="inline-flex shrink-0 rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-bold text-primary tabular-nums">
                  {updateProgress}%
                </span>
              </div>
              <div aria-hidden="true" className="h-2.5 w-full overflow-hidden rounded-full bg-card">
                <div className="h-full rounded-full bg-action-primary transition-[width] duration-200 ease-out" style={{ width: `${updateProgress}%` }} />
              </div>
            </div>
          )}
          {updateState === 'installing' && (
            <div role="status" className="flex items-center gap-3 rounded-2xl bg-primary-soft p-4 text-sm font-semibold text-primary">
              <Loader2 className="size-4 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
              <p>Instalando actualización ({targetVersionLabel})… La aplicación se reiniciará automáticamente.</p>
            </div>
          )}
          {updateState === 'up_to_date' && updateStatus && (
            <div role="status" className="flex items-center gap-2.5 rounded-2xl bg-state-success-bg p-4 text-sm font-semibold text-state-success">
              <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
              <p>Tu aplicación está al día{updateStatus.currentVersion ? ` (v${updateStatus.currentVersion})` : ''}.</p>
            </div>
          )}
          {updateState === 'checking' && (
            <div role="status" className="flex items-center gap-2.5 rounded-2xl bg-surface-subtle p-4 text-sm font-medium text-text-secondary">
              <RefreshCw className="size-4 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
              <p>Buscando actualizaciones…</p>
            </div>
          )}
          {(updateState === 'error' || updateState === 'check_error') && updateStatus && (
            <div role="alert" className="flex items-start gap-2.5 rounded-2xl bg-state-danger-bg p-4 text-sm text-state-danger">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p>{updateStatus.error ?? 'No se pudo completar la verificación de actualizaciones.'}</p>
            </div>
          )}
          {(!updateStatus || updateState === 'idle') && (
            <p className="text-xs text-text-muted">
              Revisión automática cada 10 min.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {(updateState === 'available' || updateState === 'error') && (
              <button
                type="button"
                disabled={updateInFlight}
                onClick={() => void handleInstallUpdate()}
                className={actionClass}
              >
                <Download className="size-4" aria-hidden="true" />
                {updateState === 'error' ? 'Reintentar actualización' : 'Actualizar ahora'}
              </button>
            )}
            <button
              type="button"
              disabled={updateInFlight}
              onClick={() => void handleCheckUpdates()}
              className={secondaryClass}
            >
              <RefreshCw className={`size-4 ${updateState === 'checking' ? 'motion-safe:animate-spin' : ''}`} aria-hidden="true" />
              {updateState === 'checking' ? 'Buscando…' : 'Buscar actualizaciones'}
            </button>
          </div>
        </section>
      )}
      <section aria-labelledby="sync-queue-title" className="space-y-4">
        <h3 id="sync-queue-title" className="text-[15px] font-bold tracking-tight">Cola de cambios y conflictos</h3>
        {queueError ? <div role="alert" className="space-y-3 rounded-2xl bg-state-danger-bg p-4 text-sm text-state-danger"><p>{queueError}</p><button type="button" onClick={() => setQueueAttempt((value) => value + 1)} className={secondaryClass}>Reintentar carga</button></div>
          : outbox === null ? <div role="status" aria-label="Cargando cambios" className="h-24 motion-safe:animate-pulse rounded-2xl bg-surface-subtle" />
          : outbox.length === 0 ? <p className="rounded-2xl bg-surface-subtle p-5 text-sm text-text-secondary">Todos tus cambios están al día.</p>
          : <ul className="space-y-3">{outbox.map((item) => <li key={item.id} className="space-y-3 rounded-2xl border border-border-soft/70 bg-card p-4 shadow-soft dark:ring-1 dark:ring-white/5">
            <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${item.status === 'PENDING' ? 'bg-state-warning-bg text-state-warning' : 'bg-state-danger-bg text-state-danger'}`}>{itemLabels[item.status]}</span>
            <p className="break-words text-sm font-semibold">{item.summary || `${item.method} ${item.path}`}</p>
            <time dateTime={item.createdAt} className="block text-xs text-text-muted tabular-nums">{relativeTime(item.createdAt)}</time>
            {item.lastError && <p className="break-words text-sm text-state-danger">{item.lastError}</p>}
            {admin && (item.status === 'CONFLICT' || item.status === 'FAILED') && <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy || status.syncing} className={secondaryClass} onClick={() => void runAction(() => retrySyncOutboxItem(item.id))}>Reintentar</button>
              <button type="button" disabled={busy || status.syncing} className={secondaryClass + ' text-state-danger'} onClick={() => setConfirmation(item.id)}>Descartar</button>
            </div>}
            {admin && confirmation === item.id && <div className="space-y-3 rounded-2xl bg-surface-subtle p-4"><p className="text-sm text-state-warning">Este cambio dejará de enviarse a la nube. Revisa el movimiento antes de descartarlo.</p><div className="flex flex-wrap gap-2"><button type="button" disabled={busy} className={secondaryClass + ' text-state-danger'} onClick={() => void runAction(() => discardSyncOutboxItem(item.id))}>Confirmar descarte</button><button type="button" disabled={busy} className={secondaryClass} onClick={() => setConfirmation(null)}>Cancelar</button></div></div>}
          </li>)}</ul>}
      </section>
    </div>
  </dialog>;
}
