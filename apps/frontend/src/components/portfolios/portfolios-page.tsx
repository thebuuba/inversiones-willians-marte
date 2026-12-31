'use client';

import { invalidateAfterPortfolioMutation } from '@/lib/cache-invalidation';

import { HeroSkeletonBone, SkeletonBone } from '@/components/ui/polymet-skeleton';

import Link from 'next/link';
import { forwardRef, useCallback, useMemo, useState, type FormEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import {
  ArrowRight,
  BriefcaseBusiness,
  CalendarCheck,
  BarChart3,
  CreditCard,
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
  onDelete: () => void;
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
      className="group relative overflow-hidden rounded-panel bg-card shadow-card transition hover:-translate-y-0.5 dark:ring-1 dark:ring-white/5"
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
        className="flex flex-col p-5"
        href={`/carteras/${portfolio.id}`}
        onMouseEnter={() => prefetchPortfolioDetail(portfolio.id)}
        onFocus={() => prefetchPortfolioDetail(portfolio.id)}
      >
        <div className="flex items-center gap-3 pr-7">
          <span
            className="flex size-12 shrink-0 items-center justify-center rounded-2xl text-white shadow-soft"
            style={{ backgroundColor: color }}
          >
            <Icon className="size-5" />
          </span>
          <div className="min-w-0">
            <h2 className="break-words text-[15px] font-bold text-text-primary group-hover:text-primary">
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
          <ArrowRight className="size-4 text-primary transition group-hover:translate-x-1" />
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
          className="absolute right-3.5 top-5 flex size-8 items-center justify-center rounded-full bg-card/85 text-text-muted backdrop-blur transition hover:bg-state-danger-bg hover:text-state-danger disabled:opacity-40"
          disabled={deleting}
          onClick={onDelete}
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
  const [actionError, setActionError] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [noLateFee, setNoLateFee] = useState(false);
  const [color, setColor] = useState(portfolioColors[0]);
  const [defaultPaymentMethod, setDefaultPaymentMethod] =
    useState<OfficePaymentMethod>('Efectivo');
  const [methodTouched, setMethodTouched] = useState(false);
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
    if (!methodTouched) {
      setDefaultPaymentMethod(
        inferDefaultPaymentMethodForPortfolio({ name: nextName, description }),
      );
    }
  }

  function handleDescriptionChange(nextDescription: string) {
    setDescription(nextDescription);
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
    { enabled: !createOpen },
  );

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (name.trim().length < 2 || saving) return;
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
    if (
      !window.confirm(
        `¿Eliminar la cartera “${portfolio.name}”? Los préstamos asociados no se eliminarán.`,
      )
    )
      return;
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
        <header className="iwm-client-hero-gradient relative overflow-hidden rounded-panel p-6 text-white shadow-xl shadow-teal-900/20">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-20 size-72 rounded-full bg-white/10"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 right-1/3 size-40 translate-y-1/2 rounded-full bg-white/8"
          />
          <div className="relative flex flex-wrap items-start justify-between gap-5">
            <div className="min-w-0">
              <h1 className="text-2xl font-bold tracking-tight">Carteras</h1>
              <p className="mt-2 text-xs leading-relaxed text-white/80">
                Organiza préstamos regulares y carteras de fecha fija sin mora (Regalía, Sueldo 14).
              </p>
            </div>
            {canManagePortfolios && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/25 bg-white/15 px-4 text-xs font-semibold backdrop-blur transition hover:bg-white/25"
                  onClick={() => {
                    applyTemplate('regalia');
                    setCreateOpen(true);
                  }}
                  type="button"
                >
                  <Gift className="size-4" />+ Regalía / Sueldo 14
                </button>
                <Dialog.Trigger asChild>
                  <button
                    className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-xs font-bold text-primary shadow-soft hover:bg-white/95"
                    onClick={() => applyTemplate('regular')}
                    type="button"
                  >
                    <Plus className="size-4" />
                    Nueva cartera
                    <ShortcutBadge keys={['N']} tone="soft" />
                  </button>
                </Dialog.Trigger>
              </div>
            )}
          </div>
          <div className="relative mt-6 grid grid-cols-2 gap-4 border-t border-white/15 pt-5 sm:grid-cols-4">
            <div className="min-w-0">
              <p className="mb-2 text-xs text-white/80">Saldo en carteras</p>
              {loading && !hasTotals ? (
                <HeroSkeletonBone className="h-8 w-36 rounded-full bg-white/20" />
              ) : hasTotals ? (
                <ScaledMoney
                  value={totals.balance}
                  className="break-words text-2xl font-extrabold"
                  prefixClassName="text-white/75"
                />
              ) : (
                <span aria-label="Saldo no disponible">—</span>
              )}
            </div>
            <div className="min-w-0">
              <p className="mb-2 text-xs text-white/80">Capital colocado</p>
              {loading && !hasTotals ? (
                <HeroSkeletonBone className="h-8 w-36 rounded-full bg-white/20" />
              ) : hasTotals ? (
                <ScaledMoney
                  value={totals.principal}
                  className="break-words text-2xl font-extrabold"
                  prefixClassName="text-white/75"
                />
              ) : (
                <span aria-label="Capital no disponible">—</span>
              )}
            </div>
            <div>
              <p className="mb-2 text-xs text-white/80">Préstamos en cartera</p>
              {loading && !hasTotals ? (
                <HeroSkeletonBone className="h-8 w-20 rounded-full bg-white/20" />
              ) : (
                <p className="text-2xl font-extrabold">{hasTotals ? totals.loans : '—'}</p>
              )}
              <p className="mt-1 text-xs text-white/80">
                {hasTotals ? `${totals.clients} clientes` : 'Alcance no disponible'}
              </p>
            </div>
            <div>
              <p className="mb-2 text-xs text-white/80">Fecha fija · Sin mora</p>
              {loading && !hasTotals ? (
                <HeroSkeletonBone className="h-8 w-16 rounded-full bg-white/20" />
              ) : (
                <p className="text-2xl font-extrabold">{hasTotals ? totals.fixed : '—'}</p>
              )}
              <p className="mt-1 text-xs text-white/80">Regalía / Sueldo 14</p>
            </div>
          </div>
        </header>

        {error ? (
          <section
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-panel bg-state-danger-bg p-5 text-sm text-state-danger"
          >
            <span>{error}</span>
            <button
              className="rounded-full bg-action-primary px-4 py-2 text-xs font-semibold text-action-foreground"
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
                    onDelete={() => void handleDelete(portfolio)}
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
                className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-action-primary px-5 text-sm font-semibold text-action-foreground shadow-action"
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
        <Dialog.Overlay className="fixed inset-0 z-50 bg-brand-950/45 backdrop-blur-sm" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[20px] bg-card text-text-primary shadow-modal">
          <div className="iwm-client-hero-gradient flex items-start justify-between gap-4 p-6 text-white">
            <div>
              <Dialog.Title className="text-lg font-extrabold">Nueva cartera</Dialog.Title>
              <Dialog.Description className="mt-1 text-xs leading-relaxed text-white/80">
                Organiza tus préstamos con una política clara desde el inicio.
              </Dialog.Description>
            </div>
            <Dialog.Close
              disabled={saving}
              className="rounded-full bg-white/15 p-2 hover:bg-white/25 disabled:opacity-50"
              aria-label="Cerrar"
            >
              <X className="size-4" />
            </Dialog.Close>
          </div>
          <form className="space-y-5 p-6" onSubmit={handleCreate}>
            <fieldset disabled={saving}>
              <legend className="mb-2 text-xs font-semibold text-text-secondary">
                Plantillas rápidas
              </legend>
              <div className="flex flex-wrap gap-2">
                <button
                  className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/12 px-3 py-2 text-xs font-semibold text-violet-700 dark:text-violet-300"
                  onClick={() => applyTemplate('regalia')}
                  type="button"
                >
                  <Gift className="size-3.5" />
                  Regalía Diciembre
                </button>
                <button
                  className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-2 text-xs font-semibold text-primary"
                  onClick={() => applyTemplate('sueldo14')}
                  type="button"
                >
                  <CalendarCheck className="size-3.5" />
                  Sueldo 14
                </button>
                <button
                  className="rounded-full bg-surface-subtle px-3 py-2 text-xs font-semibold text-text-secondary"
                  onClick={() => applyTemplate('regular')}
                  type="button"
                >
                  Cartera regular
                </button>
              </div>
            </fieldset>
            <label className="block">
              <span className="mb-2 block text-xs font-semibold text-text-secondary">Nombre</span>
              <input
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
                        'rounded-full px-3.5 py-2 text-xs font-semibold transition',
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
                      'size-8 rounded-full transition',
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
            {createError ? (
              <p
                role="alert"
                className="rounded-xl bg-state-danger-bg px-3 py-2 text-sm text-state-danger"
              >
                {createError}
              </p>
            ) : null}
            <div className="flex justify-end gap-3 border-t border-border-soft pt-4">
              <Dialog.Close
                disabled={saving}
                className="min-h-11 rounded-full border border-border-strong-ui px-5 text-sm font-semibold text-text-secondary hover:bg-surface-subtle"
                type="button"
              >
                Cancelar
              </Dialog.Close>
              <button
                className="min-h-11 rounded-full bg-action-primary px-5 text-sm font-bold text-action-foreground shadow-action hover:bg-action-primary-hover disabled:opacity-50"
                disabled={name.trim().length < 2 || saving}
                type="submit"
              >
                {saving ? 'Creando...' : 'Crear cartera'}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
