'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Calculator,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Eye,
  HandCoins,
  Plus,
  Search,
  WalletCards,
} from 'lucide-react';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';

import { formatLoanCode } from '@/lib/codes';
import { getLoans, type LoanListItem } from '@/lib/api/loans';
import { useClientCache } from '@/lib/use-client-cache';
import { formatDop } from '@/lib/currency';
import { formatShortDate } from '@/lib/date-format';
import { getLoanTypeLabel } from '@/lib/loan-type';
import { buildCsv } from '@/components/clients/csv-export';
import { LoanQuickDrawer } from './loan-quick-drawer';
import {
  loanInitials,
  loanStatus,
  portfolioStatuses,
  summarizePortfolio,
} from './loan-cockpit.helpers';
import { LoanStatusBadge, RepaymentProgress } from './loan-cockpit-ui';

const statusFilters = ['Todos', ...portfolioStatuses.map((item) => item.filter)];
const sortOptions = ['Más recientes', 'Más antiguos', 'Mayor monto', 'Menor monto'];
const healthMedallions = [
  { filter: 'Al día', icon: CheckCircle2, tone: 'bg-state-success-bg text-state-success' },
  { filter: 'Pendientes', icon: Clock, tone: 'bg-state-info-bg text-state-info' },
  { filter: 'Atrasados', icon: AlertTriangle, tone: 'bg-state-warning-bg text-state-warning' },
  { filter: 'Vencidos', icon: AlertCircle, tone: 'bg-state-danger-bg text-state-danger' },
] as const;
const statusColors: Record<string, string> = {
  'Al día': 'var(--state-success-dot)',
  Pendientes: 'var(--state-info-dot)',
  Atrasados: 'var(--state-warning-dot)',
  Vencidos: 'var(--state-danger-dot)',
  Pagados: 'var(--primary)',
};
const money = (value: number, decimals = 0) => formatDop(value, { space: true, decimals });

// The list API has no balance aggregate. Read every authorized page once per cache cycle.
async function getGlobalLoanSummary() {
  const items: LoanListItem[] = [];
  let expected = 0;
  do {
    const result = await getLoans(undefined, undefined, 100, items.length, 'recent');
    if (!Number.isFinite(result.total) || (result.data.length === 0 && items.length < result.total))
      throw new Error('Resumen incompleto');
    expected = result.total;
    items.push(...result.data);
  } while (items.length < expected);
  if (new Set(items.map((item) => item.id)).size !== expected)
    throw new Error('La cartera cambió durante la consulta');
  return summarizePortfolio(items);
}

function LoansHero({
  summary,
  loading,
  onExport,
  exporting,
}: {
  summary: ReturnType<typeof summarizePortfolio> | null;
  loading: boolean;
  onExport: () => void;
  exporting: boolean;
}) {
  const actionClass =
    'inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/25 disabled:opacity-50';
  return (
    <section className="iwm-client-hero-gradient relative overflow-hidden rounded-panel p-6 text-white shadow-xl shadow-teal-900/20">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-12 -top-20 h-64 w-64 rounded-full bg-white/10"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 right-40 h-52 w-52 rounded-full bg-white/10"
      />
      <div className="relative flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight">Préstamos</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/prestamos/nuevo"
            className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2.5 text-sm font-bold text-primary shadow-sm transition hover:bg-white/90"
          >
            <Plus className="h-4 w-4" />
            Nuevo préstamo
          </Link>
          <Link className={actionClass} href="/prestamos/cobrar">
            <HandCoins className="h-4 w-4" />
            Cobrar
          </Link>
          <Link className={actionClass} href="/simulador">
            <Calculator className="h-4 w-4" />
            Simulador
          </Link>
          <button className={actionClass} type="button" onClick={onExport} disabled={exporting}>
            <Download className="h-4 w-4" />
            {exporting ? 'Exportando…' : 'Exportar CSV'}
          </button>
        </div>
      </div>
      {loading ? (
        <div
          role="status"
          aria-label="Cargando resumen"
          className="relative mt-5 grid grid-cols-2 gap-4 border-t border-white/15 pt-4 lg:grid-cols-4"
        >
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="space-y-2">
              <SkeletonBone className="h-3 w-24 rounded-full bg-white/15" />
              <SkeletonBone className="h-7 w-32 max-w-full rounded-full bg-white/15" />
            </div>
          ))}
        </div>
      ) : (
        <dl className="relative mt-5 grid grid-cols-2 gap-4 border-t border-white/15 pt-4 lg:grid-cols-4">
          {[
            ['Capital colocado', summary ? money(summary.principal) : '—', null],
            ['Balance pendiente', summary ? money(summary.balance) : '—', null],
            ['Préstamos activos', summary?.active ?? '—', summary ? `de ${summary.total} totales` : null],
            ['En atraso / mora', summary?.risk ?? '—', summary ? `${summary.riskShare.toFixed(1)}% de activos` : null],
          ].map(([label, value, detail]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs font-medium text-white/80">{label}</dt>
              <dd className="mt-1 break-words text-xl font-bold text-white tabular-nums sm:text-2xl">
                {value}
              </dd>
              {detail && (
                <dd className="mt-1 text-xs text-white/80 tabular-nums">{detail}</dd>
              )}
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

function LoanHealthStrip({
  summary,
  loading,
  selected,
  onStatus,
}: {
  summary: ReturnType<typeof summarizePortfolio> | null;
  loading: boolean;
  selected: string;
  onStatus: (status: string) => void;
}) {
  return (
    <section
      aria-label="Salud de la cartera"
      aria-busy={loading}
      className="grid grid-cols-2 gap-3.5 lg:grid-cols-4"
    >
      {healthMedallions.map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.filter}
            type="button"
            aria-pressed={selected === item.filter}
            onClick={() => onStatus(selected === item.filter ? 'Todos' : item.filter)}
            className={`rounded-panel border bg-card p-4 shadow-card transition flex min-w-0 flex-col items-start gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:flex-row sm:items-center ${selected === item.filter ? 'border-primary ring-2 ring-primary/15' : 'border-border-soft/70 hover:border-primary/40 dark:ring-1 dark:ring-white/5'}`}
          >
            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${item.tone}`}>
              <Icon aria-hidden="true" className="h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-text-secondary">{item.filter}</span>
              {loading ? (
                <span
                  role="status"
                  aria-label={`Cargando ${item.filter.toLowerCase()}`}
                  className="mt-1 block h-8 w-14"
                >
                  <SkeletonBone className="h-8 w-14 rounded-full" />
                </span>
              ) : (
                <span className="mt-1 block text-2xl font-bold text-text-primary tabular-nums">
                  {summary?.counts[item.filter] ?? '—'}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </section>
  );
}

function PortfolioHealth({
  summary,
  selected,
  onStatus,
}: {
  summary: ReturnType<typeof summarizePortfolio>;
  selected: string;
  onStatus: (status: string) => void;
}) {
  return (
    <div className="min-w-0 flex-1 basis-40" aria-label="Distribución por estado">
      <div className="flex min-h-3 gap-1">
        {portfolioStatuses.map((item) => {
          const count = summary.counts[item.filter];
          return count > 0 ? (
            <button
              key={item.code}
              type="button"
              onClick={() => onStatus(item.filter)}
              aria-label={`Filtrar ${item.filter}: ${count} préstamos`}
              aria-pressed={selected === item.filter}
              title={`${item.filter}: ${count}`}
              style={{ backgroundColor: statusColors[item.filter], flexGrow: count, flexBasis: 0 }}
              className="min-h-3 min-w-3 rounded-full transition hover:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
            />
          ) : null;
        })}
        {summary.total === 0 && <div className="h-3 w-full rounded-full bg-surface-subtle" />}
      </div>
      {summary.total === 0 && (
        <p className="mt-2 text-xs text-text-secondary">Tu cartera empieza aquí. Crea tu primer préstamo.</p>
      )}
    </div>
  );
}

function RichLoanRow({
  loan,
  onPreview,
}: {
  loan: LoanListItem;
  onPreview: (loan: LoanListItem, trigger: HTMLElement) => void;
}) {
  const name = `${loan.client.firstName} ${loan.client.lastName}`;
  const collectible =
    loan.status !== 'PAID' && loan.status !== 'CANCELLED' && Number(loan.balance) > 0;
  const urgent =
    collectible && (loan.collectionStatus === 'LATE' || loan.collectionStatus === 'EXPIRED');
  return (
    <li className="relative grid min-w-0 gap-4 border-t border-border-soft p-5 transition hover:bg-surface-subtle focus-within:bg-surface-subtle xl:grid-cols-[minmax(0,1.65fr)_minmax(125px,0.85fr)_minmax(125px,0.85fr)_minmax(140px,0.95fr)_auto] xl:items-center">
      <div className="flex min-w-0 items-center gap-3">
        <span className="shrink-0 rounded-full bg-surface-subtle px-2 py-1 text-xs font-semibold text-text-secondary tabular-nums">
          #{formatLoanCode(loan.loanNumber)}
        </span>
        <span
          aria-hidden="true"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary"
        >
          {loanInitials(name)}
        </span>
        <div className="min-w-0">
          <button
            type="button"
            onClick={(event) => onPreview(loan, event.currentTarget)}
            aria-label={`Vista rápida de ${name}, préstamo #${formatLoanCode(loan.loanNumber)}`}
            className="text-left text-sm font-semibold text-text-primary after:absolute after:inset-0 after:content-['']"
          >
            <span className="line-clamp-2 break-words">{name}</span>
          </button>
          <p className="mt-1 text-xs text-text-secondary tabular-nums">
            {loan.product.name}
          </p>
          <p className="mt-1 text-xs text-text-secondary">
            {getLoanTypeLabel(loan.interestType, loan.interestRate)}
          </p>
        </div>
      </div>
      <div className="min-w-0">
        <RepaymentProgress total={Number(loan.totalAmount)} balance={Number(loan.balance)} />
        <p className="mt-1.5 text-xs text-text-secondary tabular-nums">
          {loan.paidInstallments}/{loan.totalInstallments} cuotas
        </p>
      </div>
      <div>
        <p className="mb-1.5 text-xs text-text-secondary xl:sr-only">Próximo pago</p>
        <span
          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${urgent ? 'bg-state-danger-bg text-state-danger' : 'bg-surface-subtle text-text-secondary'}`}
        >
          {loan.nextPaymentDate
            ? formatShortDate(loan.nextPaymentDate)
            : 'Sin cuotas pendientes'}
        </span>
        {urgent && (
          <p className="mt-1 text-xs font-semibold text-state-danger">
            {loan.collectionStatus === 'EXPIRED' ? 'Contrato vencido' : 'Cobro prioritario'}
          </p>
        )}
      </div>
      <div>
        <p className="text-xs text-text-secondary xl:sr-only">Balance</p>
        <p className="mt-1 text-base font-bold tabular-nums">{money(loan.balance, 2)}</p>
        <p className="mt-1 text-xs text-text-secondary tabular-nums">
          Capital {money(loan.principal, 2)}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 xl:w-52 xl:flex-col xl:items-end">
        <LoanStatusBadge loan={loan} />
        <div className="relative z-10 flex gap-2">
          {collectible && (
            <Link
              href={`/prestamos/cobrar?loanId=${encodeURIComponent(loan.id)}`}
              aria-label={`Cobrar préstamo de ${name}`}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-primary-soft px-3 text-xs font-semibold text-primary hover:bg-primary-border"
            >
              <HandCoins className="h-4 w-4" />
              Cobrar
            </Link>
          )}
          <button
            type="button"
            onClick={(event) => onPreview(loan, event.currentTarget)}
            aria-label={`Inspeccionar préstamo #${formatLoanCode(loan.loanNumber)}`}
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full border border-border-soft bg-card px-3 text-xs font-semibold text-text-secondary hover:text-text-primary"
            title="Vista rápida"
          >
            <Eye className="h-4 w-4" />
            Vista rápida
          </button>
        </div>
      </div>
    </li>
  );
}

function normalizeStatusFilter(status: string) {
  if (status === 'Al día') return 'CURRENT';
  if (status === 'Atrasados') return 'LATE';
  if (status === 'Pendientes') return 'PENDING';
  if (status === 'Vencidos') return 'EXPIRED';
  if (status === 'Pagados') return 'PAID';
  return status;
}

function normalizeSort(sort: string): 'recent' | 'oldest' | 'amount_desc' | 'amount_asc' {
  if (sort === 'Más antiguos') return 'oldest';
  if (sort === 'Mayor monto') return 'amount_desc';
  if (sort === 'Menor monto') return 'amount_asc';
  return 'recent';
}

export function LoansPage() {
  const searchParams = useSearchParams();
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState(() => searchParams.get('search')?.trim() ?? '');
  const [searchInput, setSearchInput] = useState(search);
  const [selectedStatus, setSelectedStatus] = useState('Todos');
  const [sort, setSort] = useState('Más recientes');
  const [preview, setPreview] = useState<LoanListItem | null>(null);
  const [previewTrigger, setPreviewTrigger] = useState<HTMLElement | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const searchTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(searchTimer.current), []);
  const routeSearch = searchParams.get('search')?.trim() ?? '';
  const [previousRouteSearch, setPreviousRouteSearch] = useState(routeSearch);
  useEffect(() => {
    clearTimeout(searchTimer.current);
  }, [routeSearch]);
  if (previousRouteSearch !== routeSearch) {
    setPreviousRouteSearch(routeSearch);
    setSearch(routeSearch);
    setSearchInput(routeSearch);
    setPage(0);
  }
  const PAGE_SIZE = 20;
  const searchKey = `${search}|${selectedStatus}`;
  const statusParam = normalizeStatusFilter(selectedStatus);
  const sortParam = normalizeSort(sort);
  const loansFetcher = useCallback(
    () =>
      getLoans(
        statusParam === 'Todos' ? undefined : statusParam,
        search || undefined,
        PAGE_SIZE,
        page * PAGE_SIZE,
        sortParam,
      ),
    [page, search, sortParam, statusParam],
  );
  const { data, loading, error, retry } = useClientCache(
    `loans:${searchKey}:${sortParam}:${page}`,
    loansFetcher,
    undefined,
    'Error al cargar datos',
    true,
  );
  const rows = useMemo(() => data?.data ?? [], [data]);
  const total = data?.total ?? 0;
  const summary = useClientCache(
    'loans:cockpit-summary:v1',
    getGlobalLoanSummary,
    undefined,
    'No se pudo cargar el resumen global de préstamos.',
  );
  const totalPages = Math.ceil(total / PAGE_SIZE);

  function handleSearch(value: string) {
    setSearchInput(value);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      setSearch(value);
      setPage(0);
    }, 300);
  }

  function handleStatusChange(value: string) {
    setSelectedStatus(value);
    setPage(0);
  }

  async function exportLoans() {
    if (exporting) return;
    setExporting(true);
    setExportError('');
    try {
      const items: LoanListItem[] = [];
      let offset = 0;
      let expected = 0;
      do {
        const result = await getLoans(
          statusParam === 'Todos' ? undefined : statusParam,
          search || undefined,
          100,
          offset,
          sortParam,
        );
        expected = result.total;
        if (result.data.length === 0 && offset < expected)
          throw new Error('Exportación incompleta');
        items.push(...result.data);
        offset += result.data.length;
      } while (offset < expected);
      const csv = buildCsv(
        ['client', 'loanNumber', 'principal', 'balance', 'status', 'nextPaymentDate'],
        items.map((loan) => [
          `${loan.client.firstName} ${loan.client.lastName}`,
          loan.loanNumber,
          loan.principal,
          loan.balance,
          loanStatus(loan),
          loan.nextPaymentDate,
        ]),
      );
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = window.document.createElement('a');
      link.href = url;
      link.download = 'prestamos.csv';
      window.document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setExportError(
        'No se pudo exportar la lista completa. Vuelve a pulsar Exportar para reintentar.',
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <main className="w-full min-w-0 space-y-6 bg-page px-4 pb-8 pt-2 font-sans text-text-primary sm:px-6">
      <LoansHero
        summary={summary.error ? null : summary.data}
        loading={summary.loading}
        onExport={exportLoans}
        exporting={exporting}
      />
      {summary.error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-state-danger/30 bg-state-danger-bg p-4 text-sm text-state-danger"
        >
          {summary.error}
          <button
            type="button"
            onClick={summary.retry}
            className="rounded-full border border-current px-3 py-2"
          >
            Reintentar resumen
          </button>
        </div>
      )}
      {exportError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-panel bg-state-danger-bg p-4 text-sm text-state-danger"
        >
          {exportError}
          <button
            type="button"
            onClick={exportLoans}
            disabled={exporting}
            className="rounded-full border border-current px-3 py-2"
          >
            Reintentar exportación
          </button>
        </div>
      )}
      <LoanHealthStrip
        summary={summary.error ? null : summary.data}
        loading={summary.loading && !summary.error}
        selected={selectedStatus}
        onStatus={handleStatusChange}
      />
      <section aria-label="Lista de préstamos" className="rounded-panel border border-border-soft/70 bg-card shadow-card overflow-hidden dark:ring-1 dark:ring-white/5">
        <div className="flex flex-wrap items-center gap-3 p-5 border-b border-border-soft/80">
          <label className="flex h-11 min-w-0 flex-1 basis-48 items-center gap-2 rounded-full border border-border-soft bg-surface-subtle px-3 focus-within:ring-2 focus-within:ring-primary">
            <Search className="h-4 w-4 shrink-0 text-text-secondary" />
            <input
              aria-label="Buscar préstamos"
              className="h-full w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-text-secondary"
              placeholder="Cliente, cédula o préstamo…"
              value={searchInput}
              onChange={(event) => handleSearch(event.target.value)}
            />
          </label>
          <div className="flex flex-wrap gap-1.5" aria-label="Filtrar por estado">
            {statusFilters.map((status) => (
              <button
                key={status}
                type="button"
                aria-pressed={selectedStatus === status}
                onClick={() => handleStatusChange(status)}
                className={`min-h-9 rounded-full px-3 py-2 text-xs font-semibold transition ${selectedStatus === status ? 'bg-primary text-text-inverse shadow-action' : 'bg-surface-subtle text-text-secondary hover:bg-primary-soft hover:text-primary'}`}
              >
                {status}
              </button>
            ))}
          </div>
          <select
            aria-label="Ordenar préstamos"
            value={sort}
            onChange={(event) => {
              setSort(event.target.value);
              setPage(0);
            }}
            className="h-9 max-w-full rounded-full border border-border-soft bg-card px-3 text-xs font-semibold text-text-primary"
          >
            {sortOptions.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
          {!summary.loading && !summary.error && summary.data && (
            <PortfolioHealth
              summary={summary.data}
              selected={selectedStatus}
              onStatus={handleStatusChange}
            />
          )}
        </div>
        <div className="hidden xl:grid xl:grid-cols-[minmax(0,1.65fr)_minmax(125px,0.85fr)_minmax(125px,0.85fr)_minmax(140px,0.95fr)_auto] gap-4 bg-surface-subtle/70 px-5 py-2.5 text-xs font-bold uppercase tracking-[0.08em] text-text-muted">
          <span>Préstamo y cliente</span>
          <span>Avance</span>
          <span>Próximo pago</span>
          <span>Balance</span>
          <span className="w-52 text-right">Estado y acciones</span>
        </div>
        {error ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 border-t border-border-soft bg-state-danger-bg p-5 text-sm text-state-danger"
          >
            No se pudieron cargar los préstamos.
            <button
              type="button"
              onClick={retry}
              className="rounded-full border border-current px-4 py-2"
            >
              Reintentar
            </button>
          </div>
        ) : loading && !data ? (
          <div
            role="status"
            aria-label="Cargando préstamos"
            className="space-y-4 border-t border-border-soft p-5"
          >
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="flex gap-4">
                <SkeletonBone className="size-11 shrink-0 rounded-full" />
                <SkeletonBone className="h-20 flex-1 rounded-2xl" />
              </div>
            ))}
          </div>
        ) : (
          <>
            {rows.length === 0 ? (
              <div className="border-t border-border-soft p-8 text-center">
                <WalletCards aria-hidden="true" className="mx-auto h-8 w-8 text-text-secondary" />
                <h2 className="mt-3 text-[15px] font-bold">
                  No hay préstamos para estos filtros
                </h2>
                <p className="mt-1 text-sm text-text-secondary">
                  Prueba otro estado o registra un préstamo.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    clearTimeout(searchTimer.current);
                    setSearch('');
                    setSearchInput('');
                    handleStatusChange('Todos');
                  }}
                  className="mt-4 rounded-full border border-border-soft px-4 py-2 text-sm font-semibold"
                >
                  Limpiar filtros
                </button>
                <Link
                  href="/prestamos/nuevo"
                  className="ml-2 mt-4 inline-flex rounded-full bg-primary px-4 py-2 text-sm font-semibold text-text-inverse"
                >
                  Nuevo préstamo
                </Link>
              </div>
            ) : (
              <ul>
                {rows.map((loan) => (
                  <RichLoanRow
                    key={loan.id}
                    loan={loan}
                    onPreview={(item, trigger) => {
                      setPreviewTrigger(trigger);
                      setPreview(item);
                    }}
                  />
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-soft px-4 py-4 text-xs text-text-secondary tabular-nums sm:px-5">
              <p aria-live="polite">
                Mostrando {rows.length} de {total} préstamos
              </p>
              {totalPages > 1 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Página anterior"
                    disabled={page === 0}
                    onClick={() => setPage((value) => value - 1)}
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-border-soft disabled:opacity-30"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span>
                    {page + 1} / {totalPages}
                  </span>
                  <button
                    type="button"
                    aria-label="Página siguiente"
                    disabled={page >= totalPages - 1}
                    onClick={() => setPage((value) => value + 1)}
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-border-soft disabled:opacity-30"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </section>
      {preview && (
        <LoanQuickDrawer
          key={preview.id}
          loan={preview}
          onClose={() => setPreview(null)}
          returnFocus={previewTrigger}
        />
      )}
    </main>
  );
}
