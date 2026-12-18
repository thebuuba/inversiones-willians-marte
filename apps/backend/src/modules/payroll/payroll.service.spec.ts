import { BadRequestException } from '@nestjs/common';
import { validate } from 'class-validator';
import { prisma } from '@inversiones/database';
import { PayrollService } from './payroll.service';
import { PaymentsService } from '../payments/payments.service';
import { CreateClientCardDto } from '../clients/dto/create-client-card.dto';
import type { PortfolioScope } from '../../common/portfolio-scope';

jest.mock('@inversiones/database', () => ({
  prisma: {
    payrollRun: { findFirst: jest.fn(), findMany: jest.fn() },
    client: { findUnique: jest.fn(), findMany: jest.fn() },
    clientCard: { findFirst: jest.fn() },
    loan: { findFirst: jest.fn() },
    payrollEntry: { findFirst: jest.fn(), findMany: jest.fn() },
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

describe('PayrollService', () => {
  const payments = { create: jest.fn() };
  const tx = {
    cashMovement: { create: jest.fn() },
    payrollEntry: { create: jest.fn(), updateMany: jest.fn(), update: jest.fn() },
    auditLog: { create: jest.fn() },
  };
  let service: PayrollService;

  beforeEach(() => {
    jest.resetAllMocks();
    service = new PayrollService(payments as unknown as PaymentsService);
    (prisma.payrollRun.findFirst as jest.Mock).mockResolvedValue(run);
    (prisma.client.findUnique as jest.Mock).mockResolvedValue(client);
    (prisma.loan.findFirst as jest.Mock).mockResolvedValue({ clientId: 1, balance: 1000 });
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
    (prisma.payrollEntry.findFirst as jest.Mock).mockResolvedValue(baseEntry);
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
          entries: {
            where: expect.objectContaining({
              AND: expect.arrayContaining([
                { client: expect.objectContaining({ OR: expect.any(Array) }) },
                { run: expect.objectContaining({ OR: expect.any(Array) }) },
              ]),
            }),
          },
        }),
      }),
    );
  });

  it.each([15, 30])('includes twice monthly clients for cut day %i', async (cutDay) => {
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
                { payrollEntries: { some: { runId: run.id } } },
                { payrollDay: { in: [String(cutDay), '15_30'] } },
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
    (prisma.loan.findFirst as jest.Mock)
      .mockResolvedValueOnce({ balance: 100 })
      .mockResolvedValueOnce(null);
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
