'use client';

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Calculator,
  Pencil,
  Printer,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type { CashSessionItem } from '@inversiones/shared';
import { isCashMovementEditable, type CashLedgerMovement } from '@/lib/api/cash';
import { formatDop, formatSignedDop } from '@/lib/currency';
import { cn } from '@/lib/utils';
import { useEscapeKey } from '@/lib/use-keyboard-shortcuts';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import type { CashMovementFilter } from './cash-ledger.helpers';
import { BentoCard, categoryTone, Skeleton, Tag } from './cash-bento';
import { formatOfficeTime, toSentenceCase } from './cash-utils';

const FILTER_TABS: Array<{ label: string; value: CashMovementFilter }> = [
  { label: 'Todos', value: 'all' },
  { label: 'Entradas', value: 'in' },
  { label: 'Salidas', value: 'out' },
  { label: 'Externos', value: 'external' },
];

interface MovementLedgerProps {
  date: string;
  dateLabel?: string;
  movements: CashLedgerMovement[];
  filter: CashMovementFilter;
  counts: Record<CashMovementFilter, number>;
  search: string;
  category?: string;
  categories?: string[];
  loading: boolean;
  error: string;
  deletingId: string;
  onDateChange?: (date: string) => void;
  onPreviousDate?: () => void;
  onNextDate?: () => void;
  onToday?: () => void;
  onFilterChange: (value: CashMovementFilter) => void;
  onSearchChange: (value: string) => void;
  onCategoryChange?: (value: string) => void;
  onRetry: () => void;
  onNewIncome: () => void;
  onNewExpense: () => void;
  onDelete: (movement: CashLedgerMovement) => Promise<void>;
  canCreate?: boolean;
  canDelete?: boolean;
  canEdit?: boolean;
  onEdit?: (movement: CashLedgerMovement) => void;
  onPrint?: () => void;
  printDisabled?: boolean;
  canCloseCash?: boolean;
  isCashOpen?: boolean;
  onCloseSession?: () => void;
  sessionsLoading?: boolean;
  sessionsError?: string;
  latestClosed?: CashSessionItem | null;
  externalCount?: number;
  externalAmount?: number;
  totalCount?: number;
}

const MovementRow = memo(function MovementRow({
  movement,
  deleting,
  canDelete = true,
  canEdit = false,
  onRequestDelete,
  onEdit,
}: {
  movement: CashLedgerMovement;
  deleting: boolean;
  canDelete?: boolean;
  canEdit?: boolean;
  onRequestDelete: (movement: CashLedgerMovement) => void;
  onEdit?: (movement: CashLedgerMovement) => void;
}) {
  const isIncome = movement.type === 'IN';
  const DirectionIcon = isIncome ? ArrowDownLeft : ArrowUpRight;

  const personLabel = toSentenceCase(movement.person);
  const descriptionLabel = movement.description ? toSentenceCase(movement.description) : 'Sin detalle';

  return (
    <div className="grid grid-cols-1 gap-2 border-b border-border-soft px-5 py-3 [contain:layout_style] last:border-b-0 hover:bg-surface-subtle/55 md:grid-cols-[128px_minmax(0,1.6fr)_minmax(150px,0.95fr)_128px_76px] md:items-center md:gap-3">
      <div className="flex items-center gap-2.5">
        <span
          className={cn(
            'flex size-8 shrink-0 items-center justify-center rounded-full',
            isIncome
              ? 'bg-action-primary text-action-foreground'
              : 'bg-rose-500 text-white',
            !movement.affectsBalance && 'opacity-60',
          )}
        >
          <DirectionIcon aria-hidden="true" className="size-4" />
        </span>
        <time className="whitespace-nowrap text-xs font-semibold tabular-nums text-text-muted" dateTime={movement.movementDate}>{formatOfficeTime(movement.movementDate)}</time>
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <h3 className="max-w-full truncate text-sm font-bold text-text-primary" title={personLabel}>
            {personLabel}
          </h3>
          <span className="hidden shrink-0 text-[11px] text-text-muted sm:inline">
            · por {movement.registeredBy}
          </span>
        </div>
        <p className="mt-0.5 truncate text-xs text-text-secondary" title={descriptionLabel}>
          {descriptionLabel}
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
              ? 'text-state-success'
              : 'text-state-danger',
        )}
      >
        {formatSignedDop(movement.amount, { decimals: 2, negative: !isIncome })}
      </p>
      <div className="flex items-center justify-end gap-1">
        {canEdit && onEdit && isCashMovementEditable(movement.sourceType) && (
          <button
            aria-label={`Editar movimiento de ${personLabel}`}
            className="flex size-8 items-center justify-center rounded-full text-text-muted transition hover:bg-primary-soft hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
            disabled={deleting}
            onClick={() => onEdit(movement)}
            title="Editar movimiento"
            type="button"
          >
            <Pencil className="h-4 w-4" />
          </button>
        )}
        {canDelete && (
          <button
            aria-label={`Eliminar movimiento de ${movement.person}`}
            className="flex size-8 items-center justify-center rounded-full text-text-muted transition hover:bg-state-danger-bg hover:text-state-danger disabled:cursor-not-allowed disabled:opacity-50"
            disabled={deleting}
            onClick={() => onRequestDelete(movement)}
            title="Eliminar movimiento"
            type="button"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
});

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
  movements,
  filter,
  counts,
  search,
  category = '',
  loading,
  error,
  deletingId,
  onFilterChange,
  onSearchChange,
  onCategoryChange,
  onRetry,
  onNewIncome,
  onNewExpense,
  onDelete,
  canCreate = true,
  canDelete = true,
  canEdit = false,
  onEdit,
  onPrint,
  printDisabled,
  canCloseCash = false,
  isCashOpen = false,
  onCloseSession,
  sessionsLoading = false,
  sessionsError,
  latestClosed = null,
  externalCount = 0,
  externalAmount = 0,
  totalCount,
}: MovementLedgerProps) {
  const [pendingDelete, setPendingDelete] = useState<CashLedgerMovement | null>(null);
  const [busy, setBusy] = useState(false);
  const [dismissedExternalKey, setDismissedExternalKey] = useState('');
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const prevScrollStateRef = useRef<{ date: string; count: number } | null>(null);
  const externalBannerKey = `${date}:${externalCount ?? 0}:${externalAmount ?? 0}`;
  const showExternalBanner = (externalCount ?? 0) > 0 && dismissedExternalKey !== externalBannerKey;
  const orderedMovements = useMemo(
    () =>
      [...movements].sort((a, b) => {
        const diff = new Date(a.movementDate).getTime() - new Date(b.movementDate).getTime();
        if (!Number.isNaN(diff) && diff !== 0) return diff;
        return a.id.localeCompare(b.id);
      }),
    [movements],
  );

  const effectiveCount = totalCount ?? orderedMovements.length;
  useEffect(() => {
    const prev = prevScrollStateRef.current;
    prevScrollStateRef.current = { date, count: effectiveCount };
    if (prev && prev.date === date && effectiveCount > prev.count && listScrollRef.current) {
      listScrollRef.current.scrollTo({
        top: listScrollRef.current.scrollHeight,
        behavior: 'smooth',
      });
    }
  }, [date, effectiveCount]);

  const hasActiveFilters = filter !== 'all' || search.trim() !== '' || category !== '';
  const { visibleInflow, visibleOutflow } = useMemo(() => {
    if (!hasActiveFilters) return { visibleInflow: 0, visibleOutflow: 0 };
    let inflow = 0;
    let outflow = 0;
    for (const movement of movements) {
      if (!movement.affectsBalance) continue;
      if (movement.type === 'IN') inflow += movement.amount;
      else outflow += movement.amount;
    }
    return { visibleInflow: inflow, visibleOutflow: outflow };
  }, [hasActiveFilters, movements]);

  function clearFilters() {
    onFilterChange('all');
    onSearchChange('');
    onCategoryChange?.('');
  }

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
    <BentoCard className="flex min-w-0 flex-col overflow-hidden rounded-b-2xl xl:h-full xl:min-h-0">
      <div className="shrink-0 border-b border-border-soft/80 px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex shrink-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
              <Wallet aria-hidden="true" className="h-[18px] w-[18px]" />
            </span>
            <h2 className="flex items-center text-[15px] font-bold tracking-tight text-text-primary">
              Movimientos del día
              <span className="ml-2 rounded-full bg-primary-soft px-2 py-0.5 text-xs tabular-nums text-primary">
                {loading || error ? '—' : movements.length}
              </span>
            </h2>
          </div>

          <label className="flex h-9 min-w-[220px] flex-1 items-center gap-2 rounded-full bg-surface-subtle px-3.5 text-text-secondary focus-within:ring-2 focus-within:ring-primary">
            <Search className="h-4 w-4 shrink-0" />
            <input
              data-shortcut-search="true"
              aria-label="Buscar persona o concepto"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-text-muted"
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Buscar persona o concepto..."
              value={search}
            />
            {search ? (
              <button
                aria-label="Limpiar búsqueda"
                className="flex size-5 shrink-0 items-center justify-center rounded-full text-text-muted transition hover:bg-card hover:text-text-primary"
                onClick={() => onSearchChange('')}
                type="button"
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            ) : (
              <ShortcutBadge keys={['/']} tone="input" className="hidden lg:inline-flex" />
            )}
          </label>

          <div className="flex shrink-0 flex-wrap items-center gap-1 rounded-full bg-surface-subtle p-1">
            {FILTER_TABS.map((tab) => {
              const active = filter === tab.value;
              const activeClass =
                tab.value === 'in'
                  ? 'bg-action-primary text-action-foreground shadow-sm'
                  : tab.value === 'out'
                    ? 'bg-rose-500 text-white shadow-sm'
                    : tab.value === 'external'
                      ? 'bg-amber-400 text-amber-950'
                      : 'bg-action-primary text-action-foreground shadow-action';
              return (
                <button
                  aria-pressed={active}
                  className={cn(
                    'h-7 rounded-full px-2.5 text-xs font-semibold transition',
                    active
                      ? activeClass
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
                      active
                        ? tab.value === 'external'
                          ? 'bg-amber-950/15 text-amber-950'
                          : 'bg-white/15 text-text-inverse'
                        : 'bg-card text-text-secondary',
                    )}
                  >
                    {loading || error ? '—' : counts[tab.value]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {hasActiveFilters && !loading && !error && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-surface-subtle/80 px-3.5 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-semibold text-text-secondary tabular-nums">
                {movements.length} {movements.length === 1 ? 'resultado' : 'resultados'}
              </span>
              {visibleInflow > 0 && (
                <span className="font-bold text-state-success tabular-nums">
                  {formatSignedDop(visibleInflow, { decimals: 2, negative: false })}
                </span>
              )}
              {visibleOutflow > 0 && (
                <span className="font-bold text-state-danger tabular-nums">
                  {formatSignedDop(visibleOutflow, { decimals: 2, negative: true })}
                </span>
              )}
            </div>
            <button
              className="rounded-full px-2.5 py-1 text-xs font-semibold text-primary transition hover:bg-primary-soft"
              onClick={clearFilters}
              type="button"
            >
              Limpiar filtros
            </button>
          </div>
        )}
      </div>

      {!loading && !error && movements.length > 0 && (
        <div
          aria-hidden="true"
          className="hidden shrink-0 gap-3 border-b border-border-soft bg-surface-subtle px-5 py-2.5 text-xs font-bold uppercase tracking-[0.08em] text-text-muted md:grid md:grid-cols-[128px_minmax(0,1.6fr)_minmax(150px,0.95fr)_128px_76px]"
        >
          <span>Hora</span>
          <span>Persona y concepto</span>
          <span>Categoría y método</span>
          <span className="text-right">Monto</span>
          <span />
        </div>
      )}

      <div
        ref={listScrollRef}
        className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto modal-scroll overscroll-y-contain will-change-scroll [transform:translateZ(0)]"
      >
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
              className="mt-3 h-10 rounded-full bg-action-primary px-4 text-sm font-semibold text-action-foreground shadow-action transition hover:bg-action-primary-hover"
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
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {hasActiveFilters && (
                <button
                  className="inline-flex h-10 items-center gap-2 rounded-full border border-border-soft bg-surface-subtle px-4 text-sm font-semibold text-text-primary transition hover:bg-card"
                  onClick={clearFilters}
                  type="button"
                >
                  Limpiar filtros
                </button>
              )}
              {canCreate && (
                <>
                  <button
                    className="inline-flex h-10 items-center gap-2 rounded-full bg-action-primary px-4 text-sm font-semibold text-action-foreground shadow-lg shadow-emerald-500/25 transition hover:bg-action-primary-hover"
                    onClick={onNewIncome}
                    type="button"
                  >
                    + Registrar entrada
                    <ShortcutBadge keys={['E']} tone="onPrimary" />
                  </button>
                  <button
                    className="inline-flex h-10 items-center gap-2 rounded-full bg-rose-500 px-4 text-sm font-semibold text-white shadow-lg shadow-rose-500/25 transition hover:bg-rose-600"
                    onClick={onNewExpense}
                    type="button"
                  >
                    − Registrar salida
                    <ShortcutBadge keys={['S']} tone="onPrimary" />
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {!loading && !error && movements.length > 0 && (
          <div className="overflow-x-auto" aria-label="Libro de movimientos">
            <div className="md:min-w-[600px]">
              {orderedMovements.map((movement) => (
                <MovementRow
                  canDelete={canDelete}
                  canEdit={canEdit}
                  deleting={deletingId === movement.id}
                  key={`${movement.sourceType}-${movement.id}`}
                  movement={movement}
                  onEdit={onEdit}
                  onRequestDelete={setPendingDelete}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border-soft bg-card px-5 py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
          {latestClosed && latestClosed.actualClosingBalance != null ? (
            (() => {
              const diff =
                latestClosed.difference ??
                latestClosed.actualClosingBalance - latestClosed.expectedClosingBalance;
              const isBalanced = Math.abs(diff) < 0.005;
              return (
                <>
                  <span className="font-semibold text-text-secondary tabular-nums">
                    Cuadre guardado · Contado{' '}
                    {formatDop(latestClosed.actualClosingBalance, { decimals: 2 })}
                  </span>
                  {isBalanced ? (
                    <span className="rounded-full bg-state-success-bg px-2.5 py-0.5 font-semibold text-state-success">
                      Cuadrada
                    </span>
                  ) : (
                    <span
                      className={cn(
                        'rounded-full px-2.5 py-0.5 font-semibold tabular-nums',
                        diff < 0
                          ? 'bg-state-danger-bg text-state-danger'
                          : 'bg-state-warning-bg text-state-warning',
                      )}
                    >
                      Diferencia {formatSignedDop(diff, { decimals: 2, negative: diff < 0 })}
                    </span>
                  )}
                </>
              );
            })()
          ) : showExternalBanner ? (
            <span className="group inline-flex items-center gap-1.5 rounded-full bg-state-warning-bg px-3 py-1 font-medium text-state-warning tabular-nums">
              <AlertTriangle aria-hidden="true" className="size-3.5 shrink-0" />
              <span>
                {externalCount} externo(s) por {formatDop(externalAmount ?? 0, { decimals: 2 })} no
                afectan el cuadre
              </span>
              <button
                aria-label="Ocultar aviso de movimientos externos"
                className="ml-0.5 flex size-4 items-center justify-center rounded-full text-state-warning opacity-0 transition-opacity hover:bg-state-warning/15 group-hover:opacity-100 focus-visible:opacity-100"
                onClick={() => setDismissedExternalKey(externalBannerKey)}
                title="Ocultar aviso"
                type="button"
              >
                <X aria-hidden="true" className="size-3" />
              </button>
            </span>
          ) : !isCashOpen && (totalCount ?? movements.length) === 0 ? (
            <span className="text-text-muted">
              La caja se abre automáticamente con la primera entrada o salida del día.
            </span>
          ) : (
            <span className="font-medium text-text-muted tabular-nums">
              {totalCount ?? movements.length} movimiento(s) hoy
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onPrint && (
            <button
              className="inline-flex h-9 items-center gap-2 rounded-full border border-border-soft bg-card px-4 text-xs font-bold text-text-primary shadow-soft transition hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-50"
              disabled={Boolean(printDisabled)}
              onClick={onPrint}
              type="button"
            >
              <Printer aria-hidden="true" className="size-3.5" />
              Imprimir cuadre
              <ShortcutBadge keys={['Mod', 'P']} />
            </button>
          )}
          {canCloseCash && (isCashOpen || Boolean(latestClosed)) && onCloseSession && (
            <button
              className="inline-flex h-9 items-center gap-2 rounded-full bg-action-primary px-4 text-xs font-bold text-action-foreground shadow-action transition hover:bg-action-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
              disabled={Boolean(sessionsLoading) || Boolean(sessionsError)}
              onClick={onCloseSession}
              type="button"
            >
              <Calculator aria-hidden="true" className="size-3.5" />
              {latestClosed ? 'Editar cuadre' : 'Cuadrar'}
            </button>
          )}
        </div>
      </footer>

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
