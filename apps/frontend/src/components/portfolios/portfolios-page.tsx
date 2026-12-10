'use client';

import Link from 'next/link';
import { forwardRef, useCallback, useMemo, useState, type FormEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import {
  ArrowRight,
  BriefcaseBusiness,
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
import { formatDop } from '@/lib/currency';
import {
  createPortfolio,
  deletePortfolio,
  getPortfolios,
  type PortfolioItem,
} from '@/lib/api/portfolios';
import { useAuth } from '@/lib/auth-context';
import { invalidateCache, useClientCache } from '@/lib/use-client-cache';
import { cn } from '@/lib/utils';

const portfolioColors = ['#82C944', '#E3DF4E', '#F5A25D', '#0F766E', '#1F7A2E', '#64748B'];

function getBalance(portfolio: PortfolioItem) {
  return (
    portfolio.totals?.balance ?? (portfolio.loans ?? []).reduce((sum, loan) => sum + loan.balance, 0)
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
  maxBalance: number;
  canDelete: boolean;
  deleting: boolean;
  onDelete: () => void;
}

const PortfolioCard = forwardRef<HTMLElement, PortfolioCardProps>(function PortfolioCard(
  { portfolio, index, maxBalance, canDelete, deleting, onDelete },
  ref,
) {
  const loans = portfolio.loans ?? [];
  const clients = new Set(loans.map((loan) => loan.client.id)).size;
  const balance = getBalance(portfolio);
  const overdueLoans = loans.filter(
    (l) => l.collectionStatus === 'LATE' || l.collectionStatus === 'EXPIRED',
  ).length;
  const healthyLoans = Math.max(0, loans.length - overdueLoans);
  const healthPct = loans.length > 0 ? Math.round((healthyLoans / loans.length) * 100) : 100;
  const share =
    maxBalance > 0 ? Math.max(balance > 0 ? 6 : 0, Math.round((balance / maxBalance) * 100)) : 0;

  return (
    <motion.article
      animate={{ opacity: 1, x: 0 }}
      className="group relative overflow-hidden rounded-[20px] border border-border-soft bg-card shadow-card transition hover:border-border-strong-ui"
      exit={{ opacity: 0 }}
      initial={{ opacity: 0, x: -16 }}
      layout="position"
      ref={ref}
      transition={{
        duration: 0.2,
        ease: [0.16, 1, 0.3, 1],
        layout: {
          delay: Math.min(index * 0.045, 0.2),
          duration: 0.28,
          ease: [0.16, 1, 0.3, 1],
        },
      }}
    >
      <div className="h-1.5 w-full" style={{ backgroundColor: portfolio.color || '#82C944' }} />
      <Link className="flex h-full flex-col p-5" href={`/carteras/${portfolio.id}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white"
              style={{ backgroundColor: portfolio.color || '#82C944' }}
            >
              <BriefcaseBusiness className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold tracking-[-0.01em] text-text-primary group-hover:text-primary">
                {portfolio.name}
              </h2>
              <p className="mt-0.5 text-xs text-text-muted tabular-nums">
                {portfolio._count.loans} prést. · {clients} clientes
              </p>
            </div>
          </div>
          <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-text-muted transition group-hover:translate-x-0.5 group-hover:text-primary" />
        </div>

        <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-text-secondary">
          {portfolio.description ?? 'Portafolio organizado de clientes y préstamos.'}
        </p>

        <div className="mt-auto pt-4">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-[22px] font-bold tracking-[-0.025em] text-text-primary tabular-nums">
              {formatDop(balance, { space: true })}
            </p>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                overdueLoans === 0
                  ? 'bg-primary-soft text-primary'
                  : 'bg-state-warning-bg text-state-warning'
              }`}
            >
              {overdueLoans === 0 ? `${healthPct}% al día` : `${overdueLoans} en atraso`}
            </span>
          </div>

          <div className="mt-2.5 flex items-center gap-2">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-subtle">
              <span
                className="block h-full rounded-full transition-all"
                style={{ width: `${share}%`, backgroundColor: portfolio.color || '#82C944' }}
              />
            </div>
            <span className="text-[11px] font-semibold text-text-muted tabular-nums">{share}%</span>
          </div>
        </div>
      </Link>

      {canDelete ? (
        <button
          aria-label={`Eliminar cartera ${portfolio.name}`}
          className="absolute right-3.5 top-4 flex h-8 w-8 items-center justify-center rounded-lg bg-card/85 text-text-muted backdrop-blur transition hover:bg-state-danger-bg hover:text-state-danger disabled:opacity-40"
          disabled={deleting}
          onClick={onDelete}
          title="Eliminar cartera"
          type="button"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      ) : null}
    </motion.article>
  );
});

export function PortfoliosPage() {
  const { user } = useAuth();
  const [createOpen, setCreateOpen] = useState(false);
  const [createdPortfolios, setCreatedPortfolios] = useState<PortfolioItem[]>([]);
  const [deletedPortfolioIds, setDeletedPortfolioIds] = useState<Set<string>>(new Set());
  const [deletingId, setDeletingId] = useState('');
  const [actionError, setActionError] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState(portfolioColors[0]);
  const [saving, setSaving] = useState(false);
  const [createError, setCreateError] = useState('');
  const fetcher = useCallback(() => getPortfolios(), []);
  const { data, loading, error, retry } = useClientCache(
    'portfolios:with-loans',
    fetcher,
    30_000,
    'Error al cargar carteras',
  );
  const portfolios = useMemo(
    () =>
      [...createdPortfolios, ...(data ?? [])].filter(
        (portfolio) => !deletedPortfolioIds.has(portfolio.id),
      ),
    [createdPortfolios, data, deletedPortfolioIds],
  );
  const sortedPortfolios = useMemo(
    () => [...portfolios].sort((a, b) => getBalance(b) - getBalance(a)),
    [portfolios],
  );
  const maxBalance = useMemo(
    () => sortedPortfolios.reduce((max, portfolio) => Math.max(max, getBalance(portfolio)), 0),
    [sortedPortfolios],
  );
  const totals = useMemo(() => {
    const loans = portfolios.flatMap((portfolio) => portfolio.loans ?? []);
    return {
      clients: new Set(loans.map((loan) => loan.client.id)).size,
      loans: loans.length,
      balance: portfolios.reduce((sum, portfolio) => sum + getBalance(portfolio), 0),
    };
  }, [portfolios]);

  const chartData = useMemo(
    () =>
      sortedPortfolios.slice(0, 8).map((p) => ({
        name: p.name.length > 16 ? `${p.name.slice(0, 15)}…` : p.name,
        balance: getBalance(p),
        color: p.color || '#82C944',
      })),
    [sortedPortfolios],
  );

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (name.trim().length < 2 || saving) return;
    setSaving(true);
    setCreateError('');
    try {
      const portfolio = await createPortfolio({
        name: name.trim(),
        description: description.trim() || undefined,
        color,
      });
      setCreatedPortfolios((current) => [
        {
          ...portfolio,
          _count: { loans: 0 },
          totals: { principal: 0, balance: 0 },
          loans: [],
        },
        ...current,
      ]);
      invalidateCache('portfolios:with-loans');
      setCreateOpen(false);
      setName('');
      setDescription('');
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
    ) {
      return;
    }

    setDeletingId(portfolio.id);
    setActionError('');
    setDeletedPortfolioIds((current) => new Set(current).add(portfolio.id));
    try {
      await deletePortfolio(portfolio.id);
      invalidateCache('portfolios:with-loans');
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
    <main className="min-h-screen w-full space-y-4 bg-page px-4 pb-10 pt-2 font-sans text-text-primary sm:px-6">
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-[22px] font-bold tracking-[-0.02em] sm:text-[24px]">Carteras</h1>
          <p className="mt-0.5 text-xs font-medium text-text-secondary">
            Comparativa de saldo, salud y rendimiento por portafolio o ruta de cobro.
          </p>
        </div>

        <Dialog.Root open={createOpen} onOpenChange={setCreateOpen}>
          <Dialog.Trigger asChild>
            <button
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-text-primary px-4 text-xs font-semibold text-text-inverse transition hover:opacity-90"
              type="button"
            >
              <Plus className="h-4 w-4" />
              Nueva cartera
            </button>
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
            <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-[20px] border border-border-soft bg-card p-6 shadow-modal">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <Dialog.Title className="text-lg font-bold">Nueva cartera</Dialog.Title>
                  <Dialog.Description className="mt-1 text-sm text-text-secondary">
                    Crea un portafolio para organizar clientes, cobradores y préstamos.
                  </Dialog.Description>
                </div>
                <Dialog.Close
                  className="rounded-xl p-2 text-text-secondary hover:bg-surface-subtle"
                  aria-label="Cerrar"
                >
                  <X className="h-5 w-5" />
                </Dialog.Close>
              </div>

              <form className="mt-5 space-y-4" onSubmit={handleCreate}>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-text-secondary">
                    Nombre
                  </span>
                  <input
                    autoFocus
                    className="h-11 w-full rounded-xl border border-border-strong-ui bg-card px-4 text-sm outline-none focus:border-primary"
                    onChange={(event) => setName(event.target.value)}
                    placeholder="Ej. Ruta Norte"
                    required
                    minLength={2}
                    value={name}
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-text-secondary">
                    Descripción opcional
                  </span>
                  <textarea
                    className="min-h-20 w-full resize-none rounded-xl border border-border-strong-ui bg-card px-4 py-3 text-sm outline-none focus:border-primary"
                    onChange={(event) => setDescription(event.target.value)}
                    placeholder="Para qué utilizarás esta cartera"
                    value={description}
                  />
                </label>
                <fieldset>
                  <legend className="mb-2 text-xs font-semibold text-text-secondary">Color</legend>
                  <div className="flex flex-wrap gap-2">
                    {portfolioColors.map((option) => (
                      <button
                        aria-label={`Seleccionar color ${option}`}
                        className={cn(
                          'h-8 w-8 rounded-full border-2 transition',
                          color === option ? 'scale-110 border-text-primary' : 'border-transparent',
                        )}
                        key={option}
                        onClick={() => setColor(option)}
                        style={{ backgroundColor: option }}
                        type="button"
                      />
                    ))}
                  </div>
                </fieldset>

                {createError ? (
                  <p className="rounded-xl bg-state-danger-bg px-3 py-2 text-sm font-semibold text-state-danger">
                    {createError}
                  </p>
                ) : null}

                <div className="flex justify-end gap-3 pt-2">
                  <Dialog.Close
                    className="h-10 rounded-xl border border-border-strong-ui px-5 text-sm font-semibold text-text-secondary hover:bg-surface-subtle"
                    type="button"
                  >
                    Cancelar
                  </Dialog.Close>
                  <button
                    className="h-10 rounded-xl bg-text-primary px-5 text-sm font-semibold text-text-inverse hover:opacity-90 disabled:opacity-50"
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
      </header>

      {/* Top Bento Split (8 cols comparison chart + 4 cols Lime Overview Card) */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <section className="rounded-[20px] border border-border-soft bg-card p-5 shadow-card xl:col-span-8">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-text-primary">
                Comparativa de saldo por cartera
              </h2>
              <p className="mt-0.5 text-xs text-text-muted">
                Distribución del balance activo entre portafolios
              </p>
            </div>
            <span className="rounded-full bg-surface-subtle px-2.5 py-1 text-xs font-semibold text-text-secondary tabular-nums">
              {portfolios.length} carteras
            </span>
          </div>
          <div className="mt-3 h-[190px] w-full">
            {chartData.length === 0 ? (
              <div className="flex h-full items-center justify-center rounded-2xl bg-surface-subtle text-xs text-text-muted">
                Crea una cartera para visualizar la comparativa.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
                  <CartesianGrid stroke="var(--border-soft)" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="name"
                    interval={0}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                  />
                  <YAxis
                    width={62}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => compactMoney(Number(v))}
                    tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                  />
                  <Tooltip
                    cursor={{ fill: 'var(--surface-subtle)' }}
                    contentStyle={{
                      background: 'var(--card)',
                      border: '1px solid var(--border-soft)',
                      borderRadius: 12,
                    }}
                    formatter={(v) => [formatDop(Number(v), { space: true }), 'Balance']}
                  />
                  <Bar dataKey="balance" radius={[8, 8, 3, 3]} maxBarSize={44}>
                    {chartData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="flex flex-col justify-between rounded-[20px] border border-border-soft bg-card p-4 shadow-card sm:p-5 xl:col-span-4">
          <div className="iwm-cash-card-gradient rounded-2xl p-5 text-white">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-white/85">
              Balance en carteras
            </p>
            <p className="mt-1 text-[28px] font-bold leading-tight tracking-[-0.03em] tabular-nums">
              {formatDop(totals.balance, { space: true })}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-black/15 px-3 py-2">
                <p className="text-[10.5px] text-white/80">Préstamos</p>
                <p className="mt-0.5 text-sm font-bold tabular-nums">{totals.loans}</p>
              </div>
              <div className="rounded-xl bg-black/15 px-3 py-2">
                <p className="text-[10.5px] text-white/80">Clientes</p>
                <p className="mt-0.5 text-sm font-bold tabular-nums">{totals.clients}</p>
              </div>
            </div>
          </div>
          <p className="mt-3 text-xs text-text-muted">
            Haz clic en cualquier cartera abajo para gestionar asignaciones, clientes y cobros.
          </p>
        </section>
      </div>

      {error ? (
        <section
          className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-state-danger/30 bg-state-danger-bg p-4 text-sm font-semibold text-state-danger"
          role="alert"
        >
          <span>{error}</span>
          <button
            className="h-9 rounded-xl bg-text-primary px-4 text-xs font-semibold text-text-inverse"
            onClick={retry}
            type="button"
          >
            Reintentar
          </button>
        </section>
      ) : null}
      {actionError ? (
        <section className="rounded-[20px] border border-state-danger/30 bg-state-danger-bg p-4 text-sm font-semibold text-state-danger">
          {actionError}
        </section>
      ) : null}

      {loading && portfolios.length === 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3" role="status">
          <span className="sr-only">Cargando carteras...</span>
          {[0, 1, 2].map((row) => (
            <div className="h-52 animate-pulse rounded-[20px] bg-surface-muted-ui" key={row} />
          ))}
        </div>
      ) : portfolios.length === 0 ? (
        <section className="rounded-[20px] border border-dashed border-border-strong-ui bg-card p-10 text-center shadow-card">
          <BriefcaseBusiness className="mx-auto h-8 w-8 text-primary" />
          <h2 className="mt-4 text-lg font-bold">No hay carteras creadas</h2>
          <p className="mt-2 text-sm text-text-secondary">
            Usa “Nueva cartera” para crear tu primer portafolio.
          </p>
          <button
            className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-text-primary px-4 text-sm font-semibold text-text-inverse"
            onClick={() => setCreateOpen(true)}
            type="button"
          >
            <Plus className="h-4 w-4" />
            Nueva cartera
          </button>
        </section>
      ) : (
        <MotionConfig reducedMotion="user">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
            <AnimatePresence initial={false} mode="popLayout">
              {sortedPortfolios.map((portfolio, index) => (
                <PortfolioCard
                  canDelete={user?.role === 'ADMIN'}
                  deleting={deletingId === portfolio.id}
                  index={index}
                  key={portfolio.id}
                  maxBalance={maxBalance}
                  onDelete={() => void handleDelete(portfolio)}
                  portfolio={portfolio}
                />
              ))}
            </AnimatePresence>
          </div>
        </MotionConfig>
      )}
    </main>
  );
}
