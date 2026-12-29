'use client';

import { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react';
import type { CashLedgerMovement } from '@/lib/api/cash';
import { formatDop, formatSignedDop } from '@/lib/currency';
import { cn } from '@/lib/utils';
import { useEscapeKey } from '@/lib/use-keyboard-shortcuts';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import type { CashMovementFilter } from './cash-ledger.helpers';
import { BentoCard, categoryTone, Skeleton, Tag } from './cash-bento';
import { formatOfficeTime, todayInOffice } from './cash-utils';

const FILTER_TABS: Array<{ label: string; value: CashMovementFilter }> = [
  { label: 'Todos', value: 'all' },
  { label: 'Entradas', value: 'in' },
  { label: 'Salidas', value: 'out' },
  { label: 'Externos', value: 'external' },
];

interface MovementLedgerProps {
  date: string;
  dateLabel: string;
  movements: CashLedgerMovement[];
  filter: CashMovementFilter;
  counts: Record<CashMovementFilter, number>;
  search: string;
  category: string;
  categories: string[];
  loading: boolean;
  error: string;
  deletingId: string;
  onDateChange: (date: string) => void;
  onPreviousDate: () => void;
  onNextDate: () => void;
  onToday: () => void;
  onFilterChange: (value: CashMovementFilter) => void;
  onSearchChange: (value: string) => void;
  onCategoryChange: (value: string) => void;
  onRetry: () => void;
  onNewIncome: () => void;
  onNewExpense: () => void;
  onDelete: (movement: CashLedgerMovement) => Promise<void>;
  canCreate?: boolean;
  canDelete?: boolean;
}

function MovementRow({
  movement,
  deleting,
  canDelete = true,
  onRequestDelete,
}: {
  movement: CashLedgerMovement;
  deleting: boolean;
  canDelete?: boolean;
  onRequestDelete: (movement: CashLedgerMovement) => void;
}) {
  const isIncome = movement.type === 'IN';
  const DirectionIcon = isIncome ? ArrowDownLeft : ArrowUpRight;

  return (
    <div className="grid grid-cols-1 gap-2 border-b border-border-soft px-5 py-3 last:border-b-0 md:grid-cols-[96px_minmax(0,1.6fr)_minmax(150px,0.95fr)_128px_40px] md:items-center md:gap-3 transition-colors hover:bg-surface-subtle/55">
      <div className="flex items-center gap-2.5">
        <span
          className={cn(
            'flex size-8 shrink-0 items-center justify-center rounded-full',
            !movement.affectsBalance
              ? 'bg-surface-subtle text-text-secondary'
              : isIncome
                ? 'bg-emerald-500/12 text-state-success'
                : 'bg-amber-400/20 text-amber-800 dark:text-amber-300',
          )}
        >
          <DirectionIcon aria-hidden="true" className="size-4" />
        </span>
        <time className="text-xs font-semibold tabular-nums text-text-muted" dateTime={movement.movementDate}>{formatOfficeTime(movement.movementDate)}</time>
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <h3 className="max-w-full truncate text-sm font-bold text-text-primary" title={movement.person}>
            {movement.person}
          </h3>
          <span className="hidden shrink-0 text-[11px] text-text-muted sm:inline">
            · por {movement.registeredBy}
          </span>
        </div>
        <p className="mt-0.5 truncate text-xs text-text-secondary" title={[movement.description, movement.code].filter(Boolean).join(' · ')}>
          {[movement.description, movement.code].filter(Boolean).join(' · ') || 'Sin detalle'}
        </p>
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <Tag label={movement.category} tone={categoryTone(movement.category)} />
        <span className="rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs font-medium text-text-secondary">{movement.paymentMethod || 'Sin método'}</span>
        {!movement.affectsBalance && <Tag label="Externo" tone="yellow" />}
      </div>
      <p
        className={cn(
          'break-words text-right text-sm font-bold tabular-nums',
          !movement.affectsBalance
            ? 'text-text-muted'
            : isIncome
              ? 'text-primary'
              : 'text-state-warning',
        )}
      >
        {formatSignedDop(movement.amount, { decimals: 2, negative: !isIncome })}
      </p>
      {canDelete ? (
        <button
          aria-label={`Eliminar movimiento de ${movement.person}`}
          className="flex size-8 items-center justify-center justify-self-end rounded-full text-text-muted transition hover:bg-state-danger-bg hover:text-state-danger disabled:cursor-not-allowed disabled:opacity-50"
          disabled={deleting}
          onClick={() => onRequestDelete(movement)}
          title="Eliminar movimiento"
          type="button"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      ) : (
        <span />
      )}
    </div>
  );
}

function DeleteDialog({
  movement,
  busy,
  onCancel,
  onConfirm,
}: {
  movement: CashLedgerMovement;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  useEscapeKey(() => {
    if (!busy) onCancel();
  }, !busy);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4 py-6">
      <button
        aria-label="Cancelar eliminación"
        className="absolute inset-0 bg-slate-950/45 backdrop-blur-xs"
        onClick={onCancel}
        type="button"
      />
      <div
        aria-labelledby="cash-delete-title"
        aria-modal="true"
        className="relative w-full max-w-sm rounded-[20px] border border-border-soft bg-card p-5 shadow-modal"
        role="dialog"
      >
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-state-danger-bg text-state-danger">
            <Trash2 className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-text-primary" id="cash-delete-title">
              Eliminar movimiento
            </h2>
            <p className="mt-1 text-sm text-text-secondary">
              Se eliminará el movimiento de{' '}
              <strong className="text-text-primary">{movement.person}</strong> por{' '}
              <strong className="text-text-primary tabular-nums">
                {formatDop(movement.amount, { decimals: 2 })}
              </strong>
              . Esta acción no se puede deshacer.
            </p>
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            className="h-10 rounded-full border border-border-strong-ui bg-card px-4 text-sm font-semibold text-text-primary transition hover:bg-surface-subtle disabled:opacity-50"
            disabled={busy}
            onClick={onCancel}
            type="button"
          >
            Cancelar
          </button>
          <button
            className="h-10 rounded-full bg-state-danger px-4 text-sm font-semibold text-text-inverse transition hover:opacity-90 disabled:cursor-wait disabled:opacity-70"
            disabled={busy}
            onClick={onConfirm}
            type="button"
          >
            {busy ? 'Eliminando...' : 'Eliminar'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function MovementLedger({
  date,
  dateLabel,
  movements,
  filter,
  counts,
  search,
  category,
  categories,
  loading,
  error,
  deletingId,
  onDateChange,
  onPreviousDate,
  onNextDate,
  onToday,
  onFilterChange,
  onSearchChange,
  onCategoryChange,
  onRetry,
  onNewIncome,
  onNewExpense,
  onDelete,
  canCreate = true,
  canDelete = true,
}: MovementLedgerProps) {
  const [pendingDelete, setPendingDelete] = useState<CashLedgerMovement | null>(null);
  const [busy, setBusy] = useState(false);

  async function confirmDelete() {
    if (!pendingDelete) return;
    setBusy(true);
    try {
      await onDelete(pendingDelete);
      setPendingDelete(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <BentoCard className="flex min-w-0 flex-col overflow-hidden">
      <div className="border-b border-border-soft/80 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
              <Wallet aria-hidden="true" className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-[15px] font-bold tracking-tight text-text-primary">
                Movimientos del día
                <span className="ml-2 rounded-full bg-primary-soft px-2 py-0.5 text-xs tabular-nums text-primary">{loading || error ? '—' : movements.length}</span>
              </h2>
              <p className="mt-0.5 truncate text-xs capitalize text-text-muted tabular-nums">
                {dateLabel}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-0.5 rounded-full bg-surface-subtle p-1">
              <button
                aria-label="Día anterior"
                className="inline-flex h-7 shrink-0 items-center justify-center gap-1 rounded-full px-1.5 text-text-secondary transition hover:bg-card hover:text-text-primary"
                onClick={onPreviousDate}
                type="button"
              >
                <ChevronLeft aria-hidden="true" className="size-3.5" />
                <ShortcutBadge keys={['[']} tone="subtle" className="hidden px-1 py-0 text-[9px] xl:inline-flex" />
              </button>
              <label className="relative flex items-center gap-1.5 px-1.5">
                <Calendar
                  aria-hidden="true"
                  className="pointer-events-none size-3.5 shrink-0 text-text-muted"
                />
                <input
                  aria-label="Fecha de la caja"
                  className="w-[84px] cursor-pointer bg-transparent text-xs font-semibold tabular-nums text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-primary-border [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0"
                  onChange={(event) => {
                    if (event.target.value) onDateChange(event.target.value);
                  }}
                  type="date"
                  value={date}
                />
              </label>
              <button
                aria-label="Día siguiente"
                className="inline-flex h-7 shrink-0 items-center justify-center gap-1 rounded-full px-1.5 text-text-secondary transition hover:bg-card hover:text-text-primary"
                onClick={onNextDate}
                type="button"
              >
                <ShortcutBadge keys={[']']} tone="subtle" className="hidden px-1 py-0 text-[9px] xl:inline-flex" />
                <ChevronRight aria-hidden="true" className="size-3.5" />
              </button>
              <button
                aria-pressed={date === todayInOffice()}
                className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-card px-2.5 text-xs font-bold text-text-primary shadow-soft transition hover:bg-primary-soft hover:text-primary"
                onClick={onToday}
                type="button"
              >
                Hoy
                <ShortcutBadge keys={['H']} tone="subtle" className="hidden xl:inline-flex" />
              </button>
            </div>
            {canCreate && (
              <>
                <button
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-bold text-text-inverse shadow-action transition hover:bg-primary-hover"
                  onClick={onNewIncome}
                  type="button"
                >
                  <Plus aria-hidden="true" className="size-3.5 stroke-[2.5]" />
                  Entrada
                  <ShortcutBadge keys={['I']} tone="onPrimary" />
                </button>
                <button
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-soft bg-card px-3.5 text-xs font-bold text-text-primary transition hover:bg-surface-subtle"
                  onClick={onNewExpense}
                  type="button"
                >
                  <Minus aria-hidden="true" className="size-3.5 stroke-[2.5]" />
                  Salida
                  <ShortcutBadge keys={['E']} tone="subtle" />
                </button>
              </>
            )}
          </div>
        </div>

        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          <label className="flex h-9 min-w-[180px] flex-1 items-center gap-2 rounded-full bg-surface-subtle px-3 text-text-secondary focus-within:ring-2 focus-within:ring-primary">
            <Search className="h-4 w-4 shrink-0" />
            <input
              data-shortcut-search="true"
              aria-label="Buscar persona o concepto"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-text-muted"
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Buscar persona o concepto..."
              value={search}
            />
            {!search && (
              <ShortcutBadge keys={['/']} tone="input" className="hidden lg:inline-flex" />
            )}
          </label>

          <select
            aria-label="Filtrar por categoría"
            className="h-9 max-w-full rounded-full bg-surface-subtle px-3 text-xs font-semibold text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-primary"
            onChange={(event) => onCategoryChange(event.target.value)}
            value={category}
          >
            <option value="">Todas las categorías</option>
            {categories.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>

          <div className="flex flex-wrap items-center gap-1 rounded-full bg-surface-subtle p-1">
            {FILTER_TABS.map((tab) => (
              <button
                aria-pressed={filter === tab.value}
                className={cn(
                  'h-7 rounded-full px-2.5 text-xs font-semibold transition',
                  filter === tab.value
                    ? 'bg-primary text-text-inverse shadow-action'
                    : 'text-text-secondary hover:text-text-primary',
                )}
                key={tab.value}
                onClick={() => onFilterChange(tab.value)}
                type="button"
              >
                {tab.label}{' '}
                <span
                  className={cn(
                    'ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[11px] tabular-nums',
                    filter === tab.value
                      ? 'bg-white/15 text-text-inverse'
                      : 'bg-card text-text-secondary',
                  )}
                >
                  {loading || error ? '—' : counts[tab.value]}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex-1">
        {loading && (
          <div className="space-y-2 p-4" role="status">
            <span className="sr-only">Cargando movimientos...</span>
            {[0, 1, 2, 3].map((row) => (
              <Skeleton className="h-14 w-full" key={row} />
            ))}
          </div>
        )}

        {!loading && error && (
          <div className="px-5 py-14 text-center" role="alert">
            <p className="text-sm font-medium text-state-danger">{error}</p>
            <button
              className="mt-3 h-10 rounded-full bg-primary px-4 text-sm font-semibold text-text-inverse shadow-action transition hover:bg-primary-hover"
              onClick={onRetry}
              type="button"
            >
              Reintentar
            </button>
          </div>
        )}

        {!loading && !error && movements.length === 0 && (
          <div className="px-5 py-14 text-center">
            <Wallet className="mx-auto h-8 w-8 text-text-muted" />
            <p className="mt-3 text-sm font-semibold text-text-primary">
              No hay movimientos para esta fecha y filtros.
            </p>
            {canCreate && (
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-text-inverse shadow-action transition hover:bg-primary-hover"
                  onClick={onNewIncome}
                  type="button"
                >
                  + Registrar entrada
                  <ShortcutBadge keys={['I']} tone="onPrimary" />
                </button>
                <button className="inline-flex h-10 items-center gap-2 rounded-full border border-border-soft bg-surface-subtle px-4 text-sm font-semibold text-text-primary transition hover:bg-primary-soft" onClick={onNewExpense} type="button">− Registrar salida<ShortcutBadge keys={['E']} tone="subtle" /></button>
              </div>
            )}
          </div>
        )}

        {!loading && !error && movements.length > 0 && (
          <div className="overflow-x-auto" aria-label="Libro de movimientos">
            <div className="md:min-w-[600px]">
              <div aria-hidden="true" className="hidden gap-3 bg-surface-subtle/70 px-5 py-2.5 text-xs font-bold uppercase tracking-[0.08em] text-text-muted md:grid md:grid-cols-[96px_minmax(0,1.6fr)_minmax(150px,0.95fr)_128px_40px]">
                <span>Hora</span><span>Persona y concepto</span><span>Categoría y método</span><span className="text-right">Monto</span><span />
              </div>
              {movements.map((movement) => (
                <MovementRow
                  canDelete={canDelete}
                  deleting={busy || deletingId === movement.id}
                  key={`${movement.sourceType}-${movement.id}`}
                  movement={movement}
                  onRequestDelete={setPendingDelete}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {pendingDelete && (
        <DeleteDialog
          busy={busy}
          movement={pendingDelete}
          onCancel={() => {
            if (!busy) setPendingDelete(null);
          }}
          onConfirm={() => void confirmDelete()}
        />
      )}
    </BentoCard>
  );
}
