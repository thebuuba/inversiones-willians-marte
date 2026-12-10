'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  MessageCircle,
  Phone,
  Plus,
  Search,
  UserRound,
  X,
} from 'lucide-react';
import {
  getClients,
  type ClientListFilter,
  type ClientListItem,
} from '@/lib/api/clients';
import { formatDop } from '@/lib/currency';
import { useClientCache } from '@/lib/use-client-cache';
import { Card } from '@/components/ui/card';
import { buildCsv } from './csv-export';

const avatarColors = [
  'bg-primary-soft text-primary',
  'bg-state-warning-bg text-state-warning',
  'bg-state-info-bg text-state-info',
  'bg-surface-muted-ui text-text-primary',
];

const loanStatusConfig: Record<
  ClientListItem['loanStatus'],
  { label: string; className: string; dot: string }
> = {
  CURRENT: {
    label: 'Al día',
    className: 'bg-primary-soft text-primary',
    dot: 'bg-accent-lime',
  },
  OVERDUE: {
    label: 'En atraso',
    className: 'bg-state-danger-bg text-state-danger',
    dot: 'bg-state-danger',
  },
  PAID: {
    label: 'Saldado',
    className: 'bg-state-info-bg text-state-info',
    dot: 'bg-state-info',
  },
  NO_LOANS: {
    label: 'Sin préstamos',
    className: 'bg-surface-muted-ui text-text-secondary',
    dot: 'bg-text-muted',
  },
};

function clientName(client: Pick<ClientListItem, 'firstName' | 'lastName'>) {
  return `${client.firstName} ${client.lastName}`.trim();
}

function getInitials(client: Pick<ClientListItem, 'firstName' | 'lastName'>) {
  return `${client.firstName.charAt(0)}${client.lastName.charAt(0)}`.toUpperCase() || 'CL';
}

function formatWaPhone(phone: string | null | undefined) {
  const digits = phone?.replace(/\D/g, '') ?? '';
  if (digits.length < 10) return null;
  return digits.length === 10 ? `1${digits}` : digits;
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
    'No se pudieron cargar los clientes. Verifica que el backend esté corriendo.',
    true,
  );

  const initialLoading = loading && !data;
  const clients = data?.data ?? [];
  const total = data?.total ?? 0;
  const globalStats = data?.stats;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const filters: Array<{ key: ClientListFilter; label: string; count?: number }> = [
    { key: 'ALL', label: 'Todos', count: globalStats?.total },
    { key: 'CURRENT', label: 'Al día', count: globalStats?.current },
    { key: 'OVERDUE', label: 'Atrasados', count: globalStats?.overdue },
    { key: 'NO_LOANS', label: 'Sin préstamos', count: globalStats?.withoutLoans },
    { key: 'NEW', label: 'Nuevos (30d)', count: globalStats?.recent },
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
    <div className="min-h-screen w-full space-y-4 bg-page px-4 pb-10 pt-2 font-sans text-text-primary tabular-nums sm:px-6">
      {/* Header */}
      <header className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[22px] font-bold tracking-[-0.02em] text-text-primary sm:text-[24px]">
              Clientes
            </h1>
            {globalStats && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full border border-border-soft bg-card px-2.5 py-0.5 text-xs font-semibold text-text-primary">
                  {globalStats.total} total
                </span>
                <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary">
                  {globalStats.active} activos
                </span>
                {globalStats.overdue > 0 && (
                  <span className="rounded-full bg-state-danger-bg px-2.5 py-0.5 text-xs font-semibold text-state-danger">
                    {globalStats.overdue} en atraso
                  </span>
                )}
                <span className="rounded-full border border-border-soft bg-card px-2.5 py-0.5 text-xs font-medium text-text-secondary">
                  {globalStats.withoutLoans} disponibles
                </span>
              </div>
            )}
          </div>
          <p className="mt-0.5 text-xs font-medium text-text-secondary">
            Directorio general de clientes — haz clic en cualquier fila para abrir su perfil completo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-border-soft bg-card px-4 text-xs font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle disabled:opacity-50"
            disabled={exporting}
            onClick={exportClients}
            type="button"
          >
            <Download className="h-4 w-4 text-primary" aria-hidden="true" />
            {exporting ? 'Exportando...' : 'Exportar CSV'}
          </button>
          <Link
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-text-primary px-4 text-xs font-semibold text-text-inverse transition hover:opacity-90"
            href="/clientes/nuevo"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nuevo cliente
          </Link>
        </div>
      </header>

      {(error || exportError) && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-state-danger/30 bg-state-danger-bg px-5 py-3 text-xs font-semibold text-state-danger"
        >
          <span>{error || exportError}</span>
          {error && (
            <button
              type="button"
              onClick={retry}
              className="rounded-lg bg-state-danger px-3 py-1.5 text-xs font-semibold text-white"
            >
              Reintentar
            </button>
          )}
        </div>
      )}

      {/* Full-Width Clean Table Card */}
      <Card className="overflow-hidden">
        {/* Search & Filter Toolbar */}
        <div className="flex flex-col gap-3 border-b border-border-soft p-4 xl:flex-row xl:items-center xl:justify-between">
          <label className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-border-soft bg-surface-subtle px-3.5 focus-within:border-border-strong-ui focus-within:bg-card xl:max-w-md">
            <Search className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
            <span className="sr-only">Buscar clientes</span>
            <input
              className="min-w-0 flex-1 bg-transparent text-sm font-medium text-text-primary outline-none placeholder:text-text-muted"
              onChange={(e) => handleSearch(e.target.value)}
              placeholder="Buscar por nombre, ID, cédula o teléfono..."
              value={searchInput}
            />
            {searchInput && (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                onClick={() => handleSearch('')}
                className="text-text-muted hover:text-text-primary"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </label>

          <div
            className="flex flex-wrap items-center gap-1 rounded-full bg-surface-subtle p-1"
            role="group"
            aria-label="Filtrar clientes"
          >
            {filters.map((item) => {
              const active = filter === item.key;
              return (
                <button
                  key={item.key}
                  aria-pressed={active}
                  className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition ${
                    active
                      ? 'bg-text-primary text-text-inverse'
                      : 'text-text-secondary hover:bg-card hover:text-text-primary'
                  }`}
                  onClick={() => {
                    setFilter(item.key);
                    setPage(0);
                  }}
                  type="button"
                >
                  {item.label}
                  {typeof item.count === 'number' && (
                    <span
                      className={`rounded-full px-1.5 text-[10.5px] ${
                        active
                          ? 'bg-white/20 text-text-inverse'
                          : 'bg-surface-muted-ui text-text-muted'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Table Content */}
        {initialLoading ? (
          <div role="status" aria-label="Cargando clientes" className="space-y-2.5 p-4">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="h-14 animate-pulse rounded-xl bg-surface-muted-ui" />
            ))}
          </div>
        ) : clients.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <UserRound className="mx-auto h-9 w-9 text-text-muted" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-text-primary">
              No encontramos clientes con estos filtros
            </p>
            <p className="mt-1 text-xs text-text-secondary">
              Prueba ajustando tu búsqueda o registra un cliente nuevo.
            </p>
            <Link
              href="/clientes/nuevo"
              className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-xl bg-text-primary px-4 text-xs font-semibold text-text-inverse"
            >
              <Plus className="h-3.5 w-3.5" />
              Agregar cliente
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[820px]">
              {/* Column Header */}
              <div className="grid grid-cols-[minmax(190px,2fr)_minmax(104px,1fr)_minmax(104px,1fr)_84px_104px_106px_124px] items-center gap-3 border-b border-border-soft bg-surface-subtle px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted sm:px-5">
                <span>Cliente</span>
                <span>Cédula</span>
                <span>Teléfono</span>
                <span>Préstamos</span>
                <span>Balance</span>
                <span>Estado</span>
                <span className="text-right">Acciones</span>
              </div>

              {/* Rows */}
              <ul className="divide-y divide-border-soft">
                {clients.map((client) => {
                  const name = clientName(client);
                  const waPhone = formatWaPhone(client.phone);
                  const status = loanStatusConfig[client.loanStatus] ?? loanStatusConfig.NO_LOANS;
                  const greeting = encodeURIComponent(
                    `¡Saludos, ${client.firstName}! Le contactamos de Inversiones Willians Marte. ¿Cómo podemos ayudarle hoy?`,
                  );
                  return (
                    <li
                      key={client.id}
                      className="group relative grid grid-cols-[minmax(190px,2fr)_minmax(104px,1fr)_minmax(104px,1fr)_84px_104px_106px_124px] items-center gap-3 px-4 py-3.5 text-sm transition hover:bg-surface-subtle/80 focus-within:bg-surface-subtle/80 sm:px-5"
                    >
                      {/* Client Name + Avatar (Primary stretched link) */}
                      <div className="flex min-w-0 items-center gap-3">
                        {client.photo ? (
                          <div
                            aria-label={name}
                            className="h-10 w-10 shrink-0 rounded-full bg-cover bg-center ring-1 ring-border-soft"
                            role="img"
                            style={{ backgroundImage: `url(${client.photo})` }}
                          />
                        ) : (
                          <span
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold ${avatarColors[client.id % avatarColors.length]}`}
                          >
                            {getInitials(client)}
                          </span>
                        )}
                        <div className="min-w-0">
                          <Link
                            href={`/clientes/${client.id}`}
                            className="block truncate font-semibold text-text-primary transition group-hover:text-primary after:absolute after:inset-0 after:content-['']"
                          >
                            {name}
                          </Link>
                          <p className="mt-0.5 text-xs text-text-muted">Cliente #{client.id}</p>
                        </div>
                      </div>

                      {/* Cédula */}
                      <span className="truncate text-xs font-medium text-text-secondary">
                        {client.identification || '—'}
                      </span>

                      {/* Teléfono */}
                      <span className="truncate text-xs font-medium text-text-secondary">
                        {client.phone || '—'}
                      </span>

                      {/* Préstamos activos */}
                      <span className="text-xs font-semibold text-text-primary">
                        {client.activeLoans > 0
                          ? `${client.activeLoans} activo${client.activeLoans === 1 ? '' : 's'}`
                          : 'Ninguno'}
                      </span>

                      {/* Balance */}
                      <span
                        className={`text-sm font-bold ${
                          Number(client.balance) > 0 ? 'text-text-primary' : 'text-text-muted'
                        }`}
                      >
                        {formatDop(Number(client.balance ?? 0), { decimals: 0 })}
                      </span>

                      {/* Estado */}
                      <span
                        className={`inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${status.className}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} />
                        {status.label}
                      </span>

                      {/* Quick Actions (above stretched link) */}
                      <div className="relative z-10 flex items-center justify-end gap-1">
                        {waPhone ? (
                          <>
                            <a
                              href={`tel:+${waPhone}`}
                              aria-label={`Llamar a ${name}`}
                              title="Llamar"
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-border-soft bg-card text-text-secondary transition hover:border-border-strong-ui hover:text-text-primary"
                            >
                              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                            </a>
                            <a
                              href={`https://wa.me/${waPhone}?text=${greeting}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`WhatsApp a ${name}`}
                              title="WhatsApp"
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-primary-border bg-primary-soft text-primary transition hover:opacity-90"
                            >
                              <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            </a>
                          </>
                        ) : (
                          <Link
                            href={`/clientes/${client.id}`}
                            className="inline-flex h-8 items-center rounded-lg border border-border-soft bg-card px-2.5 text-xs font-semibold text-text-secondary transition hover:border-border-strong-ui hover:text-text-primary"
                          >
                            Ver perfil
                          </Link>
                        )}
                        <span
                          aria-hidden="true"
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-text-muted transition group-hover:text-text-primary"
                        >
                          <ArrowUpRight className="h-4 w-4" />
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        )}

        {/* Pagination Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border-soft px-5 py-3 text-xs text-text-secondary">
          <span>
            {total > 0 ? (
              <>
                Mostrando{' '}
                <strong className="text-text-primary">
                  {page * pageSize + 1}–{Math.min((page + 1) * pageSize, total)}
                </strong>{' '}
                de <strong className="text-text-primary">{total}</strong> clientes
              </>
            ) : (
              '0 clientes'
            )}
          </span>
          {total > pageSize && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-soft bg-card text-text-primary transition hover:bg-surface-subtle disabled:opacity-40"
                aria-label="Página anterior"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-2 font-semibold text-text-primary">
                {page + 1} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page + 1 >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border-soft bg-card text-text-primary transition hover:bg-surface-subtle disabled:opacity-40"
                aria-label="Página siguiente"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </footer>
      </Card>
    </div>
  );
}
