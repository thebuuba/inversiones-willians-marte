'use client';

import { Calendar, ChevronLeft, ChevronRight, Plus, Wallet } from 'lucide-react';
import { formatDop } from '@/lib/currency';
import { cn } from '@/lib/utils';
import { BentoCard } from './cash-bento';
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

function HeroStat({
  label,
  value,
  loading,
}: {
  label: string;
  value: string;
  loading: boolean;
}) {
  return (
    <div className="min-w-0 rounded-xl bg-black/15 px-3 py-2">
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
  const availableLabel = available < 0 ? `−${formatDop(Math.abs(available))}` : formatDop(available);

  return (
    <BentoCard className="flex flex-col p-5 xl:col-span-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
            Tesorería
          </p>
          <h1 className="mt-1 text-[22px] font-bold tracking-[-0.02em] text-text-primary">
            Mesa de caja
          </h1>
          <p className="mt-0.5 text-xs capitalize text-text-muted">{formatOfficeDate(date)}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex h-9 items-center rounded-xl border border-border-strong-ui bg-card text-text-secondary">
            <button
              aria-label="Día anterior"
              className="flex h-9 w-9 items-center justify-center rounded-l-xl transition hover:bg-surface-subtle hover:text-text-primary"
              onClick={onPreviousDate}
              title="Día anterior"
              type="button"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <label className="flex h-9 items-center gap-1.5 px-2">
              <Calendar className="h-4 w-4 text-text-muted" />
              <input
                aria-label="Fecha de la caja"
                className="w-[118px] bg-transparent text-xs font-semibold text-text-primary outline-none tabular-nums"
                onChange={(event) => {
                  if (event.target.value) onDateChange(event.target.value);
                }}
                type="date"
                value={date}
              />
            </label>
            <button
              aria-label="Día siguiente"
              className="flex h-9 w-9 items-center justify-center rounded-r-xl transition hover:bg-surface-subtle hover:text-text-primary"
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
              'h-9 rounded-xl border px-3 text-xs font-semibold transition',
              isToday
                ? 'border-text-primary bg-text-primary text-text-inverse'
                : 'border-border-strong-ui bg-card text-text-primary hover:bg-surface-subtle',
            )}
            onClick={onToday}
            type="button"
          >
            Hoy
          </button>
          <button
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-text-primary px-3.5 text-xs font-semibold text-text-inverse transition hover:opacity-90"
            onClick={onNewMovement}
            type="button"
          >
            <Plus className="h-4 w-4" />
            Movimiento
          </button>
        </div>
      </div>

      <div className="iwm-cash-card-gradient relative mt-4 flex flex-1 flex-col overflow-hidden rounded-2xl p-5 text-white">
        <span className="pointer-events-none absolute -right-10 -top-16 h-44 w-44 rounded-full bg-white/10" />
        <span className="pointer-events-none absolute -bottom-20 right-16 h-36 w-36 rounded-full bg-white/10" />
        <div className="relative flex flex-1 flex-col">
          <div className="flex items-center gap-2 text-xs font-semibold text-white/90">
            <Wallet className="h-4 w-4" />
            Saldo disponible del día
          </div>
          {loading ? (
            <span className="mt-3 block h-9 w-52 animate-pulse rounded-xl bg-white/25" />
          ) : (
            <p className="mt-2 text-[32px] font-bold leading-none tracking-[-0.03em] tabular-nums sm:text-[36px]">
              {availableLabel}
            </p>
          )}
          <p className="mt-2 text-xs font-medium text-white/85">
            Apertura + entradas − salidas del día
          </p>

          <div className="mt-auto grid grid-cols-3 gap-2 pt-5">
            <HeroStat label="Apertura" loading={loading} value={formatDop(opening)} />
            <HeroStat label="Entradas (+)" loading={loading} value={formatDop(income)} />
            <HeroStat label="Salidas (−)" loading={loading} value={formatDop(expense)} />
          </div>
        </div>
      </div>
    </BentoCard>
  );
}
