'use client';

import { invalidateAfterCashMutation } from '@/lib/cache-invalidation';
import { toast } from '@/lib/toast';

import { useCallback, useMemo, useState } from 'react';
import { AlertCircle, Download, Lock, Unlock, Wallet } from 'lucide-react';
import { MovementModal, type MovementFormValues } from './movement-modal';
import {
  createManualCashMovement,
  deleteCashMovement,
  getCashAccounts,
  getCashLedger,
  getCashSessions,
  getCashWeek,
  type CashLedgerDay,
  type CashLedgerMovement,
} from '@/lib/api/cash';
import { useClientCache } from '@/lib/use-client-cache';
import { usePermissions } from '@/lib/use-permissions';
import { formatDop, formatSignedDop, parseCurrencyInput } from '@/lib/currency';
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
import { CashAccountsBar } from './cash-accounts-bar';
import { CashHeroCard } from './cash-hero-card';
import { MovementLedger } from './cash-movement-ledger';
import { CashClosingSummary } from './cash-closing-summary';
import { CashSessionModal, type CashSessionModalMode } from './cash-session-modal';
import { formatOfficeDate, formatOfficeTime } from './cash-utils';

const emptyLedger: CashLedgerDay = {
  date: '',
  movements: [],
  totals: { openingBalance: 0, income: 0, expense: 0, balance: 0 },
};

function todayInOffice() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' });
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
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [sessionModalMode, setSessionModalMode] = useState<CashSessionModalMode | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [defaultType, setDefaultType] = useState<'in' | 'out'>('in');
  const [deletingId, setDeletingId] = useState('');
  const [mutationError, setMutationError] = useState('');

  const {
    data: accountsData,
    loading: accountsLoading,
    error: accountsError,
    retry: loadAccounts,
  } = useClientCache(
    'cash:accounts',
    getCashAccounts,
    60_000,
    'No se pudieron cargar las cuentas de caja.',
  );
  const accounts = accountsData ?? [];

  const ledgerFetcher = useCallback(
    () => (selectedAccountId ? getCashLedger(date, selectedAccountId) : getCashLedger(date)),
    [date, selectedAccountId],
  );
  const ledgerKey = selectedAccountId ? `cash:${date}:${selectedAccountId}` : `cash:${date}`;
  const {
    data: ledgerData,
    loading,
    error,
    retry: loadLedger,
  } = useClientCache(
    ledgerKey,
    ledgerFetcher,
    300_000,
    'No se pudo cargar el libro de caja.',
    true,
  );

  const weekFetcher = useCallback(
    () => (selectedAccountId ? getCashWeek(date, selectedAccountId) : getCashWeek(date)),
    [date, selectedAccountId],
  );
  const { data: weekData } = useClientCache(
    selectedAccountId ? `cash-week:${date}:${selectedAccountId}` : `cash-week:${date}`,
    weekFetcher,
    60_000,
    'No se pudo cargar la semana de caja.',
  );

  const sessionsFetcher = useCallback(
    () =>
      selectedAccountId
        ? getCashSessions({ date, accountId: selectedAccountId })
        : getCashSessions(date),
    [date, selectedAccountId],
  );
  const {
    data: sessionsData,
    loading: sessionsLoading,
    error: sessionsError,
    retry: loadSessions,
  } = useClientCache(
    selectedAccountId ? `cash:sessions:${date}:${selectedAccountId}` : `cash:sessions:${date}`,
    sessionsFetcher,
    30_000,
    'No se pudieron cargar las sesiones de caja.',
  );
  const sessions = sessionsData ?? [];
  const openSession = sessions.find((session) => session.status === 'OPEN') ?? null;
  const latestClosed = openSession
    ? null
    : (sessions.find((session) => session.status === 'CLOSED') ?? null);
  const sessionStatusLabel = sessionsLoading
    ? 'Cargando...'
    : sessionsError
      ? 'Sin datos'
      : openSession
        ? 'Abierta'
        : latestClosed
          ? 'Cerrada'
          : 'Sin abrir';
  const sessionStatusClass = sessionsLoading
    ? 'bg-surface-subtle text-text-muted'
    : sessionsError
      ? 'bg-state-danger-bg text-state-danger'
      : openSession
        ? 'bg-state-success-bg text-state-success'
        : latestClosed
          ? 'bg-state-neutral-bg text-state-neutral'
          : 'bg-state-warning-bg text-state-warning';

  const { data: settings } = useClientCache('settings', getSettings, 300_000);
  const ledger = ledgerData ?? emptyLedger;
  const companyName = settings?.companyName ?? 'Inversiones Willians Marte';
  const weekNet = (weekData?.days ?? []).reduce(
    (sum, day) => sum + day.income - day.expense,
    0,
  );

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
        accountId: values.accountId || selectedAccountId || undefined,
      });

      invalidateAfterCashMutation();
      loadLedger();
      setIsModalOpen(false);
      toast.success(
        values.type === 'in' ? 'Entrada registrada en caja.' : 'Salida registrada en caja.',
      );
    },
    [date, loadLedger, selectedAccountId],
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

  function handleExportExcel() {
    if (loading || error || !ledgerData) return;
    setMutationError('');
    try {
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
            { header: 'Cuenta', key: 'account', type: 'string', width: 22 },
            { header: 'Monto', key: 'amount', type: 'currency', width: 16 },
            { header: 'Afecta saldo', key: 'affectsBalance', type: 'string', width: 14 },
          ],
          rows: ledger.movements.map((movement) => ({
            time: formatOfficeTime(movement.movementDate),
            type: movement.type === 'IN' ? 'Entrada' : 'Salida',
            person: movement.person,
            description: movement.description,
            category: movement.category,
            method: movement.paymentMethod ?? '',
            account: movement.accountName ?? ledger.accountName ?? 'Todas las cuentas',
            amount: movement.affectsBalance && movement.type === 'OUT' ? -movement.amount : movement.amount,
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
  useShortcutAction('new', () => {
    if (canCreateMovement) openMovement('in');
  });
  useShortcutAction('cash-in', () => {
    if (canCreateMovement) openMovement('in');
  });
  useShortcutAction('cash-out', () => {
    if (canCreateMovement) openMovement('out');
  });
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

      <CashAccountsBar
        accounts={accounts}
        error={accountsError}
        loading={accountsLoading}
        onAccountsChanged={() => {
          loadAccounts();
          loadLedger();
          loadSessions();
        }}
        onRetry={() => loadAccounts()}
        onSelect={(accountId) => setSelectedAccountId(accountId)}
        selectedAccountId={selectedAccountId}
      />

      <section
        aria-label="Sesión de caja del día"
        className="flex flex-wrap items-center justify-between gap-3 rounded-panel bg-card px-4 py-3 shadow-card dark:ring-1 dark:ring-white/5"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
            <Wallet aria-hidden="true" className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-text-muted">
              Sesión de caja · <span className="capitalize">{formatOfficeDate(date)}</span>
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  'inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                  sessionStatusClass,
                )}
              >
                {sessionStatusLabel}
              </span>
              {openSession && (
                <span className="text-xs font-medium tabular-nums text-text-secondary">
                  Apertura {formatDop(openSession.openingBalance, { decimals: 2 })}
                </span>
              )}
              {latestClosed && latestClosed.actualClosingBalance != null && (
                <span className="text-xs font-medium tabular-nums text-text-secondary">
                  Contado {formatDop(latestClosed.actualClosingBalance, { decimals: 2 })}
                </span>
              )}
              {weekData && (
                <span className="text-xs font-medium tabular-nums text-text-muted">
                  Semana{' '}
                  {formatSignedDop(Math.abs(weekNet), { decimals: 2, negative: weekNet < 0 })}
                </span>
              )}
              {openSession && openSession.accountName && !selectedAccountId && (
                <span className="text-xs font-medium text-text-muted">{openSession.accountName}</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {sessionsError && (
            <button
              className="h-9 rounded-full bg-card px-3.5 text-xs font-semibold text-text-primary shadow-soft transition-colors hover:bg-surface-subtle"
              onClick={() => loadSessions()}
              type="button"
            >
              Reintentar sesión
            </button>
          )}
          {canExportReports && (
            <button
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-soft bg-card px-3.5 text-xs font-bold text-text-primary transition-colors hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-50"
              disabled={loading || Boolean(error) || !ledgerData}
              onClick={handleExportExcel}
              type="button"
            >
              <Download aria-hidden="true" className="size-3.5" />
              Exportar Excel
            </button>
          )}
          {canCloseCash && (
            openSession ? (
              <button
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-bold text-text-inverse shadow-action transition-colors hover:bg-primary-hover"
                onClick={() => setSessionModalMode('close')}
                type="button"
              >
                <Lock aria-hidden="true" className="size-3.5" />
                Cerrar / Arqueo
              </button>
            ) : (
              <button
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary-soft px-3.5 text-xs font-bold text-primary transition-colors hover:bg-primary-border disabled:opacity-50"
                disabled={sessionsLoading}
                onClick={() => setSessionModalMode('open')}
                type="button"
              >
                <Unlock aria-hidden="true" className="size-3.5" />
                Abrir caja
              </button>
            )
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <MovementLedger
          canCreate={canCreateMovement}
          canDelete={canDeleteMovement}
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
        accounts={accounts}
        defaultAccountId={selectedAccountId || openSession?.accountId || undefined}
        defaultType={defaultType}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleCreateMovement}
      />

      <CashSessionModal
        accounts={accounts}
        date={date}
        defaultAccountId={selectedAccountId || openSession?.accountId || undefined}
        expectedBalance={ledgerData ? available : openSession?.expectedClosingBalance}
        isOpen={sessionModalMode !== null}
        mode={sessionModalMode ?? 'open'}
        onClose={() => setSessionModalMode(null)}
        onSaved={() => {
          loadLedger();
          loadAccounts();
          loadSessions();
        }}
        session={openSession}
      />
    </div>
  );
}
