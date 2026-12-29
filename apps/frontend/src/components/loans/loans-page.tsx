'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Coins,
  CreditCard,
  Download,
  Eye,
  HandCoins,
  Plus,
  Search,
  Upload,
  WalletCards,
  X,
} from 'lucide-react';
import { SkeletonBone } from '@/components/ui/polymet-skeleton';

import { formatLoanCode } from '@/lib/codes';
import { getGlobalLoanSummary, getLoans, type LoanListItem } from '@/lib/api/loans';
import { useClientCache } from '@/lib/use-client-cache';
import { usePermissions } from '@/lib/use-permissions';
import { prefetchLoanDetail } from '@/lib/route-prefetch';
import { useShortcutAction } from '@/lib/use-keyboard-shortcuts';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { formatShortDate } from '@/lib/date-format';
import { getLoanTypeLabel } from '@/lib/loan-type';
import { downloadWorkbookXlsx } from '@/lib/excel-io';
import { LoanQuickDrawer } from './loan-quick-drawer';
import { LoansImportModal } from './loans-import-modal';
import {
  loanInitials,
  loanStatus,
  portfolioStatuses,
  summarizePortfolio,
} from './loan-cockpit.helpers';
import { LoanStatusBadge, RepaymentProgress } from './loan-cockpit-ui';

const statusFilters = ['Todos', ...portfolioStatuses.map((item) => item.filter)];
const sortOptions = ['Más recientes', 'Más antiguos', 'Mayor monto', 'Menor monto'];
const paymentDayOptions = Array.from({ length: 31 }, (_, i) => i + 1);

function parsePaymentDayParam(value: string | null): string {
  if (!value) return '';
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 31) return '';
  return String(parsed);
}
const avatarColors = [
  'bg-teal-500/15 text-teal-700 dark:text-teal-300',
  'bg-violet-500/15 text-violet-700 dark:text-violet-300',
  'bg-amber-400/20 text-amber-700 dark:text-amber-300',
  'bg-blue-500/15 text-blue-700 dark:text-blue-300',
  'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
];

function LoanSummary({
  summary,
  loading,
}: {
  summary: ReturnType<typeof summarizePortfolio> | null;
  loading: boolean;
}) {
  const cards = [
    {
      label: 'Capital colocado',
      icon: Coins,
      tone: 'bg-primary text-text-inverse shadow-action',
      value: summary ? <ScaledMoney value={summary.principal} /> : '—',
      detail: null,
    },
    {
      label: 'Balance pendiente',
      icon: WalletCards,
      tone: 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/25',
      value: summary ? <ScaledMoney value={summary.balance} /> : '—',
      detail: null,
    },
    {
      label: 'Préstamos activos',
      icon: CheckCircle2,
      tone: 'bg-amber-400 text-amber-950 shadow-lg shadow-amber-400/25',
      value: summary?.active ?? '—',
      detail: summary ? `de ${summary.total} totales` : '—',
    },
    {
      label: 'En atraso / mora',
      icon: AlertTriangle,
      tone: 'bg-rose-500 text-white shadow-lg shadow-rose-500/25',
      value: summary?.risk ?? '—',
      detail: summary ? `${summary.riskShare.toFixed(1)}% de activos` : '—',
    },
  ];
  return (
    <section
      aria-label="Resumen de préstamos"
      aria-busy={loading}
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      {cards.map(({ label, icon: Icon, tone, value, detail }) => (
        <div key={label} className="flex min-h-[88px] min-w-0 items-center gap-3.5 rounded-panel bg-card p-4 shadow-card dark:ring-1 dark:ring-white/5">
          <span className={`flex size-11 shrink-0 items-center justify-center rounded-full ${tone}`}>
            <Icon aria-hidden="true" className="size-5" />
          </span>
          {loading ? (
            <div role="status" aria-label="Cargando resumen" className="min-w-0 flex-1 space-y-2">
              <SkeletonBone className="h-3 w-24 max-w-full" />
              <SkeletonBone className="h-5 w-32 max-w-full" />
            </div>
          ) : (
            <div className="min-w-0">
              <p className="text-xs font-medium text-text-muted">{label}</p>
              <p className={`mt-0.5 break-words text-[17px] font-bold leading-tight tracking-tight tabular-nums 2xl:text-[20px] ${label === 'En atraso / mora' && summary && summary.risk > 0 ? 'text-state-danger' : 'text-text-primary'}`}>
                {value}
              </p>
              {detail && (
                <p className="mt-1 text-[11px] font-medium text-text-muted tabular-nums">{detail}</p>
              )}
            </div>
          )}
        </div>
      ))}
    </section>
  );
}

function RichLoanRow({
  loan,
  onPreview,
  onNavigate,
  canCollect,
}: {
  loan: LoanListItem;
  onPreview: (loan: LoanListItem, trigger: HTMLElement) => void;
  onNavigate: (loanId: string) => void;
  canCollect: boolean;
}) {
  const name = `${loan.client.firstName} ${loan.client.lastName}`.trim();
  const avatarTone = avatarColors[
    [...name].reduce((sum, character) => sum + character.charCodeAt(0), 0) % avatarColors.length
  ];
  const collectible =
    loan.status !== 'PAID' && loan.status !== 'CANCELLED' && Number(loan.balance) > 0;
  const urgent =
    collectible && (loan.collectionStatus === 'LATE' || loan.collectionStatus === 'EXPIRED');
  const upcoming = collectible && loan.collectionStatus === 'UPCOMING';
  const cardLabel = loan.client.payrollDay
    ? loan.client.payrollDay === '15_30'
      ? 'Tarjeta · 15 y 30'
      : `Tarjeta · día ${loan.client.payrollDay}`
    : 'Tarjeta';
  return (
    <li
      onMouseEnter={() => prefetchLoanDetail(loan.id)}
      onFocus={() => prefetchLoanDetail(loan.id)}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest('a, button')) return;
        if (window.getSelection()?.toString()) return;
        onNavigate(loan.id);
      }}
      className="group grid min-w-0 cursor-pointer gap-4 p-5 transition hover:bg-surface-subtle/50 focus-within:bg-surface-subtle/50 xl:grid-cols-[minmax(0,1.65fr)_minmax(125px,0.85fr)_minmax(125px,0.85fr)_minmax(140px,0.95fr)_auto] xl:items-center"
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="shrink-0 rounded-full bg-surface-subtle px-2 py-1 text-xs font-semibold text-text-secondary tabular-nums">
          #{formatLoanCode(loan.loanNumber)}
        </span>
        <span
          aria-hidden="true"
          className={`flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${avatarTone}`}
        >
          {loanInitials(name)}
        </span>
        <div className="min-w-0">
          <Link
            href={`/prestamos/${encodeURIComponent(loan.id)}`}
            aria-label={`Abrir préstamo #${formatLoanCode(loan.loanNumber)} de ${name}`}
            className="text-left text-sm font-bold text-text-primary transition-colors group-hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
          >
            <span className="line-clamp-2 break-words">{name}</span>
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-text-muted">
            <span>
              {loan.product.name} · {getLoanTypeLabel(loan.interestType, loan.interestRate)}
            </span>
            {loan.client.hasCard ? (
              <span
                title="Cliente con tarjeta en custodia"
                className="inline-flex items-center gap-1 rounded-full bg-sky-500/12 px-2 py-0.5 text-[11px] font-semibold text-sky-700 ring-1 ring-inset ring-sky-600/20 dark:bg-sky-400/15 dark:text-sky-300 dark:ring-sky-400/30 tabular-nums"
              >
                <CreditCard aria-hidden="true" className="size-3 shrink-0" />
                {cardLabel}
              </span>
            ) : null}
          </div>
        </div>
      </div>
      <div className="min-w-0">
        <RepaymentProgress total={Number(loan.totalAmount)} balance={Number(loan.balance)} />
        <p className="mt-1.5 text-xs text-text-muted tabular-nums">
          {loan.paidInstallments}/{loan.totalInstallments} cuotas
        </p>
      </div>
      <div>
        <p className="mb-1.5 text-xs text-text-secondary xl:sr-only">Próximo pago</p>
        <span
          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${
            urgent
              ? 'bg-state-danger-bg text-state-danger'
              : upcoming
                ? 'bg-sky-500/12 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300'
                : 'bg-surface-subtle text-text-secondary'
          }`}
        >
          {loan.nextPaymentDate
            ? formatShortDate(loan.nextPaymentDate)
            : 'Sin cuotas pendientes'}
        </span>
        {urgent ? (
          <p className="mt-1 text-xs font-semibold text-state-danger">
            {loan.collectionStatus === 'EXPIRED' ? 'Contrato vencido' : 'Cobro prioritario'}
          </p>
        ) : upcoming ? (
          <p className="mt-1 text-xs font-semibold text-sky-700 dark:text-sky-300">
            Cobro próximo
          </p>
        ) : null}
      </div>
      <div className="xl:text-right">
        <p className="text-xs text-text-muted xl:sr-only">Balance</p>
        <p className="text-sm font-bold text-text-primary">
          <ScaledMoney value={Number(loan.balance)} decimals={2} />
        </p>
        <p className="mt-1 text-xs text-text-muted">
          Capital <ScaledMoney value={Number(loan.principal)} decimals={0} />
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 xl:w-52 xl:flex-col xl:items-end">
        <LoanStatusBadge loan={loan} />
        <div className="relative z-10 flex gap-2">
          {canCollect && collectible && (
            <Link
              href={`/prestamos/cobrar?loanId=${encodeURIComponent(loan.id)}`}
              aria-label={`Cobrar préstamo de ${name}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary-soft px-3 text-xs font-semibold text-primary transition hover:bg-primary hover:text-text-inverse"
            >
              <HandCoins className="h-4 w-4" />
              Cobrar
            </Link>
          )}
          <button
            type="button"
            onClick={(event) => onPreview(loan, event.currentTarget)}
            aria-label={`Inspeccionar préstamo #${formatLoanCode(loan.loanNumber)}`}
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded-full border border-border-soft bg-card px-2.5 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary"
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
  if (status === 'Próximos') return 'UPCOMING';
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
  const router = useRouter();
  const { can } = usePermissions();
  const canCreateLoan = can('loans.create');
  const canCollect = can('payments.create');
  const canExportReports = can('reports.export');
  useShortcutAction('new', () => {
    if (canCreateLoan) router.push('/prestamos/nuevo');
  });
  const searchParams = useSearchParams();
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState(() => searchParams.get('search')?.trim() ?? '');
  const [searchInput, setSearchInput] = useState(search);
  const [selectedStatus, setSelectedStatus] = useState('Todos');
  const [paymentDay, setPaymentDay] = useState<string>(() => parsePaymentDayParam(searchParams.get('paymentDay')));
  const [sort, setSort] = useState('Más recientes');
  const [preview, setPreview] = useState<LoanListItem | null>(null);
  const [previewTrigger, setPreviewTrigger] = useState<HTMLElement | null>(null);
  const [importOpen, setImportOpen] = useState(false);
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
  const searchKey = `${search}|${selectedStatus}|${paymentDay}`;
  const statusParam = normalizeStatusFilter(selectedStatus);
  const sortParam = normalizeSort(sort);
  const paymentDayParam = paymentDay ? Number(paymentDay) : undefined;
  const loansFetcher = useCallback(
    () =>
      getLoans(
        statusParam === 'Todos' ? undefined : statusParam,
        search || undefined,
        PAGE_SIZE,
        page * PAGE_SIZE,
        sortParam,
        paymentDayParam,
      ),
    [page, paymentDayParam, search, sortParam, statusParam],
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

  function handlePaymentDayChange(value: string) {
    setPaymentDay(value);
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
          paymentDayParam,
        );
        expected = result.total;
        if (result.data.length === 0 && offset < expected)
          throw new Error('Exportación incompleta');
        items.push(...result.data);
        offset += result.data.length;
      } while (offset < expected);
      downloadWorkbookXlsx(
        `prestamos-iwm-${new Date().toISOString().slice(0, 10)}.xlsx`,
        [
          {
            name: 'Préstamos',
            columns: [
              { header: '#', key: 'loanNumber', type: 'number', width: 10 },
              { header: 'Cliente', key: 'client', type: 'string', width: 28 },
              { header: 'Cédula', key: 'identification', type: 'string', width: 16 },
              { header: 'Tipo', key: 'type', type: 'string', width: 22 },
              { header: 'Frecuencia', key: 'frequency', type: 'string', width: 14 },
              { header: 'Capital', key: 'principal', type: 'currency', width: 16 },
              { header: 'Balance', key: 'balance', type: 'currency', width: 16 },
              { header: 'Progreso', key: 'progress', type: 'string', width: 12 },
              { header: 'Próximo pago', key: 'nextPaymentDate', type: 'date', width: 14 },
              { header: 'Cartera', key: 'portfolio', type: 'string', width: 20 },
              { header: 'Estado', key: 'status', type: 'string', width: 14 },
            ],
            rows: items.map((loan) => ({
              loanNumber: loan.loanNumber,
              client: `${loan.client.firstName} ${loan.client.lastName}`.trim(),
              identification: loan.client.identification ?? '',
              type: getLoanTypeLabel(loan.interestType, loan.interestRate),
              frequency: loan.paymentFreq,
              principal: Number(loan.principal),
              balance: Number(loan.balance),
              progress:
                loan.interestType === 'INDEFINITE'
                  ? `${loan.paidInstallments}/∞`
                  : `${loan.paidInstallments}/${loan.totalInstallments}`,
              nextPaymentDate: loan.nextPaymentDate
                ? loan.nextPaymentDate.slice(0, 10)
                : '',
              portfolio: loan.portfolio?.name ?? '',
              status: loanStatus(loan),
            })),
          },
        ],
      );
    } catch {
      setExportError(
        'No se pudo exportar la lista completa. Vuelve a pulsar Exportar para reintentar.',
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="min-h-screen w-full min-w-0 space-y-6 bg-page px-4 pb-10 pt-2 font-sans text-text-primary sm:px-6 xl:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight text-text-primary">Préstamos</h1>
        <div className="flex flex-wrap items-center gap-2">
          {canCreateLoan && (
            <Link href="/prestamos/nuevo" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-bold text-text-inverse shadow-action transition hover:bg-primary-hover">
              <Plus aria-hidden="true" className="size-4" />Nuevo préstamo
              <ShortcutBadge keys={['N']} tone="onPrimary" />
            </Link>
          )}
          {canCollect && (
            <Link href="/prestamos/cobrar" className="inline-flex h-10 items-center gap-1.5 rounded-full border border-primary-border bg-primary-soft px-4 text-sm font-semibold text-primary transition hover:bg-primary-border/60">
              <HandCoins aria-hidden="true" className="size-4" />Cobrar
              <ShortcutBadge keys={['F4']} tone="soft" />
            </Link>
          )}
          {canCreateLoan && (
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border-soft bg-card px-3.5 text-sm font-semibold text-text-secondary shadow-soft transition hover:bg-surface-subtle hover:text-text-primary"
            >
              <Upload aria-hidden="true" className="size-4" />Importar Excel
            </button>
          )}
          <Link href="/simulador" className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border-soft bg-card px-3.5 text-sm font-semibold text-text-secondary shadow-soft transition hover:bg-surface-subtle hover:text-text-primary">
            <Calculator aria-hidden="true" className="size-4" />Simulador
          </Link>
        </div>
      </header>
      <LoanSummary
        summary={summary.error ? null : summary.data}
        loading={summary.loading && !summary.data && !summary.error}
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
      <section aria-label="Lista de préstamos" className="rounded-panel bg-card shadow-card overflow-hidden dark:ring-1 dark:ring-white/5">
        <div className="flex flex-wrap items-center gap-3 border-b border-border-soft p-4 sm:px-5">
          <label className="flex h-10 w-full max-w-sm items-center gap-2 rounded-full bg-surface-subtle px-3.5 text-sm text-text-muted focus-within:ring-2 focus-within:ring-primary/25">
            <Search aria-hidden="true" className="size-4 shrink-0" />
            <input
              data-shortcut-search="true"
              aria-label="Buscar préstamos"
              className="h-full w-full min-w-0 bg-transparent text-text-primary outline-none placeholder:text-text-muted"
              placeholder="Cliente, cédula o préstamo…"
              value={searchInput}
              onChange={(event) => handleSearch(event.target.value)}
            />
            {searchInput ? (
              <button type="button" aria-label="Limpiar búsqueda" onClick={() => handleSearch('')} className="flex size-7 shrink-0 items-center justify-center rounded-full transition hover:bg-card hover:text-text-primary">
                <X aria-hidden="true" className="size-4" />
              </button>
            ) : (
              <ShortcutBadge keys={['/']} tone="input" className="hidden lg:inline-flex" />
            )}
          </label>
          <div role="group" className="inline-flex flex-wrap items-center gap-0.5 rounded-full bg-surface-subtle p-1" aria-label="Filtrar por estado">
            {statusFilters.map((status) => (
              <button
                key={status}
                type="button"
                aria-pressed={selectedStatus === status}
                onClick={() => handleStatusChange(status)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition ${selectedStatus === status ? 'bg-card text-text-primary shadow-soft' : 'text-text-muted hover:text-primary'}`}
              >
                {status}
                <span className={`rounded-full px-1.5 text-[11px] font-bold tabular-nums ${selectedStatus === status ? 'bg-primary-soft text-primary' : 'bg-page/60 text-text-muted'}`}>
                  {summary.loading || summary.error || !summary.data ? '—' : status === 'Todos' ? summary.data.total : (summary.data.counts[status] ?? 0)}
                </span>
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
            className="h-10 max-w-full rounded-full bg-surface-subtle px-3.5 text-xs font-semibold text-text-primary focus-visible:outline-2 focus-visible:outline-primary"
          >
            {sortOptions.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
          <select
            aria-label="Filtrar por día de pago"
            value={paymentDay}
            onChange={(event) => handlePaymentDayChange(event.target.value)}
            className={`h-10 max-w-full rounded-full px-3.5 text-xs font-semibold tabular-nums transition focus-visible:outline-2 focus-visible:outline-primary ${paymentDay ? 'border border-primary-border bg-primary-soft text-primary' : 'bg-surface-subtle text-text-primary'}`}
          >
            <option value="">Día de pago: Todos</option>
            {paymentDayOptions.map((day) => (
              <option key={day} value={String(day)}>Día {day}</option>
            ))}
          </select>
        </div>
        <div className="hidden xl:grid xl:grid-cols-[minmax(0,1.65fr)_minmax(125px,0.85fr)_minmax(125px,0.85fr)_minmax(140px,0.95fr)_auto] gap-4 border-b border-border-soft bg-surface-subtle/40 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
          <span>Préstamo y cliente</span>
          <span>Avance</span>
          <span>Próximo pago</span>
          <span className="text-right">Balance</span>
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
                    setPaymentDay('');
                  }}
                  className="mt-4 rounded-full border border-border-soft px-4 py-2 text-sm font-semibold"
                >
                  Limpiar filtros
                </button>
                {canCreateLoan && (
                  <Link
                    href="/prestamos/nuevo"
                    className="ml-2 mt-4 inline-flex rounded-full bg-primary px-4 py-2 text-sm font-semibold text-text-inverse"
                  >
                    Nuevo préstamo
                  </Link>
                )}
              </div>
            ) : (
              <ul className="divide-y divide-border-soft">
                {rows.map((loan) => (
                  <RichLoanRow
                    key={loan.id}
                    loan={loan}
                    canCollect={canCollect}
                    onPreview={(item, trigger) => {
                      setPreviewTrigger(trigger);
                      setPreview(item);
                    }}
                    onNavigate={(loanId) => router.push(`/prestamos/${encodeURIComponent(loanId)}`)}
                  />
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-soft px-5 py-3.5 text-xs text-text-secondary">
              <p aria-live="polite" className="tabular-nums">
                Mostrando {rows.length} de {total} préstamos
              </p>
              <div className="flex flex-wrap items-center gap-3">
                {canExportReports && (
                  <button type="button" onClick={exportLoans} disabled={exporting} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border-soft bg-card px-3 text-xs font-semibold text-text-secondary transition hover:bg-surface-subtle hover:text-text-primary disabled:opacity-50">
                    <Download aria-hidden="true" className="size-4" />
                    {exporting ? 'Exportando…' : 'Exportar Excel'}
                  </button>
                )}
                {totalPages > 1 && (
                  <nav aria-label="Paginación de préstamos" className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="Página anterior"
                      disabled={page === 0}
                      onClick={() => setPage((value) => value - 1)}
                      className="flex h-10 w-10 items-center justify-center rounded-full border border-border-soft transition hover:bg-surface-subtle disabled:opacity-30"
                    >
                      <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                    </button>
                    <span className="tabular-nums">
                      {page + 1} / {totalPages}
                    </span>
                    <button
                      type="button"
                      aria-label="Página siguiente"
                      disabled={page >= totalPages - 1}
                      onClick={() => setPage((value) => value + 1)}
                      className="flex h-10 w-10 items-center justify-center rounded-full border border-border-soft transition hover:bg-surface-subtle disabled:opacity-30"
                    >
                      <ChevronRight aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </nav>
                )}
              </div>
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
      <LoansImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => {
          retry();
          summary.retry();
        }}
      />
    </div>
  );
}
