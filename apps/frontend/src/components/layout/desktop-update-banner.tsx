'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, Download, Loader2, Sparkles, X } from 'lucide-react';
import {
  getDesktopUpdateSnapshot,
  hasTauriUpdaterBridge,
  installDesktopUpdate,
  subscribeDesktopUpdateStatus,
  type DesktopUpdateStatus,
} from '@/lib/desktop-updater';

const VISIBLE_STATES = new Set(['available', 'downloading', 'installing', 'error']);

function formatNotesPreview(notes: string | null): string {
  if (!notes) {
    return 'Nueva versión lista para instalar de forma segura y automática.';
  }
  const singleLine = notes.replace(/\s+/g, ' ').trim();
  if (singleLine.length <= 140) return singleLine;
  return `${singleLine.slice(0, 137).trimEnd()}…`;
}

function getDismissKey(status: DesktopUpdateStatus): string | null {
  if (status.state === 'available') {
    return `available:${status.version ?? ''}`;
  }
  if (status.state === 'error') {
    return `error:${status.version ?? ''}:${status.error ?? ''}`;
  }
  return null;
}

export function DesktopUpdateBanner() {
  const [status, setStatus] = useState<DesktopUpdateStatus | null>(() =>
    hasTauriUpdaterBridge() ? getDesktopUpdateSnapshot() : null,
  );
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const [startingInstall, setStartingInstall] = useState(false);

  useEffect(() => {
    if (!hasTauriUpdaterBridge()) return;
    let active = true;
    const unsubscribe = subscribeDesktopUpdateStatus((next) => {
      if (!active) return;
      setStatus(next);
      if (next && (next.state === 'downloading' || next.state === 'installing')) {
        setStartingInstall(false);
      }
    });
    queueMicrotask(() => {
      if (active) setStatus(getDesktopUpdateSnapshot());
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  if (!status || !VISIBLE_STATES.has(status.state)) {
    return null;
  }

  const dismissKey = getDismissKey(status);
  if (dismissKey && dismissedKey === dismissKey) {
    return null;
  }

  const versionLabel = status.version ? `v${status.version}` : 'nueva versión';
  const hasVersionJump = Boolean(status.currentVersion && status.version);
  const progress = status.progress ?? 0;

  async function handleInstall() {
    if (startingInstall) return;
    setStartingInstall(true);
    try {
      await installDesktopUpdate();
    } finally {
      setStartingInstall(false);
    }
  }

  if (status.state === 'error') {
    return (
      <div className="mx-4 mt-3 sm:mx-6 xl:mx-8">
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-state-danger/30 bg-state-danger-bg px-4 py-3 text-state-danger shadow-card"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-card/80 text-state-danger">
              <AlertTriangle className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold leading-snug">
                No se pudo instalar la actualización
              </p>
              <p className="mt-0.5 text-xs leading-relaxed">
                {status.error ?? 'Verifica tu conexión e inténtalo de nuevo.'}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={startingInstall}
              onClick={() => void handleInstall()}
              className="inline-flex h-9 items-center justify-center rounded-full bg-card px-4 text-xs font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
            >
              Reintentar
            </button>
            <button
              type="button"
              onClick={() => setDismissedKey(dismissKey)}
              className="inline-flex h-9 items-center justify-center gap-1 rounded-full px-3 text-xs font-semibold text-state-danger transition hover:bg-card/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <X className="size-3.5" aria-hidden="true" />
              Cerrar
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (status.state === 'downloading') {
    return (
      <div className="mx-4 mt-3 sm:mx-6 xl:mx-8">
        <div
          role="status"
          aria-live="polite"
          className="rounded-panel border border-primary/25 bg-card px-4 py-3 text-text-primary shadow-card dark:ring-1 dark:ring-white/5"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                <Download className="size-4 motion-safe:animate-pulse" aria-hidden="true" />
              </span>
              <p className="truncate text-sm font-semibold">
                Descargando actualización ({versionLabel})…
              </p>
            </div>
            <span className="shrink-0 text-xs font-bold text-primary tabular-nums">
              {progress}%
            </span>
          </div>
          <div
            aria-hidden="true"
            className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-surface-subtle"
          >
            <div
              className="h-full rounded-full bg-action-primary transition-[width] duration-200 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </div>
    );
  }

  if (status.state === 'installing') {
    return (
      <div className="mx-4 mt-3 sm:mx-6 xl:mx-8">
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-3 rounded-panel border border-primary/25 bg-card px-4 py-3 text-text-primary shadow-card dark:ring-1 dark:ring-white/5"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold">
              Instalando actualización ({versionLabel})…
            </p>
            <p className="mt-0.5 text-xs text-text-secondary">
              La aplicación se reiniciará automáticamente al finalizar.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-4 mt-3 sm:mx-6 xl:mx-8">
      <div
        role="status"
        aria-live="polite"
        className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-primary/25 bg-card px-4 py-3 text-text-primary shadow-card dark:ring-1 dark:ring-white/5"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <Sparkles className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-bold leading-snug text-text-primary">
                Actualización disponible ({versionLabel})
              </p>
              {hasVersionJump ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-0.5 text-[11px] font-bold text-primary tabular-nums">
                  v{status.currentVersion}
                  <ArrowRight className="size-3" aria-hidden="true" />
                  v{status.version}
                </span>
              ) : status.version ? (
                <span className="inline-flex items-center rounded-full bg-primary-soft px-2.5 py-0.5 text-[11px] font-bold text-primary tabular-nums">
                  {versionLabel}
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-xs leading-relaxed text-text-secondary">
              {formatNotesPreview(status.notes)}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            disabled={startingInstall}
            onClick={() => void handleInstall()}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-action-primary px-4 text-xs font-semibold text-action-foreground shadow-soft transition hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
          >
            {startingInstall ? (
              <Loader2 className="size-3.5 motion-safe:animate-spin" aria-hidden="true" />
            ) : (
              <Download className="size-3.5" aria-hidden="true" />
            )}
            {startingInstall ? 'Preparando…' : 'Actualizar ahora'}
          </button>
          <button
            type="button"
            disabled={startingInstall}
            onClick={() => setDismissedKey(dismissKey)}
            className="inline-flex h-9 items-center justify-center rounded-full bg-surface-subtle px-3.5 text-xs font-semibold text-text-secondary transition hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
          >
            Más tarde
          </button>
        </div>
      </div>
    </div>
  );
}
