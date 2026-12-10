'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { MovementModal, type MovementFormValues } from './movement-modal';
import {
  createManualCashMovement,
  deleteCashMovement,
  getCashLedger,
  type CashLedgerDay,
  type CashLedgerMovement,
} from '@/lib/api/cash';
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
  const [ledger, setLedger] = useState<CashLedgerDay>(emptyLedger);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<CashMovementFilter>('all');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [deletingId, setDeletingId] = useState('');
  const [mutationError, setMutationError] = useState('');
  const [companyName, setCompanyName] = useState('Inversiones Willians Marte');
  const requestIdRef = useRef(0);

  const loadLedger = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError('');
    try {
      const result = await getCashLedger(date);
      if (requestId === requestIdRef.current) setLedger(result);
    } catch {
      if (requestId === requestIdRef.current) setError('No se pudo cargar el libro de caja.');
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    queueMicrotask(() => void loadLedger());
  }, [loadLedger]);

  useEffect(() => {
    getSettings()
      .then((settings) => setCompanyName(settings.companyName))
      .catch(() => undefined);
  }, []);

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

      await loadLedger();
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
        await loadLedger();
      } catch {
        setMutationError('No se pudo eliminar el movimiento de Caja.');
      } finally {
        setDeletingId('');
      }
    },
    [loadLedger],
  );

  function handlePrint() {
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

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-page px-4 pb-8 pt-2 font-sans text-text-primary sm:px-6">
      {mutationError && (
        <div
          className="mb-4 flex items-center gap-2 rounded-xl border border-state-danger/30 bg-state-danger-bg px-4 py-3 text-sm font-semibold text-state-danger"
          role="alert"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          {mutationError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <CashHeroCard
          available={available}
          date={date}
          expense={totals.expense}
          income={totals.income}
          loading={loading}
          onDateChange={setDate}
          onNewMovement={() => setIsModalOpen(true)}
          onNextDate={() => setDate((current) => shiftCashLedgerDate(current, 1))}
          onPreviousDate={() => setDate((current) => shiftCashLedgerDate(current, -1))}
          onToday={() => setDate(todayInOffice())}
          opening={totals.openingBalance}
        />
        <CashWeeklyFlow
          date={date}
          ledger={ledger}
          ledgerError={error}
          onSelectDate={setDate}
        />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-12">
        <MovementLedger
          categories={categories}
          category={category}
          counts={counts}
          dateLabel={formatOfficeDate(date)}
          deletingId={deletingId}
          error={error}
          filter={filter}
          loading={loading}
          movements={visibleMovements}
          onCategoryChange={setCategory}
          onDelete={handleDeleteMovement}
          onFilterChange={setFilter}
          onNewMovement={() => setIsModalOpen(true)}
          onRetry={() => void loadLedger()}
          onSearchChange={setSearch}
          search={search}
        />
        <CashClosingSummary
          error={error}
          ledger={ledger}
          loading={loading}
          onPrint={handlePrint}
          onRetry={() => void loadLedger()}
        />
      </div>

      <MovementModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleCreateMovement}
      />
    </div>
  );
}
