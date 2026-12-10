'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Calculator,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  HandCoins,
  Plus,
  Search,
  WalletCards,
} from 'lucide-react';
import { getLoans, type LoanListItem } from '@/lib/api/loans';
import { useClientCache } from '@/lib/use-client-cache';
import { formatDop } from '@/lib/currency';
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
const card = 'rounded-[20px] border border-border-soft bg-card shadow-card';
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

function SummarySkeleton() {
  return (
    <div role="status" aria-label="Cargando resumen" className="space-y-4">
      <div className="h-9 w-3/4 animate-pulse rounded-xl bg-surface-muted-ui" />
      <div className="h-3 w-full animate-pulse rounded-xl bg-surface-muted-ui" />
      <div className="h-10 w-full animate-pulse rounded-xl bg-surface-muted-ui" />
    </div>
  );
}

function PortfolioHero({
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
    <section aria-label="Estado y riesgo de cartera" className={`${card} p-5 sm:p-6 xl:col-span-8`}>
      <div className="flex h-full flex-col gap-5 lg:flex-row">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-text-secondary">Capital colocado activo</p>
          {loading ? (
            <div className="mt-3">
              <SummarySkeleton />
            </div>
          ) : (
            <>
              <p className="mt-2 break-words text-[32px] font-bold leading-tight tracking-[-0.03em] tabular-nums">
                {summary ? money(summary.principal) : '—'}
              </p>
              <p className="mt-2 text-xs text-text-secondary">
                Capital original de préstamos activos · cartera global
              </p>
              <div className="mt-6 flex min-h-3 gap-1" aria-label="Distribución por estado">
                {summary &&
                  portfolioStatuses.map((item) => {
                    const count = summary.counts[item.filter];
                    return (
                      count > 0 && (
                        <button
                          key={item.code}
                          type="button"
                          onClick={() => onStatus(item.filter)}
                          aria-label={`Filtrar ${item.filter}: ${count} préstamos`}
                          aria-pressed={selected === item.filter}
                          title={`${item.filter}: ${count}`}
                          style={{ backgroundColor: item.color, flexGrow: count }}
                          className="min-h-4 min-w-3 rounded-md transition hover:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
                        />
                      )
                    );
                  })}
                {(!summary || summary.total === 0) && (
                  <div className="h-3 w-full rounded-full bg-surface-muted-ui" />
                )}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {portfolioStatuses.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => onStatus(item.filter)}
                    aria-pressed={selected === item.filter}
                    className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition ${selected === item.filter ? 'border-primary-border bg-primary-soft text-primary' : 'border-border-soft text-text-secondary hover:bg-surface-subtle'}`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    {item.filter}
                    <span className="tabular-nums">
                      {summary ? summary.counts[item.filter] : '—'}
                    </span>
                  </button>
                ))}
              </div>
              {summary?.total === 0 && (
                <p className="mt-3 text-xs text-text-secondary">
                  Tu cartera empieza aquí. Crea tu primer préstamo.
                </p>
              )}
            </>
          )}
        </div>
        <dl className="grid shrink-0 grid-cols-1 gap-4 border-t border-border-soft pt-5 sm:grid-cols-3 lg:w-[215px] lg:grid-cols-1 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
          {[
            ['Activos', summary?.active, 'Préstamos en circulación'],
            [
              'En atraso / mora',
              summary?.risk,
              summary
                ? `${summary.riskShare.toFixed(1)}% de los activos`
                : 'Participación de la cartera',
            ],
            ['Total préstamos', summary?.total, 'Incluye pagados y cancelados'],
          ].map(([label, value, detail]) => (
            <div key={label}>
              <dt className="text-xs text-text-secondary">{label}</dt>
              <dd className="mt-1 text-2xl font-bold tracking-tight tabular-nums">
                {loading ? (
                  <span className="block h-7 w-16 animate-pulse rounded-lg bg-surface-muted-ui" />
                ) : (
                  (value ?? '—')
                )}
              </dd>
              <dd className="mt-1 text-xs text-text-secondary tabular-nums">{detail}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function OperationsCard({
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
    'flex min-h-16 flex-col items-center justify-center gap-2 rounded-xl border border-border-soft bg-surface-subtle px-1 py-3 text-center text-xs font-semibold transition hover:bg-surface-muted-ui disabled:opacity-50';
  return (
    <section aria-label="Operaciones de cartera" className={`${card} p-4 sm:p-5 xl:col-span-4`}>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[15px] font-semibold">Centro de operaciones</h2>
        <WalletCards className="h-4 w-4 text-text-secondary" />
      </div>
      <div className="iwm-cash-card-gradient rounded-2xl p-4 text-[#111315]">
        <p className="text-xs font-semibold">Préstamos que requieren cobro</p>
        {loading ? (
          <div className="my-3">
            <SummarySkeleton />
          </div>
        ) : (
          <>
            <p className="mt-1 text-[32px] font-bold tracking-[-0.03em] tabular-nums">
              {summary?.risk ?? '—'}
            </p>
            <p className="text-xs">Atrasados + vencidos</p>
            <div className="mt-3 border-t border-black/15 pt-3">
              <p className="text-xs">Balance activo pendiente</p>
              <p className="mt-1 text-xl font-bold tracking-tight tabular-nums">
                {summary ? money(summary.balance) : '—'}
              </p>
            </div>
          </>
        )}
        <Link
          href="/prestamos/nuevo"
          className="mt-4 flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#111315] px-3 text-sm font-semibold text-white hover:bg-[#23272D]"
        >
          <Plus className="h-4 w-4" />
          Nuevo préstamo
        </Link>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Link className={actionClass} href="/prestamos/cobrar">
          <HandCoins className="h-4 w-4" />
          Cobrar
        </Link>
        <button className={actionClass} type="button" onClick={onExport} disabled={exporting}>
          <Download className="h-4 w-4" />
          {exporting ? 'Exportando…' : 'Exportar CSV'}
        </button>
        <Link className={actionClass} href="/simulador">
          <Calculator className="h-4 w-4" />
          Simulador
        </Link>
      </div>
    </section>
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
    <li className="relative grid min-w-0 gap-4 border-t border-border-soft p-4 transition hover:bg-surface-subtle focus-within:bg-surface-subtle sm:p-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(110px,0.85fr)_minmax(120px,0.9fr)_minmax(140px,1fr)_auto] lg:items-center">
      <div className="flex min-w-0 items-center gap-3">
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
            aria-label={`Vista rápida de ${name}, préstamo ${loan.loanNumber}`}
            className="text-left text-sm font-semibold text-text-primary after:absolute after:inset-0 after:content-['']"
          >
            <span className="line-clamp-2 break-words">{name}</span>
          </button>
          <p className="mt-1 text-xs text-text-secondary tabular-nums">
            #{loan.loanNumber} · {loan.product.name}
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
        <p className="mb-1.5 text-xs text-text-secondary">Próximo pago</p>
        <span
          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${urgent ? 'bg-state-danger-bg text-state-danger' : 'bg-surface-subtle text-text-secondary'}`}
        >
          {loan.nextPaymentDate
            ? new Date(loan.nextPaymentDate).toLocaleDateString('es-DO', { timeZone: 'UTC' })
            : 'Sin cuotas pendientes'}
        </span>
        {urgent && (
          <p className="mt-1 text-xs font-semibold text-state-danger">
            {loan.collectionStatus === 'EXPIRED' ? 'Contrato vencido' : 'Cobro prioritario'}
          </p>
        )}
      </div>
      <div>
        <p className="text-xs text-text-secondary">Balance</p>
        <p className="mt-1 text-base font-bold tabular-nums">{money(loan.balance, 2)}</p>
        <p className="mt-1 text-xs text-text-secondary tabular-nums">
          Capital {money(loan.principal, 2)}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 lg:flex-col lg:items-end">
        <LoanStatusBadge loan={loan} />
        <div className="relative z-10 flex gap-2">
          {collectible && (
            <Link
              href={`/prestamos/cobrar?loanId=${encodeURIComponent(loan.id)}`}
              aria-label={`Cobrar préstamo de ${name}`}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary-soft px-3 text-xs font-semibold text-primary hover:bg-primary-border"
            >
              <HandCoins className="h-4 w-4" />
              Cobrar
            </Link>
          )}
          <button
            type="button"
            onClick={(event) => onPreview(loan, event.currentTarget)}
            aria-label={`Inspeccionar préstamo ${loan.loanNumber}`}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-border-soft bg-card text-text-secondary hover:text-text-primary"
            title="Vista rápida"
          >
            <Eye className="h-4 w-4" />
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
    <main className="w-full min-w-0 space-y-4 bg-page px-4 pb-8 pt-2 font-sans text-text-primary sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-text-secondary">GESTIÓN DE CARTERA</p>
          <h1 className="mt-1 text-2xl font-bold tracking-[-0.02em]">Préstamos</h1>
          <p className="mt-1 text-sm text-text-secondary">
            Tu cartera, su riesgo y el próximo cobro en un solo lugar.
          </p>
        </div>
        <Link
          href="/prestamos/cobrar"
          className="inline-flex items-center gap-1 text-xs font-semibold text-primary"
        >
          Ir a cobranza
          <ArrowUpRight className="h-4 w-4" />
        </Link>
      </header>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <PortfolioHero
          summary={summary.error ? null : summary.data}
          loading={summary.loading}
          selected={selectedStatus}
          onStatus={handleStatusChange}
        />
        <OperationsCard
          summary={summary.error ? null : summary.data}
          loading={summary.loading}
          onExport={exportLoans}
          exporting={exporting}
        />
      </div>
      {summary.error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-state-danger/30 bg-state-danger-bg p-4 text-sm text-state-danger"
        >
          {summary.error}
          <button
            type="button"
            onClick={summary.retry}
            className="rounded-xl border border-current px-3 py-2"
          >
            Reintentar resumen
          </button>
        </div>
      )}
      {exportError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-state-danger-bg p-4 text-sm text-state-danger"
        >
          {exportError}
          <button
            type="button"
            onClick={exportLoans}
            disabled={exporting}
            className="rounded-xl border border-current px-3 py-2"
          >
            Reintentar exportación
          </button>
        </div>
      )}
      <section aria-label="Lista de préstamos" className={`${card} overflow-hidden`}>
        <div className="flex flex-wrap items-center gap-3 p-4 sm:p-5">
          <label className="flex h-11 min-w-0 flex-1 basis-48 items-center gap-2 rounded-xl border border-border-soft bg-surface-subtle px-3 focus-within:ring-2 focus-within:ring-primary">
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
                className={`min-h-9 rounded-full px-3 py-2 text-xs font-semibold transition ${selectedStatus === status ? 'bg-text-primary text-text-inverse' : 'bg-surface-subtle text-text-secondary hover:bg-surface-muted-ui'}`}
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
            className="h-9 max-w-full rounded-xl border border-border-soft bg-card px-3 text-xs font-semibold text-text-primary"
          >
            {sortOptions.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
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
              className="rounded-xl border border-current px-4 py-2"
            >
              Reintentar
            </button>
          </div>
        ) : loading ? (
          <div
            role="status"
            aria-label="Cargando préstamos"
            className="space-y-4 border-t border-border-soft p-5"
          >
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="flex gap-4">
                <div className="h-11 w-11 shrink-0 animate-pulse rounded-full bg-surface-muted-ui" />
                <div className="h-20 flex-1 animate-pulse rounded-xl bg-surface-muted-ui" />
              </div>
            ))}
          </div>
        ) : (
          <>
            {rows.length === 0 ? (
              <div className="border-t border-border-soft p-8 text-center">
                <WalletCards aria-hidden="true" className="mx-auto h-8 w-8 text-text-secondary" />
                <h2 className="mt-3 text-base font-semibold">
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
                  className="mt-4 rounded-xl border border-border-soft px-4 py-2 text-sm font-semibold"
                >
                  Limpiar filtros
                </button>
                <Link
                  href="/prestamos/nuevo"
                  className="ml-2 mt-4 inline-flex rounded-xl bg-text-primary px-4 py-2 text-sm font-semibold text-text-inverse"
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
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-border-soft disabled:opacity-30"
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
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-border-soft disabled:opacity-30"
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
