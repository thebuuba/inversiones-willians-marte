'use client';

import { invalidateAfterCashMutation } from '@/lib/cache-invalidation';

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
import { invalidateCachePrefix, useClientCache } from '@/lib/use-client-cache';
import { parseCurrencyInput } from '@/lib/currency';
import {
  buildCashClosingPrintDocument,
  buildManualCashMovementDate,
  filterCashMovements,
  shiftCashLedgerDate,
  type CashMovementFilter,
} from './cash-ledger.helpers';
import { getSettings } from '@/lib/api/settings';
import { CashHeroCard } from './cash-hero-card';
import { CashWeeklyFlow } from './cash-weekly-flow';
import { MovementLedger } from './cash-movement-ledger';
import { CashClosingSummary } from './cash-closing-summary';
import { CashChannelStrip } from './cash-channel-strip';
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
      invalidateCachePrefix('cash:');
      invalidateCachePrefix('cash-week:');
      invalidateCachePrefix('dashboard-cash-');
      loadLedger();
      setIsModalOpen(false);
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
        invalidateCachePrefix('cash:');
        invalidateCachePrefix('cash-week:');
        invalidateCachePrefix('dashboard-cash-');
        loadLedger();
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
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;
    printWindow.opener = null;
    printWindow.document.write(buildCashClosingPrintDocument({ ...ledger, date }, companyName));
    printWindow.document.close();
    printWindow.focus();
    window.setTimeout(() => {
      printWindow.print();
      printWindow.close();
    }, 250);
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
        date={date}
        expense={totals.expense}
        income={totals.income}
        incomeCount={incomeCount}
        expenseCount={expenseCount}
        error={error}
        loading={loading && !ledgerData}
        onDateChange={setDate}
        onNewIncome={() => openMovement('in')}
        onNewExpense={() => openMovement('out')}
        onPrint={handlePrint}
        onRetry={() => void loadLedger()}
        onNextDate={() => setDate((current) => shiftCashLedgerDate(current, 1))}
        onPreviousDate={() => setDate((current) => shiftCashLedgerDate(current, -1))}
        onToday={() => setDate(todayInOffice())}
        opening={totals.openingBalance}
      />

      <CashChannelStrip
        movements={ledger.movements}
        loading={loading && !ledgerData}
        error={error}
        filter={filter}
        onToggleExternal={() =>
          setFilter((current) => current === 'external' ? 'all' : 'external')
        }
        onRetry={() => void loadLedger()}
      />

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <MovementLedger
          categories={categories}
          category={category}
          counts={counts}
          dateLabel={formatOfficeDate(date)}
          deletingId={deletingId}
          error={error}
          filter={filter}
          loading={loading && !ledgerData}
          movements={visibleMovements}
          onCategoryChange={setCategory}
          onDelete={handleDeleteMovement}
          onFilterChange={setFilter}
          onNewIncome={() => openMovement('in')}
          onNewExpense={() => openMovement('out')}
          onRetry={() => void loadLedger()}
          onSearchChange={setSearch}
          search={search}
        />
        <aside aria-label="Tesorería y cierre" className="min-w-0 space-y-5 xl:sticky xl:top-[84px]">
          <CashWeeklyFlow
            date={date}
            ledger={ledger}
            ledgerError={error}
            onRetryLedger={() => void loadLedger()}
            onSelectDate={setDate}
          />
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
