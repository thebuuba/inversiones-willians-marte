'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Card } from '@/components/ui/card';
import { useAuth } from '@/lib/auth-context';
import { clearClientCache } from '@/lib/client-cache';
import { downloadBackupArchive, restoreAdminBackup, type BackupRestoreResult } from '@/lib/api/setup';

const motionClass = 'transition-all duration-150 ease-out hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:translate-y-0 disabled:shadow-none disabled:pointer-events-none disabled:opacity-50 motion-reduce:translate-y-0 motion-reduce:transition-none';
const actionClass = `inline-flex min-h-11 items-center justify-center rounded-full bg-action-primary text-action-foreground px-5 py-2.5 text-sm font-semibold shadow-action hover:bg-action-primary-hover ${motionClass}`;

export function BackupRestoreCard() {
  const { logout } = useAuth();
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<'download' | 'restore' | null>(null);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [restored, setRestored] = useState<BackupRestoreResult | null>(null);

  async function handleDownload() {
    if (busy) return;
    setBusy('download');
    setError('');
    let objectUrl: string | undefined;
    let link: HTMLAnchorElement | undefined;
    try {
      const { blob, filename } = await downloadBackupArchive();
      objectUrl = URL.createObjectURL(blob);
      link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
    } catch {
      setError('No pudimos descargar el respaldo. Inténtalo de nuevo.');
    } finally {
      link?.remove();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setBusy(null);
    }
  }

  async function handleRestore() {
    if (!file || busy) return;
    setBusy('restore');
    setError('');
    try {
      const result = await restoreAdminBackup(file);
      clearClientCache();
      setRestored(result);
      setConfirming(false);
      await logout();
      router.replace('/login');
    } catch {
      setError('No pudimos restaurar el respaldo. Verifica el archivo e inténtalo de nuevo.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card className="rounded-panel border border-border-soft/70 bg-card p-5 text-text-primary shadow-card sm:p-6 dark:ring-1 dark:ring-white/5">
      <h2 className="text-[15px] font-bold">Respaldo y restauración</h2>
      <p className="mt-2 text-sm leading-relaxed text-text-secondary">Guarda una copia de tus registros y archivos para recuperarlos en otra instalación.</p>
      {error && <p role="alert" className="mt-4 rounded-2xl bg-state-danger-bg p-4 text-sm text-state-danger">{error}</p>}
      {busy && <p role="status" className="mt-4 text-sm text-text-muted">{busy === 'download' ? 'Preparando respaldo…' : 'Restaurando respaldo…'}</p>}
      {restored && (
        <div role="status" className="mt-4 space-y-3 rounded-2xl bg-state-success-bg p-4 text-sm text-state-success">
          <p className="font-semibold">Respaldo restaurado. Cerrando sesión…</p>
          <dl className="space-y-2">
            {Object.entries(restored.restoredCounts).map(([table, count]) => (
              <div key={table} className="flex justify-between gap-4">
                <dt className="break-all">{table}</dt><dd className="tabular-nums">{count}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-4">
              <dt>Archivos restaurados</dt><dd className="tabular-nums">{restored.restoredFiles}</dd>
            </div>
          </dl>
        </div>
      )}
      <div className="mt-5 space-y-4" aria-busy={Boolean(busy)}>
        <section className="space-y-3 rounded-2xl bg-surface-subtle/60 p-4" aria-label="Descargar copia de seguridad">
          <p className="text-sm font-semibold">Copia de seguridad</p>
          <p className="text-sm leading-relaxed text-text-secondary">Descarga tus datos y archivos en un respaldo para conservarlos de forma segura.</p>
          <button type="button" className={actionClass} disabled={Boolean(busy) || Boolean(restored)} onClick={() => void handleDownload()}>Descargar respaldo (.iwmbackup)</button>
        </section>
        <section className="space-y-3 rounded-2xl bg-surface-subtle/60 p-4" aria-label="Restaurar copia de seguridad">
          <label className="block text-sm font-semibold">Archivo de respaldo
            <input type="file" accept=".iwmbackup,.gz" disabled={Boolean(busy) || Boolean(restored)} onChange={(event) => { setFile(event.target.files?.[0] ?? null); setError(''); }} className="mt-2 block w-full min-w-0 rounded-xl border border-border-soft bg-card p-3 text-sm font-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 file:mr-3 file:rounded-full file:border-0 file:bg-action-primary file:px-4 file:py-2 file:font-semibold file:text-action-foreground" />
          </label>
          {!file && <p className="text-sm text-text-muted">Selecciona un respaldo para restaurar.</p>}
          <button type="button" className={actionClass} disabled={!file || Boolean(busy) || Boolean(restored)} onClick={() => { setError(''); setConfirming(true); }}>Restaurar respaldo</button>
        </section>
      </div>
      {confirming && (
        <dialog ref={(dialog) => { if (dialog && !dialog.open) dialog.showModal(); }} aria-labelledby="restore-title" aria-describedby="restore-warning" onCancel={(event) => { event.preventDefault(); if (!busy) setConfirming(false); }}
          className="m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-lg space-y-5 overflow-y-auto rounded-panel border border-border-soft/70 bg-card p-5 text-text-primary shadow-card backdrop:bg-page/80 backdrop:backdrop-blur-xs sm:p-6 dark:ring-1 dark:ring-white/5">
          <h3 id="restore-title" className="text-lg font-bold">¿Restaurar este respaldo?</h3>
          <p id="restore-warning" className="text-sm leading-relaxed text-text-secondary">Esta acción reemplaza todos los datos locales y cierra las sesiones activas. Conserva una copia de seguridad antes de continuar.</p>
          <p className="break-all rounded-2xl bg-surface-subtle/60 p-4 text-sm font-semibold">{file?.name}</p>
          {error && <p role="alert" className="rounded-2xl bg-state-danger-bg p-4 text-sm text-state-danger">{error}</p>}
          {busy === 'restore' && <p role="status" className="text-sm text-text-muted">Restaurando respaldo…</p>}
          <div className="flex flex-wrap justify-end gap-3 border-t border-border-soft pt-5">
            <button type="button" autoFocus disabled={Boolean(busy)} onClick={() => setConfirming(false)} className={`inline-flex min-h-11 items-center justify-center rounded-full bg-surface-subtle px-5 py-2.5 text-sm font-semibold ${motionClass}`}>Cancelar</button>
            <button type="button" disabled={Boolean(busy)} onClick={() => void handleRestore()} className={actionClass}>{busy === 'restore' ? 'Restaurando…' : 'Sí, reemplazar datos y restaurar'}</button>
          </div>
        </dialog>
      )}
    </Card>
  );
}
