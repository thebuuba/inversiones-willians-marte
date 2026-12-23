import { InvestmentsService } from './investments.service';
import { validateSync } from 'class-validator';
import { UpdateInvestmentDto } from './dto/update-investment.dto';
import { WithdrawCapitalDto } from './dto/withdraw-capital.dto';
import { prisma } from '@inversiones/database';

jest.mock('@inversiones/database', () => ({
  prisma: {
    investor: {
      findUnique: jest.fn(),
    },
    investorInvestment: {
      count: jest.fn(),
      create: jest.fn(),
      findUnique: jest.fn(),
    },
    auditLog: {
      create: jest.fn(),
    },
    $transaction: jest.fn(),
  },
  Prisma: {},
}));

describe('InvestmentsService', () => {
  let service: InvestmentsService;

  beforeEach(() => {
    service = new InvestmentsService();
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(prisma));
  });

  it('calculates monthly payment from monthly percentage rate', () => {
    expect(service.calculateMonthlyPayment(100000, 3)).toBe(3000);
  });

  it('advances to the next period when a payment exists', () => {
    const status = service.getCurrentPeriodStatus(
      '2026-07-03',
      [{ periodMonth: 8, periodYear: 2026 }],
      new Date('2026-08-12T12:00:00.000Z'),
    );

    expect(status.paymentStatus).toBe('SCHEDULED');
    expect(status.currentPeriodMonth).toBe(9);
    expect(status.currentPeriodYear).toBe(2026);
    expect(status.nextDueDate?.toISOString().slice(0, 10)).toBe('2026-09-03');
  });

  it('uses the first investment period when the investment starts in the future', () => {
    const status = service.getCurrentPeriodStatus(
      '2026-07-09',
      [{ periodMonth: 7, periodYear: 2026 }],
      new Date('2026-06-12T12:00:00.000Z'),
    );

    expect(status.paymentStatus).toBe('SCHEDULED');
    expect(status.currentPeriodMonth).toBe(8);
    expect(status.currentPeriodYear).toBe(2026);
    expect(status.nextDueDate?.toISOString().slice(0, 10)).toBe('2026-08-09');
  });

  it('marks the current period as overdue after the start-day due date passes', () => {
    const status = service.getCurrentPeriodStatus(
      '2026-07-03',
      [],
      new Date('2026-08-12T12:00:00.000Z'),
    );

    expect(status.paymentStatus).toBe('OVERDUE');
    expect(status.nextDueDate?.toISOString().slice(0, 10)).toBe('2026-08-03');
  });

  it('keeps the current period scheduled before the five-day payment window', () => {
    const status = service.getCurrentPeriodStatus(
      '2026-07-20',
      [],
      new Date('2026-08-12T12:00:00.000Z'),
    );

    expect(status.paymentStatus).toBe('SCHEDULED');
    expect(status.nextDueDate?.toISOString().slice(0, 10)).toBe('2026-08-20');
  });

  it('writes an audit event when an investment is created', async () => {
    jest
      .mocked(prisma.investor.findUnique)
      .mockResolvedValue({ id: 'investor-1', code: 'INV-001' } as any);
    jest.mocked(prisma.investorInvestment.count).mockResolvedValue(0);
    jest.mocked(prisma.investorInvestment.create).mockResolvedValue({
      id: 'investment-1',
      investorId: 'investor-1',
      code: 'INV-001-01',
      capital: 100000,
      monthlyPayment: 3000,
      rate: 3,
      startDate: null,
      payments: [],
      movements: [],
      investor: {},
    } as any);

    await service.create('investor-1', { capital: 100000, rate: 3 }, 'user-1');

    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1',
        action: 'INVESTMENT_CREATED',
        entityType: 'InvestorInvestment',
        entityId: 'investment-1',
        newValues: expect.objectContaining({ investorId: 'investor-1', capital: 100000 }),
      }),
    });
  });

  it('writes an audit event when capital is added to an investment', async () => {
    const tx = {
      investorInvestment: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'investment-1',
          investorId: 'investor-1',
          capital: 100000,
          monthlyPayment: 3000,
          rate: 3,
          status: 'ACTIVE',
        }),
        update: jest
          .fn()
          .mockResolvedValueOnce({ capital: 150000, rate: 3 })
          .mockResolvedValueOnce({}),
      },
      investorInvestmentMovement: {
        create: jest.fn().mockResolvedValue({ id: 'movement-1' }),
      },
      auditLog: {
        create: jest.fn(),
      },
    };
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));
    jest.spyOn(service, 'findOne').mockResolvedValue({ id: 'investment-1' } as any);

    await service.addCapital(
      'investment-1',
      { amount: 50000, movementDate: '2026-06-18' },
      'user-1',
    );

    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1',
        action: 'INVESTMENT_CAPITAL_ADDED',
        entityType: 'InvestorInvestmentMovement',
        entityId: 'movement-1',
        newValues: expect.objectContaining({
          investmentId: 'investment-1',
          previousCapital: 100000,
          nextCapital: 150000,
        }),
      }),
    });
    expect(tx.investorInvestment.update).toHaveBeenNthCalledWith(1, {
      where: { id: 'investment-1' },
      data: { capital: { increment: 50000 } },
      select: { capital: true, rate: true },
    });
    expect(tx.investorInvestment.update).toHaveBeenNthCalledWith(2, {
      where: { id: 'investment-1' },
      data: { monthlyPayment: 4500 },
    });
  });
});

describe('investment edits and withdrawals', () => {
  const movementDate = '2026-03-15';
  const investment = {
    id: 'inv',
    status: 'ACTIVE',
    capital: 1000,
    rate: 3,
    monthlyPayment: 30,
    startDate: new Date('2026-01-01'),
    payments: [],
    movements: [],
  };
  const tx = {
    investorInvestment: { findUnique: jest.fn(), update: jest.fn() },
    investorInvestmentMovement: { create: jest.fn() },
    auditLog: { create: jest.fn() },
  };
  const service = new InvestmentsService();
  beforeEach(() => {
    jest.clearAllMocks();
    tx.investorInvestment.findUnique.mockResolvedValue(investment);
    tx.investorInvestmentMovement.create.mockResolvedValue({ id: 'movement' });
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as never));
    jest.spyOn(service, 'findOne').mockResolvedValue({ id: 'inv' } as never);
  });

  it.each([
    [250.25, 749.75, 22.49, false],
    [1000, 0, 0, true],
  ] as const)(
    'withdraws %s and audits the resulting balance',
    async (amount, nextCapital, monthlyPayment, closed) => {
      await service.withdrawCapital('inv', { amount, movementDate, notes: 'Retiro' }, 'admin');
      expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
        isolationLevel: 'Serializable',
      });
      expect(tx.investorInvestment.update).toHaveBeenCalledWith({
        where: { id: 'inv' },
        data: { capital: nextCapital, monthlyPayment, ...(closed && { status: 'CLOSED' }) },
      });
      expect(tx.investorInvestmentMovement.create).toHaveBeenCalledWith({
        data: {
          investmentId: 'inv',
          type: 'CAPITAL_WITHDRAWAL',
          amount,
          movementDate: new Date(movementDate),
          notes: 'Retiro',
          affectsBalance: true,
          createdById: 'admin',
        },
      });
      expect(tx.auditLog.create).toHaveBeenCalledWith({
        data: {
          userId: 'admin',
          action: 'INVESTMENT_CAPITAL_WITHDRAWN',
          entityType: 'InvestorInvestmentMovement',
          entityId: 'movement',
          newValues: {
            investmentId: 'inv',
            previousCapital: 1000,
            nextCapital,
            amount,
            movementDate,
            closed,
            affectsBalance: true,
          },
        },
      });
      expect(service.findOne).toHaveBeenCalledWith('inv');
    },
  );

  it('retries a serialization conflict before posting', async () => {
    jest.mocked(prisma.$transaction).mockRejectedValueOnce({ code: 'P2034' });
    await service.withdrawCapital('inv', { amount: 1, movementDate }, 'admin');
    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    expect(tx.investorInvestmentMovement.create).toHaveBeenCalledTimes(1);
  });

  it.each([
    [1000.01, {}, /capital actual/],
    [1, { status: 'CLOSED' }, /activa/],
    [1, { monthlyPayment: 31 }, /pactada/],
    [0, {}, /mayor que cero/],
    [Infinity, {}, /mayor que cero/],
  ] as const)('rejects withdrawal %s with %j before writing', async (amount, fields, message) => {
    tx.investorInvestment.findUnique.mockResolvedValue({ ...investment, ...fields });
    await expect(service.withdrawCapital('inv', { amount, movementDate }, 'admin')).rejects.toThrow(
      message,
    );
    expect(tx.investorInvestment.update).not.toHaveBeenCalled();
    expect(tx.investorInvestmentMovement.create).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('preserves agreed amounts when metadata changes with history', async () => {
    tx.investorInvestment.findUnique.mockResolvedValue({
      ...investment,
      payments: [{}],
      monthlyPayment: 50,
    });
    const metadata = { term: '12 meses', notes: 'Cambio', status: 'CLOSED' } as const;
    await service.update(
      'inv',
      { ...metadata, capital: 1000, rate: 3, startDate: '2026-01-01' },
      'admin',
    );
    expect(tx.investorInvestment.update).toHaveBeenCalledWith({
      where: { id: 'inv' },
      data: metadata,
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'INVESTMENT_UPDATED',
        entityType: 'InvestorInvestment',
        entityId: 'inv',
        userId: 'admin',
      }),
    });
  });

  it.each([
    [{ capital: 1500 }, 'payments'],
    [{ rate: 4 }, 'movements'],
    [{ startDate: '2026-02-01' }, 'payments'],
  ] as const)('blocks %j with %s', async (changes, history) => {
    tx.investorInvestment.findUnique.mockResolvedValue({ ...investment, [history]: [{}] });
    await expect(service.update('inv', changes, 'admin')).rejects.toThrow(
      /Sumar capital o Retirar capital/,
    );
    expect(tx.investorInvestment.update).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('recalculates financial terms without history', async () => {
    await service.update('inv', { capital: 1500, rate: 4, startDate: movementDate }, 'admin');
    expect(tx.investorInvestment.update).toHaveBeenCalledWith({
      where: { id: 'inv' },
      data: { capital: 1500, rate: 4, startDate: new Date(movementDate), monthlyPayment: 60 },
    });
  });

  it.each(['PAUSED', null])('rejects status %s', (status) => {
    expect(validateSync(Object.assign(new UpdateInvestmentDto(), { status }))).toMatchObject([
      { property: 'status' },
    ]);
  });

  it('validates withdrawal amount, date and notes', () => {
    const dto = Object.assign(new WithdrawCapitalDto(), {
      amount: Infinity,
      movementDate: '2026-02-30',
      notes: 'x'.repeat(501),
    });
    expect(validateSync(dto).map((error) => error.property)).toEqual([
      'amount',
      'movementDate',
      'notes',
    ]);
  });

  it('schedules and cancels an upcoming capital withdrawal with audit trail', async () => {
    tx.investorInvestment.findUnique.mockResolvedValue({
      ...investment,
      investorId: 'investor-1',
    });
    await service.scheduleWithdrawal(
      'inv',
      { scheduledDate: '2026-04-25', amount: 1000, notes: 'Avisó con 1 mes' },
      'admin',
    );
    expect(tx.investorInvestment.update).toHaveBeenCalledWith({
      where: { id: 'inv' },
      data: expect.objectContaining({
        scheduledWithdrawalDate: new Date('2026-04-25T12:00:00.000Z'),
        scheduledWithdrawalAmount: 1000,
        scheduledWithdrawalNotes: 'Avisó con 1 mes',
        scheduledWithdrawalCreatedById: 'admin',
      }),
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'INVESTMENT_WITHDRAWAL_SCHEDULED',
        entityId: 'inv',
      }),
    });

    await service.cancelScheduledWithdrawal('inv', 'admin');
    expect(tx.investorInvestment.update).toHaveBeenLastCalledWith({
      where: { id: 'inv' },
      data: {
        scheduledWithdrawalDate: null,
        scheduledWithdrawalAmount: null,
        scheduledWithdrawalNotes: null,
        scheduledWithdrawalCreatedAt: null,
        scheduledWithdrawalCreatedById: null,
      },
    });
  });

  it('rejects scheduling a withdrawal larger than current capital', async () => {
    await expect(
      service.scheduleWithdrawal('inv', { scheduledDate: '2026-04-25', amount: 1500 }, 'admin'),
    ).rejects.toThrow(/capital actual/);
    expect(tx.investorInvestment.update).not.toHaveBeenCalled();
  });

  it('pays agreed interest together with capital withdrawal and clears scheduled notice', async () => {
    const extendedTx = {
      ...tx,
      investorPayment: {
        findFirst: jest.fn().mockResolvedValue({ receiptNumber: 14 }),
        create: jest.fn().mockResolvedValue({ id: 'pay-1', receiptNumber: 15 }),
      },
    };
    extendedTx.investorInvestment.findUnique.mockResolvedValue({
      ...investment,
      investorId: 'investor-1',
      createdAt: new Date('2026-01-01'),
      scheduledWithdrawalDate: new Date('2026-03-15T12:00:00.000Z'),
      scheduledWithdrawalAmount: 1000,
      scheduledWithdrawalNotes: 'Viene el 15',
    });
    jest
      .mocked(prisma.$transaction)
      .mockImplementation(async (callback) => callback(extendedTx as never));

    await service.withdrawCapital(
      'inv',
      {
        amount: 1000,
        movementDate,
        interestAmount: 15,
        paymentMethod: 'Efectivo',
        notes: 'Entrega total con interés acordado',
      },
      'admin',
    );

    expect(extendedTx.investorPayment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        investorId: 'investor-1',
        investmentId: 'inv',
        receiptNumber: 15,
        amount: 15,
        paymentMethod: 'Efectivo',
      }),
    });
    expect(extendedTx.investorInvestment.update).toHaveBeenCalledWith({
      where: { id: 'inv' },
      data: expect.objectContaining({
        capital: 0,
        monthlyPayment: 0,
        status: 'CLOSED',
        scheduledWithdrawalDate: null,
        scheduledWithdrawalAmount: null,
        scheduledWithdrawalNotes: null,
      }),
    });
  });

  it('persists affectsBalance false on both withdrawal movement and interest payment and defaults to true', async () => {
    const extendedTx = {
      ...tx,
      investorPayment: {
        findFirst: jest.fn().mockResolvedValue({ receiptNumber: 14 }),
        create: jest.fn().mockResolvedValue({ id: 'pay-1', receiptNumber: 15 }),
      },
    };
    extendedTx.investorInvestment.findUnique.mockResolvedValue({
      ...investment,
      investorId: 'investor-1',
      createdAt: new Date('2026-01-01'),
    });
    jest
      .mocked(prisma.$transaction)
      .mockImplementation(async (callback) => callback(extendedTx as never));

    await service.withdrawCapital(
      'inv',
      {
        amount: 200,
        movementDate,
        interestAmount: 15,
        affectsBalance: false,
      },
      'admin',
    );

    expect(extendedTx.investorPayment.create).toHaveBeenLastCalledWith({
      data: expect.objectContaining({ affectsBalance: false }),
    });
    expect(extendedTx.investorInvestmentMovement.create).toHaveBeenLastCalledWith({
      data: expect.objectContaining({ affectsBalance: false }),
    });
    expect(extendedTx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'INVESTOR_PAYMENT_CREATED',
        newValues: expect.objectContaining({ affectsBalance: false }),
      }),
    });
    expect(extendedTx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'INVESTMENT_CAPITAL_WITHDRAWN',
        newValues: expect.objectContaining({ affectsBalance: false }),
      }),
    });

    await service.withdrawCapital(
      'inv',
      {
        amount: 200,
        movementDate,
        interestAmount: 15,
      },
      'admin',
    );

    expect(extendedTx.investorPayment.create).toHaveBeenLastCalledWith({
      data: expect.objectContaining({ affectsBalance: true }),
    });
    expect(extendedTx.investorInvestmentMovement.create).toHaveBeenLastCalledWith({
      data: expect.objectContaining({ affectsBalance: true }),
    });
  });
});

describe('legacy capital additions', () => {
  it('preserves historical terms by rejecting additions to a mismatched legacy contract', async () => {
    const service = new InvestmentsService();
    jest.mocked(prisma.investorInvestment.findUnique).mockResolvedValue({
      id: 'legacy',
      status: 'ACTIVE',
      capital: 10000,
      rate: 3,
      monthlyPayment: 100,
    } as never);
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(prisma));
    await expect(
      service.addCapital('legacy', { amount: 5000, movementDate: '2026-03-01' }, 'user'),
    ).rejects.toThrow(/nueva inversión/);
  });
});
