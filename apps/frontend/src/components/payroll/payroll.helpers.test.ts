import assert from 'node:assert/strict';
import test from 'node:test';
import type { PayrollEntryItem, PayrollQueueClient } from '@inversiones/shared';
import {
  allocatePartialPayrollWithdrawal,
  buildPayrollHandoverPrintHtml,
  buildPayrollSheetPrintHtml,
  computePayrollReconciliation,
  computeWithdrawalPreview,
  filterPayrollQueue,
  formatCardLabel,
  formatPayrollDay,
  sortPayrollQueuePendingFirst,
} from './payroll.helpers.ts';
import {
  buildMonthPickerOptions,
  currentPeriodMonth,
  defaultBatchDateForMonth,
  deriveRunPeriodMonth,
  formatPeriodMonthLabel,
  shiftPeriodMonth,
  todayIso,
} from './payroll-shared.ts';
import {
  clearClientCache,
  readClientCache,
  writeClientCache,
} from '../../lib/client-cache.ts';
import { invalidateAfterLoanMutation } from '../../lib/cache-invalidation.ts';

function makeClient(overrides: Partial<PayrollQueueClient> = {}): PayrollQueueClient {
  return {
    clientId: 1,
    firstName: 'Ana',
    lastName: 'Pérez',
    phone: '809-555-0101',
    identification: '001-1234567-8',
    payrollDay: '25',
    cards: [
      {
        id: 'card-1',
        clientId: 1,
        bank: 'Banreservas',
        last4: '4821',
        label: 'Nómina',
        inCustody: true,
        active: true,
        hasPin: false,
        createdAt: '2026-12-01T12:00:00.000Z',
      },
    ],
    activeLoans: [
      {
        id: 'loan-1',
        loanNumber: 47,
        balance: 4500,
        nextInstallmentAmount: 1200,
        overdueAmount: 0,
        paidInRun: 0,
        coveredInRun: false,
        interestType: 'FIXED',
        paymentFreq: 'MONTHLY',
      },
    ],
    entries: [],
    expectedTotal: 1200,
    remainingToCollect: 1200,
    withdrawnInRun: 0,
    appliedInRun: 0,
    externalAppliedInRun: 0,
    pendingChangeInRun: 0,
    deliveredChangeInRun: 0,
    rowStatus: 'PENDING_COLLECTION',
    ...overrides,
  };
}

function makeEntry(overrides: Partial<PayrollEntryItem> = {}): PayrollEntryItem {
  return {
    id: 'entry-1',
    runId: 'run-1',
    runTitle: 'Nómina 25 · Dic 2026',
    clientId: 1,
    clientName: 'Ana Pérez',
    cardId: 'card-1',
    bankSnapshot: 'Banreservas',
    cardLast4Snapshot: '4821',
    withdrawnAmount: 5000,
    appliedTotal: 4500,
    changeAmount: 500,
    changeStatus: 'PENDING',
    entryStatus: 'COLLECTED',
    withdrawnDate: '2026-12-18',
    paymentIds: [],
    createdAt: '2026-12-18T14:00:00.000Z',
    ...overrides,
  };
}

test('filterPayrollQueue matches client name, identification and loan numbers', () => {
  const queue = [
    makeClient({ clientId: 3, firstName: 'Zuleika', lastName: 'Ramos', cards: [], activeLoans: [] }),
    makeClient({ clientId: 4, firstName: 'Ángel', lastName: 'Brito', cards: [], activeLoans: [] }),
    makeClient(),
    makeClient({
      clientId: 2,
      firstName: 'Luis',
      lastName: 'Martínez',
      identification: '402-9988776-5',
      cards: [],
      activeLoans: [
        {
          id: 'loan-2',
          loanNumber: 118,
          balance: 2000,
          nextInstallmentAmount: 700,
          overdueAmount: 0,
          paidInRun: 0,
          coveredInRun: false,
          interestType: 'FIXED',
          paymentFreq: 'MONTHLY',
        },
      ],
    }),
  ];

  assert.deepEqual(
    filterPayrollQueue(queue).map((client) => client.clientId),
    [1, 4, 2, 3],
  );
  assert.deepEqual(
    filterPayrollQueue(queue, { query: 'ana' }).map((client) => client.clientId),
    [1],
  );
  assert.deepEqual(
    filterPayrollQueue(queue, { query: 'PEREZ' }).map((client) => client.clientId),
    [1],
  );
  assert.deepEqual(
    filterPayrollQueue(queue, { query: '9988776' }).map((client) => client.clientId),
    [2],
  );
  assert.deepEqual(
    filterPayrollQueue(queue, { query: '118' }).map((client) => client.clientId),
    [2],
  );
});

test('filterPayrollQueue matches last 4 digits even when pasted with bullets or asterisks', () => {
  const queue = [makeClient(), makeClient({ clientId: 2, firstName: 'Luis', lastName: 'Martínez', cards: [] })];

  for (const query of ['4821', '**** 4821', '•••• 4821', '  * 4821 ']) {
    assert.deepEqual(
      filterPayrollQueue(queue, { query }).map((client) => client.clientId),
      [1],
      query,
    );
  }
  assert.deepEqual(filterPayrollQueue(queue, { query: '821' }).map((client) => client.clientId), [1]);
  assert.deepEqual(filterPayrollQueue(queue, { query: '9999' }), []);
});

test('filterPayrollQueue matches bank names and filters by bank and status', () => {
  const queue = [
    makeClient(),
    makeClient({
      clientId: 2,
      firstName: 'Luis',
      lastName: 'Martínez',
      cards: [
        {
          id: 'card-2',
          clientId: 2,
          bank: 'Popular',
          last4: '7700',
          inCustody: false,
          active: true,
          hasPin: false,
          createdAt: '2026-12-01T12:00:00.000Z',
        },
      ],
      rowStatus: 'PENDING_CHANGE',
    }),
    makeClient({
      clientId: 3,
      firstName: 'Rosa',
      lastName: 'Díaz',
      cards: [],
      rowStatus: 'COMPLETED',
    }),
  ];

  assert.deepEqual(filterPayrollQueue(queue, { query: 'popular' }).map((c) => c.clientId), [2]);
  assert.deepEqual(
    filterPayrollQueue(queue, { bankFilter: 'Popular' }).map((c) => c.clientId),
    [2],
  );
  assert.deepEqual(
    filterPayrollQueue(queue, { bankFilter: 'Banreservas' }).map((c) => c.clientId),
    [1],
  );
  assert.deepEqual(
    filterPayrollQueue(queue, { statusFilter: 'PENDING_COLLECTION' }).map((c) => c.clientId),
    [1],
  );
  assert.deepEqual(
    filterPayrollQueue(queue, { statusFilter: 'PENDING_CHANGE' }).map((c) => c.clientId),
    [2],
  );
  assert.deepEqual(
    filterPayrollQueue(queue, { statusFilter: 'COMPLETED' }).map((c) => c.clientId),
    [3],
  );
  assert.deepEqual(
    filterPayrollQueue(queue, { statusFilter: 'ALL', bankFilter: 'ALL' }).map((c) => c.clientId),
    [1, 2, 3],
  );
});

test('filterPayrollQueue ignores inactive cards when matching', () => {
  const queue = [
    makeClient({
      cards: [
        {
          id: 'card-1',
          clientId: 1,
          bank: 'Banreservas',
          last4: '4821',
          inCustody: true,
          active: false,
          hasPin: false,
          createdAt: '2026-12-01T12:00:00.000Z',
        },
      ],
    }),
  ];

  assert.deepEqual(filterPayrollQueue(queue, { query: '4821' }), []);
  assert.deepEqual(filterPayrollQueue(queue, { bankFilter: 'Banreservas' }), []);
});

test('computeWithdrawalPreview uses exact integer-cent arithmetic', () => {
  const preview = computeWithdrawalPreview(0.3, { loan1: 0.1, loan2: 0.2 });
  assert.equal(preview.withdrawn, 0.3);
  assert.equal(preview.appliedTotal, 0.3);
  assert.equal(preview.changeAmount, 0);
  assert.equal(preview.exceedsWithdrawn, false);
  assert.equal(preview.hasValidPayment, true);

  const partial = computeWithdrawalPreview(5000, { loan1: 1200.55, loan2: 300.45 });
  assert.equal(partial.withdrawn, 5000);
  assert.equal(partial.appliedTotal, 1501);
  assert.equal(partial.changeAmount, 3499);
  assert.equal(partial.exceedsWithdrawn, false);
  assert.equal(partial.hasValidPayment, true);
});

test('computeWithdrawalPreview flags overpayments and ignores invalid amounts', () => {
  const over = computeWithdrawalPreview(100, { loan1: 80, loan2: 30 });
  assert.equal(over.appliedTotal, 110);
  assert.equal(over.changeAmount, 0);
  assert.equal(over.exceedsWithdrawn, true);
  assert.equal(over.hasValidPayment, false);

  const empty = computeWithdrawalPreview(100, { loan1: 0 });
  assert.equal(empty.appliedTotal, 0);
  assert.equal(empty.changeAmount, 100);
  assert.equal(empty.exceedsWithdrawn, false);
  assert.equal(empty.hasValidPayment, false);

  const invalid = computeWithdrawalPreview(100, {
    loan1: Number.NaN,
    loan2: -25,
  });
  assert.equal(invalid.appliedTotal, 0);
  assert.equal(invalid.changeAmount, 100);
  assert.equal(invalid.hasValidPayment, false);
});

test('formatCardLabel and formatPayrollDay render friendly labels', () => {
  assert.equal(formatCardLabel('Banreservas', '4821'), 'Banreservas · •••• 4821');
  assert.equal(formatCardLabel('Popular', '**** 7700'), 'Popular · •••• 7700');
  assert.equal(formatCardLabel('BHD'), 'BHD · ••••');
  assert.equal(formatPayrollDay('25'), 'Día 25');
  assert.equal(formatPayrollDay('15_30'), '15 y 30');
  assert.equal(formatPayrollDay(null), 'Sin asignar');
});

test('buildPayrollHandoverPrintHtml prints a crisp black-on-white receipt', () => {
  const html = buildPayrollHandoverPrintHtml(makeEntry(), 'Inversiones Willians Marte');

  assert.match(html, /<!doctype html>/i);
  assert.match(html, /Comprobante de Retiro y Sobrante/);
  assert.match(html, /Inversiones Willians Marte/);
  assert.match(html, /Ana Pérez/);
  assert.match(html, /Banreservas · •••• 4821/);
  assert.match(html, /RD\$ 5,000\.00/);
  assert.match(html, /RD\$ 4,500\.00/);
  assert.match(html, /RD\$ 500\.00/);
  assert.match(html, /background: #ffffff/);
  assert.match(html, /color: #000000/);
});

test('buildPayrollHandoverPrintHtml escapes client-controlled text', () => {
  const html = buildPayrollHandoverPrintHtml(
    makeEntry({ clientName: '<script>alert(1)</script>' }),
  );
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
});

test('filterPayrollQueue filters skipped clients by the SKIPPED status', () => {
  const queue = [
    makeClient(),
    makeClient({ clientId: 2, firstName: 'Luis', lastName: 'Martínez', rowStatus: 'SKIPPED' }),
    makeClient({ clientId: 3, firstName: 'Rosa', lastName: 'Díaz', rowStatus: 'COMPLETED' }),
  ];

  assert.deepEqual(
    filterPayrollQueue(queue, { statusFilter: 'SKIPPED' }).map((client) => client.clientId),
    [2],
  );
  assert.deepEqual(
    filterPayrollQueue(queue, { statusFilter: 'ALL' }).map((client) => client.clientId),
    [1, 2, 3],
  );
});

test('buildPayrollSheetPrintHtml crosses out skipped clients with a notebook line', () => {
  const html = buildPayrollSheetPrintHtml(
    {
      id: 'run-1',
      title: 'Nómina 25 · Dic 2026',
      status: 'OPEN',
      createdAt: '2026-12-18T12:00:00.000Z',
      totalWithdrawn: 5000,
      totalApplied: 4500,
      pendingChangeTotal: 500,
      deliveredChangeTotal: 0,
      entriesCount: 1,
      processedClientsCount: 1,
      pendingChangeCount: 1,
    },
    [
      makeClient(),
      makeClient({ clientId: 2, firstName: 'Luis', lastName: 'Martínez', rowStatus: 'SKIPPED' }),
    ],
  );

  assert.match(html, /Luis Martínez/);
  assert.match(html, /text-decoration: line-through/);
  assert.match(html, /opacity: 0\.65/);
  assert.match(html, /No pagó/);
  assert.doesNotMatch(html, /\b(?:Abierta|Cerrada)\b/);
});

test('buildPayrollSheetPrintHtml summarizes a run and its queue', () => {
  const html = buildPayrollSheetPrintHtml(
    {
      id: 'run-1',
      title: 'Nómina 25 · Dic 2026',
      status: 'OPEN',
      createdAt: '2026-12-18T12:00:00.000Z',
      totalWithdrawn: 5000,
      totalApplied: 4500,
      pendingChangeTotal: 500,
      deliveredChangeTotal: 0,
      entriesCount: 1,
      processedClientsCount: 1,
      pendingChangeCount: 1,
    },
    [makeClient()],
  );

  assert.match(html, /Nómina 25 · Dic 2026/);
  assert.match(html, /Ana Pérez/);
  assert.match(html, /Banreservas · •••• 4821/);
  assert.match(html, /RD\$ 5,000\.00/);
  assert.match(html, /RD\$ 4,500\.00/);
  assert.doesNotMatch(html, /\b(?:Abierta|Cerrada)\b/);
});

test('currentPeriodMonth returns a valid year-month key', () => {
  assert.match(currentPeriodMonth(), /^\d{4}-(0[1-9]|1[0-2])$/);
});

test('shiftPeriodMonth moves across month and year boundaries', () => {
  assert.equal(shiftPeriodMonth('2026-03', 0), '2026-03');
  assert.equal(shiftPeriodMonth('2026-12', 1), '2027-01');
  assert.equal(shiftPeriodMonth('2026-01', -1), '2025-12');
  assert.equal(shiftPeriodMonth('2026-07', 6), '2027-01');
  assert.equal(shiftPeriodMonth('2026-01', -13), '2024-12');
  assert.equal(shiftPeriodMonth('2024-02', 1), '2024-03');
  assert.equal(shiftPeriodMonth('invalid', 1), shiftPeriodMonth(currentPeriodMonth(), 1));
});

test('formatPeriodMonthLabel renders full Spanish month names', () => {
  assert.equal(formatPeriodMonthLabel('2026-01'), 'Enero 2026');
  assert.equal(formatPeriodMonthLabel('2026-09'), 'Septiembre 2026');
  assert.equal(formatPeriodMonthLabel('2026-12'), 'Diciembre 2026');
  assert.equal(formatPeriodMonthLabel('2026-13'), '2026-13');
  assert.equal(formatPeriodMonthLabel('invalido'), 'invalido');
});

test('deriveRunPeriodMonth prefers periodMonth and falls back to the Dominican calendar month', () => {
  assert.equal(
    deriveRunPeriodMonth({ periodMonth: '2026-11', createdAt: '2026-12-18T14:00:00.000Z' }),
    '2026-11',
  );
  assert.equal(
    deriveRunPeriodMonth({ periodMonth: null, createdAt: '2026-03-15T15:00:00.000Z' }),
    '2026-03',
  );
  assert.equal(
    deriveRunPeriodMonth({ periodMonth: 'invalid', createdAt: '2026-03-15T15:00:00.000Z' }),
    '2026-03',
  );
  // 2026-01-01 02:00 UTC is still 2025-12-31 22:00 in America/Santo_Domingo.
  assert.equal(deriveRunPeriodMonth({ createdAt: '2026-01-01T02:00:00.000Z' }), '2025-12');
  assert.equal(deriveRunPeriodMonth({ createdAt: 'not-a-date' }), currentPeriodMonth());
});

test('defaultBatchDateForMonth uses today for the current month and the 25th otherwise', () => {
  const current = currentPeriodMonth();
  assert.equal(defaultBatchDateForMonth(current), todayIso());
  assert.equal(defaultBatchDateForMonth('1999-02'), '1999-02-25');
  assert.equal(defaultBatchDateForMonth('2099-12'), '2099-12-25');
  assert.equal(defaultBatchDateForMonth('invalid'), todayIso());
});

test('buildMonthPickerOptions returns a 19-month window centered on the selected month', () => {
  const options = buildMonthPickerOptions('2026-06');
  assert.equal(options.length, 19);
  assert.deepEqual(options[0], { value: '2026-12', label: 'Diciembre 2026' });
  assert.deepEqual(options[18], { value: '2025-06', label: 'Junio 2025' });
  assert.equal(new Set(options.map((option) => option.value)).size, 19);
  assert.deepEqual(options.find((option) => option.value === '2026-06'), {
    value: '2026-06',
    label: 'Junio 2026',
  });

  const fallback = buildMonthPickerOptions('invalid');
  assert.equal(fallback.length, 19);
  assert.ok(fallback.some((option) => option.value === currentPeriodMonth()));
});

test('allocatePartialPayrollWithdrawal distributes sequentially in cents without exceeding limits', () => {
  assert.deepEqual(
    allocatePartialPayrollWithdrawal(1000, [
      { id: 'loan-1', dueAmount: 400 },
      { id: 'loan-2', dueAmount: 700 },
    ]),
    [
      { loanId: 'loan-1', amount: 400 },
      { loanId: 'loan-2', amount: 600 },
    ],
  );

  assert.deepEqual(
    allocatePartialPayrollWithdrawal(0.3, [
      { id: 'loan-1', dueAmount: 0.1 },
      { id: 'loan-2', dueAmount: 0.2 },
    ]),
    [
      { loanId: 'loan-1', amount: 0.1 },
      { loanId: 'loan-2', amount: 0.2 },
    ],
  );

  assert.deepEqual(
    allocatePartialPayrollWithdrawal(500, [
      { id: 'loan-1', dueAmount: 0 },
      { id: 'loan-2', dueAmount: Number.NaN },
      { id: 'loan-3', dueAmount: -25 },
      { id: 'loan-4', dueAmount: 100 },
    ]),
    [{ loanId: 'loan-4', amount: 100 }],
  );

  assert.deepEqual(
    allocatePartialPayrollWithdrawal(200, [
      { id: 'loan-1', dueAmount: 800 },
      { id: 'loan-2', dueAmount: 500 },
    ]),
    [{ loanId: 'loan-1', amount: 200 }],
  );

  assert.deepEqual(
    allocatePartialPayrollWithdrawal(0, [{ id: 'loan-1', dueAmount: 100 }]),
    [],
  );
  assert.deepEqual(
    allocatePartialPayrollWithdrawal(100, [{ id: 'loan-1', dueAmount: 100 }]),
    [{ loanId: 'loan-1', amount: 100 }],
  );
  assert.deepEqual(
    allocatePartialPayrollWithdrawal(99999, [
      { id: 'loan-1', dueAmount: 100 },
      { id: 'loan-2', dueAmount: 200 },
    ]),
    [
      { loanId: 'loan-1', amount: 100 },
      { loanId: 'loan-2', amount: 200 },
    ],
  );
});

test('computePayrollReconciliation summarizes progress, cash on hand and pending alerts from the queue', () => {
  const queue = [
    makeClient({
      clientId: 1,
      expectedTotal: 1200,
      rowStatus: 'PENDING_COLLECTION',
    }),
    makeClient({
      clientId: 2,
      firstName: 'Luis',
      lastName: 'Martínez',
      cards: [],
      expectedTotal: 800,
      appliedInRun: 800,
      withdrawnInRun: 1000,
      pendingChangeInRun: 500,
      rowStatus: 'PENDING_CHANGE',
    }),
    makeClient({
      clientId: 3,
      firstName: 'Rosa',
      lastName: 'Díaz',
      cards: [],
      expectedTotal: 5000,
      rowStatus: 'SKIPPED',
    }),
    makeClient({
      clientId: 4,
      firstName: 'Mario',
      lastName: 'Santos',
      cards: [
        {
          id: 'card-4',
          clientId: 4,
          bank: 'Popular',
          last4: '9999',
          inCustody: false,
          active: false,
          hasPin: false,
          createdAt: '2026-12-01T12:00:00.000Z',
        },
      ],
      expectedTotal: 600,
      appliedInRun: 600,
      withdrawnInRun: 2000,
      deliveredChangeInRun: 1500,
      rowStatus: 'COMPLETED',
    }),
  ];

  const reconciliation = computePayrollReconciliation(queue, {
    totalWithdrawn: 99999,
    totalApplied: 99999,
    totalChangePending: 99999,
    totalChangeDelivered: 99999,
  });

  assert.equal(reconciliation.expectedTotal, 2600);
  assert.equal(reconciliation.coveredTotal, 1400);
  assert.equal(reconciliation.extraTotal, 0);
  assert.equal(reconciliation.appliedTotal, 1400);
  assert.equal(reconciliation.externalTotal, 0);
  assert.equal(reconciliation.withdrawnTotal, 3000);
  assert.equal(reconciliation.pendingChangeTotal, 500);
  assert.equal(reconciliation.deliveredChangeTotal, 1500);
  assert.equal(reconciliation.cashOnHand, 1500);
  assert.equal(reconciliation.progressPct, 53);
  assert.equal(reconciliation.totalClientsCount, 4);
  assert.equal(reconciliation.processedClientsCount, 2);
  assert.equal(reconciliation.skippedClientsCount, 1);
  assert.equal(reconciliation.pendingClientsCount, 1);
  assert.equal(reconciliation.pendingChangeClientsCount, 1);
  assert.equal(reconciliation.missingCardsCount, 2);
  assert.equal(reconciliation.readyToClose, false);
});

test('computePayrollReconciliation uses honest covered vs extra math and floors progress', () => {
  const queue = [
    makeClient({
      clientId: 1,
      firstName: 'Ivan',
      lastName: 'Soto',
      expectedTotal: 11700,
      appliedInRun: 23092,
      withdrawnInRun: 23092,
      rowStatus: 'COMPLETED',
    }),
    makeClient({
      clientId: 2,
      firstName: 'Basilio',
      lastName: 'Díaz',
      cards: [],
      expectedTotal: 4650,
      rowStatus: 'PENDING_COLLECTION',
    }),
  ];

  const reconciliation = computePayrollReconciliation(queue);
  assert.equal(reconciliation.expectedTotal, 16350);
  assert.equal(reconciliation.coveredTotal, 11700);
  assert.equal(reconciliation.extraTotal, 11392);
  assert.equal(reconciliation.appliedTotal, 23092);
  assert.equal(reconciliation.progressPct, 71);
  assert.equal(reconciliation.processedClientsCount, 1);
  assert.equal(reconciliation.totalClientsCount, 2);
  assert.equal(reconciliation.readyToClose, false);
});

test('computePayrollReconciliation excludes external payments from cash on hand and withdrawals', () => {
  const queue = [
    makeClient({
      clientId: 1,
      firstName: 'Ivan',
      lastName: 'Soto',
      expectedTotal: 11700,
      appliedInRun: 23092,
      externalAppliedInRun: 23092,
      withdrawnInRun: 0,
      rowStatus: 'COMPLETED',
    }),
    makeClient({
      clientId: 2,
      firstName: 'Luis',
      lastName: 'Martínez',
      expectedTotal: 1000,
      appliedInRun: 1000,
      withdrawnInRun: 5000,
      deliveredChangeInRun: 500,
      rowStatus: 'COMPLETED',
    }),
  ];

  const reconciliation = computePayrollReconciliation(queue);
  assert.equal(reconciliation.externalTotal, 23092);
  assert.equal(reconciliation.withdrawnTotal, 5000);
  assert.equal(reconciliation.cashOnHand, 4500);
  assert.equal(reconciliation.deliveredChangeTotal, 500);
  assert.equal(reconciliation.coveredTotal, 12700);
  assert.equal(reconciliation.extraTotal, 11392);
});

test('sortPayrollQueuePendingFirst orders pending first and alphabetically within each group', () => {
  const queue = [
    makeClient({ clientId: 1, firstName: 'Zoe', lastName: 'Ramírez', rowStatus: 'SKIPPED' }),
    makeClient({ clientId: 2, firstName: 'Carlos', lastName: 'Pérez', rowStatus: 'COMPLETED' }),
    makeClient({ clientId: 3, firstName: 'Ana', lastName: 'Gómez', rowStatus: 'PENDING_CHANGE' }),
    makeClient({ clientId: 4, firstName: 'Luis', lastName: 'Martínez', rowStatus: 'PENDING_COLLECTION' }),
    makeClient({ clientId: 5, firstName: 'Beatriz', lastName: 'Santos', rowStatus: 'PENDING_COLLECTION' }),
    makeClient({ clientId: 6, firstName: 'Ángel', lastName: 'Brito', rowStatus: 'COMPLETED' }),
  ];

  assert.deepEqual(
    sortPayrollQueuePendingFirst(queue).map((client) => client.clientId),
    [5, 4, 3, 6, 2, 1],
  );
  assert.deepEqual(
    filterPayrollQueue(queue, { pendingFirst: true }).map((client) => client.clientId),
    [5, 4, 3, 6, 2, 1],
  );
  // Default remains pure A–Z for printing and existing callers.
  assert.deepEqual(
    filterPayrollQueue(queue).map((client) => client.clientId),
    [3, 6, 5, 2, 4, 1],
  );
});

test('computePayrollReconciliation falls back to queue totals and marks ready-to-close runs', () => {
  const queue = [
    makeClient({
      clientId: 1,
      expectedTotal: 1000,
      appliedInRun: 1000,
      withdrawnInRun: 1200,
      pendingChangeInRun: 0,
      deliveredChangeInRun: 200,
      rowStatus: 'COMPLETED',
    }),
    makeClient({
      clientId: 2,
      firstName: 'Luis',
      lastName: 'Martínez',
      expectedTotal: 0,
      appliedInRun: 0,
      withdrawnInRun: 0,
      rowStatus: 'COMPLETED',
    }),
  ];

  const reconciliation = computePayrollReconciliation(queue);

  assert.equal(reconciliation.expectedTotal, 1000);
  assert.equal(reconciliation.appliedTotal, 1000);
  assert.equal(reconciliation.withdrawnTotal, 1200);
  assert.equal(reconciliation.pendingChangeTotal, 0);
  assert.equal(reconciliation.deliveredChangeTotal, 200);
  assert.equal(reconciliation.cashOnHand, 1000);
  assert.equal(reconciliation.progressPct, 100);
  assert.equal(reconciliation.pendingClientsCount, 0);
  assert.equal(reconciliation.pendingChangeClientsCount, 0);
  assert.equal(reconciliation.missingCardsCount, 0);
  assert.equal(reconciliation.readyToClose, true);

  const overDelivered = computePayrollReconciliation(
    [
      makeClient({
        rowStatus: 'COMPLETED',
        expectedTotal: 0,
        withdrawnInRun: 100,
        deliveredChangeInRun: 500,
      }),
    ],
    { totalWithdrawn: 100, totalApplied: 0, totalChangePending: 0, totalChangeDelivered: 500 },
  );
  assert.equal(overDelivered.cashOnHand, 0);
  assert.equal(overDelivered.progressPct, 0);
});

test('invalidateAfterLoanMutation marks payroll client cache entries stale while keeping painted data', () => {
  clearClientCache();
  writeClientCache('payroll:runs', [{ id: 'run-1' }], 60_000);
  writeClientCache('payroll:run:1', { id: 'run-1', queue: [] }, 60_000);

  assert.equal(readClientCache('payroll:runs')?.stale, false);
  assert.equal(readClientCache('payroll:run:1')?.stale, false);

  invalidateAfterLoanMutation({ loanId: 'l1', clientId: 1 });

  assert.deepEqual(readClientCache('payroll:runs'), {
    data: [{ id: 'run-1' }],
    stale: true,
  });
  assert.deepEqual(readClientCache('payroll:run:1'), {
    data: { id: 'run-1', queue: [] },
    stale: true,
  });
});
