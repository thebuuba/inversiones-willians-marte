'use client';

import { Calendar, ChevronLeft, ChevronRight, Plus, Wallet } from 'lucide-react';
import { formatDop } from '@/lib/currency';
import { cn } from '@/lib/utils';
import { formatOfficeDate, todayInOffice } from './cash-utils';

interface CashHeroCardProps {
  date: string;
  loading: boolean;
  available: number;
  opening: number;
  income: number;
  expense: number;
  onDateChange: (date: string) => void;
  onPreviousDate: () => void;
  onNextDate: () => void;
  onToday: () => void;
  onNewMovement: () => void;
}

function HeroStat({ label, value, loading }: { label: string; value: string; loading: boolean }) {
  return (
    <div className="min-w-0 rounded-2xl border border-white/15 bg-white/12 px-3.5 py-2.5 backdrop-blur-xs">
      <p className="truncate text-[10.5px] font-semibold uppercase tracking-[0.06em] text-white/80">
        {label}
      </p>
      {loading ? (
        <span className="mt-1 block h-4 w-16 animate-pulse rounded bg-white/25" />
      ) : (
        <p className="mt-0.5 truncate text-[13px] font-bold tabular-nums text-white">{value}</p>
      )}
    </div>
  );
}

export function CashHeroCard({
  date,
  loading,
  available,
  opening,
  income,
  expense,
  onDateChange,
  onPreviousDate,
  onNextDate,
  onToday,
  onNewMovement,
}: CashHeroCardProps) {
  const isToday = date === todayInOffice();
  const availableLabel =
    available < 0 ? `−${formatDop(Math.abs(available))}` : formatDop(available);

  return (
    <section className="iwm-collection-hero-gradient relative flex flex-col overflow-hidden rounded-panel p-6 text-white shadow-xl shadow-teal-900/20 xl:col-span-7">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -top-16 h-64 w-64 rounded-full bg-white/10"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-20 right-16 h-44 w-44 rounded-full bg-white/10"
      />
      <div className="relative flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-[-0.02em] text-white">Caja</h1>
          <p className="mt-1 text-xs capitalize text-white/80">{formatOfficeDate(date)}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex h-9 items-center rounded-full border border-white/20 bg-white/15 text-white backdrop-blur-xs">
            <button
              aria-label="Día anterior"
              className="flex h-9 w-9 items-center justify-center rounded-full transition hover:bg-white/15"
              onClick={onPreviousDate}
              title="Día anterior"
              type="button"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <label className="flex h-9 items-center gap-1.5 px-2">
              <Calendar className="h-4 w-4 text-white/80" />
              <input
                aria-label="Fecha de la caja"
                className="w-[118px] bg-transparent text-xs font-semibold text-white outline-none tabular-nums [color-scheme:dark] focus-visible:ring-2 focus-visible:ring-white/80"
                onChange={(event) => {
                  if (event.target.value) onDateChange(event.target.value);
                }}
                type="date"
                value={date}
              />
            </label>
            <button
              aria-label="Día siguiente"
              className="flex h-9 w-9 items-center justify-center rounded-full transition hover:bg-white/15"
              onClick={onNextDate}
              title="Día siguiente"
              type="button"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <button
            aria-pressed={isToday}
            className={cn(
              'h-9 rounded-full px-3 text-xs font-semibold backdrop-blur-xs transition',
              isToday ? 'bg-white text-primary' : 'bg-white/15 text-white hover:bg-white/25',
            )}
            onClick={onToday}
            type="button"
          >
            Hoy
          </button>
          <button
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-bold text-primary shadow-sm transition hover:bg-white/90"
            onClick={onNewMovement}
            type="button"
          >
            <Plus className="h-4 w-4" />
            Movimiento
          </button>
        </div>
      </div>

      <div className="relative mt-8 flex flex-1 flex-col">
        <div className="flex items-center gap-2 text-xs font-semibold text-white/90">
          <Wallet className="h-4 w-4" />
          Saldo disponible del día
        </div>
        {loading ? (
          <span className="mt-3 block h-9 w-52 animate-pulse rounded-xl bg-white/25" />
        ) : (
          <p className="mt-2 break-words text-[32px] font-bold leading-none tracking-[-0.03em] text-white tabular-nums sm:text-[36px]">
            {availableLabel}
          </p>
        )}
        <p className="mt-2 text-xs font-medium text-white/85">
          Apertura + entradas − salidas del día
        </p>

        <div className="mt-5 grid grid-cols-3 gap-2.5 border-t border-white/15 pt-5">
          <HeroStat label="Apertura" loading={loading} value={formatDop(opening)} />
          <HeroStat label="Entradas (+)" loading={loading} value={formatDop(income)} />
          <HeroStat label="Salidas (−)" loading={loading} value={formatDop(expense)} />
        </div>
      </div>
    </section>
  );
}
