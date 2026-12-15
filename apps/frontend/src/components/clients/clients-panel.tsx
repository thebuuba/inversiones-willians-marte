'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Search, UserPlus, X } from 'lucide-react';
import { PunctualityRing } from '@/components/ui/punctuality-ring';
import { getClients, type ClientListFilter, type ClientListItem } from '@/lib/api/clients';
import { formatDop } from '@/lib/currency';
import { useClientCache } from '@/lib/use-client-cache';
import { buildCsv } from './csv-export';

const avatarColors = [
  'bg-rose-500/10 text-rose-700 dark:text-rose-300',
  'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  'bg-violet-500/10 text-violet-700 dark:text-violet-300',
  'bg-amber-500/10 text-amber-700 dark:text-amber-300',
  'bg-blue-500/10 text-blue-700 dark:text-blue-300',
];
function clientName(client: Pick<ClientListItem, 'firstName' | 'lastName'>) {
  return `${client.firstName} ${client.lastName}`.trim();
}

function getInitials(client: Pick<ClientListItem, 'firstName' | 'lastName'>) {
  return `${client.firstName.charAt(0)}${client.lastName.charAt(0)}`.toUpperCase() || 'CL';
}

function ClientStatus({ client }: { client: ClientListItem }) {
  const days = client.daysOverdue ?? 0;
  const late = client.loanStatus === 'OVERDUE';
  const empty = client.loanStatus === 'NO_LOANS';
  const label = empty
    ? 'Sin préstamo'
    : late
      ? days >= 15
        ? `Vencido · ${days}d`
        : days > 0
          ? `Atrasado · ${days}d`
          : 'Atrasado'
      : client.loanStatus === 'PAID'
        ? 'Saldado'
        : 'Al día';
  const tone = empty
    ? 'bg-surface-subtle text-text-secondary'
    : late
      ? days >= 15
        ? 'bg-rose-500/10 text-state-danger'
        : 'bg-amber-500/10 text-state-warning'
      : 'bg-emerald-500/10 text-state-success';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone}`}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}
export function ClientsPanel() {
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState<ClientListFilter>('ALL');
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const searchTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pageSize = 12;

  useEffect(() => () => clearTimeout(searchTimer.current), []);

  const clientsFetcher = useCallback(
    () => getClients(search || undefined, pageSize, page * pageSize, filter),
    [page, search, filter],
  );
  const { data, loading, error, retry } = useClientCache(
    `clients:${search}:${filter}:${page}:${pageSize}`,
    clientsFetcher,
    undefined,
    'No se pudieron cargar los clientes. Comprueba tu conexión e inténtalo de nuevo.',
  );

  const initialLoading = loading && !data;
  const clients = data?.data ?? [];
  const total = data?.total ?? 0;
  const globalStats = data?.stats;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const filters: Array<{ key: ClientListFilter; label: string; count?: number }> = [
    { key: 'ALL', label: 'Todos', count: globalStats?.total },
    { key: 'CURRENT', label: 'Al día', count: globalStats?.current },
    { key: 'OVERDUE', label: 'Con atraso', count: globalStats?.overdue },
    { key: 'NO_LOANS', label: 'Sin préstamo', count: globalStats?.withoutLoans },
  ];

  function handleSearch(value: string) {
    setSearchInput(value);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      setSearch(value.trim());
      setPage(0);
    }, 280);
  }

  async function exportClients() {
    setExporting(true);
    setExportError('');
    try {
      const rows: ClientListItem[] = [];
      let offset = 0;
      let count = 0;
      do {
        const result = await getClients(search || undefined, 100, offset, filter);
        rows.push(...result.data);
        offset += result.data.length;
        count = result.total;
        if (result.data.length === 0 && offset < count) throw new Error('Export incomplete');
      } while (offset < count);
      const csv = buildCsv(
        ['ID', 'Cliente', 'Cédula', 'Contacto', 'Préstamos activos', 'Balance'],
        rows.map((client) => [
          client.id,
          clientName(client),
          client.identification,
          client.phone,
          client.activeLoans,
          client.balance,
        ]),
      );
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = window.document.createElement('a');
      link.href = url;
      link.download = 'clientes.csv';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setExportError('No se pudo exportar la lista de clientes.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="min-h-screen w-full min-w-0 space-y-5 bg-page px-4 pb-10 pt-2 font-sans text-text-primary tabular-nums sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-primary">
            LADO ACTIVO
          </p>
          <h1 className="text-[26px] font-extrabold tracking-tight text-text-primary">Clientes</h1>
          <p className="text-sm text-text-secondary">
            {globalStats?.total ?? data?.total ?? '—'} deudores registrados · puntualidad calculada
            con su historial de pagos
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-sm font-bold">
          <button
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-border-soft bg-card px-4 text-text-secondary hover:text-primary disabled:opacity-60"
            onClick={exportClients}
            disabled={exporting || !clients.length}
          >
            <Download className="size-4" />
            {exporting ? 'Exportando…' : 'Exportar CSV'}
          </button>
          <Link
            href="/clientes/nuevo"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 font-bold text-text-inverse shadow-action hover:bg-primary-hover"
          >
            <UserPlus className="size-4" />
            Nuevo cliente
          </Link>
        </div>
      </header>
      {exportError && (
        <p role="alert" className="text-sm text-state-danger">
          {exportError}
        </p>
      )}
      <section className="overflow-hidden rounded-3xl bg-card shadow-card dark:ring-1 dark:ring-white/5">
        <div className="flex flex-wrap items-center gap-3 border-b border-border-soft p-4">
          <div className="flex h-10 w-full max-w-sm items-center gap-2 rounded-xl bg-surface-subtle px-3.5 text-sm text-text-muted focus-within:ring-2 focus-within:ring-primary">
            <Search className="size-4" />
            <input
              aria-label="Buscar clientes"
              placeholder="Nombre, cédula, teléfono o ID"
              className="min-w-0 flex-1 bg-transparent text-text-primary outline-none"
              value={searchInput}
              onChange={(e) => handleSearch(e.target.value)}
            />
            {searchInput && (
              <button aria-label="Limpiar búsqueda" onClick={() => handleSearch('')}>
                <X className="size-4" />
              </button>
            )}
          </div>
          <div className="ml-auto inline-flex flex-wrap items-center gap-0.5 rounded-xl bg-surface-subtle p-1">
            {filters.map(({ key, label, count }) => (
              <button
                key={key}
                aria-pressed={filter === key}
                onClick={() => {
                  setFilter(key);
                  setPage(0);
                }}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${filter === key ? 'bg-card text-text-primary shadow-soft' : 'text-text-secondary hover:text-primary'}`}
              >
                {label}
                <span
                  className={`rounded-full px-1.5 text-[11px] ${filter === key ? 'bg-primary-soft text-primary' : 'text-text-muted'}`}
                >
                  {count ?? '—'}
                </span>
              </button>
            ))}
          </div>
        </div>
        {error && (
          <div
            role="alert"
            className="flex flex-wrap justify-between gap-3 bg-state-danger-bg p-4 text-sm text-state-danger"
          >
            {error}
            <button className="font-bold" onClick={retry}>
              Reintentar
            </button>
          </div>
        )}
        {initialLoading ? (
          <div aria-label="Cargando clientes" className="animate-pulse space-y-5 p-5">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="h-12 rounded-xl bg-surface-subtle" />
            ))}
          </div>
        ) : clients.length ? (
          <div className="divide-y divide-border-soft">
            {clients.map((client) => (
              <Link
                key={client.id}
                href={`/clientes/${client.id}`}
                className="group grid grid-cols-[auto_1fr_auto] items-center gap-4 px-5 py-3.5 transition hover:bg-surface-subtle/60 md:grid-cols-[auto_minmax(0,1.45fr)_minmax(0,1fr)_minmax(130px,0.85fr)_136px_20px]"
              >
                <span
                  style={client.photo ? { backgroundImage: `url(${client.photo})` } : undefined}
                  className={`grid size-9 place-items-center rounded-xl bg-cover bg-center text-xs font-bold ${avatarColors[client.id % avatarColors.length]}`}
                >
                  {!client.photo && getInitials(client)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-text-primary">
                    {clientName(client)}
                  </p>
                  <p className="truncate text-[11px] text-text-muted tabular-nums">
                    {[client.identification, client.phone].filter(Boolean).join(' · ') || '—'}
                  </p>
                </div>
                <div className="hidden min-w-0 md:block">
                  <p className="truncate text-xs text-text-secondary">
                    {client.address ||
                      `${client.activeLoans} ${client.activeLoans === 1 ? 'préstamo activo' : 'préstamos activos'}`}
                  </p>
                  <p className="truncate text-[11px] text-text-muted">
                    {client.portfolioName || `Cliente #${client.id}`}
                  </p>
                </div>
                <div className="min-w-0 text-right md:text-left">
                  <p className="text-sm font-bold tabular-nums">
                    <span className="text-xs font-medium text-text-muted">RD$ </span>
                    {formatDop(Number(client.balance ?? 0), { decimals: 0 }).slice(3)}
                  </p>
                  <ClientStatus client={client} />
                </div>
                <div className="hidden items-center md:flex">
                  <PunctualityRing score={client.punctualityScore} size="md" showLabel />
                </div>
                <ChevronRight className="hidden h-4 w-4 text-text-muted group-hover:text-primary md:block" />
              </Link>
            ))}
          </div>
        ) : (
          !error && (
            <p className="py-16 text-center text-sm text-text-secondary">
              {search || filter !== 'ALL'
                ? 'No hay clientes que coincidan con estos filtros.'
                : 'Aún no hay clientes registrados.'}
            </p>
          )
        )}
        {data && totalPages > 1 && (
          <footer className="flex items-center justify-end gap-3 border-t border-border-soft p-4 text-xs text-text-secondary">
            <span className="mr-auto">
              {page * pageSize + 1}–{page * pageSize + clients.length} de {total}
            </span>
            <button
              aria-label="Página anterior"
              disabled={!page || loading}
              onClick={() => setPage(page - 1)}
              className="rounded-lg border border-border-soft p-2 disabled:opacity-40"
            >
              <ChevronLeft className="size-4" />
            </button>
            {page + 1} / {totalPages}
            <button
              aria-label="Página siguiente"
              disabled={page + 1 >= totalPages || loading}
              onClick={() => setPage(page + 1)}
              className="rounded-lg border border-border-soft p-2 disabled:opacity-40"
            >
              <ChevronRight className="size-4" />
            </button>
          </footer>
        )}
      </section>
    </div>
  );
}
