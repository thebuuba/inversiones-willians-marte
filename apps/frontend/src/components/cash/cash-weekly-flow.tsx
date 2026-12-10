'use client';

import { useEffect, useState } from 'react';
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
import type { CashLedgerDay } from '@/lib/api/cash';
import { getCashLedger } from '@/lib/api/cash';
import { formatDop } from '@/lib/currency';
import { cn } from '@/lib/utils';
import { getCashWeekDates } from './cash-ledger.helpers';
import { BentoCard, Skeleton } from './cash-bento';
import { compactMoney, dayNumber, formatOfficeDate } from './cash-utils';

const DAY_LABELS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

interface WeekDatum {
  date: string;
  day: string;
  income: number;
  expense: number;
  active: boolean;
}

interface CashWeeklyFlowProps {
  date: string;
  ledger: CashLedgerDay;
  ledgerError: string;
  onSelectDate: (date: string) => void;
}

function WeekTooltip({
  active,
  label,
  payload,
}: {
  active?: boolean;
  label?: string;
  payload?: ReadonlyArray<{ payload?: WeekDatum }>;
}) {
  if (!active || !payload?.length) return null;
  const datum = payload[0]?.payload;
  if (!datum) return null;

  return (
    <div className="rounded-xl border border-border-soft bg-card px-3 py-2 shadow-[0_10px_28px_rgba(16,24,40,0.10)]">
      <p className="text-[11px] font-semibold capitalize text-text-muted">
        {formatOfficeDate(datum.date) || label}
      </p>
      <div className="mt-1.5 space-y-1">
        <div className="flex items-center justify-between gap-4 text-xs">
          <span className="flex items-center gap-1.5 text-text-secondary">
            <span className="h-2 w-2 rounded-full bg-accent-lime" />
            Entradas
          </span>
          <span className="font-semibold text-text-primary tabular-nums">
            {formatDop(datum.income)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 text-xs">
          <span className="flex items-center gap-1.5 text-text-secondary">
            <span className="h-2 w-2 rounded-full bg-chart-outflow" />
            Salidas
          </span>
          <span className="font-semibold text-text-primary tabular-nums">
            {formatDop(datum.expense)}
          </span>
        </div>
      </div>
    </div>
  );
}

export function CashWeeklyFlow({
  date,
  ledger,
  ledgerError,
  onSelectDate,
}: CashWeeklyFlowProps) {
  const [days, setDays] = useState<CashLedgerDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setLoading(true);
      setError('');
      setDays([]);
      if (ledger.date !== date) return;
      void Promise.all(
        getCashWeekDates(date).map((day) => (day === date ? ledger : getCashLedger(day))),
      )
        .then((result) => {
          if (active) setDays(result);
        })
        .catch(() => {
          if (active) setError('No se pudo cargar el flujo de los últimos 7 días.');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    });
    return () => {
      active = false;
    };
  }, [date, ledger]);

  const data: WeekDatum[] = days.map((day, index) => ({
    date: day.date,
    day: DAY_LABELS[index] ?? '',
    income: day.totals.income,
    expense: day.totals.expense,
    active: day.date === date,
  }));
  const hasMovements = data.some((day) => day.income > 0 || day.expense > 0);
  const failed = Boolean(ledgerError || error);

  return (
    <BentoCard className="flex flex-col p-5 xl:col-span-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-text-primary">
            Flujo de los últimos 7 días
          </h2>
          <p className="mt-0.5 text-xs text-text-muted">Toca un día para abrir su caja</p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-text-secondary">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-accent-lime" />
            Entradas
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-chart-outflow" />
            Salidas
          </span>
        </div>
      </div>

      {failed ? (
        <div className="flex h-[232px] flex-col items-center justify-center gap-1 text-center">
          <p className="text-sm font-medium text-state-danger" role="alert">
            No se pudo cargar el flujo semanal.
          </p>
        </div>
      ) : loading ? (
        <div className="mt-4" role="status">
          <span className="sr-only">Cargando flujo semanal...</span>
          <Skeleton className="h-[190px] w-full" />
          <div className="mt-2 grid grid-cols-7 gap-1">
            {DAY_LABELS.map((day) => (
              <Skeleton className="h-9 w-full" key={day} />
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="mt-3 h-[190px] min-w-0">
            <ResponsiveContainer
              width="100%"
              height="100%"
              minWidth={0}
              initialDimension={{ width: 320, height: 190 }}
            >
              <BarChart
                accessibilityLayer
                barGap={4}
                data={data}
                margin={{ top: 8, right: 0, bottom: 0, left: 0 }}
              >
                <CartesianGrid stroke="var(--color-border-soft)" vertical={false} />
                <XAxis
                  axisLine={false}
                  dataKey="day"
                  interval={0}
                  tick={{ fill: 'var(--color-text-muted)', fontSize: 11 }}
                  tickLine={false}
                />
                <YAxis
                  axisLine={false}
                  domain={[0, (maximum: number) => Math.max(maximum, 1000)]}
                  ticks={hasMovements ? undefined : [0, 500, 1000]}
                  tick={{ fill: 'var(--color-text-muted)', fontSize: 10 }}
                  tickFormatter={(value) => compactMoney(Number(value))}
                  tickLine={false}
                  width={52}
                />
                <Tooltip content={<WeekTooltip />} cursor={{ fill: 'var(--color-surface-subtle)' }} />
                <Bar
                  dataKey="income"
                  maxBarSize={16}
                  name="Entradas"
                  onClick={(entry) => {
                    const payload = entry?.payload as WeekDatum | undefined;
                    if (payload?.date) onSelectDate(payload.date);
                  }}
                  radius={[6, 6, 6, 6]}
                >
                  {data.map((day) => (
                    <Cell
                      fill="var(--color-accent-lime)"
                      fillOpacity={day.active ? 1 : 0.45}
                      key={`in-${day.date}`}
                    />
                  ))}
                </Bar>
                <Bar
                  dataKey="expense"
                  maxBarSize={16}
                  name="Salidas"
                  onClick={(entry) => {
                    const payload = entry?.payload as WeekDatum | undefined;
                    if (payload?.date) onSelectDate(payload.date);
                  }}
                  radius={[6, 6, 6, 6]}
                >
                  {data.map((day) => (
                    <Cell
                      fill="var(--color-chart-outflow)"
                      fillOpacity={day.active ? 1 : 0.45}
                      key={`out-${day.date}`}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-2 grid grid-cols-7 gap-1">
            {data.map((day) => (
              <button
                aria-pressed={day.active}
                className={cn(
                  'flex flex-col items-center rounded-xl px-1 py-1.5 text-[10.5px] font-semibold transition',
                  day.active
                    ? 'bg-text-primary text-text-inverse'
                    : 'bg-surface-subtle text-text-secondary hover:bg-surface-muted-ui hover:text-text-primary',
                )}
                key={day.date}
                onClick={() => onSelectDate(day.date)}
                type="button"
              >
                <span>{day.day}</span>
                <span className="tabular-nums">{dayNumber(day.date)}</span>
              </button>
            ))}
          </div>

          {!hasMovements && (
            <p className="mt-2 text-center text-xs text-text-muted">
              No hay movimientos de caja esta semana.
            </p>
          )}

          <table className="sr-only">
            <caption>Ingresos y egresos de la semana de la fecha seleccionada</caption>
            <thead>
              <tr>
                <th scope="col">Fecha</th>
                <th scope="col">Ingresos</th>
                <th scope="col">Egresos</th>
              </tr>
            </thead>
            <tbody>
              {data.map((day) => (
                <tr key={day.date}>
                  <th scope="row">{day.date}</th>
                  <td>{formatDop(day.income)}</td>
                  <td>{formatDop(day.expense)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </BentoCard>
  );
}
