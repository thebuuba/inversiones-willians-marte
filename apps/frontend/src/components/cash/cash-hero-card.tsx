'use client';

import { Calendar, ChevronLeft, ChevronRight, Minus, Plus, Printer, Wallet } from 'lucide-react';
import { formatDop, formatSignedDop } from '@/lib/currency';
import { cn } from '@/lib/utils';
import { HeroSkeletonBone } from '@/components/ui/polymet-skeleton';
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

function HeroStat({ label, value, count, subtitle, loading, error }: {
  label: string;
  value: number;
  count?: number;
  subtitle?: string;
  loading: boolean;
  error: string;
}) {
  return (
    <div className="flex h-full min-w-0 flex-col justify-between rounded-2xl border border-white/15 bg-white/12 px-4 py-3">
      <p className="text-xs font-semibold text-white/80">{label}</p>
      {loading ? (
        <HeroSkeletonBone className="mt-2 h-6 w-24 rounded" />
      ) : (
        <>
          <p className="mt-1 break-words text-lg font-bold tabular-nums text-white">
            {error ? '—' : formatDop(value, { decimals: 2 })}
          </p>
          {!error && (count !== undefined || subtitle) && (
            <p className="mt-1 text-[11px] tabular-nums text-white/80">{count !== undefined ? `${count} mov.` : subtitle}</p>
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
    <section aria-busy={loading} className="iwm-collection-hero-gradient relative overflow-hidden rounded-panel p-5 text-white shadow-xl shadow-teal-900/20">
      <span aria-hidden="true" className="pointer-events-none absolute -right-24 -top-32 size-64 rounded-full bg-white/[0.06] blur-2xl" />
      <span aria-hidden="true" className="pointer-events-none absolute -bottom-32 right-16 size-44 rounded-full bg-white/[0.06] blur-2xl" />

      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight">Caja</h1>
            <div className="inline-flex items-center gap-0.5 rounded-full bg-white/15 p-1 ring-1 ring-white/15 backdrop-blur-xs">
              <button aria-label="Día anterior" className="flex size-8 shrink-0 items-center justify-center rounded-full hover:bg-white/15" onClick={onPreviousDate} type="button">
                <ChevronLeft aria-hidden="true" className="size-4" />
              </button>
              <label className="relative flex items-center gap-1.5 px-2">
                <Calendar aria-hidden="true" className="pointer-events-none size-3.5 shrink-0 text-white/85" />
                <input
                  aria-label="Fecha de la caja"
                  className="w-[88px] cursor-pointer bg-transparent text-xs font-semibold tabular-nums text-white outline-none [color-scheme:dark] focus-visible:ring-2 focus-visible:ring-white/80 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0"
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
          <button className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-bold text-primary shadow-sm transition hover:bg-white/95 dark:text-brand-800" onClick={onNewIncome} type="button">
            <Plus aria-hidden="true" className="size-3.5 stroke-[2.5]" />Entrada
          </button>
          <button className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/18 px-4 text-xs font-bold text-white ring-1 ring-white/25 backdrop-blur-xs transition hover:bg-white/28" onClick={onNewExpense} type="button">
            <Minus aria-hidden="true" className="size-3.5 stroke-[2.5]" />Salida
          </button>
          <button className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/10 px-4 text-xs font-bold text-white/95 ring-1 ring-white/15 transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-50" disabled={loading || Boolean(error)} onClick={onPrint} type="button">
            <Printer aria-hidden="true" className="size-3.5" />Imprimir cierre
          </button>
        </div>
      </div>

      <div className="relative mt-4 grid grid-cols-1 items-end gap-5 border-t border-white/15 pt-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1.8fr)]">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-semibold text-white/90"><Wallet aria-hidden="true" className="size-4" />Saldo disponible en caja</p>
          {loading ? (
            <div className="mt-3 space-y-3" role="status">
              <span className="sr-only">Cargando saldo de caja...</span>
              <HeroSkeletonBone className="h-10 w-52 rounded-xl" />
              <HeroSkeletonBone className="h-6 w-36 rounded-full" />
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
          <HeroStat label="Apertura" subtitle="Saldo inicial" value={opening} loading={loading} error={error} />
          <HeroStat label="Entradas" value={income} count={incomeCount} loading={loading} error={error} />
          <HeroStat label="Salidas" value={expense} count={expenseCount} loading={loading} error={error} />
        </div>
      </div>
    </section>
  );
}
