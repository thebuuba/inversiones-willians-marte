'use client';

import { Calendar, ChevronLeft, ChevronRight, Printer, Wallet } from 'lucide-react';
import { formatDop, formatSignedDop } from '@/lib/currency';
import { cn } from '@/lib/utils';
import { formatOfficeDate, todayInOffice } from './cash-utils';

interface CashHeroCardProps {
  date: string;
  loading: boolean;
  error: string;
  available: number;
  opening: number;
  income: number;
  expense: number;
  incomeCount: number;
  expenseCount: number;
  onDateChange: (date: string) => void;
  onPreviousDate: () => void;
  onNextDate: () => void;
  onToday: () => void;
  onNewIncome: () => void;
  onNewExpense: () => void;
  onPrint: () => void;
  onRetry: () => void;
}

function HeroStat({ label, value, count, loading, error }: {
  label: string;
  value: number;
  count?: number;
  loading: boolean;
  error: string;
}) {
  return (
    <div className="min-w-0 rounded-2xl border border-white/15 bg-white/12 px-4 py-3">
      <p className="text-xs font-semibold text-white/80">{label}</p>
      {loading ? (
        <span className="mt-2 block h-6 w-24 animate-pulse rounded bg-white/25" />
      ) : (
        <>
          <p className="mt-1 break-words text-lg font-bold tabular-nums text-white">
            {error ? '—' : formatDop(value, { decimals: 2 })}
          </p>
          {count !== undefined && !error && (
            <p className="mt-1 text-[11px] tabular-nums text-white/80">{count} mov.</p>
          )}
        </>
      )}
    </div>
  );
}

export function CashHeroCard({
  date, loading, error, available, opening, income, expense, incomeCount, expenseCount,
  onDateChange, onPreviousDate, onNextDate, onToday, onNewIncome, onNewExpense, onPrint, onRetry,
}: CashHeroCardProps) {
  const net = income - expense;

  return (
    <section aria-busy={loading} className="iwm-collection-hero-gradient relative overflow-hidden rounded-panel p-6 text-white shadow-xl shadow-teal-900/20">
      <span aria-hidden="true" className="pointer-events-none absolute -right-10 -top-16 size-64 rounded-full bg-white/10" />
      <span aria-hidden="true" className="pointer-events-none absolute -bottom-20 right-16 size-44 rounded-full bg-white/10" />

      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight">Caja</h1>
            <div className="flex max-w-full items-center rounded-full bg-white/15 p-1 backdrop-blur-xs">
              <button aria-label="Día anterior" className="flex size-8 shrink-0 items-center justify-center rounded-full hover:bg-white/15" onClick={onPreviousDate} type="button">
                <ChevronLeft aria-hidden="true" className="size-4" />
              </button>
              <label className="flex min-w-0 items-center gap-1.5 px-1">
                <Calendar aria-hidden="true" className="size-4 shrink-0 text-white/80" />
                <input
                  aria-label="Fecha de la caja"
                  className="w-[118px] min-w-0 bg-transparent text-xs font-semibold tabular-nums text-white outline-none [color-scheme:dark] focus-visible:ring-2 focus-visible:ring-white/80"
                  onChange={(event) => { if (event.target.value) onDateChange(event.target.value); }}
                  type="date"
                  value={date}
                />
              </label>
              <button aria-label="Día siguiente" className="flex size-8 shrink-0 items-center justify-center rounded-full hover:bg-white/15" onClick={onNextDate} type="button">
                <ChevronRight aria-hidden="true" className="size-4" />
              </button>
              <button aria-pressed={date === todayInOffice()} className="h-8 shrink-0 rounded-full bg-white/15 px-2.5 text-xs font-bold hover:bg-white/25" onClick={onToday} type="button">Hoy</button>
            </div>
          </div>
          <p className="mt-2 text-xs capitalize text-white/80">{formatOfficeDate(date)}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button className="rounded-full bg-white px-4 py-2.5 text-xs font-bold text-primary shadow-sm transition hover:bg-white/90 dark:text-brand-800" onClick={onNewIncome} type="button">+ Entrada</button>
          <button className="rounded-full border border-white/25 bg-white/15 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-white/25" onClick={onNewExpense} type="button">− Salida</button>
          <button className="inline-flex items-center gap-2 rounded-full bg-white/12 px-3.5 py-2.5 text-xs font-semibold text-white transition hover:bg-white/22 disabled:cursor-not-allowed disabled:opacity-50" disabled={loading || Boolean(error)} onClick={onPrint} type="button">
            <Printer aria-hidden="true" className="size-4" />Imprimir cierre
          </button>
        </div>
      </div>

      <div className="relative mt-6 grid grid-cols-1 items-end gap-5 border-t border-white/15 pt-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1.8fr)]">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-semibold text-white/90"><Wallet aria-hidden="true" className="size-4" />Saldo disponible en caja</p>
          {loading ? (
            <div className="mt-3 space-y-3" role="status">
              <span className="sr-only">Cargando saldo de caja...</span>
              <span className="block h-10 w-52 animate-pulse rounded-xl bg-white/25" />
              <span className="block h-6 w-36 animate-pulse rounded-full bg-white/25" />
            </div>
          ) : error ? (
            <div className="mt-3 text-sm" role="alert">
              <p>{error}</p>
              <button className="mt-2 rounded-full bg-white/15 px-3 py-2 font-semibold hover:bg-white/25" onClick={onRetry} type="button">Reintentar</button>
            </div>
          ) : (
            <>
              <p className="mt-2 break-words text-4xl font-extrabold tracking-tight tabular-nums text-white">{formatDop(available, { decimals: 2 })}</p>
              <span className={cn('mt-3 inline-flex rounded-full border border-white/15 px-3 py-1 text-xs font-semibold tabular-nums text-white', net < 0 ? 'bg-rose-400/20' : net > 0 ? 'bg-emerald-300/20' : 'bg-white/12')}>
                {net === 0 ? 'Sin variación hoy' : `${formatSignedDop(Math.abs(net), { decimals: 2, negative: net < 0 })} hoy`}
              </span>
            </>
          )}
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
          <HeroStat label="Apertura" value={opening} loading={loading} error={error} />
          <HeroStat label="Entradas" value={income} count={incomeCount} loading={loading} error={error} />
          <HeroStat label="Salidas" value={expense} count={expenseCount} loading={loading} error={error} />
        </div>
      </div>
    </section>
  );
}
