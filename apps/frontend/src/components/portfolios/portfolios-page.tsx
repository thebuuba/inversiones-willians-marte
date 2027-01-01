'use client';

import { invalidateAfterPortfolioMutation } from '@/lib/cache-invalidation';

import { SkeletonBone } from '@/components/ui/polymet-skeleton';

import Link from 'next/link';
import { forwardRef, useCallback, useMemo, useRef, useState, type FormEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import {
  ArrowRight,
  BriefcaseBusiness,
  CalendarCheck,
  BarChart3,
  CreditCard,
  Coins,
  Wallet,
  Gift,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  OFFICE_PAYMENT_METHODS,
  getPortfolioPolicy,
  inferDefaultPaymentMethodForPortfolio,
  isNoLateFeePortfolio,
  type OfficePaymentMethod,
} from '@inversiones/shared';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';
import { formatDop } from '@/lib/currency';
import {
  createPortfolio,
  deletePortfolio,
  getPortfolios,
  type PortfolioItem,
} from '@/lib/api/portfolios';
import { usePermissions } from '@/lib/use-permissions';
import { useClientCache } from '@/lib/use-client-cache';
import { prefetchPortfolioDetail } from '@/lib/route-prefetch';
import { cn } from '@/lib/utils';
import { useShortcutAction } from '@/lib/use-keyboard-shortcuts';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import { actionMotionClass, roundActionClass, roundActionTones } from '@/components/ui/visual-system';

// Persistent portfolio colors must be concrete values accepted by Portfolio.color.
const portfolioPalette = {
  Teal: '#0B756B',
  Esmeralda: '#0D7A58',
  Violeta: '#7C3AED',
  Ámbar: '#9A5508',
  Rosa: '#BE123C',
  Azul: '#1D4ED8',
};
const portfolioColors = Object.values(portfolioPalette);
const templates = {
  regalia: {
    name: 'Regalía Diciembre',
    description: 'Regalía pascual de diciembre · Fecha fija sin mora',
    noLateFee: true,
  },
  sueldo14: {
    name: 'Sueldo 14',
    description: 'Sueldo 14 · Fecha fija de cierre sin mora',
    noLateFee: true,
  },
  regular: { name: '', description: '', noLateFee: false },
};

function getBalance(portfolio: PortfolioItem) {
  return (
    portfolio.totals?.balance ??
    (portfolio.loans ?? []).reduce((sum, loan) => sum + loan.balance, 0)
  );
}

function compactMoney(value: number) {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `RD$${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `RD$${Math.round(value / 1_000)}k`;
  return formatDop(value, { decimals: 0 });
}

interface PortfolioCardProps {
  portfolio: PortfolioItem;
  index: number;
  totalBalance: number;
  canDelete: boolean;
  deleting: boolean;
  onDelete: (trigger: HTMLButtonElement) => void;
}

const PortfolioCard = forwardRef<HTMLElement, PortfolioCardProps>(function PortfolioCard(
  { portfolio, index, totalBalance, canDelete, deleting, onDelete },
  ref,
) {
  const loans = portfolio.loans ?? [];
  const clients = new Set(loans.map((loan) => loan.client.id)).size;
  const balance = getBalance(portfolio);
  const policy = getPortfolioPolicy(portfolio);
  const defaultMethod = inferDefaultPaymentMethodForPortfolio(portfolio);
  const noLateFee = portfolio.noLateFee || policy.noLateFee;
  const Icon = policy.kind === 'REGALIA' ? Gift : noLateFee ? CalendarCheck : BriefcaseBusiness;
  const color = portfolio.color || portfolioColors[0];
  const overdue = loans.filter(
    (loan) => loan.collectionStatus === 'LATE' || loan.collectionStatus === 'EXPIRED',
  ).length;
  const share = totalBalance > 0 ? Math.min(100, Math.max(0, (balance / totalBalance) * 100)) : 0;

  return (
    <motion.article
      animate={{ opacity: 1, x: 0 }}
      className="group relative overflow-hidden rounded-panel bg-card shadow-card transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md motion-reduce:translate-y-0 dark:ring-1 dark:ring-white/5"
      exit={{ opacity: 0 }}
      initial={{ opacity: 0, x: -16 }}
      layout="position"
      ref={ref}
      transition={{
        duration: 0.2,
        ease: [0.16, 1, 0.3, 1],
        layout: { delay: Math.min(index * 0.045, 0.2), duration: 0.28, ease: [0.16, 1, 0.3, 1] },
      }}
    >
      <Link
        className="flex h-full flex-col p-5 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
        href={`/carteras/${portfolio.id}`}
        onMouseEnter={() => prefetchPortfolioDetail(portfolio.id)}
        onFocus={() => prefetchPortfolioDetail(portfolio.id)}
      >
        <div className="flex items-start gap-3 pr-14">
          <span
            className="flex size-12 shrink-0 items-center justify-center rounded-full"
            style={{ color, backgroundColor: `color-mix(in srgb, ${color} 12%, transparent)` }}
          >
            <Icon className="size-5" />
          </span>
          <div className="min-w-0">
            <h2 className="break-words text-base font-bold text-text-primary group-hover:text-primary">
              {portfolio.name}
            </h2>
            <p className="mt-1 text-xs text-text-muted">
              {portfolio._count.loans} préstamos · {clients} clientes
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          <span
            className={cn(
              'inline-flex rounded-full px-3 py-1 text-xs font-semibold',
              noLateFee
                ? 'bg-violet-500/12 text-violet-700 dark:text-violet-300'
                : overdue
                  ? 'bg-state-warning-bg text-state-warning'
                  : 'bg-primary-soft text-primary',
            )}
          >
            {noLateFee
              ? 'Fecha fija · Sin mora'
              : overdue
                ? `${overdue} en atraso`
                : 'Cartera regular'}
          </span>
          {defaultMethod !== 'Efectivo' ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/12 px-2.5 py-1 text-xs font-semibold text-sky-700 dark:text-sky-300">
              <CreditCard className="size-3" />
              {defaultMethod}
            </span>
          ) : null}
        </div>
        <p className="mt-3 line-clamp-2 min-h-8 text-xs leading-relaxed text-text-secondary">
          {portfolio.description || 'Clientes y préstamos organizados en un solo lugar.'}
        </p>
        <div className="mt-5 flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="mb-1 text-xs text-text-muted">Saldo pendiente</p>
            <ScaledMoney
              value={balance}
              decimals={0}
              className="text-2xl font-extrabold text-text-primary"
            />
          </div>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary transition-all duration-150 group-hover:-translate-y-0.5 group-hover:shadow-md motion-reduce:translate-y-0" aria-hidden="true">
            <ArrowRight className="size-4" />
          </span>
        </div>
        <div className="mt-4 flex items-center gap-3">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-subtle">
            <span
              className="block h-full rounded-full"
              style={{ width: `${share}%`, backgroundColor: color }}
            />
          </div>
          <span className="text-xs text-text-muted">{Math.round(share)}% del saldo</span>
        </div>
      </Link>
      {canDelete ? (
        <button
          aria-label={`Eliminar cartera ${portfolio.name}`}
          className={cn("absolute right-4 top-4", roundActionClass, roundActionTones.delete, "disabled:opacity-40")}
          title={`Eliminar cartera ${portfolio.name}`}
          disabled={deleting}
          onClick={(event) => onDelete(event.currentTarget)}
          type="button"
        >
          <Trash2 className="size-4" />
        </button>
      ) : null}
    </motion.article>
  );
});

export function PortfoliosPage() {
  const { can } = usePermissions();
  const canManagePortfolios = can('portfolios.manage');
  const canDeletePortfolios = can('portfolios.delete');
  const [createOpen, setCreateOpen] = useState(false);
  const [createdPortfolios, setCreatedPortfolios] = useState<PortfolioItem[]>([]);
  const [deletedPortfolioIds, setDeletedPortfolioIds] = useState<Set<string>>(new Set());
  const [deletingId, setDeletingId] = useState('');
  const [pendingDelete, setPendingDelete] = useState<PortfolioItem | null>(null);
  const deleteTriggerRef = useRef<HTMLButtonElement | null>(null);
  const directoryTitleRef = useRef<HTMLHeadingElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const [actionError, setActionError] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [noLateFee, setNoLateFee] = useState(false);
  const [color, setColor] = useState(portfolioColors[0]);
  const [defaultPaymentMethod, setDefaultPaymentMethod] =
    useState<OfficePaymentMethod>('Efectivo');
  const [methodTouched, setMethodTouched] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<keyof typeof templates | null>('regular');
  const [saving, setSaving] = useState(false);
  const [createError, setCreateError] = useState('');
  const fetcher = useCallback(() => getPortfolios(), []);
  const { data, loading, error, retry } = useClientCache(
    'portfolios:with-loans',
    fetcher,
    30_000,
    'Error al cargar carteras',
  );
  const portfolios = useMemo(() => {
    const unique = new Map(
      [...createdPortfolios, ...(data ?? [])].map((portfolio) => [portfolio.id, portfolio]),
    );
    return [...unique.values()].filter((portfolio) => !deletedPortfolioIds.has(portfolio.id));
  }, [createdPortfolios, data, deletedPortfolioIds]);
  const sortedPortfolios = useMemo(
    () => [...portfolios].sort((a, b) => getBalance(b) - getBalance(a)),
    [portfolios],
  );
  const totals = useMemo(() => {
    const loans = portfolios.flatMap((portfolio) => portfolio.loans ?? []);
    return {
      clients: new Set(loans.map((loan) => loan.client.id)).size,
      loans: portfolios.reduce((sum, portfolio) => sum + portfolio._count.loans, 0),
      balance: portfolios.reduce((sum, portfolio) => sum + getBalance(portfolio), 0),
      principal: portfolios.reduce(
        (sum, portfolio) =>
          sum +
          (portfolio.totals?.principal ??
            (portfolio.loans ?? []).reduce((subtotal, loan) => subtotal + loan.principal, 0)),
        0,
      ),
      fixed: portfolios.filter(
        (portfolio) => portfolio.noLateFee || getPortfolioPolicy(portfolio).noLateFee,
      ).length,
    };
  }, [portfolios]);
  const chartData = useMemo(
    () =>
      sortedPortfolios.map((portfolio) => ({
        id: portfolio.id,
        name: portfolio.name,
        balance: getBalance(portfolio),
        color: portfolio.color || portfolioColors[0],
      })),
    [sortedPortfolios],
  );
  const hasTotals = data !== undefined && data !== null;
  const automaticPolicy = isNoLateFeePortfolio({ name, description });

  function applyTemplate(template: keyof typeof templates) {
    const selected = templates[template];
    setSelectedTemplate(template);
    setName(selected.name);
    setDescription(selected.description);
    setNoLateFee(selected.noLateFee);
    setMethodTouched(false);
    setDefaultPaymentMethod(
      inferDefaultPaymentMethodForPortfolio({
        name: selected.name,
        description: selected.description,
      }),
    );
    setCreateError('');
  }

  function handleNameChange(nextName: string) {
    setName(nextName);
    setSelectedTemplate(null);
    if (!methodTouched) {
      setDefaultPaymentMethod(
        inferDefaultPaymentMethodForPortfolio({ name: nextName, description }),
      );
    }
  }

  function handleDescriptionChange(nextDescription: string) {
    setDescription(nextDescription);
    setSelectedTemplate(null);
    if (!methodTouched) {
      setDefaultPaymentMethod(
        inferDefaultPaymentMethodForPortfolio({ name, description: nextDescription }),
      );
    }
  }

  useShortcutAction(
    'new',
    () => {
      applyTemplate('regular');
      setCreateOpen(true);
    },
    { enabled: canManagePortfolios && !createOpen && !pendingDelete && !deletingId },
  );

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (!canManagePortfolios || pendingDelete || deletingId || name.trim().length < 2 || saving) return;
    setSaving(true);
    setCreateError('');
    const savedDescription =
      noLateFee && !isNoLateFeePortfolio({ name, description })
        ? [description.trim(), 'Fecha fija · Sin mora'].filter(Boolean).join(' · ')
        : description.trim();
    try {
      const portfolio = await createPortfolio({
        name: name.trim(),
        description: savedDescription || undefined,
        color,
        defaultPaymentMethod,
      });
      setCreatedPortfolios((current) => [
        {
          ...portfolio,
          defaultPaymentMethod: portfolio.defaultPaymentMethod ?? defaultPaymentMethod,
          _count: { loans: 0 },
          totals: { principal: 0, balance: 0 },
          loans: [],
        },
        ...current,
      ]);
      invalidateAfterPortfolioMutation(portfolio?.id);
      setCreateOpen(false);
      applyTemplate('regular');
      setColor(portfolioColors[0]);
    } catch {
      setCreateError('No se pudo crear la cartera. Inténtalo nuevamente.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(portfolio: PortfolioItem) {
    if (!canDeletePortfolios || deletingId || saving) return;
    setDeletingId(portfolio.id);
    setActionError('');
    setDeletedPortfolioIds((current) => new Set(current).add(portfolio.id));
    try {
      await deletePortfolio(portfolio.id);
      invalidateAfterPortfolioMutation(portfolio?.id);
    } catch {
      setDeletedPortfolioIds((current) => {
        const restored = new Set(current);
        restored.delete(portfolio.id);
        return restored;
      });
      setActionError('No se pudo eliminar la cartera. Inténtalo nuevamente.');
    } finally {
      setDeletingId('');
      setPendingDelete(null);
    }
  }

  return (
    <Dialog.Root
      open={createOpen}
      onOpenChange={(open) => {
        if (!saving) setCreateOpen(open);
      }}
    >
      <main className="min-h-screen w-full space-y-6 bg-page px-4 pb-10 pt-2 font-sans text-text-primary tabular-nums sm:px-6 xl:px-8">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 ref={directoryTitleRef} tabIndex={-1} className="text-2xl font-bold tracking-tight">Carteras</h1>
            <p className="mt-1 text-sm text-text-muted">Tus préstamos, organizados por cartera.</p>
          </div>
          {canManagePortfolios && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                className={cn('inline-flex h-11 items-center gap-2 rounded-full bg-violet-500/12 px-4 text-sm font-semibold text-violet-700 dark:text-violet-300', actionMotionClass)}
                onClick={() => { applyTemplate('regalia'); setCreateOpen(true); }}
                type="button"
              >
                <Gift className="size-4" aria-hidden="true" /> Regalía / Sueldo 14
              </button>
              <Dialog.Trigger asChild>
                <button
                  className={cn('inline-flex h-11 items-center gap-2 rounded-full bg-action-primary px-5 text-sm font-semibold text-action-foreground shadow-action hover:bg-action-primary-hover', actionMotionClass)}
                  onClick={() => applyTemplate('regular')}
                  type="button"
                >
                  <Plus className="size-4" aria-hidden="true" /> Nueva cartera
                  <ShortcutBadge keys={['N']} tone="onPrimary" />
                </button>
              </Dialog.Trigger>
            </div>
          )}
        </header>

        <section aria-label="Resumen de carteras" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: 'Saldo en carteras', value: totals.balance, money: true, Icon: Wallet, tone: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300', detail: 'Saldo pendiente' },
            { label: 'Capital colocado', value: totals.principal, money: true, Icon: Coins, tone: 'bg-primary-soft text-primary', detail: 'Capital de los préstamos' },
            { label: 'Préstamos en cartera', value: totals.loans, money: false, Icon: BriefcaseBusiness, tone: 'bg-violet-500/12 text-violet-700 dark:text-violet-300', detail: hasTotals ? `${totals.clients} clientes` : 'Alcance no disponible' },
            { label: 'Fecha fija · Sin mora', value: totals.fixed, money: false, Icon: CalendarCheck, tone: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300', detail: 'Regalía / Sueldo 14' },
          ].map(({ label, value, money, Icon, tone, detail }) => (
            <div key={label} className="min-w-0 rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5">
              <div className="flex items-center gap-3">
                <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-full', tone)} aria-hidden="true"><Icon className="size-5" /></span>
                <p className="text-xs font-medium text-text-muted">{label}</p>
              </div>
              <div className="mt-4 min-h-8 break-words text-2xl font-extrabold tracking-tight">
                {loading && !hasTotals ? <SkeletonBone className="h-8 w-36 max-w-full" /> : hasTotals ? money ? <ScaledMoney value={value} /> : value : <span aria-label={`${label} no disponible`}>—</span>}
              </div>
              <p className="mt-1 text-xs text-text-muted">{detail}</p>
            </div>
          ))}
        </section>

        {error ? (
          <section
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-panel bg-state-danger-bg p-5 text-sm text-state-danger"
          >
            <span>{error}</span>
            <button
              className={cn("rounded-full bg-action-primary px-4 py-2 text-xs font-semibold text-action-foreground", actionMotionClass)}
              onClick={retry}
              type="button"
            >
              Reintentar
            </button>
          </section>
        ) : null}
        {actionError ? (
          <p
            role="alert"
            className="rounded-panel bg-state-danger-bg p-4 text-sm text-state-danger"
          >
            {actionError}
          </p>
        ) : null}
        {loading && !hasTotals && portfolios.length === 0 ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" role="status">
            <span className="sr-only">Cargando carteras...</span>
            {[0, 1, 2].map((row) => (
              <div className="flex h-64 flex-col rounded-panel bg-card p-5 shadow-card dark:ring-1 dark:ring-white/5" key={row}>
                <div className="flex items-center gap-3">
                  <SkeletonBone className="size-12 shrink-0 rounded-2xl" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <SkeletonBone className="h-4 w-36 max-w-full" />
                    <SkeletonBone className="h-3 w-24 max-w-full" />
                  </div>
                </div>
                <SkeletonBone className="mt-4 h-6 w-32" />
                <SkeletonBone className="mt-3 h-3 w-3/4" />
                <SkeletonBone className="mt-5 h-3 w-24" />
                <SkeletonBone className="mt-2 h-7 w-40 max-w-full" />
                <div className="mt-auto flex items-center gap-3 pt-4">
                  <SkeletonBone className="h-1.5 flex-1" />
                  <SkeletonBone className="h-3 w-20" />
                </div>
              </div>
            ))}
          </div>
        ) : portfolios.length > 0 ? (
          <MotionConfig reducedMotion="user">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              <AnimatePresence initial={false} mode="popLayout">
                {sortedPortfolios.map((portfolio, index) => (
                  <PortfolioCard
                    key={portfolio.id}
                    portfolio={portfolio}
                    index={index}
                    totalBalance={totals.balance}
                    canDelete={canDeletePortfolios}
                    deleting={deletingId === portfolio.id}
                    onDelete={(trigger) => {
                      if (saving || deletingId) return;
                      deleteTriggerRef.current = trigger;
                      setPendingDelete(portfolio);
                    }}
                  />
                ))}
              </AnimatePresence>
            </div>
          </MotionConfig>
        ) : !error ? (
          <section className="rounded-panel bg-card p-10 text-center shadow-card dark:ring-1 dark:ring-white/5">
            <BriefcaseBusiness className="mx-auto size-10 text-primary" />
            <h2 className="mt-4 text-[15px] font-bold">No hay carteras creadas</h2>
            <p className="mt-2 text-sm text-text-secondary">
              Crea tu primera cartera regular o de fecha fija sin mora.
            </p>
            {canManagePortfolios && (
              <button
                className={cn("mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-action-primary px-5 text-sm font-semibold text-action-foreground shadow-action hover:bg-action-primary-hover", actionMotionClass)}
                onClick={() => {
                  applyTemplate('regular');
                  setCreateOpen(true);
                }}
                type="button"
              >
                <Plus className="size-4" />
                Nueva cartera
                <ShortcutBadge keys={['N']} tone="onPrimary" />
              </button>
            )}
          </section>
        ) : null}

        {portfolios.length > 0 ? (
          <section className="rounded-panel bg-card p-6 shadow-card dark:ring-1 dark:ring-white/5">
            <div className="flex items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                <BarChart3 className="size-5" />
              </span>
              <div>
                <h2 className="text-[15px] font-bold">Distribución de saldo por cartera</h2>
                <p className="mt-1 text-xs text-text-muted">
                  Compara el saldo pendiente de tus {portfolios.length} carteras.
                </p>
              </div>
            </div>
            <div
              className="mt-5 overflow-x-auto"
              role="img"
              aria-label={chartData
                .map((entry) => `${entry.name}: ${formatDop(entry.balance)}`)
                .join('; ')}
            >
              <div
                className="h-60 w-full"
                style={{ minWidth: Math.max(280, chartData.length * 110) }}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
                    <CartesianGrid
                      stroke="var(--border-soft)"
                      strokeDasharray="3 3"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="name"
                      interval={0}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                    />
                    <YAxis
                      width={72}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(value) => compactMoney(Number(value))}
                      tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                    />
                    <Tooltip
                      cursor={{ fill: 'var(--surface-subtle)' }}
                      contentStyle={{
                        background: 'var(--card)',
                        color: 'var(--text-primary)',
                        border: '1px solid var(--border-soft)',
                        borderRadius: 20,
                        boxShadow: 'var(--shadow-card)',
                      }}
                      formatter={(value) => [formatDop(Number(value), { space: true }), 'Saldo']}
                    />
                    <Bar dataKey="balance" radius={[10, 10, 0, 0]} maxBarSize={52}>
                      {chartData.map((entry) => (
                        <Cell key={entry.id} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>
        ) : null}
      </main>

      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/45" />
        <Dialog.Content
          className="fixed left-1/2 top-1/2 z-50 flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[20px] bg-card text-text-primary shadow-modal"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            nameInputRef.current?.focus({ preventScroll: true });
          }}
        >
          <div className="flex shrink-0 items-start justify-between gap-4 border-b border-border-soft p-5 sm:p-6">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-violet-500/12 text-violet-700 dark:text-violet-300" aria-hidden="true"><BriefcaseBusiness className="size-5" /></span>
              <div>
              <Dialog.Title className="text-lg font-extrabold">Nueva cartera</Dialog.Title>
              <Dialog.Description className="mt-1 text-xs leading-relaxed text-text-muted">
                Organiza tus préstamos con una política clara desde el inicio.
              </Dialog.Description>
              </div>
            </div>
            <Dialog.Close
              disabled={saving}
              className={cn("flex size-11 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-text-secondary disabled:opacity-50", actionMotionClass)}
              aria-label="Cerrar nueva cartera"
            >
              <X className="size-4" />
            </Dialog.Close>
          </div>
          <form className="flex min-h-0 flex-1 flex-col overflow-hidden" onSubmit={handleCreate}>
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-5 sm:p-6" data-portfolio-create-body>
            <fieldset disabled={saving}>
              <legend className="mb-2 text-xs font-semibold text-text-secondary">
                Plantillas rápidas
              </legend>
              <div className="grid grid-cols-3 gap-2">
                {([
                  { key: 'regalia', label: 'Regalía Diciembre', Icon: Gift },
                  { key: 'sueldo14', label: 'Sueldo 14', Icon: CalendarCheck },
                  { key: 'regular', label: 'Cartera regular', Icon: BriefcaseBusiness },
                ] as const).map(({ key, label, Icon }) => (
                  <button
                    key={key}
                    aria-pressed={selectedTemplate === key}
                    className={cn('flex min-h-20 flex-col items-start gap-2 rounded-2xl border px-3 py-3 text-left text-xs font-semibold', selectedTemplate === key ? 'border-primary-border bg-primary-soft text-primary' : 'border-transparent bg-surface-subtle text-text-secondary', actionMotionClass)}
                    onClick={() => applyTemplate(key)}
                    type="button"
                  >
                    <Icon className="size-4" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </fieldset>
            <label className="block">
              <span className="mb-2 block text-xs font-semibold text-text-secondary">Nombre</span>
              <input
                ref={nameInputRef}
                className="h-11 w-full rounded-xl bg-surface-subtle px-4 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                onChange={(event) => handleNameChange(event.target.value)}
                placeholder="Ej. Ruta Norte"
                required
                minLength={2}
                value={name}
                disabled={saving}
              />
            </label>
            <label className="block">
              <span className="mb-2 block text-xs font-semibold text-text-secondary">
                Descripción opcional
              </span>
              <textarea
                className="min-h-20 w-full resize-none rounded-xl bg-surface-subtle px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                onChange={(event) => handleDescriptionChange(event.target.value)}
                placeholder="Para qué utilizarás esta cartera"
                value={description}
                disabled={saving}
              />
            </label>
            <fieldset disabled={saving}>
              <legend className="mb-2.5 text-xs font-semibold text-text-secondary">
                Método de cobro por defecto
              </legend>
              <div className="flex flex-wrap gap-2">
                {OFFICE_PAYMENT_METHODS.map((method) => {
                  const active = defaultPaymentMethod === method;
                  return (
                    <button
                      key={method}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setDefaultPaymentMethod(method);
                        setMethodTouched(true);
                      }}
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
            <fieldset disabled={saving}>
              <legend className="mb-3 text-xs font-semibold text-text-secondary">Color</legend>
              <div className="flex flex-wrap gap-3">
                {Object.entries(portfolioPalette).map(([label, option]) => (
                  <button
                    aria-label={`Seleccionar color ${label}`}
                    aria-pressed={color === option}
                    className={cn(
                      'size-10 rounded-full',
                      actionMotionClass,
                      color === option && 'ring-2 ring-primary ring-offset-2 ring-offset-card',
                    )}
                    key={label}
                    onClick={() => setColor(option)}
                    style={{ backgroundColor: option }}
                    type="button"
                  />
                ))}
              </div>
            </fieldset>
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-primary-soft p-4">
              <input
                type="checkbox"
                className="mt-0.5 size-4 shrink-0 accent-action-primary"
                checked={noLateFee || automaticPolicy}
                disabled={saving || automaticPolicy}
                onChange={(event) => setNoLateFee(event.target.checked)}
              />
              <span>
                <span className="block text-sm font-bold text-primary">
                  Préstamos a fecha fija sin mora
                </span>
                <span className="mt-1 block text-xs leading-relaxed text-text-secondary">
                  Ideal para Regalía, Sueldo 14 o bonificaciones: los préstamos asignados aquí nunca
                  acumulan mora.
                </span>
                {automaticPolicy ? (
                  <span className="mt-2 block text-xs font-semibold text-primary">
                    Política aplicada automáticamente por el nombre o la descripción.
                  </span>
                ) : null}
              </span>
            </label>
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border-soft bg-card p-5 sm:px-6 sm:py-4" data-portfolio-create-footer>
            {createError ? (
              <p
                role="alert"
                className="w-full rounded-xl bg-state-danger-bg px-3 py-2 text-sm text-state-danger"
              >
                {createError}
              </p>
            ) : null}
              <Dialog.Close
                disabled={saving}
                className={cn("h-11 rounded-full bg-surface-subtle px-5 text-sm font-semibold text-text-secondary hover:bg-surface-muted-ui", actionMotionClass)}
                type="button"
              >
                Cancelar
              </Dialog.Close>
              <button
                className={cn("h-11 rounded-full bg-action-primary px-5 text-sm font-semibold text-action-foreground shadow-action hover:bg-action-primary-hover disabled:opacity-50", actionMotionClass)}
                disabled={name.trim().length < 2 || saving}
                type="submit"
              >
                {saving ? 'Creando...' : 'Crear cartera'}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>

      <Dialog.Root
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => {
          if (!open && !deletingId) setPendingDelete(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/45" />
          <Dialog.Content
            className="fixed left-1/2 top-1/2 z-50 w-[min(92vw,440px)] -translate-x-1/2 -translate-y-1/2 rounded-[20px] bg-card p-6 text-text-primary shadow-modal"
            onEscapeKeyDown={(event) => { if (deletingId) event.preventDefault(); }}
            onPointerDownOutside={(event) => { if (deletingId) event.preventDefault(); }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (deleteTriggerRef.current?.isConnected) deleteTriggerRef.current.focus();
              else directoryTitleRef.current?.focus();
            }}
          >
            <span className="flex size-12 items-center justify-center rounded-full bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300" aria-hidden="true">
              <Trash2 className="size-5" />
            </span>
            <Dialog.Title className="mt-4 text-lg font-extrabold">Eliminar cartera</Dialog.Title>
            <Dialog.Description className="mt-2 text-sm leading-relaxed text-text-secondary">
              ¿Eliminar la cartera <span className="font-semibold text-text-primary">“{pendingDelete?.name}”</span>? Los préstamos asociados no se eliminarán.
            </Dialog.Description>
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <Dialog.Close
                type="button"
                disabled={Boolean(deletingId)}
                className={cn('h-11 rounded-full bg-surface-subtle px-5 text-sm font-semibold text-text-primary disabled:opacity-50', actionMotionClass)}
              >
                Cancelar
              </Dialog.Close>
              <button
                type="button"
                disabled={!pendingDelete || Boolean(deletingId)}
                className={cn('inline-flex h-11 items-center gap-2 rounded-full bg-state-danger px-5 text-sm font-semibold text-white disabled:opacity-50', actionMotionClass)}
                onClick={() => { if (pendingDelete) void handleDelete(pendingDelete); }}
              >
                <Trash2 className="size-4" aria-hidden="true" />
                {deletingId ? 'Eliminando...' : 'Eliminar cartera'}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </Dialog.Root>
  );
}
