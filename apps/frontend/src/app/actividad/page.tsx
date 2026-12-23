'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Activity, AlertTriangle, Banknote, FileText, Landmark, RefreshCw, Search, Users } from 'lucide-react';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';
import { useAuth } from '@/lib/auth-context';
import { useClientCache } from '@/lib/use-client-cache';
import { getAudit, type AuditEntry } from '@/lib/api/dashboard';
import { toDashboardAuditRow, type DashboardAuditRow } from '@/components/dashboard/dashboard-audit';
import { formatRelativeDate } from '@/lib/date-format';
import { cn } from '@/lib/utils';

const categories = ['Todos', 'Pagos', 'Préstamos', 'Clientes', 'Inversiones', 'Otros'] as const;
type EventCategory = Exclude<(typeof categories)[number], 'Todos'>;
const categoryStyles = {
  Pagos: { icon: Banknote, tone: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' },
  Préstamos: { icon: FileText, tone: 'bg-primary-soft text-primary' },
  Clientes: { icon: Users, tone: 'bg-sky-500/12 text-sky-700 dark:text-sky-300' },
  Inversiones: { icon: Landmark, tone: 'bg-violet-500/12 text-violet-600 dark:text-violet-300' },
  Otros: { icon: Activity, tone: 'bg-amber-400/20 text-amber-800 dark:text-amber-300' },
} satisfies Record<EventCategory, { icon: typeof Activity; tone: string }>;

function getEventCategory(entry: AuditEntry, row: DashboardAuditRow): EventCategory {
  // Prefer audit identifiers so a person's name cannot override a known event type.
  const candidates = [
    [entry.action, entry.entityType].join(' '),
    [row.action, row.entity, row.reference].join(' '),
  ];
  for (const candidate of candidates) {
    const text = candidate.toLowerCase();
    if (/payment|collection|pago|cobro/.test(text)) return 'Pagos';
    if (/invest|inversi|retiro|withdraw/.test(text)) return 'Inversiones';
    if (/loan|préstamo|prestamo|solicitud/.test(text)) return 'Préstamos';
    if (/client|cliente/.test(text)) return 'Clientes';
  }
  return 'Otros';
}

export default function ActividadPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<(typeof categories)[number]>('Todos');
  const { data: events, loading, error, retry } = useClientCache(
    isAdmin ? 'dashboard-audit-full' : 'dashboard-audit-full-empty',
    isAdmin ? () => getAudit(100) : async () => [],
  );

  const rows = useMemo(() => {
    if (!isAdmin) return [];
    const mapped = (events ?? [])
      .map((entry) => {
        const row = toDashboardAuditRow(entry);
        return { ...row, category: getEventCategory(entry, row) };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const q = query.trim().toLowerCase();
    return mapped.filter((row) =>
      (category === 'Todos' || row.category === category) &&
      (!q || row.actor.toLowerCase().includes(q) ||
        row.action.toLowerCase().includes(q) ||
        row.reference.toLowerCase().includes(q)),
    );
  }, [events, query, category, isAdmin]);

  return (
    <div className="min-h-screen w-full space-y-6 bg-page px-4 pb-10 pt-2 text-text-primary sm:px-6">
      <header className="iwm-client-hero-gradient rounded-panel p-6 text-white shadow-xl shadow-teal-900/20">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-bold tracking-tight">Actividad</h1>
              <span className="flex items-center gap-2 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold tabular-nums backdrop-blur-sm" aria-live="polite">
                <span className="size-1.5 rounded-full bg-white" aria-hidden="true" />
                {isAdmin && events ? events.length + ' eventos' : '— eventos'}
              </span>
            </div>
            <p className="mt-2 text-sm text-white/80">Cada operación deja una huella. Consulta el historial de tu equipo.</p>
          </div>
          <button type="button" onClick={retry} disabled={loading || !isAdmin} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white/15 px-5 py-3 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/25 disabled:opacity-60">
            <RefreshCw className="size-4" aria-hidden="true" />Actualizar
          </button>
        </div>
      </header>

      {isAdmin && error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-panel bg-state-danger-bg px-5 py-4 text-sm font-medium text-state-danger">
          <span className="flex items-center gap-2"><AlertTriangle className="size-4 shrink-0" aria-hidden="true" />{error}{events ? '. Se muestra el último historial disponible.' : ''}</span>
          <button type="button" onClick={retry} disabled={loading} className="inline-flex min-h-10 items-center gap-2 rounded-full bg-state-danger px-4 text-xs font-semibold text-white disabled:opacity-60">Reintentar</button>
        </div>
      )}

      <section aria-label="Historial de actividad" className="rounded-panel bg-card shadow-card border border-border-soft/70 overflow-hidden dark:ring-1 dark:ring-white/5">
        <div className="flex flex-wrap items-center gap-3 border-b border-border-soft p-5">
          <div className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-full bg-surface-subtle px-4 focus-within:ring-2 focus-within:ring-primary/30 sm:min-w-60">
            <Search className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
            <input
              data-shortcut-search="true"
              aria-label="Filtrar actividad"
              aria-controls="activity-feed"
              type="search"
              value={query}
              disabled={!isAdmin}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar usuario, acción o referencia…"
              className="min-w-0 flex-1 bg-transparent py-3 text-sm font-medium text-text-primary outline-none placeholder:text-text-muted disabled:opacity-60"
            />
          </div>
          <div role="group" aria-label="Filtrar por categoría" className="flex flex-wrap gap-1.5">
            {categories.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={category === item}
                aria-controls="activity-feed"
                disabled={!isAdmin}
                onClick={() => setCategory(item)}
                className={cn('min-h-10 rounded-full px-3.5 py-2 text-xs font-semibold transition disabled:opacity-60', category === item ? 'bg-primary text-text-inverse shadow-action' : 'bg-surface-subtle text-text-secondary hover:bg-primary-soft hover:text-primary')}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        <div id="activity-feed" className="p-5" aria-busy={isAdmin && loading}>
          {!isAdmin ? (
            <div role="status" className="flex flex-col items-center gap-3 py-12 text-center">
              <span className="flex size-14 items-center justify-center rounded-full bg-primary-soft text-primary"><Landmark className="size-6" aria-hidden="true" /></span>
              <h2 className="text-[15px] font-bold">Historial del equipo</h2>
              <p className="text-sm text-text-muted">La actividad del sistema está disponible para administradores.</p>
            </div>
          ) : loading && !events ? (
            <div className="space-y-4" role="status" aria-label="Cargando actividad">
              {Array.from({ length: 6 }).map((_, index) => (
                <div key={index} className="flex items-center gap-4">
                  <SkeletonBone className="size-10 shrink-0 rounded-full" />
                  <SkeletonBone className="h-20 flex-1 rounded-2xl" />
                </div>
              ))}
            </div>
          ) : error && !events ? (
            <p className="py-12 text-center text-sm text-text-muted">No se pudo cargar la actividad. Reintenta para consultar los eventos.</p>
          ) : rows.length ? (
            <>
              <p role="status" className="mb-5 text-xs font-medium text-text-muted tabular-nums">{rows.length} de {events?.length} eventos · Más recientes primero</p>
              <ol aria-label="Línea de tiempo de operaciones" className="border-l-2 border-border-soft ml-4 pl-6 space-y-4">
                {rows.map((row) => {
                  const { icon: Icon, tone } = categoryStyles[row.category];
                  return (
                    <li key={row.id} className="relative">
                      <span className={cn('absolute -left-[45px] top-3 flex size-10 items-center justify-center rounded-full ring-4 ring-card', tone)}>
                        <Icon className="size-4" aria-hidden="true" />
                      </span>
                      <article className="flex flex-col justify-between gap-3 rounded-2xl bg-surface-subtle/50 p-4 text-sm sm:flex-row sm:items-start">
                        <div className="min-w-0 flex-1">
                          <p className="break-words leading-relaxed"><strong className="font-bold">{row.actor}</strong> <span className="font-medium">{row.action}</span></p>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <span className={cn('rounded-full px-2.5 py-1 text-xs font-semibold', tone)}>{row.category}</span>
                            {row.loanHref ? (
                              <Link href={row.loanHref} className="max-w-full break-words rounded-full border border-border-soft bg-card px-3 py-1 text-xs font-semibold text-primary transition hover:bg-primary-soft">{row.reference}</Link>
                            ) : (
                              <span className="max-w-full break-words rounded-full border border-border-soft bg-card px-3 py-1 text-xs font-medium text-text-secondary">{row.reference}</span>
                            )}
                          </div>
                        </div>
                        <time className="shrink-0 self-end text-right text-xs font-medium text-text-muted tabular-nums sm:self-start sm:pt-1" dateTime={row.createdAt}>
                          {formatRelativeDate(row.createdAt)}
                        </time>
                      </article>
                    </li>
                  );
                })}
              </ol>
            </>
          ) : (
            <div role="status" className="flex flex-col items-center gap-3 py-12 text-center">
              <span className="flex size-14 items-center justify-center rounded-full bg-primary-soft text-primary"><Activity className="size-6" aria-hidden="true" /></span>
              <h2 className="text-[15px] font-bold">{query || category !== 'Todos' ? 'Sin coincidencias' : 'Aún no hay actividad'}</h2>
              <p className="max-w-sm text-sm leading-relaxed text-text-muted">{query || category !== 'Todos' ? 'Prueba otra búsqueda o selecciona una categoría diferente.' : 'Las operaciones registradas aparecerán aquí, de la más reciente a la más antigua.'}</p>
              {(query || category !== 'Todos') && (
                <button type="button" onClick={() => { setQuery(''); setCategory('Todos'); }} className="inline-flex min-h-10 items-center rounded-full bg-primary-soft px-4 text-xs font-semibold text-primary hover:bg-primary/15">Limpiar filtros</button>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
