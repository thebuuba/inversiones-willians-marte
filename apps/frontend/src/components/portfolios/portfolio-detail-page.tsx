'use client';

import { PagePanelSkeleton } from '@/components/ui/polymet-skeleton';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  ArrowLeft,
  ArrowUpRight,
  Banknote,
  Coins,
  Wallet,
  BriefcaseBusiness,
  CalendarCheck,
  CreditCard,
  Gift,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import {
  OFFICE_PAYMENT_METHODS,
  getPortfolioPolicy,
  inferDefaultPaymentMethodForPortfolio,
  type OfficePaymentMethod,
} from '@inversiones/shared';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import {
  getPortfolio,
  updatePortfolio,
  type PortfolioItem,
  type PortfolioLoan,
} from '@/lib/api/portfolios';
import { invalidateAfterPortfolioMutation } from '@/lib/cache-invalidation';
import { readClientCache } from '@/lib/client-cache';
import { getLoanTypeLabel } from '@/lib/loan-type';
import { loanStatusVisuals } from '@/lib/loan-status-visuals';
import { toast } from '@/lib/toast';
import { useClientCache } from '@/lib/use-client-cache';
import { cn } from '@/lib/utils';
import { useShortcutAction } from '@/lib/use-keyboard-shortcuts';
import { usePermissions } from '@/lib/use-permissions';
import {
  actionMotionClass,
  roundActionClass,
  roundActionTones,
} from '@/components/ui/visual-system';
import { getClientContactLinks } from '@/components/clients/client-contact-links';

interface ClientGroup {
  id: number;
  name: string;
  identification: string | null;
  phone: string | null;
  loans: PortfolioLoan[];
  balance: number;
}

function groupByClient(loans: PortfolioLoan[]) {
  const groups = new Map<number, ClientGroup>();
  for (const loan of loans) {
    const current = groups.get(loan.client.id);
    if (current) {
      current.loans.push(loan);
      current.balance += loan.balance;
    } else {
      groups.set(loan.client.id, {
        id: loan.client.id,
        name: `${loan.client.firstName} ${loan.client.lastName}`.trim(),
        identification: loan.client.identification,
        phone: loan.client.phone,
        loans: [loan],
        balance: loan.balance,
      });
    }
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
}

const collectionStatuses = {
  CURRENT: {
    label: 'Al día',
    className: loanStatusVisuals.CURRENT.badgeClassName,
  },
  UPCOMING: {
    label: 'Próximo',
    className: loanStatusVisuals.UPCOMING.badgeClassName,
  },
  PENDING: {
    label: 'Pendiente',
    className: loanStatusVisuals.PENDING.badgeClassName,
  },
  LATE: {
    label: 'Atrasado',
    className: loanStatusVisuals.LATE.badgeClassName,
  },
  EXPIRED: {
    label: 'Vencido',
    className: loanStatusVisuals.EXPIRED.badgeClassName,
  },
};
type CollectionStatus = keyof typeof collectionStatuses;
const statusKeys = Object.keys(collectionStatuses) as CollectionStatus[];
const pageClassName =
  'min-h-screen w-full space-y-5 bg-page px-4 pb-10 pt-2 font-sans text-text-primary tabular-nums sm:px-6 xl:px-8';
const LOAN_ROW_GRID =
  'grid-cols-1 gap-x-4 gap-y-2 px-5 lg:grid-cols-[minmax(0,1.55fr)_132px_108px_minmax(0,1fr)_206px] lg:items-center';

function clientInitials(firstName: string, lastName: string) {
  return `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase() || 'CL';
}

function fmtDate(value: string | null | undefined) {
  if (!value) return '—';
  const date = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  if (!Number.isFinite(date.getTime())) return '—';
  return date.toLocaleDateString('es-DO', { day: '2-digit', month: 'short', year: 'numeric' });
}

function normalizeSearch(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function PortfolioLoanRow({
  loan,
  portfolioId,
  isFixedNoLateFee,
  showClient = true,
  canCollect = true,
}: {
  loan: PortfolioLoan;
  portfolioId: string;
  isFixedNoLateFee: boolean;
  showClient?: boolean;
  canCollect?: boolean;
}) {
  const status = collectionStatuses[loan.collectionStatus] ?? {
    label: 'Estado no disponible',
    className: loanStatusVisuals.WRITTEN_OFF.badgeClassName,
  };
  const closingDate = isFixedNoLateFee
    ? (loan.endDate ?? loan.nextPaymentDate)
    : loan.nextPaymentDate;
  const encodedPortfolioId = encodeURIComponent(portfolioId);
  const loanHref = `/prestamos/${loan.id}?from=cartera&portfolioId=${encodedPortfolioId}`;
  const collectHref = `/prestamos/cobrar?loanId=${loan.id}&from=cartera&portfolioId=${encodedPortfolioId}`;
  const dateLabel = isFixedNoLateFee ? 'Fecha límite / Cierre' : 'Próximo pago';
  const noLateFee = isFixedNoLateFee || loan.lateFeeEnabled === false;

  return (
    <div className={cn('grid py-2.5 transition-colors hover:bg-surface-subtle/45', LOAN_ROW_GRID)}>
      <div className="flex min-w-0 items-center gap-2.5">
        {showClient ? (
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-violet-500/12 text-[11px] font-extrabold text-violet-700 dark:text-violet-300"
          >
            {clientInitials(loan.client.firstName, loan.client.lastName)}
          </span>
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            {showClient ? (
              <>
                <Link
                  href={`/clientes/${loan.client.id}`}
                  className="truncate text-[13px] font-bold leading-tight text-text-primary transition hover:text-primary hover:underline"
                >
                  {loan.client.firstName} {loan.client.lastName}
                </Link>
                <Link
                  href={loanHref}
                  className="shrink-0 font-mono text-[11px] font-bold text-primary hover:underline"
                >
                  #{loan.loanNumber}
                </Link>
              </>
            ) : (
              <Link href={loanHref} className="text-xs font-bold text-primary hover:underline">
                Préstamo #{loan.loanNumber}
              </Link>
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-text-muted">
            <span>{getLoanTypeLabel(loan.interestType, loan.interestRate)}</span>
            {noLateFee ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/12 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-violet-700 dark:text-violet-300">
                <ShieldCheck className="size-2.5" aria-hidden="true" />
                Sin mora
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 lg:block">
        <span className="text-[11px] text-text-muted lg:hidden">{dateLabel}:</span>
        <span className="text-xs font-semibold text-text-secondary tabular-nums">
          {fmtDate(closingDate)}
        </span>
      </div>

      <div className="flex items-center">
        <span
          className={cn(
            'inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold leading-5',
            status.className,
          )}
        >
          {status.label}
        </span>
      </div>

      <div className="min-w-0 lg:text-right">
        <div className="flex items-baseline gap-1.5 lg:block">
          <span className="text-[11px] text-text-muted lg:hidden">Saldo:</span>
          <ScaledMoney
            value={loan.balance}
            decimals={2}
            className="block text-[13.5px] font-extrabold leading-tight text-text-primary tabular-nums"
          />
        </div>
        {loan.amountToCollect > 0 ? (
          <p className="mt-0.5 text-[11px] font-semibold text-amber-700 tabular-nums dark:text-amber-300">
            Por cobrar{' '}
            <ScaledMoney value={loan.amountToCollect} decimals={2} className="inline font-bold" />
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-start gap-1.5 lg:flex-nowrap lg:justify-end">
        <Link
          href={loanHref}
          aria-label={`Ver préstamo ${loan.loanNumber}`}
          className={cn(
            'inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-sky-100/80 px-3 text-[11.5px] font-semibold text-sky-700 hover:bg-sky-100 dark:bg-sky-500/15 dark:text-sky-300',
            actionMotionClass,
          )}
        >
          Ver préstamo
          <ArrowUpRight className="size-3" aria-hidden="true" />
        </Link>
        {canCollect && (
          <Link
            href={collectHref}
            aria-label={`Cobrar préstamo ${loan.loanNumber}`}
            className={cn(
              'inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-action-primary px-3 text-[11.5px] font-bold text-action-foreground shadow-action hover:bg-action-primary-hover',
              actionMotionClass,
            )}
          >
            <Banknote className="size-3.5" aria-hidden="true" />
            Cobrar
          </Link>
        )}
      </div>
    </div>
  );
}

function PortfolioActionTooltip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="group/action relative inline-flex shrink-0">
      {children}
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-text-primary px-2.5 py-1.5 text-[11px] font-semibold text-card opacity-0 shadow-card transition-opacity duration-150 group-hover/action:opacity-100 group-focus-within/action:opacity-100 motion-reduce:transition-none"
      >
        {label}
      </span>
    </span>
  );
}

export function PortfolioDetailPage({ portfolioId }: { portfolioId: string }) {
  const router = useRouter();
  const { can } = usePermissions();
  const canManage = can('portfolios.manage');
  const canCreateLoan = can('loans.create');
  const canCollect = can('payments.create');
  const configNameRef = useRef<HTMLInputElement>(null);
  const fetcher = useCallback(() => getPortfolio(portfolioId), [portfolioId]);
  const [seededFromList] = useState<PortfolioItem | null>(() => {
    const exact = readClientCache<PortfolioItem>(`portfolio:${portfolioId}`);
    if (exact) return exact.data;
    return (
      readClientCache<PortfolioItem[]>('portfolios:with-loans')?.data.find(
        (item) => item.id === portfolioId,
      ) ?? null
    );
  });
  const {
    data: fetchedPortfolio,
    loading,
    error,
    retry,
  } = useClientCache(`portfolio:${portfolioId}`, fetcher, 30_000, 'Error al cargar la cartera');
  const [savedPortfolio, setSavedPortfolio] = useState<PortfolioItem | null>(null);
  const [configOpen, setConfigOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editPaymentMethod, setEditPaymentMethod] = useState<OfficePaymentMethod>('Efectivo');
  const [savingConfig, setSavingConfig] = useState(false);
  const [configError, setConfigError] = useState('');
  const basePortfolio = fetchedPortfolio ?? seededFromList;
  const portfolio = useMemo(() => {
    if (!basePortfolio) return null;
    if (!savedPortfolio || savedPortfolio.id !== basePortfolio.id) return basePortfolio;
    return {
      ...basePortfolio,
      name: savedPortfolio.name,
      description: savedPortfolio.description,
      defaultPaymentMethod: savedPortfolio.defaultPaymentMethod,
    };
  }, [basePortfolio, savedPortfolio]);
  useShortcutAction('new', () => router.push(`/prestamos/nuevo?portfolioId=${portfolioId}`), {
    enabled: Boolean(portfolio) && canCreateLoan && !configOpen,
  });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<CollectionStatus | 'ALL'>('ALL');
  const [viewMode, setViewMode] = useState<'loans' | 'clients'>('loans');
  const loans = useMemo(() => portfolio?.loans ?? [], [portfolio]);
  const clients = useMemo(() => groupByClient(loans), [loans]);
  const clientBalances = useMemo(
    () => new Map(clients.map((client) => [client.id, client.balance])),
    [clients],
  );
  const filteredLoans = useMemo(() => {
    const query = normalizeSearch(search.trim()).replace(/^#/, '');
    const digits = query.replace(/\D/g, '');
    return loans.filter((loan) => {
      if (statusFilter !== 'ALL' && loan.collectionStatus !== statusFilter) return false;
      const text = normalizeSearch(
        `${loan.client.firstName} ${loan.client.lastName} ${loan.client.identification ?? ''} ${loan.loanNumber}`,
      );
      return (
        text.includes(query) ||
        (digits.length > 0 &&
          digits === query &&
          (loan.client.identification ?? '').replace(/\D/g, '').includes(digits))
      );
    });
  }, [loans, search, statusFilter]);
  const filteredClients = useMemo(() => groupByClient(filteredLoans), [filteredLoans]);
  const statusBreakdown = useMemo(() => {
    const counts = { CURRENT: 0, UPCOMING: 0, PENDING: 0, LATE: 0, EXPIRED: 0 };
    for (const loan of loans)
      if (loan.collectionStatus in counts) counts[loan.collectionStatus] += 1;
    return counts;
  }, [loans]);
  const totalToCollect = useMemo(
    () => loans.reduce((sum, loan) => sum + Number(loan.amountToCollect || 0), 0),
    [loans],
  );
  const closingDate = useMemo(() => {
    const dates = loans
      .map((loan) => loan.endDate ?? loan.nextPaymentDate)
      .filter(
        (value): value is string => value != null && Number.isFinite(new Date(value).getTime()),
      )
      .sort((a, b) => new Date(a).getTime() - new Date(b).getTime());
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return (
      dates.find((date) => new Date(date.length === 10 ? `${date}T12:00:00` : date) >= today) ??
      dates[dates.length - 1]
    );
  }, [loans]);

  if (loading && !portfolio)
    return (
      <main className={pageClassName}>
        <PagePanelSkeleton variant="detail" tone="client" label="Cargando cartera" embedded />
      </main>
    );
  if (!portfolio)
    return (
      <main className={pageClassName}>
        <Link
          href="/carteras"
          className="inline-flex items-center gap-2 text-xs font-semibold text-text-secondary"
        >
          <ArrowLeft className="size-4" />
          Volver a carteras
        </Link>
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-panel bg-state-danger-bg p-5 text-sm font-semibold text-state-danger"
        >
          <span>{error || 'Cartera no encontrada'}</span>
          <button
            type="button"
            onClick={retry}
            className={cn(
              'min-h-10 rounded-full bg-action-primary px-4 text-xs font-semibold text-action-foreground',
              actionMotionClass,
            )}
          >
            Reintentar
          </button>
        </div>
      </main>
    );

  const policy = getPortfolioPolicy(portfolio);
  const defaultMethod = inferDefaultPaymentMethodForPortfolio(portfolio);
  const isFixedNoLateFee = Boolean(portfolio.noLateFee || policy.noLateFee);
  const Icon =
    policy.kind === 'REGALIA' ? Gift : isFixedNoLateFee ? CalendarCheck : BriefcaseBusiness;
  const newLoanHref = `/prestamos/nuevo?portfolioId=${portfolio.id}`;
  const balance = portfolio.totals?.balance ?? loans.reduce((sum, loan) => sum + loan.balance, 0);
  const principal =
    portfolio.totals?.principal ?? loans.reduce((sum, loan) => sum + loan.principal, 0);

  function openConfigModal() {
    if (!portfolio || !canManage) return;
    setEditName(portfolio.name);
    setEditDescription(portfolio.description ?? '');
    setEditPaymentMethod(inferDefaultPaymentMethodForPortfolio(portfolio));
    setConfigError('');
    setConfigOpen(true);
  }

  async function handleUpdatePortfolio(event: FormEvent) {
    event.preventDefault();
    if (!portfolio || !canManage || editName.trim().length < 2 || savingConfig) return;
    setSavingConfig(true);
    setConfigError('');
    const nextName = editName.trim();
    const nextDescription = editDescription.trim();
    try {
      const updated = await updatePortfolio(portfolio.id, {
        name: nextName,
        description: nextDescription,
        defaultPaymentMethod: editPaymentMethod,
      });
      setSavedPortfolio({
        ...portfolio,
        ...updated,
        name: updated?.name ?? nextName,
        description:
          updated?.description !== undefined ? updated.description : nextDescription || null,
        defaultPaymentMethod: updated?.defaultPaymentMethod ?? editPaymentMethod,
      });
      invalidateAfterPortfolioMutation(portfolio.id);
      retry();
      setConfigOpen(false);
      toast.success('Cartera actualizada.');
    } catch {
      setConfigError('No se pudo actualizar la cartera. Inténtalo nuevamente.');
    } finally {
      setSavingConfig(false);
    }
  }

  function resetFilters() {
    setSearch('');
    setStatusFilter('ALL');
  }

  return (
    <main className={pageClassName}>
      <Link
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-secondary transition hover:text-primary"
        href="/carteras"
      >
        <ArrowLeft className="size-4" />
        Volver a carteras
      </Link>
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-panel bg-state-danger-bg p-5 text-sm font-semibold text-state-danger"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={retry}
            className={cn(
              'min-h-10 rounded-full bg-action-primary px-4 text-xs font-semibold text-action-foreground',
              actionMotionClass,
            )}
          >
            Reintentar
          </button>
        </div>
      )}
      <header className="rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="flex min-w-0 flex-1 basis-72 items-start gap-4">
            <span
              className="flex size-14 shrink-0 items-center justify-center rounded-full text-white shadow-soft"
              style={{ backgroundColor: portfolio.color || 'var(--action-primary)' }}
            >
              <Icon className="size-6" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h1 className="break-words text-2xl font-bold tracking-tight text-text-primary">
                {portfolio.name}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    'inline-flex rounded-full px-2.5 py-1 text-xs font-semibold',
                    isFixedNoLateFee
                      ? 'bg-violet-500/12 text-violet-700 dark:text-violet-300'
                      : 'bg-primary-soft text-primary',
                  )}
                >
                  {isFixedNoLateFee ? 'Fecha fija · Sin mora' : 'Cartera regular'}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/12 px-2.5 py-1 text-xs font-semibold text-sky-700 dark:text-sky-300">
                  <CreditCard className="size-3.5" aria-hidden="true" />
                  Cobro: {defaultMethod}
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-text-secondary">
                {portfolio.description || 'Clientes, préstamos y cobros de esta cartera.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canManage && (
              <PortfolioActionTooltip label="Configurar cartera">
                <button
                  type="button"
                  onClick={openConfigModal}
                  aria-label="Configurar cartera"
                  className={cn(roundActionClass, roundActionTones.edit)}
                >
                  <Settings2 className="size-4" aria-hidden="true" />
                </button>
              </PortfolioActionTooltip>
            )}
            {canCollect && (
              <Link
                href={`/prestamos/cobrar?from=cartera&portfolioId=${encodeURIComponent(portfolio.id)}`}
                className={cn(
                  'inline-flex h-11 items-center gap-2 rounded-full bg-primary-soft px-5 text-sm font-semibold text-primary hover:bg-primary-border',
                  actionMotionClass,
                )}
              >
                <Banknote className="size-4" aria-hidden="true" /> Ir a cobrar
              </Link>
            )}
            {canCreateLoan && (
              <Link
                href={newLoanHref}
                className={cn(
                  'inline-flex h-11 items-center gap-1.5 rounded-full bg-action-primary px-5 text-sm font-semibold text-action-foreground shadow-action hover:bg-action-primary-hover',
                  actionMotionClass,
                )}
              >
                <Plus className="size-4" aria-hidden="true" /> Nuevo préstamo
              </Link>
            )}
          </div>
        </div>
      </header>

      <section
        aria-label="Resumen de la cartera"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <div className="flex min-w-0 items-center gap-3 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
            <Wallet className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs text-text-muted">Saldo pendiente</p>
            <ScaledMoney
              value={balance}
              className="mt-1 block break-words text-xl font-extrabold tracking-tight"
            />
          </div>
        </div>
        <div className="flex min-w-0 items-center gap-3 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-violet-500/12 text-violet-700 dark:text-violet-300">
            <Coins className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs text-text-muted">Capital colocado</p>
            <ScaledMoney
              value={principal}
              className="mt-1 block break-words text-xl font-extrabold tracking-tight"
            />
          </div>
        </div>
        <div className="flex min-w-0 items-center gap-3 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
            <CalendarCheck className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs text-text-muted">
              {isFixedNoLateFee ? 'Meta de cierre' : 'Por cobrar'}
            </p>
            <ScaledMoney
              value={totalToCollect}
              className="mt-1 block break-words text-xl font-extrabold tracking-tight"
            />
          </div>
        </div>
        <div className="flex min-w-0 items-center gap-3 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
            <UserRound className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs text-text-muted">Alcance</p>
            <p className="mt-1 text-xl font-extrabold">{clients.length} clientes</p>
            <p className="mt-0.5 text-xs text-text-muted">{loans.length} préstamos</p>
          </div>
        </div>
      </section>

      {isFixedNoLateFee ? (
        <section className="flex flex-wrap items-center gap-3.5 rounded-panel bg-violet-500/8 p-5 ring-1 ring-inset ring-violet-500/10 dark:bg-violet-500/10">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-violet-500/12 text-violet-700 dark:text-violet-300">
            <ShieldCheck className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-bold">Cartera de fecha fija · Sin mora</h2>
            <p className="mt-1 text-xs leading-relaxed text-text-secondary">
              {policy.maturitySummary ??
                'Préstamos a fecha fija de cierre sin acumulación de mora.'}
            </p>
          </div>
          <div className="space-y-2 sm:text-right">
            <span className="inline-flex rounded-full bg-violet-500/12 px-3 py-1.5 text-xs font-semibold text-violet-700 dark:text-violet-300">
              Mora desactivada automáticamente
            </span>
            {closingDate ? (
              <p className="text-xs font-semibold text-text-secondary">
                Cierre: {fmtDate(closingDate)}
              </p>
            ) : null}
          </div>
        </section>
      ) : null}

      <section
        aria-label="Préstamos y clientes de la cartera"
        className="overflow-hidden rounded-panel border border-border-soft/60 bg-card shadow-card dark:border-white/8 dark:ring-1 dark:ring-white/5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-soft/70 px-4 py-3 sm:px-5">
          <label className="relative min-w-0 flex-1 basis-56">
            <Search className="pointer-events-none absolute left-3.5 top-2.5 size-4 text-text-muted" />
            <input
              data-shortcut-search="true"
              aria-label="Buscar cliente, cédula o número de préstamo"
              className="h-9 w-full rounded-full bg-surface-subtle pl-9 pr-4 text-xs outline-none focus:ring-2 focus:ring-primary/30"
              placeholder="Buscar cliente, cédula o # préstamo"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <div role="group" aria-label="Estado del préstamo" className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              aria-pressed={statusFilter === 'ALL'}
              className={cn(
                'rounded-full px-2.5 py-1.5 text-xs font-semibold',
                actionMotionClass,
                statusFilter === 'ALL'
                  ? 'bg-action-primary text-action-foreground shadow-action'
                  : 'bg-surface-subtle text-text-secondary hover:text-text-primary',
              )}
              onClick={() => setStatusFilter('ALL')}
            >
              Todos <span className="ml-0.5 opacity-80 tabular-nums">{loans.length}</span>
            </button>
            {statusKeys.map((key) => {
              const count = statusBreakdown[key];
              if (count === 0 && statusFilter !== key) return null;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={statusFilter === key}
                  onClick={() => setStatusFilter(statusFilter === key ? 'ALL' : key)}
                  className={cn(
                    'rounded-full px-2.5 py-1.5 text-xs font-semibold',
                    actionMotionClass,
                    statusFilter === key
                      ? 'bg-action-primary text-action-foreground shadow-action'
                      : 'bg-surface-subtle text-text-secondary hover:text-text-primary',
                  )}
                >
                  {collectionStatuses[key].label}{' '}
                  <span className="ml-0.5 opacity-80 tabular-nums">{count}</span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2.5">
            <span aria-live="polite" className="hidden text-[11px] font-medium text-text-muted sm:inline">
              {filteredLoans.length} de {loans.length} · {filteredClients.length}{' '}
              {filteredClients.length === 1 ? 'cliente' : 'clientes'}
            </span>
            <div role="group" aria-label="Agrupar resultados" className="flex rounded-full bg-surface-subtle p-0.5">
              <button
                type="button"
                aria-pressed={viewMode === 'loans'}
                onClick={() => setViewMode('loans')}
                className={cn(
                  'rounded-full px-2.5 py-1.5 text-xs font-semibold',
                  actionMotionClass,
                  viewMode === 'loans'
                    ? 'bg-action-primary text-action-foreground shadow-action'
                    : 'text-text-secondary hover:text-text-primary',
                )}
              >
                Por préstamo
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'clients'}
                onClick={() => setViewMode('clients')}
                className={cn(
                  'rounded-full px-2.5 py-1.5 text-xs font-semibold',
                  actionMotionClass,
                  viewMode === 'clients'
                    ? 'bg-action-primary text-action-foreground shadow-action'
                    : 'text-text-secondary hover:text-text-primary',
                )}
              >
                Por cliente
              </button>
            </div>
          </div>
        </div>
        {loans.length === 0 ? (
          <div className="p-10 text-center">
            <BriefcaseBusiness className="mx-auto size-10 text-primary" />
            <h2 className="mt-4 text-[15px] font-bold">
              Esta cartera todavía no tiene préstamos asignados
            </h2>
            <p className="mt-2 text-xs text-text-secondary">
              Crea un préstamo o asigna uno existente desde su detalle.
            </p>
            {canCreateLoan && (
              <Link
                href={newLoanHref}
                className={cn(
                  'mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-action-primary px-5 text-sm font-semibold text-action-foreground shadow-action hover:bg-action-primary-hover',
                  actionMotionClass,
                )}
              >
                <Plus className="size-4" />
                Crear primer préstamo en esta cartera
              </Link>
            )}
          </div>
        ) : filteredLoans.length === 0 ? (
          <div className="p-10 text-center">
            <Search className="mx-auto size-8 text-text-muted" />
            <h2 className="mt-3 text-[15px] font-bold">No hay préstamos con estos filtros</h2>
            <button
              type="button"
              onClick={resetFilters}
              className={cn(
                'mt-4 rounded-full bg-primary-soft px-4 py-2 text-xs font-semibold text-primary',
                actionMotionClass,
              )}
            >
              Limpiar filtros
            </button>
          </div>
        ) : viewMode === 'loans' ? (
          <>
            <div
              aria-hidden="true"
              className={cn(
                'hidden lg:grid',
                LOAN_ROW_GRID,
                'border-b border-border-soft/70 bg-surface-subtle/60 py-2 text-[10.5px] font-bold uppercase tracking-wider text-text-muted',
              )}
            >
              <span>Cliente y préstamo</span>
              <span>{isFixedNoLateFee ? 'Fecha límite' : 'Próximo pago'}</span>
              <span>Estado</span>
              <span className="text-right">Saldo</span>
              <span className="text-right">Acciones</span>
            </div>
            <div className="divide-y divide-border-soft/60">
              {filteredLoans.map((loan) => (
                <PortfolioLoanRow
                  key={loan.id}
                  loan={loan}
                  portfolioId={portfolio.id}
                  isFixedNoLateFee={isFixedNoLateFee}
                  canCollect={canCollect}
                />
              ))}
            </div>
          </>
        ) : (
          <div className="divide-y divide-border-soft/70">
            {filteredClients.map((client) => {
              const { callHref, whatsAppHref } = getClientContactLinks(client.phone);
              return (
                <article key={client.id}>
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-surface-subtle/50 px-5 py-2.5">
                    <Link
                      href={`/clientes/${client.id}`}
                      className="flex min-w-0 flex-1 basis-52 items-center gap-2.5 hover:text-primary"
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                        <UserRound className="size-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-bold leading-tight">
                          {client.name}
                        </span>
                        <span className="mt-0.5 block text-[11px] text-text-muted">
                          {client.identification ?? 'Sin cédula'} · {client.loans.length}{' '}
                          {client.loans.length === 1 ? 'préstamo' : 'préstamos'}
                        </span>
                      </span>
                    </Link>
                    {callHref && whatsAppHref ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="mr-1 text-xs text-text-secondary tabular-nums">
                          {client.phone}
                        </span>
                        <a
                          href={whatsAppHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`WhatsApp de ${client.name}`}
                          className={cn(
                            'inline-flex h-8 items-center gap-1 rounded-full px-3 text-[11.5px] font-semibold',
                            roundActionTones.message,
                            actionMotionClass,
                          )}
                        >
                          <MessageCircle className="size-3.5" />
                          WhatsApp
                        </a>
                        <a
                          href={callHref}
                          aria-label={`Llamar a ${client.name}`}
                          className={cn(
                            'inline-flex h-8 items-center gap-1 rounded-full px-3 text-[11.5px] font-semibold',
                            roundActionTones.call,
                            actionMotionClass,
                          )}
                        >
                          <Phone className="size-3.5" />
                          Llamar
                        </a>
                      </div>
                    ) : (
                      <span className="text-xs text-text-muted">Sin teléfono</span>
                    )}
                    <div className="sm:text-right">
                      <p className="text-[10.5px] text-text-muted">Saldo en cartera</p>
                      <ScaledMoney
                        value={clientBalances.get(client.id) ?? client.balance}
                        decimals={2}
                        className="block text-sm font-extrabold tabular-nums"
                      />
                    </div>
                  </div>
                  <div className="divide-y divide-border-soft/60">
                    {client.loans.map((loan) => (
                      <PortfolioLoanRow
                        key={loan.id}
                        loan={loan}
                        portfolioId={portfolio.id}
                        isFixedNoLateFee={isFixedNoLateFee}
                        showClient={false}
                        canCollect={canCollect}
                      />
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <Dialog.Root
        open={configOpen}
        onOpenChange={(open) => {
          if (!savingConfig) setConfigOpen(open);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-brand-950/45 backdrop-blur-sm" />
          <Dialog.Content
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              configNameRef.current?.focus();
            }}
            className="fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[20px] bg-card text-text-primary shadow-modal"
          >
            <div className="flex items-start justify-between gap-4 border-b border-border-soft p-6">
              <div className="flex min-w-0 items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-violet-500/12 text-violet-700 dark:text-violet-300">
                  <Settings2 className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <Dialog.Title className="text-lg font-bold tracking-tight">
                    Configurar cartera
                  </Dialog.Title>
                  <Dialog.Description className="mt-1 text-xs leading-relaxed text-text-muted">
                    Nombre, descripción y método de cobro predeterminado.
                  </Dialog.Description>
                </div>
              </div>
              <Dialog.Close
                disabled={savingConfig}
                className={cn(
                  'flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary hover:bg-surface-muted-ui disabled:opacity-50',
                  actionMotionClass,
                )}
                aria-label="Cerrar"
              >
                <X className="size-4" />
              </Dialog.Close>
            </div>
            <form className="space-y-5 p-6" onSubmit={handleUpdatePortfolio}>
              <label className="block">
                <span className="mb-2 block text-xs font-semibold text-text-secondary">Nombre</span>
                <input
                  ref={configNameRef}
                  className="h-11 w-full rounded-xl bg-surface-subtle px-4 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                  onChange={(event) => setEditName(event.target.value)}
                  required
                  minLength={2}
                  value={editName}
                  disabled={savingConfig}
                />
              </label>
              <label className="block">
                <span className="mb-2 block text-xs font-semibold text-text-secondary">
                  Descripción
                </span>
                <textarea
                  className="min-h-20 w-full resize-none rounded-xl bg-surface-subtle px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                  onChange={(event) => setEditDescription(event.target.value)}
                  placeholder="Descripción opcional de la cartera"
                  value={editDescription}
                  disabled={savingConfig}
                />
              </label>
              <fieldset disabled={savingConfig}>
                <legend className="mb-2.5 text-xs font-semibold text-text-secondary">
                  Método de cobro por defecto
                </legend>
                <div className="flex flex-wrap gap-2">
                  {OFFICE_PAYMENT_METHODS.map((method) => {
                    const active = editPaymentMethod === method;
                    return (
                      <button
                        key={method}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setEditPaymentMethod(method)}
                        className={cn(
                          'rounded-full px-3.5 py-2 text-xs font-semibold',
                          actionMotionClass,
                          active
                            ? 'bg-action-primary text-action-foreground shadow-action'
                            : 'bg-surface-subtle text-text-secondary hover:bg-surface-muted-ui hover:text-text-primary',
                        )}
                      >
                        {method}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              {configError ? (
                <p
                  role="alert"
                  className="rounded-xl bg-state-danger-bg px-3 py-2 text-sm text-state-danger"
                >
                  {configError}
                </p>
              ) : null}
              <div className="flex justify-end gap-3 border-t border-border-soft pt-4">
                <Dialog.Close
                  disabled={savingConfig}
                  className={cn(
                    'min-h-11 rounded-full bg-surface-subtle px-5 text-sm font-semibold text-text-secondary hover:bg-surface-muted-ui',
                    actionMotionClass,
                  )}
                  type="button"
                >
                  Cancelar
                </Dialog.Close>
                <button
                  className={cn(
                    'min-h-11 rounded-full bg-action-primary px-5 text-sm font-semibold text-action-foreground shadow-action hover:bg-action-primary-hover disabled:opacity-50',
                    actionMotionClass,
                  )}
                  disabled={editName.trim().length < 2 || savingConfig}
                  type="submit"
                >
                  {savingConfig ? 'Guardando...' : 'Guardar cambios'}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </main>
  );
}
