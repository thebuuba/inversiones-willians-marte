'use client';

import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Landmark,
  Printer,
  RefreshCw,
  ShieldCheck,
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
import { getDashboardOverview } from '@/lib/api/dashboard';
import { useClientCache } from '@/lib/use-client-cache';
import { formatDop } from '@/lib/currency';
import { Card } from '@/components/ui/card';
import { ScaledMoney } from '@/components/dashboard/widgets/polymet-analytics';

const statusLabels: Record<string, { label: string; color: string }> = {
  CURRENT: { label: 'Al día', color: 'var(--state-success)' },
  PENDING: { label: 'Por vencer', color: 'var(--state-warning)' },
  LATE: { label: 'Atrasados', color: 'var(--state-warning-dot)' },
  EXPIRED: { label: 'Vencidos', color: 'var(--state-danger)' },
  PAID: { label: 'Pagados', color: 'var(--primary)' },
  WRITTEN_OFF: { label: 'Castigados', color: 'var(--text-muted)' },
};

const agingColors = [
  'var(--state-warning-dot)',
  'var(--chart-interest)',
  'var(--state-warning)',
  'var(--state-danger-dot)',
  'var(--chart-outflow)',
  'var(--state-danger)',
];

function compactMoney(value: number) {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `RD$${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `RD$${Math.round(value / 1_000)}k`;
  return formatDop(value, { decimals: 0 });
}

export default function ReportesPage() {
  const {
    data: overview,
    loading,
    error,
    retry,
  } = useClientCache('dashboard-overview', getDashboardOverview, 60_000);

  const aging = overview?.overdueAging ?? [];
  const overdue = aging.reduce((sum, bucket) => sum + bucket.amount, 0);
  const income = overview?.dailyIncome ?? [];
  const monthly = (overview?.monthlyCollections ?? []).slice(0, 12);
  const collected30d = income.reduce(
    (sum, day) => sum + day.capital + day.interest + day.lateFee,
    0,
  );
  const collected12m = monthly.reduce((sum, m) => sum + m.collected, 0);
  const portfolioBalance = overview?.dashboard.portfolioBalance ?? 0;
  const healthyCapital = Math.max(0, portfolioBalance - overdue);
  const healthyPct =
    portfolioBalance > 0 ? Math.round((healthyCapital / portfolioBalance) * 100) : 100;

  const money = (value: number) => formatDop(value, { decimals: 2 });

  return (
    <div className="min-h-screen w-full space-y-6 bg-page px-4 pb-10 pt-2 text-text-primary sm:px-6">
      <header className="iwm-client-hero-gradient rounded-panel p-6 text-white shadow-xl shadow-teal-900/20">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Reportes</h1>
            <p className="mt-2 text-sm text-white/80">
              Balance, recuperación y salud de tu cartera en un solo lugar.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 print:hidden">
            <button
              type="button"
              onClick={retry}
              disabled={loading}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white/15 px-5 py-3 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/25 disabled:opacity-60"
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              Actualizar
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-bold text-primary shadow-soft transition hover:bg-white/90 print:hidden"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              Imprimir reporte
            </button>
          </div>
        </div>
        <dl className="mt-6 grid gap-5 border-t border-white/20 pt-5 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: 'Balance cartera', value: portfolioBalance, icon: Landmark },
            { label: 'Saludable %', value: healthyPct, icon: ShieldCheck, percentage: true },
            { label: 'Cobrado 30 días', value: collected30d, icon: CheckCircle2 },
            { label: 'Cobrado 12 meses', value: collected12m, icon: BarChart3 },
          ].map(({ label, value, icon: Icon, percentage }) => (
            <div key={label} className="min-w-0">
              <dt className="flex items-center gap-2 text-xs font-medium text-white/80">
                <Icon className="size-4" aria-hidden="true" />
                {label}
              </dt>
              <dd className="mt-2 break-words text-2xl font-bold tracking-tight text-white tabular-nums" aria-busy={loading && !overview}>
                {overview
                  ? percentage ? `${value}%` : <ScaledMoney value={value} decimals={2} />
                  : '—'}
              </dd>
            </div>
          ))}
        </dl>
      </header>

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-panel bg-state-danger-bg px-5 py-4 text-sm font-medium text-state-danger"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            {error}
          </span>
          <button
            type="button"
            onClick={retry}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-state-danger px-4 text-xs font-semibold text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reintentar
          </button>
        </div>
      ) : null}

      {loading && !overview ? (
        <div className="grid gap-6 sm:grid-cols-2" aria-busy="true" role="status" aria-label="Cargando reportes">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-64 animate-pulse rounded-panel bg-card shadow-card"
            />
          ))}
        </div>
      ) : overview ? (
        <>
          <div className="grid gap-6 xl:grid-cols-2">
            <Card className="rounded-panel bg-card p-6 shadow-card">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-[15px] font-bold text-text-primary">
                    Recuperación mensual (12m)
                  </h2>
                  <p className="text-xs text-text-muted">Cobrado vs esperado por mes</p>
                </div>
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                  <BarChart3 className="size-5" aria-hidden="true" />
                </span>
              </div>
              <div className="h-[220px] w-full">
                {monthly.length === 0 ? (
                  <p role="status" className="flex h-full items-center justify-center text-sm text-text-muted">
                    No hay recuperación mensual registrada.
                  </p>
                ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthly} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
                    <CartesianGrid stroke="var(--border-soft)" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                    <YAxis width={60} tickLine={false} axisLine={false} tickFormatter={(v) => compactMoney(Number(v))} tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{ background: 'var(--card)', border: '1px solid var(--border-soft)', borderRadius: 12 }}
                      formatter={(v, n) => [money(Number(v)), n === 'collected' ? 'Cobrado' : 'Esperado']}
                    />
                    <Bar dataKey="expected" fill="var(--chart-muted)" radius={[6, 6, 3, 3]} maxBarSize={22} />
                    <Bar dataKey="collected" fill="var(--primary)" radius={[6, 6, 3, 3]} maxBarSize={22} />
                  </BarChart>
                </ResponsiveContainer>
                )}
              </div>
            </Card>

            <Card className="rounded-panel bg-card p-6 shadow-card">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-bold text-text-primary">
                    Mora por antigüedad
                  </h2>
                  <p className="text-xs text-text-muted">Monto vencido por tramo de atraso</p>
                </div>
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-state-warning-bg text-state-warning">
                  <AlertTriangle className="size-5" aria-hidden="true" />
                </span>
              </div>
              <div className="h-[220px] w-full">
                {aging.length === 0 ? (
                  <p role="status" className="flex h-full items-center justify-center text-sm text-text-muted">
                    No hay mora registrada por antigüedad.
                  </p>
                ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={aging} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
                    <CartesianGrid stroke="var(--border-soft)" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" interval={0} tickLine={false} axisLine={false} tick={{ fill: 'var(--text-muted)', fontSize: 10.5 }} />
                    <YAxis width={60} tickLine={false} axisLine={false} tickFormatter={(v) => compactMoney(Number(v))} tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{ background: 'var(--card)', border: '1px solid var(--border-soft)', borderRadius: 12 }}
                      formatter={(v) => [money(Number(v)), 'Monto vencido']}
                    />
                    <Bar dataKey="amount" radius={[7, 7, 3, 3]} maxBarSize={36}>
                      {aging.map((entry, idx) => (
                        <Cell key={entry.label} fill={agingColors[idx % agingColors.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
                )}
              </div>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="rounded-panel bg-card p-6 shadow-card">
              <h2 className="mb-3 flex items-center gap-3 text-[15px] font-bold text-text-primary">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                  <ShieldCheck className="size-5" aria-hidden="true" />
                </span>
                Estado de cartera
              </h2>
              <div className="divide-y divide-border-soft">
                {!overview.portfolio?.length && (
                  <p role="status" className="py-8 text-center text-sm text-text-muted">No hay préstamos en la cartera.</p>
                )}
                {(overview?.portfolio ?? []).map((group) => {
                  const info = statusLabels[group.status] ?? {
                    label: group.status,
                    color: 'var(--text-muted)',
                  };
                  return (
                    <div key={group.status} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                      <span className="flex items-center gap-2 font-medium text-text-primary">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ background: info.color }}
                        />
                        {info.label}
                      </span>
                      <span className="font-semibold text-text-primary tabular-nums">
                        {group.count} prést. · {money(group.balance)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </Card>

            <Card className="rounded-panel bg-card p-6 shadow-card">
              <h2 className="mb-3 flex items-center gap-3 text-[15px] font-bold text-text-primary">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-state-warning-bg text-state-warning">
                  <AlertTriangle className="size-5" aria-hidden="true" />
                </span>
                Desglose de mora por tramo
              </h2>
              <div className="divide-y divide-border-soft">
                {aging.length === 0 && (
                  <p role="status" className="py-8 text-center text-sm text-text-muted">No hay tramos de mora para mostrar.</p>
                )}
                {aging.map((bucket) => (
                  <div key={bucket.label} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <span className="text-text-secondary tabular-nums">
                      <strong className="font-semibold text-text-primary">{bucket.label}</strong> ·{' '}
                      {bucket.count} {bucket.count === 1 ? 'préstamo' : 'préstamos'}
                    </span>
                    <strong className="font-semibold text-text-primary tabular-nums">
                      {money(bucket.amount)}
                    </strong>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <Card className="overflow-hidden rounded-panel bg-card shadow-card">
            <div className="border-b border-border-soft px-5 py-4">
              <h2 className="flex items-center gap-3 text-[15px] font-bold text-text-primary">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                  <Landmark className="size-5" aria-hidden="true" />
                </span>
                Ingresos diarios (últimos 30 días)
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead className="bg-surface-subtle text-xs font-semibold text-text-muted">
                  <tr>
                    <th className="px-5 py-3">Fecha</th>
                    <th className="px-5 py-3 text-right">Capital</th>
                    <th className="px-5 py-3 text-right">Interés</th>
                    <th className="px-5 py-3 text-right">Mora</th>
                    <th className="px-5 py-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-soft tabular-nums">
                  {income.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-5 py-10 text-center text-text-muted">
                        No hay ingresos diarios registrados en este período.
                      </td>
                    </tr>
                  )}
                  {income.map((day) => {
                    const rowTotal = day.capital + day.interest + day.lateFee;
                    return (
                      <tr key={day.date} className="hover:bg-surface-subtle/60">
                        <td className="px-5 py-2.5 font-medium text-text-primary">{day.label}</td>
                        <td className="px-5 py-2.5 text-right">{money(day.capital)}</td>
                        <td className="px-5 py-2.5 text-right">{money(day.interest)}</td>
                        <td className="px-5 py-2.5 text-right">{money(day.lateFee)}</td>
                        <td className="px-5 py-2.5 text-right font-semibold">{money(rowTotal)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      ) : (
        <Card className="rounded-panel bg-card p-6 text-sm text-text-muted shadow-card">
          No hay datos del reporte disponibles. Usa Actualizar para volver a consultar.
        </Card>
      )}
    </div>
  );
}
