'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { AlertTriangle, FileText, RefreshCw, Search } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useClientCache } from '@/lib/use-client-cache';
import { getAudit } from '@/lib/api/dashboard';
import { toDashboardAuditRow } from '@/components/dashboard/dashboard-audit';
import { formatRelativeDate } from '@/lib/date-format';
import { Card } from '@/components/ui/card';

export default function ActividadPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [query, setQuery] = useState('');
  const {
    data: events,
    loading,
    error,
    retry,
  } = useClientCache(
    isAdmin ? 'dashboard-audit-full' : 'dashboard-audit-full-empty',
    isAdmin ? () => getAudit(100) : async () => [],
  );

  const rows = useMemo(() => {
    const mapped = (events ?? []).map(toDashboardAuditRow);
    const q = query.trim().toLowerCase();
    if (!q) return mapped;
    return mapped.filter(
      (row) =>
        row.actor.toLowerCase().includes(q) ||
        row.action.toLowerCase().includes(q) ||
        row.reference.toLowerCase().includes(q),
    );
  }, [events, query]);

  return (
    <div className="min-h-screen w-full space-y-6 bg-page px-4 pb-10 pt-2 text-text-primary sm:px-6">
      <header className="iwm-client-hero-gradient rounded-panel p-6 text-white shadow-xl shadow-teal-900/20">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-bold tracking-tight">Actividad</h1>
              <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold tabular-nums" aria-live="polite">
                {events ? `${rows.length} eventos` : '— eventos'}
              </span>
            </div>
            <p className="mt-2 text-sm text-white/80">
              Historial de operaciones y cambios registrados en el sistema.
            </p>
          </div>
          <button
            type="button"
            onClick={retry}
            disabled={loading}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white/15 px-5 py-3 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/25 disabled:opacity-60"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Actualizar
          </button>
        </div>
      </header>

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-panel bg-state-danger-bg px-5 py-4 text-sm font-medium text-state-danger"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            {error}
          </span>
          <button
            type="button"
            onClick={retry}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-state-danger px-4 text-xs font-semibold text-white"
          >
            Reintentar
          </button>
        </div>
      ) : null}

      <Card className="rounded-panel bg-card p-6 shadow-card">
        <div className="mb-4 flex h-11 items-center gap-2.5 rounded-full bg-surface-subtle px-4 focus-within:ring-2 focus-within:ring-primary/20">
          <Search className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
          <input
            aria-label="Filtrar actividad"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filtrar por usuario, acción o referencia..."
            className="min-w-0 flex-1 bg-transparent text-sm font-medium text-text-primary outline-none placeholder:text-text-muted"
          />
        </div>
        {loading && !events ? (
          <div className="space-y-3" aria-busy="true" role="status" aria-label="Cargando actividad">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-16 animate-pulse rounded-2xl bg-surface-subtle" />
            ))}
          </div>
        ) : error && !events ? (
          <p className="py-10 text-center text-sm text-text-muted">
            No se pudo cargar la actividad. Reintenta para consultar los eventos.
          </p>
        ) : rows.length ? (
          <div className="divide-y divide-border-soft">
            {rows.map((row) => (
              <article
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-3 py-4 text-sm"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                    <FileText className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 break-words">
                    <p className="text-sm text-text-primary">
                      <strong className="font-semibold">{row.actor}</strong> {row.action}
                    </p>
                    <p className="mt-0.5 text-xs text-text-muted">
                      {row.loanHref ? (
                        <Link className="font-semibold text-primary hover:underline" href={row.loanHref}>
                          {row.reference}
                        </Link>
                      ) : (
                        row.reference
                      )}
                    </p>
                  </div>
                </div>
                <time className="rounded-full bg-surface-subtle px-3 py-1 text-xs font-medium text-text-muted tabular-nums" dateTime={row.createdAt}>
                  {formatRelativeDate(row.createdAt)}
                </time>
              </article>
            ))}
          </div>
        ) : (
          <p className="py-10 text-center text-sm text-text-muted">
            {isAdmin
              ? 'No hay actividad que coincida con tu búsqueda.'
              : 'La actividad del sistema está disponible para administradores.'}
          </p>
        )}
      </Card>
    </div>
  );
}
