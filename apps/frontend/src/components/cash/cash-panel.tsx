'use client';

import { invalidateAfterCashMutation } from '@/lib/cache-invalidation';
import { toast } from '@/lib/toast';

import { useCallback, useMemo, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { MovementModal, type MovementFormValues } from './movement-modal';
import {
  createManualCashMovement,
  deleteCashMovement,
  getCashLedger,
  type CashLedgerDay,
  type CashLedgerMovement,
} from '@/lib/api/cash';
import { useClientCache } from '@/lib/use-client-cache';
import { parseCurrencyInput } from '@/lib/currency';
import { printHtmlDocument } from '@/lib/print-document';
import { useShortcutAction } from '@/lib/use-keyboard-shortcuts';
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
import { CashClosingSummary } from './cash-closing-summary';
import { formatOfficeDate } from './cash-utils';

const emptyLedger: CashLedgerDay = {
  date: '',
  movements: [],
  totals: { openingBalance: 0, income: 0, expense: 0, balance: 0 },
};

function todayInOffice() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' });
}

export function CashPanel() {
  const [date, setDate] = useState(todayInOffice);
  const [filter, setFilter] = useState<CashMovementFilter>('all');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [defaultType, setDefaultType] = useState<'in' | 'out'>('in');
  const [deletingId, setDeletingId] = useState('');
  const [mutationError, setMutationError] = useState('');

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
    true,
  );
  const { data: settings } = useClientCache('settings', getSettings, 300_000);
  const ledger = ledgerData ?? emptyLedger;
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
      });

      invalidateAfterCashMutation();
      loadLedger();
      setIsModalOpen(false);
      toast.success(
        values.type === 'in' ? 'Entrada registrada en caja.' : 'Salida registrada en caja.',
      );
    },
    [date, loadLedger],
  );

  const handleDeleteMovement = useCallback(
    async (movement: CashLedgerMovement) => {
      setDeletingId(movement.id);
      setMutationError('');
      try {
        await deleteCashMovement(movement.id, movement.sourceType);
        invalidateAfterCashMutation();
        loadLedger();
        toast.success('Movimiento eliminado.');
      } catch {
        setMutationError('No se pudo eliminar el movimiento de Caja.');
      } finally {
        setDeletingId('');
      }
    },
    [loadLedger],
  );

  function handlePrint() {
    if (loading || error || !ledgerData) return;
    setMutationError('');
    const title = `Cuadre de caja - ${date}`;
    if (!printHtmlDocument(buildCashClosingPrintDocument({ ...ledger, date }, companyName), { title })) {
      setMutationError('No se pudo abrir el diálogo de impresión en este dispositivo.');
    }
  }

  const { totals } = ledger;
  const balanceMovements = ledger.movements.filter((movement) => movement.affectsBalance);
  const externalMovements = ledger.movements.filter((movement) => !movement.affectsBalance);
  const incomeCount = balanceMovements.filter((movement) => movement.type === 'IN').length;
  const expenseCount = balanceMovements.filter((movement) => movement.type === 'OUT').length;
  const available = totals.openingBalance + totals.balance;
  const counts: Record<CashMovementFilter, number> = {
    all: ledger.movements.length,
    in: incomeCount,
    out: expenseCount,
    external: externalMovements.length,
  };

  function openMovement(type: 'in' | 'out') {
    setDefaultType(type);
    setIsModalOpen(true);
  }

  useShortcutAction('print', handlePrint, { enabled: !loading && !error && Boolean(ledgerData) });
  useShortcutAction('new', () => openMovement('in'));
  useShortcutAction('cash-in', () => openMovement('in'));
  useShortcutAction('cash-out', () => openMovement('out'));
  useShortcutAction('cash-today', () => setDate(todayInOffice()));
  useShortcutAction('cash-prev-day', () => setDate((current) => shiftCashLedgerDate(current, -1)));
  useShortcutAction('cash-next-day', () => setDate((current) => shiftCashLedgerDate(current, 1)));

  return (
    <div className="min-h-screen w-full space-y-5 bg-page px-4 pb-10 pt-2 font-sans text-text-primary sm:px-6 xl:px-8">
      {mutationError && (
        <div
          className="mb-4 flex items-center gap-2 rounded-xl border border-state-danger/30 bg-state-danger-bg px-4 py-3 text-sm font-semibold text-state-danger"
          role="alert"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          {mutationError}
        </div>
      )}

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

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <MovementLedger
          categories={categories}
          category={category}
          counts={counts}
          date={date}
          dateLabel={formatOfficeDate(date)}
          deletingId={deletingId}
          error={error}
          filter={filter}
          loading={loading && !ledgerData}
          movements={visibleMovements}
          onCategoryChange={setCategory}
          onDateChange={setDate}
          onDelete={handleDeleteMovement}
          onFilterChange={setFilter}
          onNewIncome={() => openMovement('in')}
          onNewExpense={() => openMovement('out')}
          onNextDate={() => setDate((current) => shiftCashLedgerDate(current, 1))}
          onPreviousDate={() => setDate((current) => shiftCashLedgerDate(current, -1))}
          onRetry={() => void loadLedger()}
          onSearchChange={setSearch}
          onToday={() => setDate(todayInOffice())}
          search={search}
        />
        <aside aria-label="Resumen de cierre" className="min-w-0 xl:sticky xl:top-[84px]">
          <CashClosingSummary
            error={error}
            ledger={ledger}
            loading={loading && !ledgerData}
            onPrint={handlePrint}
            onRetry={() => void loadLedger()}
          />
        </aside>
      </div>

      <MovementModal
        defaultType={defaultType}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleCreateMovement}
      />
    </div>
  );
}
