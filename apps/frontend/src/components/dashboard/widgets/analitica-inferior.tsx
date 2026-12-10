'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Briefcase, Plus } from 'lucide-react';
import type { PortfolioGroup } from '@/lib/api/dashboard';
import type { PortfolioItem } from '@/lib/api/portfolios';
import { BentoCard, SERIES, Skeleton, money } from './bento-ui';

const statusMeta: Record<string, { label: string; color: string }> = {
  CURRENT: { label: 'Al día', color: SERIES.lime },
  PENDING: { label: 'Por vencer', color: SERIES.interest },
  LATE: { label: 'Atrasados', color: SERIES.outflow },
  EXPIRED: { label: 'Vencidos', color: SERIES.danger },
  PAID: { label: 'Pagados', color: '#0F766E' },
  WRITTEN_OFF: { label: 'Castigados', color: SERIES.slate },
};

const statusOrder = ['CURRENT', 'PENDING', 'LATE', 'EXPIRED', 'PAID', 'WRITTEN_OFF'];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function arcSegment(cx: number, cy: number, r: number, startDeg: number, endDeg: number) {
  const start = polarToCartesian(cx, cy, r, startDeg);
  const end = polarToCartesian(cx, cy, r, endDeg);
  return `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} A ${r} ${r} 0 0 1 ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
}

export function ComposicionCartera({
  loading,
  portfolio,
  portfolioBalance,
  totalLoans,
}: {
  loading: boolean;
  portfolio: PortfolioGroup[];
  portfolioBalance: number;
  totalLoans: number;
}) {
  const [mode, setMode] = useState<'count' | 'balance'>('count');

  const ordered = [...portfolio]
    .filter((g) => (mode === 'balance' ? g.balance > 0 : g.count > 0))
    .sort((a, b) => statusOrder.indexOf(a.status) - statusOrder.indexOf(b.status));

  const denom = ordered.reduce((s, g) => s + (mode === 'balance' ? g.balance : g.count), 0);

  return (
    <BentoCard className="flex flex-col justify-between p-5">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-text-primary">
              Composición
            </h2>
            <p className="mt-0.5 text-xs text-text-muted">Distribución por estado</p>
          </div>
          <div className="inline-flex rounded-full bg-surface-subtle p-0.5 text-[10.5px] font-semibold">
            <button
              type="button"
              onClick={() => setMode('count')}
              className={`rounded-full px-2 py-0.5 transition ${
                mode === 'count' ? 'bg-card text-text-primary shadow-card' : 'text-text-muted'
              }`}
            >
              #
            </button>
            <button
              type="button"
              onClick={() => setMode('balance')}
              className={`rounded-full px-2 py-0.5 transition ${
                mode === 'balance' ? 'bg-card text-text-primary shadow-card' : 'text-text-muted'
              }`}
            >
              RD$
            </button>
          </div>
        </div>

        {loading ? (
          <Skeleton className="mt-3 h-7 w-28" />
        ) : (
          <p className="mt-3 text-[22px] font-bold tracking-[-0.025em] text-text-primary tabular-nums">
            {mode === 'balance' ? money(portfolioBalance) : `${totalLoans} préstamos`}
          </p>
        )}

        {/* Segmented pill bar (ACRU Cost analysis style) */}
        <div className="mt-3 flex h-5 w-full gap-1">
          {loading ? (
            <Skeleton className="h-full w-full" />
          ) : ordered.length === 0 ? (
            <div className="h-full w-full rounded-md bg-chart-muted" />
          ) : (
            ordered.map((g) => {
              const val = mode === 'balance' ? g.balance : g.count;
              const pct = denom > 0 ? Math.max(8, (val / denom) * 100) : 0;
              return (
                <div
                  key={g.status}
                  className="h-full rounded-[6px] transition-all"
                  style={{
                    width: `${pct}%`,
                    background: statusMeta[g.status]?.color ?? SERIES.slate,
                  }}
                />
              );
            })
          )}
        </div>

        <div className="mt-4 space-y-2">
          {ordered.slice(0, 5).map((g) => {
            const info = statusMeta[g.status] ?? { label: g.status, color: SERIES.slate };
            const val = mode === 'balance' ? g.balance : g.count;
            const pct = denom > 0 ? Math.round((val / denom) * 100) : 0;
            return (
              <div key={g.status} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-text-secondary">
                  <span className="h-2 w-2 rounded-[3px]" style={{ background: info.color }} />
                  <span className="font-medium text-text-primary">{info.label}</span>
                </span>
                <span className="font-semibold text-text-primary tabular-nums">
                  {pct}%{' '}
                  <span className="font-normal text-text-muted">
                    ({mode === 'balance' ? money(g.balance) : g.count})
                  </span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </BentoCard>
  );
}

export function SaludCartera({
  loading,
  healthyCapital,
  healthyPct,
  overdue,
}: {
  loading: boolean;
  healthyCapital: number;
  healthyPct: number;
  overdue: number;
}) {
  const segments = 12;
  const filled = Math.round((healthyPct / 100) * segments);
  const startAngle = 186;
  const totalSweep = 168;
  const gapDeg = 3.2;
  const stepDeg = (totalSweep - gapDeg * (segments - 1)) / segments;

  return (
    <BentoCard className="flex flex-col justify-between p-5">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-text-primary">
              Salud de cartera
            </h2>
            <p className="mt-0.5 text-xs text-text-muted">Capital vigente vs mora</p>
          </div>
          <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary tabular-nums">
            {healthyPct}%
          </span>
        </div>

        {loading ? (
          <Skeleton className="mt-3 h-7 w-32" />
        ) : (
          <p className="mt-3 text-[22px] font-bold tracking-[-0.025em] text-text-primary tabular-nums">
            {money(healthyCapital)}
          </p>
        )}

        <div className="relative mx-auto mt-3 flex w-full max-w-[205px] flex-col items-center">
          <svg viewBox="0 0 220 122" className="h-[112px] w-full overflow-visible" aria-hidden="true">
            {Array.from({ length: segments }).map((_, index) => {
              const a0 = startAngle + index * (stepDeg + gapDeg);
              const a1 = a0 + stepDeg;
              const isHealthy = index < filled;
              const color = isHealthy
                ? index < 3
                  ? SERIES.interest
                  : SERIES.lime
                : overdue > 0
                  ? 'rgba(245, 162, 93, 0.35)'
                  : 'var(--chart-muted)';
              return (
                <path
                  key={index}
                  d={arcSegment(110, 108, 84, a0, a1)}
                  fill="none"
                  stroke={color}
                  strokeWidth={17}
                  strokeLinecap="butt"
                />
              );
            })}
          </svg>
          <div className="-mt-11 text-center">
            <p className="text-[26px] font-bold leading-none tracking-[-0.03em] text-text-primary tabular-nums">
              {healthyPct}%
            </p>
            <p className="mt-1 text-[11px] text-text-muted">Capital sin vencer</p>
          </div>
        </div>
      </div>

      <p className="mt-3 text-center text-[11px] text-text-muted tabular-nums">
        En mora actual: <span className="font-semibold text-chart-outflow">{money(overdue)}</span>
      </p>
    </BentoCard>
  );
}

export function SeguimientoCartera({
  loading,
  portfolios,
}: {
  loading: boolean;
  portfolios: PortfolioItem[];
}) {
  const sorted = [...portfolios].sort(
    (a, b) => (b.totals?.balance ?? 0) - (a.totals?.balance ?? 0) || b._count.loans - a._count.loans,
  );
  const maxBalance = Math.max(...sorted.map((p) => p.totals?.balance ?? 0), 1);

  return (
    <BentoCard className="flex flex-col justify-between p-5">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-text-primary">
              Carteras
            </h2>
            <p className="mt-0.5 text-xs text-text-muted">Saldo por portafolio</p>
          </div>
          <Link
            href="/carteras"
            className="inline-flex h-7 items-center gap-1 rounded-full border border-border-soft bg-surface-subtle px-2.5 text-[11px] font-semibold text-text-primary transition hover:bg-card"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            Nueva
          </Link>
        </div>

        <div className="mt-4 space-y-3.5">
          {loading ? (
            Array.from({ length: 3 }).map((_, idx) => <Skeleton key={idx} className="h-11 w-full" />)
          ) : sorted.length === 0 ? (
            <p className="py-8 text-center text-xs text-text-muted">Sin carteras creadas.</p>
          ) : (
            sorted.slice(0, 4).map((item) => {
              const bal = item.totals?.balance ?? 0;
              const pct = bal > 0 ? Math.max(10, (bal / maxBalance) * 100) : 0;
              return (
                <Link
                  key={item.id}
                  href={`/carteras/${item.id}`}
                  className="block rounded-xl transition hover:opacity-85"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-subtle">
                        <Briefcase
                          className="h-3.5 w-3.5"
                          style={{ color: item.color || SERIES.limeDark }}
                          aria-hidden="true"
                        />
                      </span>
                      <span className="truncate font-semibold text-text-primary">{item.name}</span>
                    </span>
                    <span className="shrink-0 font-bold text-text-primary tabular-nums">
                      {money(bal)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 pl-9">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-subtle">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${pct}%`,
                          background: item.color || SERIES.lime,
                        }}
                      />
                    </div>
                    <span className="text-[10.5px] text-text-muted tabular-nums">
                      {item._count.loans}
                    </span>
                  </div>
                </Link>
              );
            })
          )}
        </div>
      </div>

      <Link
        href="/carteras"
        className="mt-4 block text-center text-xs font-semibold text-primary hover:underline"
      >
        Ver todas las carteras
      </Link>
    </BentoCard>
  );
}
