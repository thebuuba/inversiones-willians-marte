import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { validate } from 'class-validator';
import { prisma } from '@inversiones/database';
import { PayrollService } from './payroll.service';
import { PaymentsService } from '../payments/payments.service';
import { CreateClientCardDto } from '../clients/dto/create-client-card.dto';
import type { PortfolioScope } from '../../common/portfolio-scope';
import { SkipPayrollClientDto } from './dto/skip-payroll-client.dto';
import { invalidateReadCaches } from '../../common/read-cache';

jest.mock('../../common/read-cache', () => ({
  ...jest.requireActual('../../common/read-cache'),
  invalidateReadCaches: jest.fn(),
}));

jest.mock('@inversiones/database', () => ({
  prisma: {
    payrollRun: { findFirst: jest.fn(), findMany: jest.fn(), create: jest.fn(), update: jest.fn() },
    client: { findUnique: jest.fn(), findMany: jest.fn() },
    clientCard: { findFirst: jest.fn() },
    loan: { findFirst: jest.fn(), findMany: jest.fn() },
    portfolio: { findMany: jest.fn() },
    payment: { findMany: jest.fn() },
    payrollEntry: { findFirst: jest.fn(), findMany: jest.fn(), findUnique: jest.fn() },
    $transaction: jest.fn(),
  },
}));

const scope: PortfolioScope = { userId: 'user-1', isAdmin: true, portfolioIds: [] };
const client = { id: 1, firstName: 'Ana', lastName: 'Marte', active: true };
const run = {
  id: 'run-1',
  title: 'Quincena',
  status: 'OPEN',
  portfolioId: null,
  entries: [],
  createdBy: { name: 'Cajero' },
  createdAt: new Date('2026-12-18'),
  closedAt: null,
};
const baseEntry = {
  id: 'entry-1',
  runId: run.id,
  clientId: 1,
  client,
  run,
  createdBy: { name: 'Cajero' },
  deliveredBy: null,
  withdrawnAmount: 100,
  appliedTotal: 70,
  changeAmount: 30,
  changeStatus: 'PENDING',
  withdrawnDate: new Date('2026-12-18'),
  createdAt: new Date('2026-12-18'),
  deliveredAt: null,
  paymentIds: ['p-1'],
  cardId: null,
  bankSnapshot: null,
  cardLast4Snapshot: null,
  notes: null,
};

const paymentWindow = {
  OR: [{ paymentDate: { gte: run.createdAt } }, { createdAt: { gte: run.createdAt } }],
};
const activeOrPaidLoan = {
  OR: [
    { status: { in: ['ACTIVE', 'OVERDUE'] }, balance: { gt: 0 } },
    { payments: { some: paymentWindow } },
  ],
};

function loanPayment(id: string, amount: number) {
  return { id, amount, paymentDate: run.createdAt, createdAt: run.createdAt };
}

function queueLoan(
  id: string,
  installment: number,
  loanPayments: ReturnType<typeof loanPayment>[] = [],
) {
  return {
    id,
    loanNumber: Number(id.replace(/\D/g, '')),
    status: 'ACTIVE',
    balance: 10000,
    interestType: 'FIXED',
    paymentFreq: 'MONTHLY',
    portfolioId: 'portfolio-25',
    portfolio: { name: 'Cartera 25', color: '#0B756B' },
    schedule: [
      { amount: installment, paidAmount: 0, status: 'PENDING', dueDate: new Date('2099-01-01') },
    ],
    payments: loanPayments,
  };
}

describe('PayrollService', () => {
  const payments = { create: jest.fn(), voidPayment: jest.fn() };
  const tx = {
    cashMovement: { create: jest.fn(), deleteMany: jest.fn() },
    payrollEntry: {
      create: jest.fn(),
      updateMany: jest.fn(),
      update: jest.fn(),
      findFirst: jest.fn(),
      deleteMany: jest.fn(),
      delete: jest.fn(),
    },
    auditLog: { create: jest.fn() },
  };
  let service: PayrollService;

  beforeEach(() => {
    jest.resetAllMocks();
    service = new PayrollService(payments as unknown as PaymentsService);
    (prisma.payrollRun.findFirst as jest.Mock).mockResolvedValue(run);
    (prisma.portfolio.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.payment.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.client.findUnique as jest.Mock).mockResolvedValue(client);
    (prisma.loan.findFirst as jest.Mock).mockResolvedValue({ clientId: 1, balance: 1000 });
    (prisma.loan.findMany as jest.Mock).mockResolvedValue([
      { id: 'loan-1', clientId: 1, balance: 1000 },
      { id: 'loan-2', clientId: 1, balance: 1000 },
    ]);
    (prisma.$transaction as jest.Mock).mockImplementation(
      (operation: (client: typeof tx) => unknown) => operation(tx),
    );
    payments.create.mockImplementation((_scope, dto: { loanId: string }) =>
      Promise.resolve({ id: `p-${dto.loanId}` }),
    );
    tx.cashMovement.create.mockResolvedValue({ id: 'cash-1' });
    tx.payrollEntry.create.mockImplementation(({ data }: { data: Record<string, unknown> }) =>
      Promise.resolve({ ...baseEntry, ...data }),
    );
    tx.payrollEntry.update.mockResolvedValue({
      ...baseEntry,
      changeStatus: 'DELIVERED',
      deliveredAt: new Date(),
      deliveredBy: { name: 'Cajero' },
    });
    tx.payrollEntry.updateMany.mockResolvedValue({ count: 1 });
    tx.payrollEntry.findFirst.mockResolvedValue(null);
    tx.payrollEntry.deleteMany.mockResolvedValue({ count: 1 });
    (prisma.payrollEntry.findFirst as jest.Mock).mockResolvedValue(baseEntry);
    (prisma.payrollEntry.findUnique as jest.Mock).mockResolvedValue({
      ...baseEntry,
      entryStatus: 'COLLECTED',
      cashInMovementId: 'cash-in',
      cashOutMovementId: null,
    });
  });

  it('applies a multi-loan withdrawal in exact cents and records custody cash', async () => {
    const entry = await service.createEntry(
      scope,
      run.id,
      {
        clientId: 1,
        withdrawnAmount: 100.31,
        withdrawnDate: '2026-12-18',
        loans: [
          { loanId: 'loan-1', amount: 30.1 },
          { loanId: 'loan-2', amount: 40.2 },
        ],
      },
      scope.userId,
    );
    expect(invalidateReadCaches).toHaveBeenCalledTimes(1);
    expect(entry.appliedTotal).toBe(70.3);
    expect(entry.changeAmount).toBe(30.01);
    expect(entry.paymentIds).toEqual(['p-loan-1', 'p-loan-2']);
    expect(payments.create).toHaveBeenCalledTimes(2);
    expect(tx.cashMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        type: 'IN',
        category: 'Sobrante en custodia',
        amount: 30.01,
        affectsBalance: true,
      }),
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'PAYROLL_ENTRY_CREATED' }),
    });
  });

  it('allows a withdrawal with no loan allocations', async () => {
    const result = await service.createEntry(
      scope,
      run.id,
      { clientId: 1, withdrawnAmount: 50, withdrawnDate: '2026-12-18', loans: [] },
      scope.userId,
    );
    expect(result.appliedTotal).toBe(0);
    expect(result.changeAmount).toBe(50);
    expect(payments.create).not.toHaveBeenCalled();
    expect(result.entryStatus).toBe('COLLECTED');
    expect(tx.payrollEntry.deleteMany).toHaveBeenCalledWith({
      where: { runId: run.id, clientId: 1, entryStatus: 'SKIPPED' },
    });
    expect(tx.payrollEntry.deleteMany.mock.invocationCallOrder[0]).toBeLessThan(
      tx.payrollEntry.create.mock.invocationCallOrder[0],
    );
  });

  it('replaces a skipped mark with a clean zero-value entry and audits it', async () => {
    const result = await service.skipClient(
      scope,
      run.id,
      { clientId: 1, reason: '  No pagó este mes  ', date: '2026-12-25' },
      scope.userId,
    );
    expect(result).toEqual(
      expect.objectContaining({
        entryStatus: 'SKIPPED',
        withdrawnAmount: 0,
        appliedTotal: 0,
        changeAmount: 0,
        changeStatus: 'NONE',
        notes: 'No pagó este mes',
        withdrawnDate: '2026-12-25T00:00:00.000Z',
      }),
    );
    expect(tx.payrollEntry.findFirst).toHaveBeenCalledWith({
      where: { runId: run.id, clientId: 1, entryStatus: 'COLLECTED' },
    });
    expect(tx.payrollEntry.deleteMany).toHaveBeenCalledWith({
      where: { runId: run.id, clientId: 1, entryStatus: 'SKIPPED' },
    });
    expect(tx.payrollEntry.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ createdById: scope.userId, entryStatus: 'SKIPPED' }),
      }),
    );
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'PAYROLL_CLIENT_SKIPPED',
        clientId: 1,
        userId: scope.userId,
      }),
    });
    expect(payments.create).not.toHaveBeenCalled();
    expect(tx.cashMovement.create).not.toHaveBeenCalled();
  });

  it.each([undefined, '   '])('uses the default skip reason for %p', async (reason) => {
    const before = Date.now();
    const result = await service.skipClient(scope, run.id, { clientId: 1, reason }, scope.userId);
    expect(result.notes).toBe('No pagó en esta jornada');
    expect(new Date(result.withdrawnDate).getTime()).toBeGreaterThanOrEqual(before);
    expect(new Date(result.withdrawnDate).getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('rejects skipping a client already collected without deleting entries', async () => {
    tx.payrollEntry.findFirst.mockResolvedValue({ ...baseEntry, entryStatus: 'COLLECTED' });
    await expect(
      service.skipClient(scope, run.id, { clientId: 1 }, scope.userId),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.payrollEntry.deleteMany).not.toHaveBeenCalled();
    expect(tx.payrollEntry.create).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it.each([null, { ...client, active: false }])(
    'rejects skipping an inactive or missing client %p',
    async (value) => {
      (prisma.client.findUnique as jest.Mock).mockResolvedValue(value);
      await expect(
        service.skipClient(scope, run.id, { clientId: 1 }, scope.userId),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    },
  );

  it.each(['skip', 'unskip'])('rejects %s on a closed run', async (operation) => {
    (prisma.payrollRun.findFirst as jest.Mock).mockResolvedValue({ ...run, status: 'CLOSED' });
    await expect(
      operation === 'skip'
        ? service.skipClient(scope, run.id, { clientId: 1 }, scope.userId)
        : service.unskipClient(scope, run.id, 1, scope.userId),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each(['skip', 'unskip'])(
    'rejects %s for a client outside the collector scope',
    async (operation) => {
      const collector = { userId: 'collector', isAdmin: false, portfolioIds: ['portfolio-1'] };
      (prisma.client.findUnique as jest.Mock).mockResolvedValue({
        ...client,
        createdById: 'other',
        loans: [],
      });
      await expect(
        operation === 'skip'
          ? service.skipClient(collector, run.id, { clientId: 1 }, collector.userId)
          : service.unskipClient(collector, run.id, 1, collector.userId),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    },
  );

  it.each([0, 1, 2])(
    'unskips only skipped entries and reports %i removed entries',
    async (count) => {
      tx.payrollEntry.deleteMany.mockResolvedValue({ count });
      await expect(service.unskipClient(scope, run.id, 1, scope.userId)).resolves.toEqual({
        removed: count,
      });
      expect(tx.payrollEntry.deleteMany).toHaveBeenCalledWith({
        where: { runId: run.id, clientId: 1, entryStatus: 'SKIPPED' },
      });
      expect(tx.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'PAYROLL_CLIENT_UNSKIPPED',
          clientId: 1,
          userId: scope.userId,
        }),
      });
      expect(tx.payrollEntry.create).not.toHaveBeenCalled();
      expect(tx.cashMovement.create).not.toHaveBeenCalled();
    },
  );

  it('returns skipped rows and excludes them from processed counts and run totals', async () => {
    const skipped = {
      ...baseEntry,
      entryStatus: 'SKIPPED',
      withdrawnAmount: 0,
      appliedTotal: 0,
      changeAmount: 0,
      changeStatus: 'NONE',
      notes: 'No pagó este mes',
    };
    (prisma.payrollRun.findFirst as jest.Mock).mockResolvedValue({
      ...run,
      cutDay: 25,
      entries: [skipped],
    });
    (prisma.client.findMany as jest.Mock).mockResolvedValue([
      { ...client, cards: [], loans: [], payrollEntries: [skipped] },
    ]);
    const result = await service.findRun(scope, run.id);
    expect(result.queue[0]).toEqual(
      expect.objectContaining({ rowStatus: 'SKIPPED', skipReason: 'No pagó este mes' }),
    );
    expect(result.queue[0].entries[0].entryStatus).toBe('SKIPPED');
    expect(result.summary).toEqual(
      expect.objectContaining({
        skippedClients: 1,
        processedClients: 0,
        pendingClients: 0,
        totalWithdrawn: 0,
        totalApplied: 0,
        pendingChangeTotal: 0,
        deliveredChangeTotal: 0,
      }),
    );
    expect(result.run).toEqual(
      expect.objectContaining({ entriesCount: 0, processedClientsCount: 0, totalWithdrawn: 0 }),
    );
  });

  it.each(['NONE', 'PENDING'])(
    'prioritizes collected entries over skipped entries with change %s',
    async (changeStatus) => {
      const skipped = {
        ...baseEntry,
        entryStatus: 'SKIPPED',
        withdrawnAmount: 0,
        appliedTotal: 0,
        changeAmount: 0,
        changeStatus: 'NONE',
      };
      const collected = {
        ...baseEntry,
        changeStatus,
        changeAmount: changeStatus === 'PENDING' ? 30 : 0,
      };
      (prisma.payrollRun.findFirst as jest.Mock).mockResolvedValue({
        ...run,
        entries: [skipped, collected],
      });
      (prisma.client.findMany as jest.Mock).mockResolvedValue([
        { ...client, cards: [], loans: [], payrollEntries: [skipped, collected] },
      ]);
      const result = await service.findRun(scope, run.id);
      expect(result.queue[0].rowStatus).toBe(
        changeStatus === 'PENDING' ? 'PENDING_CHANGE' : 'COMPLETED',
      );
      expect(result.summary.processedClients).toBe(1);
      expect(result.summary.skippedClients).toBe(0);
      expect(result.run.entriesCount).toBe(1);
      expect(result.run.totalWithdrawn).toBe(100);
    },
  );

  it.each([
    { clientId: 0 },
    { clientId: 1.5 },
    { clientId: 1, reason: 'x'.repeat(161) },
    { clientId: 1, reason: 123 },
    { clientId: 1, date: 'invalid' },
  ])('validates skip DTO %p', async (data) => {
    expect(await validate(Object.assign(new SkipPayrollClientDto(), data))).not.toHaveLength(0);
  });

  it('accepts optional skip fields and a reason at the length limit', async () => {
    expect(await validate(Object.assign(new SkipPayrollClientDto(), { clientId: 1 }))).toEqual([]);
    expect(
      await validate(
        Object.assign(new SkipPayrollClientDto(), {
          clientId: 1,
          reason: 'x'.repeat(160),
          date: '2026-12-25',
        }),
      ),
    ).toEqual([]);
  });

  it('retains cent precision for 0.10 plus 0.20', async () => {
    const result = await service.createEntry(
      scope,
      run.id,
      {
        clientId: 1,
        withdrawnAmount: 0.31,
        withdrawnDate: '2026-12-18',
        loans: [
          { loanId: 'loan-1', amount: 0.1 },
          { loanId: 'loan-2', amount: 0.2 },
        ],
      },
      scope.userId,
    );
    expect(result.appliedTotal).toBe(0.3);
    expect(result.changeAmount).toBe(0.01);
  });

  it('scopes both runs and their aggregated entries for collectors', async () => {
    const collector = { userId: 'collector', isAdmin: false, portfolioIds: ['portfolio-1'] };
    (prisma.payrollRun.findMany as jest.Mock).mockResolvedValue([]);
    await service.findRuns(collector);
    expect(prisma.payrollRun.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { portfolioId: { in: ['portfolio-1'] } },
            { portfolioId: null, createdById: 'collector' },
          ],
        },
        include: expect.objectContaining({
          entries: expect.objectContaining({
            where: expect.objectContaining({
              AND: expect.arrayContaining([
                { client: expect.objectContaining({ OR: expect.any(Array) }) },
                { run: expect.objectContaining({ OR: expect.any(Array) }) },
              ]),
            }),
          }),
        }),
      }),
    );
  });

  it.each([15, 30])(
    'includes twice monthly clients with open loans for cut day %i',
    async (cutDay) => {
      (prisma.payrollRun.findFirst as jest.Mock).mockResolvedValue({ ...run, cutDay });
      (prisma.client.findMany as jest.Mock).mockResolvedValue([]);
      await service.findRun(scope, run.id);
      expect(prisma.client.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            active: true,
            AND: [
              {},
              {
                OR: [
                  { payrollEntries: { some: { runId: run.id, changeStatus: 'PENDING' } } },
                  {
                    AND: [
                      { payrollDay: { in: [String(cutDay), '15_30'] } },
                      {
                        loans: {
                          some: {
                            AND: [{}, activeOrPaidLoan],
                          },
                        },
                      },
                    ],
                  },
                ],
              },
            ],
          },
        }),
      );
    },
  );

  it('automatically omits clients with no active loans from open runs unless change is pending', async () => {
    (prisma.payrollRun.findFirst as jest.Mock).mockResolvedValue({
      ...run,
      cutDay: 25,
      status: 'OPEN',
    });
    (prisma.client.findMany as jest.Mock).mockResolvedValue([]);
    await service.findRun(scope, run.id);
    expect(prisma.client.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          active: true,
          AND: [
            {},
            {
              OR: [
                { payrollEntries: { some: { runId: run.id, changeStatus: 'PENDING' } } },
                {
                  AND: [
                    { payrollDay: { in: ['25'] } },
                    {
                      loans: {
                        some: {
                          AND: [{}, activeOrPaidLoan],
                        },
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
      }),
    );
  });

  it('uses unpaid schedule balances for next and overdue amounts and sums only queue rows', async () => {
    (prisma.payrollRun.findFirst as jest.Mock).mockResolvedValue({ ...run, entries: [baseEntry] });
    (prisma.client.findMany as jest.Mock).mockResolvedValue([
      {
        ...client,
        cards: [],
        payrollEntries: [],
        loans: [
          {
            id: 'loan-1',
            loanNumber: 1,
            balance: 200,
            interestType: 'FIXED',
            paymentFreq: 'MONTHLY',
            portfolioId: null,
            portfolio: null,
            schedule: [
              { amount: 50, paidAmount: 50, status: 'PAID', dueDate: new Date('2020-01-01') },
              { amount: 100, paidAmount: 30, status: 'PARTIAL', dueDate: new Date('2020-02-01') },
              { amount: 100, paidAmount: 0, status: 'PENDING', dueDate: new Date('2099-01-01') },
            ],
          },
        ],
      },
    ]);
    const result = await service.findRun(scope, run.id);
    expect(result.queue[0].activeLoans[0]).toEqual(
      expect.objectContaining({ nextInstallmentAmount: 70, overdueAmount: 70 }),
    );
    expect(result.queue[0].expectedTotal).toBe(70);
    expect(result.queue[0].rowStatus).toBe('PENDING_COLLECTION');
    expect(result.summary.totalWithdrawn).toBe(0);
    expect(result.run.totalWithdrawn).toBe(100);
  });

  describe('independent payment synchronization', () => {
    beforeEach(() => {
      (prisma.payrollRun.findFirst as jest.Mock).mockResolvedValue({ ...run, cutDay: 25 });
    });

    it.each(['25', 'Los 25', 'Cartera 25', 'Nómina 25'])(
      'matches portfolio %s automatically without pulling unrelated loans',
      async (name) => {
        (prisma.portfolio.findMany as jest.Mock).mockResolvedValue([
          { id: 'portfolio-25', name },
          { id: 'portfolio-other', name: 'Cartera 15 y 30' },
          { id: 'portfolio-125', name: 'Cartera 125' },
          { id: 'portfolio-250', name: 'Cartera 250' },
          { id: 'portfolio-null', name: null },
        ]);
        (prisma.client.findMany as jest.Mock).mockResolvedValue([
          {
            ...client,
            payrollDay: null,
            cards: [],
            payrollEntries: [],
            loans: [
              queueLoan('loan-47', 4500),
              { ...queueLoan('loan-51', 1700), portfolioId: 'portfolio-other' },
              { ...queueLoan('loan-125', 100), portfolioId: 'portfolio-125' },
              { ...queueLoan('loan-250', 100), portfolioId: 'portfolio-250' },
            ],
          },
        ]);
        const result = await service.findRun(scope, run.id);
        expect(result.queue[0].activeLoans.map((loan) => loan.id)).toEqual(['loan-47']);
        expect(result.queue[0].remainingToCollect).toBe(4500);
        expect(prisma.client.findMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({
              AND: expect.arrayContaining([
                {
                  OR: expect.arrayContaining([
                    {
                      loans: {
                        some: {
                          AND: expect.arrayContaining([
                            { portfolioId: { in: ['portfolio-25'] } },
                            activeOrPaidLoan,
                          ]),
                        },
                      },
                    },
                  ]),
                },
              ]),
            }),
          }),
        );
      },
    );

    it('keeps all visible loans when payrollDay matches despite a matching portfolio', async () => {
      (prisma.portfolio.findMany as jest.Mock).mockResolvedValue([
        { id: 'portfolio-25', name: 'Cartera 25' },
      ]);
      (prisma.client.findMany as jest.Mock).mockResolvedValue([
        {
          ...client,
          payrollDay: '25',
          cards: [],
          payrollEntries: [],
          loans: [
            queueLoan('loan-47', 4500),
            { ...queueLoan('loan-51', 1700), portfolioId: 'portfolio-other' },
          ],
        },
      ]);
      const result = await service.findRun(scope, run.id);
      expect(result.queue[0].activeLoans).toHaveLength(2);
      expect(result.queue[0].remainingToCollect).toBe(6200);
    });

    it('keeps a multi-loan client pending until every loan has payment activity', async () => {
      (prisma.client.findMany as jest.Mock).mockResolvedValue([
        {
          ...client,
          payrollDay: '25',
          cards: [],
          payrollEntries: [],
          loans: [
            queueLoan('loan-47', 4500, [loanPayment('external-47', 4500)]),
            queueLoan('loan-51', 1700),
          ],
        },
      ]);
      const result = await service.findRun(scope, run.id);
      expect(result.queue[0]).toEqual(
        expect.objectContaining({
          rowStatus: 'PENDING_COLLECTION',
          appliedInRun: 4500,
          withdrawnInRun: 0,
          externalAppliedInRun: 4500,
          expectedTotal: 6200,
          remainingToCollect: 1700,
        }),
      );
      expect(result.queue[0].activeLoans).toEqual([
        expect.objectContaining({ id: 'loan-47', coveredInRun: true, paidInRun: 4500 }),
        expect.objectContaining({ id: 'loan-51', coveredInRun: false, paidInRun: 0 }),
      ]);
      expect(result.summary).toEqual(
        expect.objectContaining({
          totalApplied: 4500,
          totalWithdrawn: 0,
          processedClients: 0,
          pendingClients: 1,
        }),
      );
      expect(result.run.totalApplied).toBe(4500);
      expect(result.run.totalWithdrawn).toBe(0);
    });

    it('completes a client when independent payments cover every loan', async () => {
      (prisma.client.findMany as jest.Mock).mockResolvedValue([
        {
          ...client,
          cards: [],
          payrollEntries: [],
          loans: [
            queueLoan('loan-47', 4500, [loanPayment('external-47', 4500)]),
            queueLoan('loan-51', 1700, [loanPayment('external-51', 1700)]),
          ],
        },
      ]);
      const result = await service.findRun(scope, run.id);
      expect(result.queue[0]).toEqual(
        expect.objectContaining({
          rowStatus: 'COMPLETED',
          externalAppliedInRun: 6200,
          appliedInRun: 6200,
          remainingToCollect: 0,
        }),
      );
      expect(result.summary.processedClients).toBe(1);
      expect(result.run.processedClientsCount).toBe(1);
    });

    it('completes covered loans without double-counting payroll payments', async () => {
      const collected = {
        ...baseEntry,
        entryStatus: 'COLLECTED',
        appliedTotal: 1700,
        withdrawnAmount: 1700,
        changeAmount: 0,
        changeStatus: 'NONE',
        paymentIds: ['payroll-51'],
      };
      (prisma.payrollRun.findFirst as jest.Mock).mockResolvedValue({
        ...run,
        cutDay: 25,
        entries: [collected],
      });
      (prisma.client.findMany as jest.Mock).mockResolvedValue([
        {
          ...client,
          cards: [],
          payrollEntries: [collected],
          loans: [
            queueLoan('loan-47', 4500, [loanPayment('external-47', 4500)]),
            queueLoan('loan-51', 1700, [loanPayment('payroll-51', 1700)]),
          ],
        },
      ]);
      const result = await service.findRun(scope, run.id);
      expect(result.queue[0]).toEqual(
        expect.objectContaining({
          rowStatus: 'COMPLETED',
          appliedInRun: 6200,
          withdrawnInRun: 1700,
          externalAppliedInRun: 4500,
          remainingToCollect: 0,
        }),
      );
      expect(result.summary).toEqual(
        expect.objectContaining({ processedClients: 1, pendingClients: 0, totalApplied: 6200 }),
      );
      expect(result.run).toEqual(
        expect.objectContaining({
          processedClientsCount: 1,
          totalApplied: 6200,
          totalWithdrawn: 1700,
        }),
      );
    });

    it('deduplicates IDs present only in run entries or only in client entries', async () => {
      const collected = {
        ...baseEntry,
        appliedTotal: 70,
        withdrawnAmount: 70,
        changeAmount: 0,
        changeStatus: 'NONE',
        paymentIds: ['client-payment'],
      };
      (prisma.payrollRun.findFirst as jest.Mock).mockResolvedValue({
        ...run,
        entries: [{ ...collected, paymentIds: ['run-payment'] }],
      });
      (prisma.client.findMany as jest.Mock).mockResolvedValue([
        {
          ...client,
          cards: [],
          payrollEntries: [collected],
          loans: [
            queueLoan('loan-47', 100, [
              loanPayment('client-payment', 30),
              loanPayment('run-payment', 40),
              loanPayment('external', 0.1),
              loanPayment('external-2', 0.2),
            ]),
          ],
        },
      ]);
      const result = await service.findRun(scope, run.id);
      expect(result.queue[0].externalAppliedInRun).toBe(0.3);
      expect(result.queue[0].appliedInRun).toBe(70.3);
      expect(result.queue[0].activeLoans[0].paidInRun).toBe(70.3);
      expect(result.run.totalApplied).toBe(70.3);
    });

    it('replaces a skipped row with completion when an independent payment arrives', async () => {
      const skipped = {
        ...baseEntry,
        entryStatus: 'SKIPPED',
        appliedTotal: 0,
        withdrawnAmount: 0,
        changeAmount: 0,
        changeStatus: 'NONE',
        paymentIds: [],
      };
      (prisma.payrollRun.findFirst as jest.Mock).mockResolvedValue({
        ...run,
        cutDay: 25,
        entries: [skipped],
      });
      (prisma.client.findMany as jest.Mock).mockResolvedValue([
        {
          ...client,
          cards: [],
          payrollEntries: [skipped],
          loans: [queueLoan('loan-47', 4500, [loanPayment('external', 4500)])],
        },
      ]);
      const result = await service.findRun(scope, run.id);
      expect(result.queue[0].rowStatus).toBe('COMPLETED');
      expect(result.queue[0].externalAppliedInRun).toBe(4500);
      expect(result.summary).toEqual(
        expect.objectContaining({ processedClients: 1, skippedClients: 0, totalApplied: 4500 }),
      );
    });

    it('retains a loan fully paid during the run and marks it completed', async () => {
      (prisma.client.findMany as jest.Mock).mockResolvedValue([
        {
          ...client,
          cards: [],
          payrollEntries: [],
          loans: [
            {
              ...queueLoan('loan-47', 0, [loanPayment('external', 4500)]),
              status: 'PAID',
              balance: 0,
              schedule: [],
            },
          ],
        },
      ]);
      const result = await service.findRun(scope, run.id);
      expect(result.queue[0].activeLoans[0]).toEqual(
        expect.objectContaining({
          status: 'PAID',
          balance: 0,
          coveredInRun: true,
          paidInRun: 4500,
        }),
      );
      expect(result.queue[0].rowStatus).toBe('COMPLETED');
      expect(result.queue[0].remainingToCollect).toBe(0);
      expect(prisma.client.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          select: expect.objectContaining({
            loans: expect.objectContaining({
              where: { AND: [{}, activeOrPaidLoan] },
              select: expect.objectContaining({
                payments: {
                  where: paymentWindow,
                  select: { id: true, amount: true, paymentDate: true, createdAt: true },
                },
              }),
            }),
          }),
        }),
      );
    });

    it('uses UTC midnight for payment dates and creation time for backdated payments, capped at closure', async () => {
      const createdAt = new Date('2026-12-18T15:30:00Z');
      const closedAt = new Date('2026-12-20T21:00:00Z');
      (prisma.payrollRun.findFirst as jest.Mock).mockResolvedValue({
        ...run,
        status: 'CLOSED',
        createdAt,
        closedAt,
      });
      (prisma.client.findMany as jest.Mock).mockResolvedValue([]);
      await service.findRun(scope, run.id);
      expect(prisma.client.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          select: expect.objectContaining({
            loans: expect.objectContaining({
              select: expect.objectContaining({
                payments: expect.objectContaining({
                  where: {
                    OR: [
                      { paymentDate: { gte: new Date('2026-12-18T00:00:00Z'), lte: closedAt } },
                      { createdAt: { gte: createdAt, lte: closedAt } },
                    ],
                  },
                }),
              }),
            }),
          }),
        }),
      );
    });

    it('resolves automatic portfolios only within the collector assignment', async () => {
      const collector = { userId: 'collector', isAdmin: false, portfolioIds: ['portfolio-25'] };
      (prisma.client.findMany as jest.Mock).mockResolvedValue([]);
      await service.findRun(collector, run.id);
      expect(prisma.portfolio.findMany).toHaveBeenCalledWith({
        where: { id: { in: ['portfolio-25'] } },
        select: { id: true, name: true },
      });
    });

    it('prefers an explicit portfolio without querying names', async () => {
      (prisma.payrollRun.findFirst as jest.Mock).mockResolvedValue({
        ...run,
        cutDay: 25,
        portfolioId: 'explicit',
      });
      (prisma.client.findMany as jest.Mock).mockResolvedValue([]);
      await service.findRun(scope, run.id);
      expect(prisma.portfolio.findMany).not.toHaveBeenCalled();
      expect(prisma.client.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          select: expect.objectContaining({
            loans: expect.objectContaining({
              where: {
                AND: expect.arrayContaining([{ portfolioId: 'explicit' }, activeOrPaidLoan]),
              },
            }),
          }),
        }),
      );
    });

    it('adds external payments to list card totals while excluding payroll payment IDs', async () => {
      const collected = { ...baseEntry, changeAmount: 0, changeStatus: 'NONE' };
      (prisma.payrollRun.findMany as jest.Mock).mockResolvedValue([
        { ...run, cutDay: 25, entries: [collected] },
      ]);
      (prisma.payment.findMany as jest.Mock).mockResolvedValue([
        {
          ...loanPayment('external', 4500),
          clientId: 2,
          loan: {
            portfolioId: 'portfolio-25',
            client: { payrollDay: '25', payrollEntries: [] },
          },
        },
      ]);
      const result = await service.findRuns(scope);
      expect(result[0]).toEqual(
        expect.objectContaining({
          totalApplied: 4570,
          totalWithdrawn: 100,
          processedClientsCount: 2,
        }),
      );
      expect(prisma.payment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: expect.arrayContaining([
              {
                OR: [
                  { paymentDate: { gte: run.createdAt } },
                  { createdAt: { gte: run.createdAt } },
                ],
              },
            ]),
          }),
        }),
      );
    });

    it('batches portfolio matching and external payments across all runs', async () => {
      const secondCreatedAt = new Date('2026-12-20T00:00:00.000Z');
      (prisma.payrollRun.findMany as jest.Mock).mockResolvedValue([
        { ...run, cutDay: 25, entries: [] },
        {
          ...run,
          id: 'run-2',
          cutDay: 30,
          createdAt: secondCreatedAt,
          entries: [],
        },
      ]);
      (prisma.portfolio.findMany as jest.Mock).mockResolvedValue([
        { id: 'portfolio-25', name: 'Cartera 25' },
        { id: 'portfolio-30', name: 'Cartera 30' },
      ]);
      (prisma.payment.findMany as jest.Mock).mockResolvedValue([
        {
          id: 'external-25',
          clientId: 1,
          amount: 100,
          paymentDate: run.createdAt,
          createdAt: run.createdAt,
          loan: {
            portfolioId: 'portfolio-25',
            client: { payrollDay: null, payrollEntries: [] },
          },
        },
        {
          id: 'external-30',
          clientId: 2,
          amount: 200,
          paymentDate: secondCreatedAt,
          createdAt: secondCreatedAt,
          loan: {
            portfolioId: 'portfolio-30',
            client: { payrollDay: null, payrollEntries: [] },
          },
        },
      ]);

      const result = await service.findRuns(scope);

      expect(prisma.portfolio.findMany).toHaveBeenCalledTimes(1);
      expect(prisma.payment.findMany).toHaveBeenCalledTimes(1);
      expect(result[0]).toEqual(
        expect.objectContaining({ totalApplied: 100, totalWithdrawn: 0, processedClientsCount: 1 }),
      );
      expect(result[1]).toEqual(
        expect.objectContaining({ totalApplied: 200, totalWithdrawn: 0, processedClientsCount: 1 }),
      );
    });

    it.each([
      { label: 'empty array', value: [] },
      { label: 'undefined', value: undefined },
    ])('handles an empty payment list response ($label)', async ({ value: paymentResult }) => {
      (prisma.payrollRun.findMany as jest.Mock).mockResolvedValue([
        { ...run, entries: [baseEntry] },
      ]);
      (prisma.payment.findMany as jest.Mock).mockResolvedValue(paymentResult);
      const result = await service.findRuns(scope);
      expect(result[0]).toEqual(expect.objectContaining({ totalApplied: 70, totalWithdrawn: 100 }));
    });

    it('does not issue extra queries when the run list is empty', async () => {
      (prisma.payrollRun.findMany as jest.Mock).mockResolvedValue([]);
      await expect(service.findRuns(scope)).resolves.toEqual([]);
      expect(prisma.portfolio.findMany).not.toHaveBeenCalled();
      expect(prisma.payment.findMany).not.toHaveBeenCalled();
    });
  });

  it('invalidates read caches after creating and changing a run', async () => {
    (prisma.payrollRun.create as jest.Mock).mockResolvedValue(run);
    (prisma.payrollRun.update as jest.Mock).mockResolvedValue({ ...run, status: 'CLOSED' });
    await service.createRun(scope, { title: 'Nueva' }, scope.userId);
    expect(invalidateReadCaches).toHaveBeenCalledTimes(1);
    await service.updateStatus(scope, run.id, 'CLOSED');
    expect(invalidateReadCaches).toHaveBeenCalledTimes(2);
  });

  it('filters historical installments in SQL while retaining defensive filtering for mocks', async () => {
    (prisma.client.findMany as jest.Mock).mockResolvedValue([
      {
        ...client,
        cards: [],
        payrollEntries: [],
        loans: [
          {
            ...queueLoan('loan-1', 100),
            schedule: [
              { dueDate: run.createdAt, amount: 900, paidAmount: 900, status: 'PAID' },
              { dueDate: run.createdAt, amount: 500, paidAmount: 0, status: 'CANCELLED' },
              { dueDate: new Date('2099-01-01'), amount: 100, paidAmount: 20, status: 'PARTIAL' },
            ],
          },
        ],
      },
    ]);
    const result = await service.findRun(scope, run.id);
    expect(result.queue[0].activeLoans[0].nextInstallmentAmount).toBe(80);
    expect(prisma.client.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          id: true,
          firstName: true,
          payrollDay: true,
          loans: expect.objectContaining({
            select: expect.objectContaining({
              schedule: {
                where: { status: { notIn: ['PAID', 'CANCELLED'] } },
                orderBy: { dueDate: 'asc' },
                select: { dueDate: true, amount: true, paidAmount: true, status: true },
              },
            }),
          }),
        }),
      }),
    );
  });

  it('excludes known payments in SQL and omits entry nesting for explicit portfolios', async () => {
    (prisma.payrollRun.findMany as jest.Mock).mockResolvedValue([
      { ...run, portfolioId: 'portfolio-25', entries: [baseEntry] },
    ]);
    await service.findRuns(scope);
    expect(prisma.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([{ id: { notIn: ['p-1'] } }]),
        }),
        select: expect.objectContaining({
          loan: {
            select: {
              portfolioId: true,
              client: { select: { payrollDay: true, payrollEntries: false } },
            },
          },
        }),
      }),
    );
  });

  it('preserves external attribution across overlapping runs', async () => {
    (prisma.payrollRun.findMany as jest.Mock).mockResolvedValue([
      { ...run, portfolioId: 'portfolio-25', entries: [baseEntry] },
      { ...run, id: 'run-2', portfolioId: 'portfolio-25', entries: [] },
    ]);
    (prisma.payment.findMany as jest.Mock).mockResolvedValue([
      {
        ...loanPayment('p-1', 70),
        clientId: 1,
        loan: { portfolioId: 'portfolio-25', client: { payrollDay: null } },
      },
    ]);
    const result = await service.findRuns(scope);
    expect(result.map((item) => item.totalApplied)).toEqual([70, 70]);
    const args = (prisma.payment.findMany as jest.Mock).mock.calls[0][0] as {
      where: { AND: Array<{ id?: unknown }> };
    };
    expect(args.where.AND.some((filter: { id?: unknown }) => filter.id)).toBe(false);
  });

  it('does not create custody cash when the full withdrawal is applied', async () => {
    const result = await service.createEntry(
      scope,
      run.id,
      {
        clientId: 1,
        withdrawnAmount: 50,
        withdrawnDate: '2026-12-18',
        loans: [{ loanId: 'loan-1', amount: 50 }],
      },
      scope.userId,
    );
    expect(result.changeStatus).toBe('NONE');
    expect(tx.cashMovement.create).not.toHaveBeenCalled();
  });

  it('rejects allocations exceeding the withdrawal before writing payments', async () => {
    await expect(
      service.createEntry(
        scope,
        run.id,
        {
          clientId: 1,
          withdrawnAmount: 20,
          withdrawnDate: '2026-12-18',
          loans: [{ loanId: 'loan-1', amount: 20.01 }],
        },
        scope.userId,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(payments.create).not.toHaveBeenCalled();
  });

  it('rejects withdrawals on closed runs', async () => {
    (prisma.payrollRun.findFirst as jest.Mock).mockResolvedValue({ ...run, status: 'CLOSED' });
    await expect(
      service.createEntry(
        scope,
        run.id,
        { clientId: 1, withdrawnAmount: 20, withdrawnDate: '2026-12-18', loans: [] },
        scope.userId,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(payments.create).not.toHaveBeenCalled();
  });

  it('validates all loans before creating any payment', async () => {
    (prisma.loan.findMany as jest.Mock).mockResolvedValueOnce([{ id: 'loan-1', balance: 100 }]);
    await expect(
      service.createEntry(
        scope,
        run.id,
        {
          clientId: 1,
          withdrawnAmount: 20,
          withdrawnDate: '2026-12-18',
          loans: [
            { loanId: 'loan-1', amount: 10 },
            { loanId: 'loan-2', amount: 10 },
          ],
        },
        scope.userId,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.loan.findMany).toHaveBeenCalledTimes(1);
    expect(payments.create).not.toHaveBeenCalled();
  });

  it('rejects duplicate loans before creating any payment', async () => {
    await expect(
      service.createEntry(
        scope,
        run.id,
        {
          clientId: 1,
          withdrawnAmount: 20,
          withdrawnDate: '2026-12-18',
          loans: [
            { loanId: 'loan-1', amount: 10 },
            { loanId: 'loan-1', amount: 10 },
          ],
        },
        scope.userId,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(payments.create).not.toHaveBeenCalled();
  });

  it('voids linked payments, custody cash and entry, and records the reason in audit', async () => {
    await expect(
      service.voidEntry(scope, baseEntry.id, scope.userId, '  Corrección  '),
    ).resolves.toEqual({
      voidedEntryId: baseEntry.id,
      voidedPaymentsCount: 1,
    });
    expect(payments.voidPayment).toHaveBeenCalledWith(scope, 'p-1', 'Corrección', scope.userId);
    expect(tx.cashMovement.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['cash-in'] } },
    });
    expect(tx.payrollEntry.delete).toHaveBeenCalledWith({ where: { id: baseEntry.id } });
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: {
        userId: scope.userId,
        clientId: 1,
        action: 'PAYROLL_ENTRY_VOIDED',
        entityType: 'PayrollEntry',
        entityId: baseEntry.id,
        oldValues: {
          runId: run.id,
          withdrawnAmount: 100,
          appliedTotal: 70,
          paymentIds: ['p-1'],
          reason: 'Corrección',
        },
      },
    });
    expect(invalidateReadCaches).toHaveBeenCalledTimes(1);
  });

  it.each([
    { run: { ...run, status: 'CLOSED' } },
    { changeStatus: 'DELIVERED' },
    { entryStatus: 'SKIPPED' },
  ])('rejects voiding an ineligible entry %p before any mutation', async (overrides) => {
    (prisma.payrollEntry.findUnique as jest.Mock).mockResolvedValue({ ...baseEntry, ...overrides });
    await expect(service.voidEntry(scope, baseEntry.id, scope.userId)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(payments.voidPayment).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('removes orphan entries when linked payments have already been voided', async () => {
    (prisma.payrollEntry.findUnique as jest.Mock).mockResolvedValue({
      ...baseEntry,
      paymentIds: ['missing', 'p-2'],
      cashInMovementId: 'cash-in',
      cashOutMovementId: 'cash-out',
    });
    payments.voidPayment.mockRejectedValueOnce(new NotFoundException('Payment not found'));
    await expect(service.voidEntry(scope, baseEntry.id, scope.userId)).resolves.toEqual({
      voidedEntryId: baseEntry.id,
      voidedPaymentsCount: 2,
    });
    expect(payments.voidPayment).toHaveBeenNthCalledWith(
      2,
      scope,
      'p-2',
      'Anulación de cobro de nómina',
      scope.userId,
    );
    expect(tx.cashMovement.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['cash-in', 'cash-out'] } },
    });
    expect(tx.payrollEntry.delete).toHaveBeenCalled();
  });

  it('voids an entry without linked payments or cash movements', async () => {
    (prisma.payrollEntry.findUnique as jest.Mock).mockResolvedValue({
      ...baseEntry,
      paymentIds: [],
      cashInMovementId: null,
      cashOutMovementId: null,
    });
    await expect(service.voidEntry(scope, baseEntry.id, scope.userId)).resolves.toEqual({
      voidedEntryId: baseEntry.id,
      voidedPaymentsCount: 0,
    });
    expect(payments.voidPayment).not.toHaveBeenCalled();
    expect(tx.cashMovement.deleteMany).not.toHaveBeenCalled();
    expect(tx.payrollEntry.delete).toHaveBeenCalled();
  });

  it('rejects voiding an entry outside the collector client scope', async () => {
    const collector = { userId: 'collector', isAdmin: false, portfolioIds: ['portfolio-1'] };
    (prisma.client.findUnique as jest.Mock).mockResolvedValue({
      ...client,
      createdById: 'other',
      loans: [],
    });
    await expect(
      service.voidEntry(collector, baseEntry.id, collector.userId),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(payments.voidPayment).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('preserves the entry if payment voiding fails unexpectedly', async () => {
    payments.voidPayment.mockRejectedValueOnce(new Error('Database unavailable'));
    await expect(service.voidEntry(scope, baseEntry.id, scope.userId)).rejects.toThrow(
      'Database unavailable',
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects voiding a missing entry', async () => {
    (prisma.payrollEntry.findUnique as jest.Mock).mockResolvedValue(null);
    await expect(service.voidEntry(scope, baseEntry.id, scope.userId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(payments.voidPayment).not.toHaveBeenCalled();
  });

  it('delivers pending change with a conditional claim and cash out', async () => {
    const result = await service.deliverChange(scope, baseEntry.id, scope.userId);
    expect(result.changeStatus).toBe('DELIVERED');
    expect(tx.payrollEntry.updateMany).toHaveBeenCalledWith({
      where: { id: baseEntry.id, changeStatus: 'PENDING' },
      data: expect.objectContaining({ changeStatus: 'DELIVERED', deliveredById: scope.userId }),
    });
    expect(tx.cashMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        type: 'OUT',
        category: 'Entrega de sobrante',
        amount: 30,
        affectsBalance: true,
      }),
    });
  });

  it('rejects a duplicate delivery even if both callers read pending', async () => {
    await service.deliverChange(scope, baseEntry.id, scope.userId);
    tx.payrollEntry.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.deliverChange(scope, baseEntry.id, scope.userId)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(tx.cashMovement.create).toHaveBeenCalledTimes(1);
  });

  it('rejects an already delivered change without creating cash out', async () => {
    (prisma.payrollEntry.findFirst as jest.Mock).mockResolvedValue({
      ...baseEntry,
      changeStatus: 'DELIVERED',
    });
    await expect(service.deliverChange(scope, baseEntry.id, scope.userId)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(tx.cashMovement.create).not.toHaveBeenCalled();
  });

  it.each(['123', '12345', '12a4', '１２３４', ' 1234', '1234 ', '1234\n', '', '1234567812345678'])(
    'rejects invalid card last4 %p',
    async (last4) => {
      const errors = await validate(
        Object.assign(new CreateClientCardDto(), { bank: 'Banco', last4 }),
      );
      expect(errors.some((error) => error.property === 'last4')).toBe(true);
    },
  );

  it('accepts exactly four ASCII digits including leading zeroes', async () => {
    expect(
      await validate(Object.assign(new CreateClientCardDto(), { bank: 'Banco', last4: '0042' })),
    ).toEqual([]);
  });
});
