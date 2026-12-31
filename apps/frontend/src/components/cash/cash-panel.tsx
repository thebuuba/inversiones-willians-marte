'use client';

import { invalidateAfterCashMutation } from '@/lib/cache-invalidation';
import { toast } from '@/lib/toast';

import { useCallback, useMemo, useState } from 'react';
import { AlertCircle, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { ShortcutBadge } from '@/components/ui/shortcut-badge';
import { MovementModal, type MovementFormValues } from './movement-modal';
import {
  createManualCashMovement,
  deleteCashMovement,
  getCashLedger,
  getCashSessions,
  updateCashMovement,
  type CashLedgerDay,
  type CashLedgerMovement,
} from '@/lib/api/cash';
import { useClientCache } from '@/lib/use-client-cache';
import { usePermissions } from '@/lib/use-permissions';
import { formatDop, parseCurrencyInput } from '@/lib/currency';
import { downloadWorkbookXlsx } from '@/lib/excel-io';
import { printHtmlDocument } from '@/lib/print-document';
import { useShortcutAction } from '@/lib/use-keyboard-shortcuts';
import { cn } from '@/lib/utils';
import {
  buildCashClosingPrintDocument,
  buildManualCashMovementDate,
  filterCashMovements,
  shiftCashLedgerDate,
  type CashMovementFilter,
} from './cash-ledger.helpers';
import { getSettings } from '@/lib/api/settings';
import { CashHeroCard } from './cash-hero-card';
import { MovementLedger } from './cash-movement-ledger';
import { CashSessionModal, type CashSessionModalMode } from './cash-session-modal';
import { formatOfficeDate, formatOfficeShortDate, formatOfficeTime } from './cash-utils';

const emptyLedger: CashLedgerDay = {
  date: '',
  movements: [],
  totals: { openingBalance: 0, income: 0, expense: 0, balance: 0 },
};

function todayInOffice() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' });
}

function getApiErrorMessage(error: unknown, fallback: string) {
  if (error && typeof error === 'object') {
    const response = (error as { response?: { data?: { message?: string | string[] } } }).response;
    const message = response?.data?.message;
    if (Array.isArray(message) && message.length > 0) return String(message[0]);
    if (typeof message === 'string' && message.trim()) return message;
  }
  return fallback;
}

export function CashPanel() {
  const { can } = usePermissions();
  const canCreateMovement = can('cash.createMovement');
  const canCloseCash = can('cash.closeSession');
  const canDeleteMovement = can('cash.deleteMovement');
  const canExportReports = can('reports.export');
  const [date, setDate] = useState(todayInOffice);
  const [filter, setFilter] = useState<CashMovementFilter>('all');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [sessionModalMode, setSessionModalMode] = useState<CashSessionModalMode | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [defaultType, setDefaultType] = useState<'in' | 'out'>('in');
  const [deletingId, setDeletingId] = useState('');
  const [editingMovement, setEditingMovement] = useState<CashLedgerMovement | null>(null);
  const [mutationErrorState, setMutationErrorState] = useState<{ date: string; message: string }>({
    date: '',
    message: '',
  });
  const mutationError = mutationErrorState.date === date ? mutationErrorState.message : '';
  const setMutationError = useCallback(
    (message: string) => setMutationErrorState({ date, message }),
    [date],
  );

  const ledgerFetcher = useCallback(() => getCashLedger(date), [date]);
  const {
    data: ledgerData,
    loading,
    error,
    retry: loadLedger,
  } = useClientCache(
    `cash:${date}`,
    ledgerFetcher,
    300_000,
    'No se pudo cargar el libro de caja.',
  );

  const sessionsFetcher = useCallback(() => getCashSessions(date), [date]);
  const {
    data: sessionsData,
    loading: sessionsLoading,
    error: sessionsError,
    retry: loadSessions,
  } = useClientCache(
    `cash:sessions:${date}`,
    sessionsFetcher,
    30_000,
    'No se pudieron cargar las sesiones de caja.',
  );
  const ledger = ledgerData ?? emptyLedger;
  const sessions = sessionsData ?? [];
  const openSession = sessions.find((session) => session.status === 'OPEN') ?? null;
  const latestClosed = openSession
    ? null
    : (sessions.find((session) => session.status === 'CLOSED') ?? null);
  const activeSession = openSession ?? latestClosed;
  const isCashOpen = Boolean(openSession) || (!latestClosed && ledger.movements.length > 0);
  const closedDifference = latestClosed
    ? (latestClosed.difference ??
      (latestClosed.actualClosingBalance != null
        ? latestClosed.actualClosingBalance - latestClosed.expectedClosingBalance
        : 0))
    : 0;
  const sessionStatusLabel = sessionsLoading
    ? 'Cargando...'
    : sessionsError
      ? 'Sin datos'
      : latestClosed
        ? 'Cuadrada'
        : isCashOpen
          ? 'Abierta'
          : 'En espera';
  const sessionStatusClass = sessionsLoading
    ? 'bg-surface-subtle text-text-muted'
    : sessionsError
      ? 'bg-state-danger-bg text-state-danger'
      : latestClosed
        ? Math.abs(closedDifference) < 0.005
          ? 'bg-state-success-bg text-state-success'
          : 'bg-state-warning-bg text-state-warning'
        : isCashOpen
          ? 'bg-state-success-bg text-state-success'
          : 'bg-surface-subtle text-text-muted';

  const { data: settings } = useClientCache('settings', getSettings, 300_000);
  const companyName = settings?.companyName ?? 'Inversiones Willians Marte';

  const categories = useMemo(
    () => Array.from(new Set(ledger.movements.map((movement) => movement.category))).sort(),
    [ledger.movements],
  );
  const visibleMovements = useMemo(
    () => filterCashMovements(ledger.movements, filter, search, category),
    [category, filter, ledger.movements, search],
  );

  const handleCreateMovement = useCallback(
    async (values: MovementFormValues) => {
      if (!values.type) return;
      setMutationError('');
      if (editingMovement) {
        if (editingMovement.sourceType.toUpperCase() === 'MANUAL') {
          await updateCashMovement(editingMovement.id, 'MANUAL', {
            type: values.type === 'in' ? 'IN' : 'OUT',
            person: values.person,
            amount: parseCurrencyInput(values.amount),
            description: values.description,
            affectsBalance: values.affectsBalance,
          });
        } else {
          await updateCashMovement(editingMovement.id, editingMovement.sourceType, {
            affectsBalance: values.affectsBalance,
          });
        }

        invalidateAfterCashMutation();
        setIsModalOpen(false);
        setEditingMovement(null);
        toast.success('Movimiento actualizado en caja.');
        return;
      }

      const amount = parseCurrencyInput(values.amount);
      await createManualCashMovement({
        type: values.type === 'in' ? 'IN' : 'OUT',
        person: values.person,
        amount,
        movementDate: buildManualCashMovementDate(date),
        category: values.category || undefined,
        paymentMethod: values.method,
        description: values.description,
        affectsBalance: values.affectsBalance,
        accountId: values.accountId || openSession?.accountId || undefined,
      });

      invalidateAfterCashMutation();
      setIsModalOpen(false);
      toast.success(
        values.type === 'in' ? 'Entrada registrada en caja.' : 'Salida registrada en caja.',
      );
    },
    [date, editingMovement, openSession?.accountId, setMutationError],
  );

  const handleDeleteMovement = useCallback(async (movement: CashLedgerMovement) => {
    setDeletingId(movement.id);
    setMutationError('');
    try {
      await deleteCashMovement(movement.id, movement.sourceType);
      invalidateAfterCashMutation();
      toast.success('Movimiento eliminado.');
    } catch (err) {
      setMutationError(getApiErrorMessage(err, 'No se pudo eliminar el movimiento de Caja.'));
    } finally {
      setDeletingId('');
    }
  }, [setMutationError]);

  function handlePrint() {
    if (loading || error || !ledgerData) return;
    setMutationError('');
    const title = `Cuadre de caja - ${date}`;
    const reconciliation =
      latestClosed && latestClosed.actualClosingBalance != null
        ? {
            expectedBalance: latestClosed.expectedClosingBalance,
            countedBalance: latestClosed.actualClosingBalance,
            difference:
              latestClosed.difference ??
              latestClosed.actualClosingBalance - latestClosed.expectedClosingBalance,
            denominations: latestClosed.denominations ?? null,
            notes: latestClosed.notes ?? null,
          }
        : null;
    if (
      !printHtmlDocument(
        buildCashClosingPrintDocument({ ...ledger, date }, companyName, reconciliation),
        { title },
      )
    ) {
      setMutationError('No se pudo abrir el diálogo de impresión en este dispositivo.');
    }
  }

  function handleExportExcel() {
    if (loading || error || !ledgerData) return;
    setMutationError('');
    try {
      const orderedRows = [...ledger.movements].sort((a, b) => {
        const diff = new Date(a.movementDate).getTime() - new Date(b.movementDate).getTime();
        return Number.isNaN(diff) ? 0 : diff;
      });
      downloadWorkbookXlsx(`caja-${date}.xlsx`, [
        {
          name: `Caja ${date}`,
          columns: [
            { header: 'Hora', key: 'time', type: 'string', width: 12 },
            { header: 'Tipo', key: 'type', type: 'string', width: 12 },
            { header: 'Persona o concepto', key: 'person', type: 'string', width: 28 },
            { header: 'Descripción', key: 'description', type: 'string', width: 32 },
            { header: 'Categoría', key: 'category', type: 'string', width: 22 },
            { header: 'Método', key: 'method', type: 'string', width: 16 },
            { header: 'Monto', key: 'amount', type: 'currency', width: 16 },
            { header: 'Afecta saldo', key: 'affectsBalance', type: 'string', width: 14 },
          ],
          rows: orderedRows.map((movement) => ({
            time: formatOfficeTime(movement.movementDate),
            type: movement.type === 'IN' ? 'Entrada' : 'Salida',
            person: movement.person,
            description: movement.description,
            category: movement.category,
            method: movement.paymentMethod ?? '',
            amount: movement.type === 'OUT' ? -movement.amount : movement.amount,
            affectsBalance: movement.affectsBalance ? 'Sí' : 'No (externo)',
          })),
        },
      ]);
      toast.success('Libro de caja exportado a Excel.');
    } catch {
      setMutationError('No se pudo exportar el libro de caja a Excel.');
    }
  }

  const { totals } = ledger;
  const {
    externalMovements,
    externalAmount,
    incomeCount,
    expenseCount,
  } = useMemo(() => {
    const balanceMovements = ledger.movements.filter((movement) => movement.affectsBalance);
    const external = ledger.movements.filter((movement) => !movement.affectsBalance);
    return {
      externalMovements: external,
      externalAmount: external.reduce((sum, movement) => sum + movement.amount, 0),
      incomeCount: balanceMovements.filter((movement) => movement.type === 'IN').length,
      expenseCount: balanceMovements.filter((movement) => movement.type === 'OUT').length,
    };
  }, [ledger.movements]);
  const available = totals.openingBalance + totals.balance;
  const counts: Record<CashMovementFilter, number> = useMemo(
    () => ({
      all: ledger.movements.length,
      in: incomeCount,
      out: expenseCount,
      external: externalMovements.length,
    }),
    [expenseCount, externalMovements.length, incomeCount, ledger.movements.length],
  );

  function openMovement(type: 'in' | 'out') {
    setEditingMovement(null);
    setDefaultType(type);
    setIsModalOpen(true);
  }

  const handleEditMovement = useCallback((movement: CashLedgerMovement) => {
    setEditingMovement(movement);
    setDefaultType(movement.type === 'OUT' ? 'out' : 'in');
    setIsModalOpen(true);
  }, []);

  const handleCloseMovementModal = useCallback(() => {
    setIsModalOpen(false);
    setEditingMovement(null);
  }, []);

  const shortcutsEnabled = !isModalOpen && sessionModalMode === null;

  useShortcutAction('print', handlePrint, { enabled: !loading && !error && Boolean(ledgerData) });
  useShortcutAction('new', () => {
    if (canCreateMovement) openMovement('in');
  });
  useShortcutAction('cash-in', () => {
    if (canCreateMovement) openMovement('in');
  });
  useShortcutAction('cash-out', () => {
    if (canCreateMovement) openMovement('out');
  });
  useShortcutAction('cash-today', () => setDate(todayInOffice()), { enabled: shortcutsEnabled });
  useShortcutAction('cash-prev-day', () => setDate((current) => shiftCashLedgerDate(current, -1)), {
    enabled: shortcutsEnabled,
  });
  useShortcutAction('cash-next-day', () => setDate((current) => shiftCashLedgerDate(current, 1)), {
    enabled: shortcutsEnabled,
  });

  return (
    <div className="min-h-screen w-full space-y-5 bg-page px-4 pb-10 pt-2 font-sans text-text-primary sm:px-6 xl:flex xl:h-[calc(100dvh-76px)] xl:min-h-0 xl:flex-col xl:gap-5 xl:space-y-0 xl:overflow-hidden xl:px-8 xl:pb-6">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-text-primary">Caja</h1>
            <span
              role={sessionsLoading ? 'status' : undefined}
              className={cn(
                'inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold',
                sessionStatusClass,
              )}
            >
              {sessionStatusLabel}
            </span>
            {sessionsError && (
              <button
                className="rounded-full bg-card px-2.5 py-1 text-[11px] font-semibold text-text-primary shadow-soft transition hover:bg-surface-subtle"
                onClick={() => void loadSessions()}
                type="button"
              >
                Reintentar
              </button>
            )}
            {!sessionsLoading &&
              !sessionsError &&
              latestClosed &&
              latestClosed.actualClosingBalance != null && (
                <span className="hidden items-center rounded-full bg-surface-subtle px-2.5 py-1 text-[11px] font-semibold text-text-secondary tabular-nums sm:inline-flex">
                  Contado {formatDop(latestClosed.actualClosingBalance, { decimals: 2 })}
                </span>
              )}
          </div>
          <div
            role="group"
            aria-label="Fecha de caja"
            className="flex items-center gap-0.5 rounded-full border border-border-soft bg-card p-1 shadow-soft"
          >
            <button
              aria-label="Día anterior"
              className="flex size-8 shrink-0 items-center justify-center rounded-full text-text-secondary transition hover:bg-surface-subtle"
              onClick={() => setDate((current) => shiftCashLedgerDate(current, -1))}
              type="button"
            >
              <ChevronLeft aria-hidden="true" className="size-4" />
            </button>
            <label htmlFor="cash-header-date" className="sr-only">
              Fecha de caja
            </label>
            <DatePickerInput
              id="cash-header-date"
              value={date}
              displayValue={formatOfficeShortDate(date)}
              onChange={(val) => val && setDate(val)}
              className="h-8 w-[166px] rounded-full border-0 bg-transparent px-2 text-xs font-semibold"
            />
            <button
              aria-label="Día siguiente"
              className="flex size-8 shrink-0 items-center justify-center rounded-full text-text-secondary transition hover:bg-surface-subtle"
              onClick={() => setDate((current) => shiftCashLedgerDate(current, 1))}
              type="button"
            >
              <ChevronRight aria-hidden="true" className="size-4" />
            </button>
            <button
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-surface-subtle px-2.5 text-xs font-bold text-text-primary transition hover:bg-primary-soft hover:text-primary"
              onClick={() => setDate(todayInOffice())}
              type="button"
            >
              Hoy <ShortcutBadge keys={['H']} />
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canCreateMovement && (
            <>
              <button
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-action-primary px-4 text-xs font-bold text-action-foreground shadow-lg shadow-emerald-500/25 transition-colors hover:bg-action-primary-hover"
                onClick={() => openMovement('in')}
                type="button"
              >
                + Entrada <ShortcutBadge keys={['E']} tone="onPrimary" />
              </button>
              <button
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-rose-500 px-4 text-xs font-bold text-white shadow-lg shadow-rose-500/25 transition-colors hover:bg-rose-600"
                onClick={() => openMovement('out')}
                type="button"
              >
                − Salida <ShortcutBadge keys={['S']} tone="onPrimary" />
              </button>
            </>
          )}
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                className="inline-flex h-10 items-center gap-2 rounded-full border border-border-soft bg-card px-4 text-xs font-bold text-text-primary shadow-soft transition hover:bg-surface-subtle"
                type="button"
              >
                Acciones <ChevronDown aria-hidden="true" className="size-4" />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={8}
                className="z-50 min-w-[220px] rounded-[20px] border border-border-soft bg-card p-1.5 shadow-modal"
              >
                {canCloseCash && (isCashOpen || Boolean(latestClosed)) && (
                  <DropdownMenu.Item
                    disabled={sessionsLoading || Boolean(sessionsError)}
                    onSelect={() => setSessionModalMode('close')}
                    className="cursor-pointer rounded-xl px-3 py-2.5 text-xs font-semibold text-text-primary outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-surface-subtle"
                  >
                    {latestClosed ? 'Editar cuadre' : 'Cuadrar'}
                  </DropdownMenu.Item>
                )}
                {canExportReports && (
                  <DropdownMenu.Item
                    disabled={loading || Boolean(error) || !ledgerData}
                    onSelect={handleExportExcel}
                    className="cursor-pointer rounded-xl px-3 py-2.5 text-xs font-semibold text-text-primary outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-surface-subtle"
                  >
                    Exportar Excel
                  </DropdownMenu.Item>
                )}
                <DropdownMenu.Item
                  disabled={loading || Boolean(error) || !ledgerData}
                  onSelect={handlePrint}
                  className="flex cursor-pointer items-center justify-between gap-4 rounded-xl px-3 py-2.5 text-xs font-semibold text-text-primary outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-surface-subtle"
                >
                  <span>Imprimir cuadre</span>
                  <ShortcutBadge keys={['Mod', 'P']} />
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </header>

      <div className="shrink-0">
        <CashHeroCard
          available={available}
          expense={totals.expense}
          income={totals.income}
          incomeCount={incomeCount}
          expenseCount={expenseCount}
          error={error}
          loading={loading && !ledgerData}
          onRetry={() => void loadLedger()}
          opening={totals.openingBalance}
        />
      </div>

      {mutationError && (
        <div
          className="mb-4 flex shrink-0 items-center gap-2 rounded-xl border border-state-danger/30 bg-state-danger-bg px-4 py-3 text-sm font-semibold text-state-danger"
          role="alert"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          {mutationError}
        </div>
      )}

      <div className="flex min-w-0 flex-col xl:min-h-0 xl:flex-1">
        <MovementLedger
          canCloseCash={canCloseCash}
          canCreate={canCreateMovement}
          canDelete={canDeleteMovement}
          canEdit={canCreateMovement}
          categories={categories}
          category={category}
          counts={counts}
          date={date}
          dateLabel={formatOfficeDate(date)}
          deletingId={deletingId}
          error={error}
          externalAmount={externalAmount}
          externalCount={externalMovements.length}
          filter={filter}
          isCashOpen={isCashOpen}
          latestClosed={latestClosed}
          loading={loading && !ledgerData}
          movements={visibleMovements}
          onCategoryChange={setCategory}
          onCloseSession={() => setSessionModalMode('close')}
          onDateChange={setDate}
          onDelete={handleDeleteMovement}
          onEdit={handleEditMovement}
          onFilterChange={setFilter}
          onNewIncome={() => openMovement('in')}
          onNewExpense={() => openMovement('out')}
          onNextDate={() => setDate((current) => shiftCashLedgerDate(current, 1))}
          onPreviousDate={() => setDate((current) => shiftCashLedgerDate(current, -1))}
          onPrint={handlePrint}
          onRetry={() => void loadLedger()}
          onSearchChange={setSearch}
          onToday={() => setDate(todayInOffice())}
          printDisabled={loading || Boolean(error) || !ledgerData}
          search={search}
          sessionsError={sessionsError}
          sessionsLoading={sessionsLoading}
          totalCount={ledger.movements.length}
        />
      </div>

      <MovementModal
        accounts={[]}
        defaultAccountId={openSession?.accountId || undefined}
        defaultType={defaultType}
        editingMovement={editingMovement}
        isOpen={isModalOpen}
        onClose={handleCloseMovementModal}
        onSubmit={handleCreateMovement}
      />

      <CashSessionModal
        accounts={[]}
        companyName={companyName}
        date={date}
        defaultAccountId={activeSession?.accountId || undefined}
        expectedBalance={ledgerData ? available : activeSession?.expectedClosingBalance}
        ledger={{ ...ledger, date }}
        openingBalance={totals.openingBalance}
        isOpen={sessionModalMode !== null}
        mode={sessionModalMode ?? 'close'}
        onClose={() => setSessionModalMode(null)}
        session={activeSession}
      />
    </div>
  );
}
