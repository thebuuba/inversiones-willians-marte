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
import { PanelHeader } from '@/components/ui/panel-header';

const statusLabels: Record<string, { label: string; color: string }> = {
  CURRENT: { label: 'Al día', color: '#82C944' },
  PENDING: { label: 'Por vencer', color: '#E3DF4E' },
  LATE: { label: 'Atrasados', color: '#F5A25D' },
  EXPIRED: { label: 'Vencidos', color: '#E5484D' },
  PAID: { label: 'Pagados', color: '#0F766E' },
  WRITTEN_OFF: { label: 'Castigados', color: '#94A3B8' },
};

const agingColors = ['#E3DF4E', '#F5C451', '#F5A25D', '#F07C4A', '#EA584C', '#DC2626'];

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
    <div className="min-h-screen w-full space-y-4 bg-page px-4 pb-10 pt-2 text-text-primary sm:px-6">
      <PanelHeader
        eyebrow="Analítica financiera"
        title="Reportes de cartera"
        description="Balance consolidado, recuperación mensual, antigüedad de mora e ingresos diarios."
        actions={
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-text-primary px-4 text-xs font-semibold text-text-inverse transition hover:opacity-90 print:hidden"
          >
            <Printer className="h-4 w-4" />
            Imprimir reporte
          </button>
        }
      />

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-danger/30 bg-danger-bg px-5 py-3.5 text-sm font-medium text-danger"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            {error}
          </span>
          <button
            type="button"
            onClick={retry}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-danger px-3 text-xs font-semibold text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reintentar
          </button>
        </div>
      ) : null}

      {loading && !overview ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-busy="true">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-[20px] border border-border-soft bg-card"
            />
          ))}
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              {
                label: 'Saldo cartera activa',
                value: money(portfolioBalance),
                sub: `${overview?.dashboard.activeLoans ?? 0} préstamos activos`,
                icon: Landmark,
              },
              {
                label: 'Capital en mora',
                value: money(overdue),
                sub: `${aging.reduce((s, b) => s + b.count, 0)} préstamos con atraso`,
                icon: AlertTriangle,
              },
              {
                label: 'Cobrado (12m)',
                value: money(collected12m),
                sub: `Últimos 30d: ${money(collected30d)}`,
                icon: CheckCircle2,
              },
              {
                label: 'Capital vigente sano',
                value: money(healthyCapital),
                sub: `${healthyPct}% libre de mora`,
                icon: ShieldCheck,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Card key={item.label} className="p-5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-medium text-text-muted">{item.label}</p>
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-surface-subtle text-text-primary">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </div>
                  <p className="mt-2 text-[22px] font-bold tracking-[-0.025em] text-text-primary tabular-nums">
                    {item.value}
                  </p>
                  <p className="mt-1 text-xs text-text-secondary tabular-nums">{item.sub}</p>
                </Card>
              );
            })}
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <Card className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-[15px] font-semibold text-text-primary">
                    Recuperación mensual (12m)
                  </h2>
                  <p className="text-xs text-text-muted">Cobrado vs esperado por mes</p>
                </div>
                <BarChart3 className="h-4 w-4 text-text-muted" aria-hidden="true" />
              </div>
              <div className="h-[220px] w-full">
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
                    <Bar dataKey="collected" fill="#82C944" radius={[6, 6, 3, 3]} maxBarSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5">
              <div className="mb-3">
                <h2 className="text-[15px] font-semibold text-text-primary">
                  Mora por antigüedad (Aging)
                </h2>
                <p className="text-xs text-text-muted">Monto vencido por tramo de atraso</p>
              </div>
              <div className="h-[220px] w-full">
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
              </div>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-5">
              <h2 className="mb-3 text-[15px] font-semibold text-text-primary">
                Estado de cartera
              </h2>
              <div className="divide-y divide-border-soft">
                {(overview?.portfolio ?? []).map((group) => {
                  const info = statusLabels[group.status] ?? {
                    label: group.status,
                    color: '#94A3B8',
                  };
                  return (
                    <div key={group.status} className="flex items-center justify-between py-2.5 text-sm">
                      <span className="flex items-center gap-2 font-medium text-text-primary">
                        <span
                          className="h-2.5 w-2.5 rounded-[3px]"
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

            <Card className="p-5">
              <h2 className="mb-3 text-[15px] font-semibold text-text-primary">
                Desglose de mora por tramo
              </h2>
              <div className="divide-y divide-border-soft">
                {aging.map((bucket) => (
                  <div key={bucket.label} className="flex items-center justify-between py-2.5 text-sm">
                    <span className="text-text-secondary">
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

          <Card className="overflow-hidden">
            <div className="border-b border-border-soft px-5 py-4">
              <h2 className="text-[15px] font-semibold text-text-primary">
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
      )}
    </div>
  );
}
