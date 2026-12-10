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
import { PanelHeader } from '@/components/ui/panel-header';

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
    <div className="min-h-screen w-full space-y-4 bg-page px-4 pb-10 pt-2 text-text-primary sm:px-6">
      <PanelHeader
        eyebrow="Trazabilidad"
        title="Actividad reciente"
        description="Historial de operaciones y cambios registrados en el sistema."
        actions={
          <button
            type="button"
            onClick={retry}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-border-soft bg-card px-4 text-xs font-semibold text-text-primary transition hover:bg-surface-subtle"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Actualizar
          </button>
        }
      />

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-danger/30 bg-danger-bg px-5 py-3.5 text-sm font-medium text-danger"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            {error}
          </span>
          <button
            type="button"
            onClick={retry}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-danger px-3 text-xs font-semibold text-white"
          >
            Reintentar
          </button>
        </div>
      ) : null}

      <Card className="p-4">
        <div className="flex h-10 items-center gap-2.5 rounded-xl border border-border-soft bg-surface-subtle px-3.5 focus-within:border-border-strong-ui focus-within:bg-card">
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
      </Card>

      <Card className="p-5">
        {loading && !events ? (
          <div className="space-y-2.5" aria-busy="true">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-12 animate-pulse rounded-xl bg-surface-muted-ui" />
            ))}
          </div>
        ) : rows.length ? (
          <div className="divide-y divide-border-soft">
            {rows.map((row) => (
              <article
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
              >
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface-subtle text-text-secondary">
                    <FileText className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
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
                <time className="text-xs font-medium text-text-muted tabular-nums" dateTime={row.createdAt}>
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
