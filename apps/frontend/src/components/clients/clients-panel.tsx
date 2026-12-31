'use client';

import { SkeletonBone } from '@/components/ui/polymet-skeleton';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Download,
  FileSpreadsheet,
  Search,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  getClients,
  type ClientCollectionStatus,
  type ClientListFilter,
  type ClientListItem,
} from '@/lib/api/clients';
import { formatDop } from '@/lib/currency';
import { downloadWorkbookXlsx, type ExcelColumn } from '@/lib/excel-io';
import { loanStatusVisuals } from '@/lib/loan-status-visuals';
import { toast } from '@/lib/toast';
import { useClientCache } from '@/lib/use-client-cache';
import { usePermissions } from '@/lib/use-permissions';
import { prefetchClientDetail } from '@/lib/route-prefetch';
import { useShortcutAction } from '@/lib/use-keyboard-shortcuts';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import { ClientsImportModal } from './clients-import-modal';
import { buildCsv } from './csv-export';
import {
  calculateClientPageSize,
  MOBILE_LIST_BREAKPOINT,
  MOBILE_PAGE_SIZE,
} from './clients-pagination';

const CLIENTS_PAGE_SIZE_KEY = 'iwm:clients-page-size';
let lastMeasuredPageSize: number | null = null;

function readStoredClientsPageSize(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(CLIENTS_PAGE_SIZE_KEY);
    if (!raw) return null;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 && parsed <= 50 ? parsed : null;
  } catch {
    return null;
  }
}

function persistClientsPageSize(value: number) {
  lastMeasuredPageSize = value;
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(CLIENTS_PAGE_SIZE_KEY, String(value));
  } catch {
    // Ignore storage quota/privacy errors.
  }
}

function getInitialClientsPageSize(): number {
  if (lastMeasuredPageSize !== null) return lastMeasuredPageSize;
  if (typeof window !== 'undefined' && process.env.NEXT_PUBLIC_DESKTOP === 'true') {
    const stored = readStoredClientsPageSize();
    if (stored !== null) return stored;
    if (window.innerWidth >= MOBILE_LIST_BREAKPOINT) {
      return calculateClientPageSize(
        Math.max(320, window.innerHeight - 360),
        window.innerWidth,
      );
    }
  }
  return MOBILE_PAGE_SIZE;
}

const avatarColors = [
  'bg-teal-500/15 text-teal-700 dark:text-teal-300',
  'bg-violet-500/15 text-violet-700 dark:text-violet-300',
  'bg-amber-400/20 text-amber-700 dark:text-amber-300',
  'bg-blue-500/15 text-blue-700 dark:text-blue-300',
  'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
];
function clientName(client: Pick<ClientListItem, 'firstName' | 'lastName'>) {
  return `${client.firstName} ${client.lastName}`.trim();
}

function getInitials(client: Pick<ClientListItem, 'firstName' | 'lastName'>) {
  return `${client.firstName.charAt(0)}${client.lastName.charAt(0)}`.toUpperCase() || 'CL';
}

function resolveClientCollectionStatus(client: ClientListItem): ClientCollectionStatus {
  if (client.collectionStatus) return client.collectionStatus;
  if (client.loanStatus === 'NO_LOANS') return 'NO_LOANS';
  if (client.loanStatus === 'PAID') return 'PAID';
  if (client.loanStatus === 'UPCOMING') return 'UPCOMING';
  if (client.loanStatus === 'OVERDUE') return 'LATE';
  return 'CURRENT';
}

function getClientStatusLabel(client: ClientListItem): string {
  const status = resolveClientCollectionStatus(client);
  switch (status) {
    case 'NO_LOANS':
      return 'Sin préstamo';
    case 'EXPIRED':
      return 'Vencido';
    case 'LATE':
      return 'Atrasado';
    case 'PENDING':
      return 'Pendiente';
    case 'UPCOMING':
      return 'Próximo';
    case 'PAID':
      return 'Saldado';
    case 'CURRENT':
    default:
      return 'Al día';
  }
}

interface StatusBreakdownSegment {
  key: 'expired' | 'late' | 'pending' | 'upcoming' | 'current';
  count: number;
  label: string;
  dotClass: string;
}

function getStatusBreakdownSegments(client: ClientListItem): StatusBreakdownSegment[] {
  const breakdown = client.loanStatusBreakdown;
  if (!breakdown) return [];

  const segments: StatusBreakdownSegment[] = [];
  if (breakdown.expired > 0) {
    segments.push({
      key: 'expired',
      count: breakdown.expired,
      label: breakdown.expired === 1 ? '1 vencido' : `${breakdown.expired} vencidos`,
      dotClass: 'bg-rose-500',
    });
  }
  if (breakdown.late > 0) {
    segments.push({
      key: 'late',
      count: breakdown.late,
      label: breakdown.late === 1 ? '1 atrasado' : `${breakdown.late} atrasados`,
      dotClass: 'bg-amber-500',
    });
  }
  if (breakdown.pending > 0) {
    segments.push({
      key: 'pending',
      count: breakdown.pending,
      label: breakdown.pending === 1 ? '1 pendiente' : `${breakdown.pending} pendientes`,
      dotClass: 'bg-blue-500',
    });
  }
  if (breakdown.upcoming > 0) {
    segments.push({
      key: 'upcoming',
      count: breakdown.upcoming,
      label: breakdown.upcoming === 1 ? '1 próximo' : `${breakdown.upcoming} próximos`,
      dotClass: 'bg-sky-500',
    });
  }
  if (breakdown.current > 0) {
    segments.push({
      key: 'current',
      count: breakdown.current,
      label: breakdown.current === 1 ? '1 al día' : `${breakdown.current} al día`,
      dotClass: 'bg-action-primary',
    });
  }
  return segments;
}

function getStatusBadgeTone(status: ClientCollectionStatus): string {
  switch (status) {
    case 'NO_LOANS':
      return 'bg-surface-subtle text-text-secondary';
    case 'EXPIRED':
      return loanStatusVisuals.EXPIRED.badgeClassName;
    case 'LATE':
      return loanStatusVisuals.LATE.badgeClassName;
    case 'PENDING':
      return loanStatusVisuals.PENDING.badgeClassName;
    case 'UPCOMING':
      return loanStatusVisuals.UPCOMING.badgeClassName;
    case 'PAID':
      return loanStatusVisuals.PAID.badgeClassName;
    case 'CURRENT':
    default:
      return loanStatusVisuals.CURRENT.badgeClassName;
  }
}

function ClientStatus({
  client,
  tooltipBelow = false,
}: {
  client: ClientListItem;
  tooltipBelow?: boolean;
}) {
  const status = resolveClientCollectionStatus(client);
  const days = client.daysOverdue ?? 0;
  const showDays = (status === 'EXPIRED' || status === 'LATE') && days > 0;
  const label = getClientStatusLabel(client);
  const tone = getStatusBadgeTone(status);
  const segments = getStatusBreakdownSegments(client);
  const otherSegments = segments.length > 1 ? segments.slice(1) : [];
  const otherLoansCount = otherSegments.reduce((sum, segment) => sum + segment.count, 0);
  const mixTooltipText = segments.map((segment) => segment.label).join(' · ');

  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone}`}
      >
        {label}
        {showDays && <span className="font-medium opacity-80">· {days}d</span>}
      </span>
      {otherSegments.length > 0 && (
        <span
          title={mixTooltipText}
          aria-label={mixTooltipText}
          className="group/mix relative inline-flex items-center gap-1 rounded-full border border-border-soft bg-surface-subtle px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums text-text-secondary"
        >
          <span className="inline-flex items-center gap-0.5" aria-hidden="true">
            {otherSegments.map((segment) => (
              <span key={segment.key} className={`size-1.5 rounded-full ${segment.dotClass}`} />
            ))}
          </span>
          <span>+{otherLoansCount}</span>
          <span
            role="tooltip"
            className={`pointer-events-none absolute left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-lg bg-foreground px-2.5 py-1 text-[11px] font-semibold text-background opacity-0 shadow-md transition-opacity duration-150 group-hover/mix:opacity-100 ${tooltipBelow ? 'top-full mt-1.5' : 'bottom-full mb-1.5'}`}
          >
            {mixTooltipText}
          </span>
        </span>
      )}
    </span>
  );
}

const CLIENT_EXCEL_COLUMNS: ExcelColumn[] = [
  { header: 'ID', key: 'id', type: 'number', width: 8 },
  { header: 'Cliente', key: 'fullName', type: 'string', width: 28 },
  { header: 'Cédula', key: 'identification', type: 'string', width: 16 },
  { header: 'Teléfono', key: 'phone', type: 'string', width: 16 },
  { header: 'Ciudad', key: 'city', type: 'string', width: 18 },
  { header: 'Estado', key: 'status', type: 'string', width: 16 },
  { header: 'Préstamos activos', key: 'activeLoans', type: 'number', width: 16 },
  { header: 'Balance', key: 'balance', type: 'currency', width: 18 },
  { header: 'Límite de crédito', key: 'creditLimit', type: 'currency', width: 18 },
  { header: 'Bloqueado', key: 'blacklisted', type: 'string', width: 12 },
];
export function ClientsPanel() {
  const router = useRouter();
  const { can } = usePermissions();
  const canCreateClient = can('clients.create');
  const canExportReports = can('reports.export');
  useShortcutAction('new', () => {
    if (canCreateClient) router.push('/clientes/nuevo');
  });
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState<ClientListFilter>('ALL');
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [exportError, setExportError] = useState('');
  const searchTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [pageSize, setPageSize] = useState(getInitialClientsPageSize);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => () => clearTimeout(searchTimer.current), []);

  useEffect(() => {
    const container = bodyRef.current;
    if (!container) return;

    const updatePageSize = (height: number) => {
      if (height <= 0) return;
      const fits = calculateClientPageSize(height, window.innerWidth);
      if (window.innerWidth >= MOBILE_LIST_BREAKPOINT) {
        persistClientsPageSize(fits);
      } else {
        lastMeasuredPageSize = fits;
      }
      setPageSize((prev) => {
        if (prev !== fits) setPage(0);
        return fits;
      });
    };

    const observer = new ResizeObserver(([entry]) => {
      if (entry) updatePageSize(entry.contentRect.height);
    });
    const handleWindowResize = () => {
      updatePageSize(container.getBoundingClientRect().height);
    };

    observer.observe(container);
    window.addEventListener('resize', handleWindowResize);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', handleWindowResize);
    };
  }, []);

  const clientsFetcher = useCallback(
    () => getClients(search || undefined, pageSize, page * pageSize, filter),
    [page, search, pageSize, filter],
  );
  const { data, loading, error, retry } = useClientCache(
    `clients:${search}:${filter}:${page}:${pageSize}`,
    clientsFetcher,
    search ? 15_000 : undefined,
    'No se pudieron cargar los clientes. Comprueba tu conexión e inténtalo de nuevo.',
    true,
  );

  const initialLoading = loading && !data;
  const clients = data?.data ?? [];
  const total = data?.total ?? 0;
  const [lastGlobalStats, setLastGlobalStats] = useState(data?.stats);
  if (data?.stats && data.stats !== lastGlobalStats) {
    setLastGlobalStats(data.stats);
  }
  const globalStats = data?.stats ?? lastGlobalStats;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const filters: Array<{ key: ClientListFilter; label: string; count?: number }> = [
    { key: 'ALL', label: 'Todos', count: globalStats?.total },
    { key: 'CURRENT', label: 'Al día', count: globalStats?.current },
    { key: 'UPCOMING', label: 'Próximos', count: globalStats?.upcoming },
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

  async function fetchAllFilteredClients(): Promise<ClientListItem[]> {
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
    return rows;
  }

  async function exportClientsExcel() {
    setExportingExcel(true);
    setExportError('');
    try {
      const rows = await fetchAllFilteredClients();
      downloadWorkbookXlsx('clientes-iwm.xlsx', [
        {
          name: 'Clientes',
          columns: CLIENT_EXCEL_COLUMNS,
          rows: rows.map((client) => ({
            id: client.id,
            fullName: clientName(client),
            identification: client.identification ?? '',
            phone: client.phone ?? '',
            city: client.city ?? client.address ?? '',
            status: getClientStatusLabel(client),
            activeLoans: Number(client.activeLoans ?? 0),
            balance: Number(client.balance ?? 0),
            creditLimit: client.creditLimit != null ? Number(client.creditLimit) : '',
            blacklisted: client.blacklisted ? 'Bloqueado' : 'Activo',
          })),
        },
      ]);
      toast.success(`Archivo Excel exportado con ${rows.length} clientes.`);
    } catch {
      setExportError('No se pudo exportar el archivo Excel de clientes.');
    } finally {
      setExportingExcel(false);
    }
  }

  async function exportClients() {
    setExporting(true);
    setExportError('');
    try {
      const rows = await fetchAllFilteredClients();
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
    <div className="iwm-clients-page flex w-full min-w-0 flex-col gap-5 bg-page px-4 pb-6 pt-2 font-sans text-text-primary sm:px-6 md:h-[calc(100dvh-4rem-env(safe-area-inset-top))] md:overflow-hidden lg:h-[calc(100dvh-76px)] lg:px-8 lg:pt-0">
      <header className="flex shrink-0 flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary">Clientes</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm font-bold">
          {canCreateClient && (
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border-soft bg-card px-3.5 text-xs font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle sm:text-sm"
            >
              <Upload className="size-4 text-primary" aria-hidden="true" />
              Importar Excel
            </button>
          )}
          {canExportReports && (
            <button
              type="button"
              disabled={exportingExcel || !clients.length}
              onClick={() => void exportClientsExcel()}
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border-soft bg-card px-3.5 text-xs font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle disabled:opacity-50 sm:text-sm"
            >
              <FileSpreadsheet className="size-4 text-primary" aria-hidden="true" />
              {exportingExcel ? 'Exportando…' : 'Exportar Excel'}
            </button>
          )}
          {canCreateClient && (
            <Link
              href="/clientes/nuevo"
              className="inline-flex h-10 items-center gap-2 rounded-full bg-action-primary px-4 font-bold text-action-foreground shadow-action hover:bg-action-primary-hover"
            >
              <UserPlus className="size-4" />
              Nuevo cliente
              <ShortcutBadge keys={['N']} tone="onPrimary" />
            </Link>
          )}
        </div>
      </header>
      <section
        aria-label="Resumen de clientes"
        className="grid shrink-0 grid-cols-2 gap-3 xl:grid-cols-4"
      >
        {initialLoading && !globalStats ? (
          Array.from({ length: 4 }, (_, i) => (
            <div
              key={i}
              aria-label="Cargando"
              className="flex h-[68px] items-center gap-3 rounded-panel bg-card px-4 shadow-card dark:ring-1 dark:ring-white/5"
            >
              <SkeletonBone className="size-9 shrink-0" />
              <div className="min-w-0 flex-1 space-y-2">
                <SkeletonBone className="h-3 w-20 max-w-full" />
                <SkeletonBone className="h-4 w-28 max-w-full" />
              </div>
            </div>
          ))
        ) : (
          <>
            <div className="flex items-center gap-3 rounded-panel bg-card px-4 py-3 shadow-card dark:ring-1 dark:ring-white/5">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-action-primary text-action-foreground shadow-action">
                <Users className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-medium text-text-muted">Total clientes</p>
                <p className="text-[17px] font-bold leading-tight tracking-tight tabular-nums text-text-primary">
                  {globalStats?.total ?? total}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-panel bg-card px-4 py-3 shadow-card dark:ring-1 dark:ring-white/5">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-emerald-500 text-white shadow-lg shadow-emerald-500/25">
                <CheckCircle2 className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-medium text-text-muted">Al día</p>
                <p className="text-[17px] font-bold leading-tight tracking-tight tabular-nums text-text-primary">
                  {globalStats?.current ?? 0}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-panel bg-card px-4 py-3 shadow-card dark:ring-1 dark:ring-white/5">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-rose-500 text-white shadow-lg shadow-rose-500/25">
                <AlertTriangle className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-medium text-text-muted">Con atraso</p>
                <p
                  className={`text-[17px] font-bold leading-tight tracking-tight tabular-nums ${(globalStats?.overdue ?? 0) > 0 ? 'text-state-danger' : 'text-text-primary'}`}
                >
                  {globalStats?.overdue ?? 0}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-panel bg-card px-4 py-3 shadow-card dark:ring-1 dark:ring-white/5">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-amber-400 text-amber-950 shadow-lg shadow-amber-400/25">
                <Clock className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-medium text-text-muted">Sin préstamo</p>
                <p className="text-[17px] font-bold leading-tight tracking-tight tabular-nums text-text-primary">
                  {globalStats?.withoutLoans ?? 0}
                </p>
              </div>
            </div>
          </>
        )}
      </section>
      {exportError && (
        <p role="alert" className="text-sm text-state-danger">
          {exportError}
        </p>
      )}
      <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white/5">
        <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-border-soft p-4">
          <div className="flex h-10 w-full min-w-[240px] flex-1 max-w-xl items-center gap-2.5 rounded-full bg-surface-subtle px-4 text-sm text-text-muted transition focus-within:ring-2 focus-within:ring-primary/30">
            <Search aria-hidden="true" className="size-4 shrink-0" />
            <input
              data-shortcut-search="true"
              aria-label="Buscar clientes"
              placeholder="Nombre, cédula, teléfono o sector"
              className="h-full w-full min-w-0 bg-transparent text-text-primary outline-none placeholder:text-text-muted focus-visible:outline-none"
              value={searchInput}
              onChange={(e) => handleSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                clearTimeout(searchTimer.current);
                setSearch(searchInput.trim());
                setPage(0);
              }}
            />
            {searchInput ? (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                onClick={() => handleSearch('')}
                className="flex size-7 shrink-0 items-center justify-center rounded-full text-text-muted transition hover:bg-card hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            ) : (
              <ShortcutBadge keys={['/']} tone="input" className="hidden lg:inline-flex" />
            )}
          </div>
          <div className="ml-auto inline-flex flex-wrap items-center gap-0.5 rounded-full bg-surface-subtle p-1">
            {filters.map(({ key, label, count }) => (
              <button
                key={key}
                aria-pressed={filter === key}
                onClick={() => {
                  setFilter(key);
                  setPage(0);
                }}
                className={`flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] font-semibold ${filter === key ? 'bg-card text-text-primary shadow-soft' : 'text-text-muted hover:text-primary'}`}
              >
                {label}
                <span
                  className={`rounded-full px-1.5 text-xs tabular-nums ${filter === key ? 'bg-primary-soft text-primary' : 'bg-page/60 text-text-muted'}`}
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
        <div className="hidden shrink-0 items-center gap-4 border-b border-border-soft bg-surface-subtle/40 px-5 py-2.5 text-xs font-semibold uppercase tracking-wider text-text-muted md:grid md:grid-cols-[44px_36px_minmax(0,1.55fr)_minmax(0,1.1fr)_minmax(130px,0.85fr)_minmax(110px,0.8fr)_88px_16px]">
          <span>#</span>
          <span className="col-span-2">Cliente</span>
          <span>Contacto</span>
          <span>Estado</span>
          <span className="text-right">Balance</span>
          <span className="text-center">Préstamos</span>
          <span aria-hidden="true" />
        </div>
        <div ref={bodyRef} className="min-h-[320px] flex-1 overflow-hidden md:min-h-0">
          {initialLoading ? (
            <div aria-label="Cargando clientes" role="status" aria-busy="true" className="divide-y divide-border-soft border-b border-border-soft">
              {Array.from({ length: Math.min(pageSize, 6) }, (_, i) => (
                <div
                  key={i}
                  className="grid h-16 grid-cols-[40px_36px_minmax(0,1fr)_auto] items-center gap-3 px-4 sm:gap-4 sm:px-5 md:grid-cols-[44px_36px_minmax(0,1.55fr)_minmax(0,1.1fr)_minmax(130px,0.85fr)_minmax(110px,0.8fr)_88px_16px]"
                >
                  <SkeletonBone className="h-3 w-7" />
                  <SkeletonBone className="size-9" />
                  <div className="min-w-0 space-y-2">
                    <SkeletonBone className="h-3.5 w-36 max-w-full" />
                    <SkeletonBone className="h-3 w-24 max-w-full" />
                  </div>
                  <div className="hidden space-y-2 md:block">
                    <SkeletonBone className="h-3.5 w-28 max-w-full" />
                    <SkeletonBone className="h-3 w-20 max-w-full" />
                  </div>
                  <div className="hidden md:block">
                    <SkeletonBone className="h-5 w-20 rounded-full" />
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <SkeletonBone className="h-4 w-20 md:ml-auto" />
                    <SkeletonBone className="h-4 w-14 rounded-full md:hidden" />
                  </div>
                  <SkeletonBone className="mx-auto hidden size-8 md:block" />
                  <SkeletonBone className="hidden h-4 w-2 md:block" />
                </div>
              ))}
            </div>
          ) : clients.length ? (
            <ul className="divide-y divide-border-soft border-b border-border-soft">
              {clients.map((client, index) => (
                <li key={client.id}>
                  <Link
                    href={`/clientes/${client.id}`}
                    onMouseEnter={() => prefetchClientDetail(client.id)}
                    onFocus={() => prefetchClientDetail(client.id)}
                    className="group grid grid-cols-[40px_36px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3.5 transition-colors hover:bg-surface-subtle/50 sm:gap-4 sm:px-5 md:h-16 md:grid-cols-[44px_36px_minmax(0,1.55fr)_minmax(0,1.1fr)_minmax(130px,0.85fr)_minmax(110px,0.8fr)_88px_16px] md:py-0"
                  >
                    <span className="text-xs font-semibold text-text-muted tabular-nums">
                      #{client.id}
                    </span>
                    <span
                      style={client.photo ? { backgroundImage: `url(${client.photo})` } : undefined}
                      className={`grid size-9 shrink-0 place-items-center rounded-full bg-cover bg-center text-xs font-bold ${avatarColors[[...clientName(client)].reduce((sum, character) => sum + character.charCodeAt(0), 0) % avatarColors.length]}`}
                    >
                      {!client.photo && getInitials(client)}
                    </span>
                    <div className="min-w-0">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <p className="truncate text-sm font-bold text-text-primary">
                          {clientName(client)}
                        </p>
                        {(client.cards?.length ?? 0) > 0 ? (
                          <span
                            title="Tarjeta en custodia"
                            aria-label="Tarjeta en custodia"
                            className="inline-flex shrink-0 items-center rounded-full bg-sky-500/12 px-1.5 py-0.5 text-[10.5px] font-semibold text-sky-700 ring-1 ring-inset ring-sky-600/20 dark:bg-sky-400/15 dark:text-sky-300 dark:ring-sky-400/30"
                          >
                            <CreditCard aria-hidden="true" className="size-3" />
                          </span>
                        ) : null}
                        {client.blacklisted ? (
                          <span
                            title={
                              client.blacklistReason?.trim()
                                ? `Bloqueado: ${client.blacklistReason.trim()}`
                                : 'Cliente bloqueado'
                            }
                            className="inline-flex shrink-0 items-center rounded-full bg-state-danger-bg px-2 py-0.5 text-[10.5px] font-semibold text-state-danger ring-1 ring-inset ring-state-danger/25"
                          >
                            Bloqueado
                          </span>
                        ) : null}
                      </div>
                      <p className="hidden truncate text-xs text-text-muted tabular-nums md:block">
                        {client.identification || '—'}
                      </p>
                      <p className="truncate text-xs text-text-muted tabular-nums md:hidden">
                        {[client.identification, client.phone].filter(Boolean).join(' · ') || '—'}
                      </p>
                    </div>
                    <div className="hidden min-w-0 md:block">
                      <p
                        className={`truncate text-sm tabular-nums ${client.phone ? 'font-medium text-text-primary' : 'text-text-muted'}`}
                      >
                        {client.phone || '—'}
                      </p>
                      {(client.city || client.address) && (
                        <p className="truncate text-xs text-text-muted">
                          {client.city || client.address}
                        </p>
                      )}
                    </div>
                    <div className="hidden items-center md:flex">
                      <ClientStatus client={client} tooltipBelow={index === 0} />
                    </div>
                    <div className="flex min-w-0 flex-col items-end gap-1 md:justify-center">
                      <p className="whitespace-nowrap text-sm font-semibold tracking-tight tabular-nums text-text-primary">
                        <span className="mr-[0.25em] text-[0.62em] font-medium opacity-60">
                          RD$
                        </span>
                        {formatDop(Number(client.balance ?? 0), { decimals: 0 }).slice(3)}
                      </p>
                      <div className="md:hidden">
                        <ClientStatus client={client} tooltipBelow={index === 0} />
                      </div>
                    </div>
                    <div className="hidden justify-center md:flex">
                      <span
                        title={
                          client.activeLoans === 1
                            ? '1 préstamo activo'
                            : `${client.activeLoans} préstamos activos`
                        }
                        aria-label={
                          client.activeLoans === 1
                            ? '1 préstamo activo'
                            : `${client.activeLoans} préstamos activos`
                        }
                        className={`inline-flex size-8 items-center justify-center rounded-full text-xs font-bold tabular-nums ${
                          client.activeLoans > 0
                            ? 'bg-primary-soft text-primary'
                            : 'bg-surface-subtle text-text-muted'
                        }`}
                      >
                        {client.activeLoans}
                      </span>
                    </div>
                    <ChevronRight className="hidden h-4 w-4 text-text-muted transition-colors group-hover:text-primary md:block" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            !error && (
              <div className="flex flex-col items-center gap-3 py-16 text-center text-sm text-text-secondary">
                <p>
                  {search || filter !== 'ALL'
                    ? 'No hay clientes que coincidan con estos filtros.'
                    : 'Aún no hay clientes registrados.'}
                </p>
                {search && filter !== 'ALL' ? (
                  <button
                    type="button"
                    className="rounded-full border border-primary-border bg-primary-soft px-4 py-2 font-semibold text-primary transition hover:bg-primary-border"
                    onClick={() => {
                      setFilter('ALL');
                      setPage(0);
                    }}
                  >
                    Buscar &quot;{search}&quot; en Todos
                  </button>
                ) : null}
              </div>
            )
          )}
        </div>
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border-soft px-5 py-3 text-xs text-text-secondary">
          <span className="tabular-nums">
            {clients.length > 0
              ? `${page * pageSize + 1}–${page * pageSize + clients.length} de ${total}`
              : data
                ? '0 clientes'
                : null}
          </span>
          <div className="flex min-h-9 items-center gap-3">
            {canExportReports && (
              <button
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-text-muted transition hover:bg-surface-subtle hover:text-primary disabled:opacity-50"
                onClick={exportClients}
                disabled={exporting || !clients.length}
              >
                <Download className="size-3.5" />
                {exporting ? 'Exportando…' : 'Exportar CSV'}
              </button>
            )}
            {data && totalPages > 1 && (
              <>
                <button
                  aria-label="Página anterior"
                  disabled={!page || loading}
                  onClick={() => setPage(page - 1)}
                  className="rounded-lg border border-border-soft p-2 disabled:opacity-40"
                >
                  <ChevronLeft className="size-4" />
                </button>
                <span className="tabular-nums">
                  {page + 1} / {totalPages}
                </span>
                <button
                  aria-label="Página siguiente"
                  disabled={page + 1 >= totalPages || loading}
                  onClick={() => setPage(page + 1)}
                  className="rounded-lg border border-border-soft p-2 disabled:opacity-40"
                >
                  <ChevronRight className="size-4" />
                </button>
              </>
            )}
          </div>
        </footer>
      </section>
      <ClientsImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => {
          setPage(0);
          retry();
        }}
      />
    </div>
  );
}
