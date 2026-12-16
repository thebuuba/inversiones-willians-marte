'use client';

import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Plus, Search, Trash2, Wallet } from 'lucide-react';
import type { CashLedgerMovement } from '@/lib/api/cash';
import { formatDop, formatSignedDop } from '@/lib/currency';
import { cn } from '@/lib/utils';
import type { CashMovementFilter } from './cash-ledger.helpers';
import { BentoCard, categoryTone, Skeleton, Tag } from './cash-bento';
import { formatOfficeTime } from './cash-utils';

const FILTER_TABS: Array<{ label: string; value: CashMovementFilter }> = [
  { label: 'Todos', value: 'all' },
  { label: 'Entradas', value: 'in' },
  { label: 'Salidas', value: 'out' },
  { label: 'Externos', value: 'external' },
];

interface MovementLedgerProps {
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
  onFilterChange: (value: CashMovementFilter) => void;
  onSearchChange: (value: string) => void;
  onCategoryChange: (value: string) => void;
  onRetry: () => void;
  onNewMovement: () => void;
  onDelete: (movement: CashLedgerMovement) => Promise<void>;
}

function MovementRow({
  movement,
  deleting,
  onRequestDelete,
}: {
  movement: CashLedgerMovement;
  deleting: boolean;
  onRequestDelete: (movement: CashLedgerMovement) => void;
}) {
  const isIncome = movement.type === 'IN';
  const DirectionIcon = isIncome ? ArrowDownLeft : ArrowUpRight;

  return (
    <div
      className={cn(
        'flex items-start gap-3 border-b border-border-soft px-4 py-3 last:border-b-0 transition-colors hover:bg-surface-subtle sm:px-5',
        !movement.affectsBalance && 'bg-state-warning-bg/30',
      )}
    >
      <span
        className={cn(
          'flex h-10 w-10 shrink-0 items-center justify-center rounded-full',
          !movement.affectsBalance
            ? 'bg-surface-subtle text-text-secondary'
            : isIncome
              ? 'bg-emerald-500/12 text-state-success'
              : 'bg-amber-400/20 text-amber-800 dark:text-amber-300',
        )}
      >
        <DirectionIcon className="h-4 w-4" />
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <h3 className="max-w-full truncate text-sm font-semibold text-text-primary">
            {movement.person}
          </h3>
          <Tag label={movement.category} tone={categoryTone(movement.category)} />
          {!movement.affectsBalance && <Tag label="Externo" tone="yellow" />}
        </div>
        <p className="mt-0.5 truncate text-xs text-text-muted">
          {movement.description || movement.code || 'Sin detalle'}
        </p>
        <p className="mt-0.5 truncate text-[11px] text-text-muted tabular-nums">
          {formatOfficeTime(movement.movementDate)} · {movement.paymentMethod || 'Sin método'} · por{' '}
          {movement.registeredBy}
        </p>
      </div>

      <div className="flex shrink-0 flex-col items-end gap-1.5">
        <p
          className={cn(
            'text-sm font-bold tabular-nums',
            !movement.affectsBalance
              ? 'text-text-muted'
              : isIncome
                ? 'text-primary'
                : 'text-state-warning',
          )}
        >
          {formatSignedDop(movement.amount, { decimals: 2, negative: !isIncome })}
        </p>
        <button
          aria-label={`Eliminar movimiento de ${movement.person}`}
          className="flex h-8 w-8 items-center justify-center rounded-full text-text-muted transition hover:bg-state-danger-bg hover:text-state-danger disabled:cursor-not-allowed disabled:opacity-50"
          disabled={deleting}
          onClick={() => onRequestDelete(movement)}
          title="Eliminar movimiento"
          type="button"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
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
  onFilterChange,
  onSearchChange,
  onCategoryChange,
  onRetry,
  onNewMovement,
  onDelete,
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
    <BentoCard className="flex flex-col overflow-hidden xl:col-span-8">
      <div className="border-b border-border-soft p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
            <Wallet aria-hidden="true" className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-text-primary">
              Libro de movimientos
            </h2>
            <p className="mt-0.5 truncate text-xs capitalize text-text-muted tabular-nums">
              {dateLabel} · {movements.length} movimientos
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-full bg-surface-subtle p-1">
            {FILTER_TABS.map((tab) => (
              <button
                aria-pressed={filter === tab.value}
                className={cn(
                  'h-8 rounded-full px-3 text-xs font-semibold transition',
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
                    'ml-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10.5px] tabular-nums',
                    filter === tab.value
                      ? 'bg-white/15 text-text-inverse'
                      : 'bg-card text-text-secondary',
                  )}
                >
                  {counts[tab.value]}
                </span>
              </button>
            ))}
          </div>

          <label className="flex h-9 min-w-[160px] flex-1 items-center gap-2 rounded-full bg-surface-subtle px-3 text-text-secondary focus-within:ring-2 focus-within:ring-primary">
            <Search className="h-4 w-4 shrink-0" />
            <input
              aria-label="Buscar persona o concepto"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-text-muted"
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Buscar persona o concepto..."
              value={search}
            />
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
            <button
              className="mt-3 inline-flex h-10 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-text-inverse shadow-action transition hover:bg-primary-hover"
              onClick={onNewMovement}
              type="button"
            >
              <Plus className="h-4 w-4" />
              Registrar movimiento
            </button>
          </div>
        )}

        {!loading &&
          !error &&
          movements.map((movement) => (
            <MovementRow
              deleting={busy || deletingId === movement.id}
              key={`${movement.sourceType}-${movement.id}`}
              movement={movement}
              onRequestDelete={setPendingDelete}
            />
          ))}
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
