import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPaymentAllocationPreview,
  DEFAULT_PENDING_GRACE_DAYS,
  getAmountToBringCurrent,
  getLoanDueBreakdown,
  getLoanPaymentSummary,
  getNextScheduledAmount,
  getOutstandingScheduledAmount,
} from './loan-payment.helpers.ts';

const schedule = [
  {
    id: 's1',
    dueDate: '2026-07-15',
    amount: 1000,
    interestPart: 300,
    paidAmount: 100,
    status: 'PARTIAL',
  },
  {
    id: 's2',
    dueDate: '2026-08-15',
    amount: 1000,
    interestPart: 250,
    paidAmount: null,
    status: 'PENDING',
  },
];

test('derives the next and total outstanding scheduled amounts', () => {
  assert.equal(getNextScheduledAmount(schedule), 900);
  assert.equal(getOutstandingScheduledAmount(schedule), 1900);
});

test('prefills only the amount already due to bring the loan current', () => {
  assert.equal(getAmountToBringCurrent(schedule, '2026-07-16'), 900);
  assert.equal(getAmountToBringCurrent(schedule, '2026-07-14'), 0);
});

test('summarizes the financial data shown while collecting a loan', () => {
  assert.deepEqual(
    getLoanPaymentSummary(
      schedule,
      [
        {
          amount: 400,
          allocations: [
            { scheduleId: 's1', amount: 100, type: 'INTEREST' },
            { scheduleId: 's1', amount: 300, type: 'PRINCIPAL' },
          ],
        },
      ],
      [{ amount: 75, paid: false }],
      2000,
      '2026-07-16',
    ),
    {
      capitalPaid: 300,
      capitalOutstanding: 1700,
      interestPaid: 100,
      interestOutstanding: 450,
      feesOutstanding: 75,
      totalPaid: 400,
      overdueAmount: 900,
      overdueInstallments: 1,
      paidInstallments: 0,
    },
  );
});

test('does not show interest-inclusive loan balance as pending capital', () => {
  const summary = getLoanPaymentSummary(schedule, [], [], 200000, '2026-09-23');
  assert.equal(summary.capitalPaid, 0);
  assert.equal(summary.capitalOutstanding, 200000);
});

test('previews the same interest-first allocation used by the backend', () => {
  const preview = buildPaymentAllocationPreview(
    schedule,
    [{ allocations: [{ scheduleId: 's1', amount: 100, type: 'INTEREST' }] }],
    1200,
  );

  assert.deepEqual(preview, [
    {
      scheduleId: 's1',
      dueDate: '2026-07-15',
      applied: 900,
      interest: 200,
      principal: 700,
      penalty: 0,
    },
    {
      scheduleId: 's2',
      dueDate: '2026-08-15',
      applied: 300,
      interest: 250,
      principal: 50,
      penalty: 0,
    },
  ]);
});

test('previews mora after each installment and includes it in the applied total', () => {
  assert.deepEqual(
    buildPaymentAllocationPreview(schedule, [], 1050, [
      { scheduleId: 's1', amount: 75, paidAmount: 25, paid: false },
    ]),
    [
      {
        scheduleId: 's1',
        dueDate: '2026-07-15',
        applied: 950,
        interest: 300,
        principal: 600,
        penalty: 50,
      },
      {
        scheduleId: 's2',
        dueDate: '2026-08-15',
        applied: 100,
        interest: 100,
        principal: 0,
        penalty: 0,
      },
    ],
  );
});

test('previews a fee even when its installment has already been fully covered', () => {
  const feeOnly = [{ ...schedule[0], paidAmount: 1000, status: 'PARTIAL' }];
  assert.deepEqual(
    buildPaymentAllocationPreview(feeOnly, [], 25, [{ scheduleId: 's1', amount: 25, paid: false }]),
    [
      {
        scheduleId: 's1',
        dueDate: '2026-07-15',
        applied: 25,
        interest: 0,
        principal: 0,
        penalty: 25,
      },
    ],
  );
});

test('does not include cancelled installments in a collection preview', () => {
  assert.deepEqual(
    buildPaymentAllocationPreview([{ ...schedule[0], status: 'CANCELLED' }], [], 500),
    [],
  );
});

test('does not offer cancelled installments or their fees as collectible', () => {
  const cancelled = [{ ...schedule[0], status: 'CANCELLED' }];
  const fees = [{ scheduleId: 's1', amount: 50, paid: false }];
  assert.equal(getOutstandingScheduledAmount(cancelled, fees), 0);
  assert.equal(getAmountToBringCurrent(cancelled, '2026-07-16', fees), 0);
});

test('getLoanDueBreakdown returns zero due now while surfacing upcoming installments within 3 days', () => {
  assert.equal(DEFAULT_PENDING_GRACE_DAYS, 7);
  // 2026-07-14 is 1 day before 2026-07-15 (remaining 900) -> upcomingAmount = 900, totalDueNow = 0
  assert.deepEqual(getLoanDueBreakdown(schedule, '2026-07-14'), {
    pendingAmount: 0,
    pendingInstallments: 0,
    overdueAmount: 0,
    overdueInstallments: 0,
    upcomingAmount: 900,
    upcomingInstallments: 1,
    upcomingDueDate: '2026-07-15',
    feesDue: 0,
    totalDueNow: 0,
  });
  // 2026-07-10 is 5 days before 2026-07-15 -> outside 3-day upcoming window
  assert.deepEqual(getLoanDueBreakdown(schedule, '2026-07-10'), {
    pendingAmount: 0,
    pendingInstallments: 0,
    overdueAmount: 0,
    overdueInstallments: 0,
    upcomingAmount: 0,
    upcomingInstallments: 0,
    upcomingDueDate: null,
    feesDue: 0,
    totalDueNow: 0,
  });
});

test('getLoanDueBreakdown treats day 0 through day 7 as Pendiente and day 8+ as Atrasado', () => {
  const single = [
    {
      id: 's1',
      dueDate: '2026-07-10T00:00:00.000Z',
      amount: 5000,
      interestPart: 500,
      paidAmount: 0,
      status: 'PENDING',
    },
  ];
  assert.deepEqual(getLoanDueBreakdown(single, '2026-07-10'), {
    pendingAmount: 5000,
    pendingInstallments: 1,
    overdueAmount: 0,
    overdueInstallments: 0,
    upcomingAmount: 0,
    upcomingInstallments: 0,
    upcomingDueDate: null,
    feesDue: 0,
    totalDueNow: 5000,
  });
  assert.deepEqual(getLoanDueBreakdown(single, '2026-07-17'), {
    pendingAmount: 5000,
    pendingInstallments: 1,
    overdueAmount: 0,
    overdueInstallments: 0,
    upcomingAmount: 0,
    upcomingInstallments: 0,
    upcomingDueDate: null,
    feesDue: 0,
    totalDueNow: 5000,
  });
  assert.deepEqual(getLoanDueBreakdown(single, '2026-07-18'), {
    pendingAmount: 0,
    pendingInstallments: 0,
    overdueAmount: 5000,
    overdueInstallments: 1,
    upcomingAmount: 0,
    upcomingInstallments: 0,
    upcomingDueDate: null,
    feesDue: 0,
    totalDueNow: 5000,
  });
});

test('getLoanDueBreakdown splits overdue, pending, and upcoming without counting upcoming in totalDueNow', () => {
  const mixed = [
    { id: 's1', dueDate: '2026-07-01', amount: 1000, interestPart: 100, paidAmount: 0, status: 'PENDING' },
    { id: 's2', dueDate: '2026-07-12', amount: 1200, interestPart: 120, paidAmount: 0, status: 'PENDING' },
    { id: 's3', dueDate: '2026-07-17', amount: 1500, interestPart: 150, paidAmount: 0, status: 'PENDING' },
    { id: 's4', dueDate: '2026-08-15', amount: 1500, interestPart: 150, paidAmount: 0, status: 'PENDING' },
  ];
  assert.deepEqual(getLoanDueBreakdown(mixed, '2026-07-15'), {
    pendingAmount: 1200,
    pendingInstallments: 1,
    overdueAmount: 1000,
    overdueInstallments: 1,
    upcomingAmount: 1500,
    upcomingInstallments: 1,
    upcomingDueDate: '2026-07-17',
    feesDue: 0,
    totalDueNow: 2200,
  });
  assert.equal(getAmountToBringCurrent(mixed, '2026-07-15'), 2200);
});

test('getLoanDueBreakdown handles overpayment spilling into due vs future installments', () => {
  const overpaidDue = [
    { id: 's1', dueDate: '2026-06-15', amount: 5000, interestPart: 500, paidAmount: 5000, status: 'PAID' },
    { id: 's2', dueDate: '2026-07-12', amount: 5000, interestPart: 500, paidAmount: 2000, status: 'PARTIAL' },
  ];
  assert.deepEqual(getLoanDueBreakdown(overpaidDue, '2026-07-15'), {
    pendingAmount: 3000,
    pendingInstallments: 1,
    overdueAmount: 0,
    overdueInstallments: 0,
    upcomingAmount: 0,
    upcomingInstallments: 0,
    upcomingDueDate: null,
    feesDue: 0,
    totalDueNow: 3000,
  });
  assert.deepEqual(getLoanDueBreakdown(overpaidDue, '2026-07-22'), {
    pendingAmount: 0,
    pendingInstallments: 0,
    overdueAmount: 3000,
    overdueInstallments: 1,
    upcomingAmount: 0,
    upcomingInstallments: 0,
    upcomingDueDate: null,
    feesDue: 0,
    totalDueNow: 3000,
  });

  const overpaidFuture = [
    { id: 's1', dueDate: '2026-06-15', amount: 5000, interestPart: 500, paidAmount: 5000, status: 'PAID' },
    { id: 's2', dueDate: '2026-08-15', amount: 5000, interestPart: 500, paidAmount: 2000, status: 'PARTIAL' },
  ];
  assert.deepEqual(getLoanDueBreakdown(overpaidFuture, '2026-07-15'), {
    pendingAmount: 0,
    pendingInstallments: 0,
    overdueAmount: 0,
    overdueInstallments: 0,
    upcomingAmount: 0,
    upcomingInstallments: 0,
    upcomingDueDate: null,
    feesDue: 0,
    totalDueNow: 0,
  });
});

test('getLoanDueBreakdown includes unpaid late fees on due schedule rows even if row is PAID', () => {
  const paidDueWithFee = [
    { id: 's1', dueDate: '2026-07-01', amount: 5000, interestPart: 500, paidAmount: 5000, status: 'PAID' },
    { id: 's2', dueDate: '2026-08-01', amount: 5000, interestPart: 500, paidAmount: 0, status: 'PENDING' },
  ];
  const fees = [
    { scheduleId: 's1', amount: 250, paidAmount: 50, paid: false },
    { scheduleId: 's2', amount: 100, paid: false },
  ];
  assert.deepEqual(getLoanDueBreakdown(paidDueWithFee, '2026-07-15', fees), {
    pendingAmount: 0,
    pendingInstallments: 0,
    overdueAmount: 200,
    overdueInstallments: 0,
    upcomingAmount: 0,
    upcomingInstallments: 0,
    upcomingDueDate: null,
    feesDue: 200,
    totalDueNow: 200,
  });
  assert.equal(getAmountToBringCurrent(paidDueWithFee, '2026-07-15', fees), 200);
});
