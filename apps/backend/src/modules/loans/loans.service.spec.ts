import { addPaymentInterval } from './indefinite-loan';
import { invalidateSettingsCache } from '../../common/settings-cache';
import { AmortizationService } from './amortization.service';
import { LoanPayoffService } from './loan-payoff.service';
import { LoansService } from './loans.service';
import { prisma } from '@inversiones/database';
import type { PortfolioScope } from '../../common/portfolio-scope';

const adminScope: PortfolioScope = { userId: 'admin', isAdmin: true, portfolioIds: [] };

jest.mock('@inversiones/database', () => ({
  prisma: {
    loan: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    loanReplacement: { createMany: jest.fn() },
    loanReceipt: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    paymentSchedule: {
      findMany: jest.fn(),
      upsert: jest.fn(),
      updateMany: jest.fn(),
    },
    payment: { create: jest.fn() },
    systemSettings: {
      findUnique: jest.fn(),
    },
    paymentPromise: { updateMany: jest.fn() },
    lateFee: {
      create: jest.fn(),
      deleteMany: jest.fn(),
      updateMany: jest.fn(),
      upsert: jest.fn(),
    },
    loanProduct: {
      findUnique: jest.fn(),
    },
    client: {
      findUnique: jest.fn(),
    },
    auditLog: {
      create: jest.fn(),
    },
    $transaction: jest.fn(),
  },
}));

describe('LoansService', () => {
  let service: LoansService;

  beforeEach(() => {
    invalidateSettingsCache();
    service = new LoansService({} as any, {} as any);
    jest.mocked(prisma.systemSettings.findUnique).mockResolvedValue({ id: 1, graceDays: 5 } as any);
    jest
      .mocked(prisma.$transaction)
      .mockImplementation((callback: (tx: typeof prisma) => unknown) =>
        Promise.resolve(callback(prisma)),
      );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('reports remaining balance without subtracting payments twice', async () => {
    jest.mocked(prisma.loan.findUnique).mockResolvedValue({
      id: 'loan-1',
      totalAmount: 1000,
      balance: 700,
      schedule: [
        { status: 'PAID', dueDate: new Date('2026-05-10') },
        { status: 'PENDING', dueDate: new Date('2099-06-10') },
      ],
      payments: [{ amount: 300 }],
    } as any);

    await expect(service.getSummary(adminScope, 'loan-1')).resolves.toMatchObject({
      totalPaid: 300,
      balance: 700,
      remaining: 700,
      progress: 30,
    });
  });

  it('loads existing late fees in loan detail', async () => {
    jest.mocked(prisma.loan.findUnique).mockResolvedValue({ id: 'loan-1' } as any);

    await service.findOne(adminScope, 'loan-1');

    expect(prisma.loan.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          lateFees: expect.anything(),
        }),
      }),
    );
  });

  it('creates one immutable disbursement receipt per loan', async () => {
    jest.mocked(prisma.loanReceipt.findUnique).mockResolvedValue(null);
    jest.mocked(prisma.loan.findUnique).mockResolvedValue({
      id: 'loan-1',
      loanNumber: 25,
      principal: 50000,
      disbursedAmount: 35000,
      paymentFreq: 'BIWEEKLY',
      term: 12,
      operationType: 'REENGAGEMENT',
      notes: 'Capital de trabajo',
      createdAt: new Date('2026-07-26T12:00:00.000Z'),
      client: { id: 1, firstName: 'Juan', lastName: 'Pérez', identification: '001' },
      product: { name: 'Préstamo comercial' },
      createdBy: { name: 'Nata' },
      schedule: [{ dueDate: new Date('2026-08-10T00:00:00.000Z') }],
    } as any);
    jest.mocked(prisma.systemSettings.findUnique).mockResolvedValue({
      id: 1,
      graceDays: 5,
      companyName: 'Inversiones Willians Marte',
      companyTaxId: '123',
    } as any);
    jest
      .mocked(prisma.loanReceipt.create)
      .mockImplementation((({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ id: 'receipt-1', ...data })) as never);

    const receipt = await service.ensureReceipt(adminScope, 'loan-1', 'user-1');

    expect(prisma.loanReceipt.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        loanId: 'loan-1',
        receiptNumber: 25,
        generatedById: 'user-1',
        snapshot: expect.objectContaining({
          client: expect.objectContaining({ name: 'Juan Pérez' }),
          loan: expect.objectContaining({ principal: 50000, disbursedAmount: 35000 }),
        }),
      }),
    });
    expect(receipt).toMatchObject({ receiptNumber: 25 });
  });

  it('returns the existing receipt instead of creating a duplicate', async () => {
    jest.mocked(prisma.loanReceipt.findUnique).mockResolvedValue({
      id: 'receipt-1',
      loanId: 'loan-1',
      receiptNumber: 25,
    } as any);

    await expect(service.ensureReceipt(adminScope, 'loan-1', 'user-1')).resolves.toMatchObject({
      id: 'receipt-1',
    });
    expect(prisma.loanReceipt.create).not.toHaveBeenCalled();
  });

  it('repairs an active indefinite loan with no pending schedule when loading its detail', async () => {
    jest.mocked(prisma.loan.findUnique).mockResolvedValue({
      id: 'loan-1',
      status: 'ACTIVE',
      interestType: 'INDEFINITE',
      principal: 40000,
      interestRate: 18,
      paymentFreq: 'MONTHLY',
      startDate: new Date('2026-05-15'),
      totalAmount: 600,
      schedule: [
        {
          id: 'schedule-1',
          dueDate: new Date('2026-06-15'),
          status: 'PAID',
        },
      ],
    } as any);
    jest.mocked(prisma.paymentSchedule.upsert).mockResolvedValue({
      id: 'schedule-2',
      dueDate: new Date('2026-07-15'),
      status: 'PENDING',
    } as any);

    const result = await service.findOne(adminScope, 'loan-1');

    expect(prisma.paymentSchedule.upsert).toHaveBeenCalledWith({
      where: {
        loanId_dueDate: { loanId: 'loan-1', dueDate: new Date('2026-07-15') },
      },
      update: {},
      create: {
        loanId: 'loan-1',
        dueDate: new Date('2026-07-15'),
        amount: 600,
        principalPart: 0,
        interestPart: 600,
        balanceAfter: 40000,
      },
    });
    expect(result.schedule).toHaveLength(2);
  });

  it('writes an audit event when a loan is created', async () => {
    const amortization = {
      calculate: jest.fn().mockReturnValue([
        {
          dueDate: new Date('2026-07-01'),
          amount: 1100,
          principalPart: 1000,
          interestPart: 100,
          balanceAfter: 0,
        },
      ]),
    };
    service = new LoansService(amortization as any, {} as any);
    jest.mocked(prisma.loanProduct.findUnique).mockResolvedValue({
      id: 'product-1',
      active: true,
      interestRate: 10,
      interestType: 'FIXED',
      paymentFrequency: 'MONTHLY',
      maxTerm: 12,
    } as any);
    jest.mocked(prisma.client.findUnique).mockResolvedValue({ id: 1, active: true } as any);
    jest.mocked(prisma.loan.create).mockResolvedValue({
      id: 'loan-1',
      loanNumber: 15,
      clientId: 1,
      principal: 1000,
      totalAmount: 1100,
    } as any);

    await service.create(
      {
        clientId: 1,
        productId: 'product-1',
        principal: 1000,
        term: 1,
        startDate: '2026-06-01',
      },
      'user-1',
    );

    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1',
        action: 'LOAN_CREATED',
        entityType: 'Loan',
        entityId: 'loan-1',
        clientId: 1,
        newValues: expect.objectContaining({ loanNumber: 15, principal: 1000 }),
      }),
    });
  });

  it('creates real historical payments for installments already paid', async () => {
    const amortization = {
      calculate: jest.fn().mockReturnValue([
        {
          dueDate: new Date('2026-05-01'),
          amount: 600,
          principalPart: 500,
          interestPart: 100,
          balanceAfter: 500,
        },
        {
          dueDate: new Date('2026-06-01'),
          amount: 600,
          principalPart: 500,
          interestPart: 100,
          balanceAfter: 0,
        },
      ]),
    };
    service = new LoansService(amortization as any, {} as any);
    jest.mocked(prisma.loanProduct.findUnique).mockResolvedValue({
      id: 'product-1',
      active: true,
      interestRate: 10,
      interestType: 'FIXED',
      paymentFrequency: 'MONTHLY',
      maxTerm: 12,
    } as any);
    jest.mocked(prisma.client.findUnique).mockResolvedValue({ id: 1, active: true } as any);
    jest.mocked(prisma.loan.create).mockResolvedValue({
      id: 'loan-1',
      loanNumber: 16,
      clientId: 1,
      principal: 1000,
      totalAmount: 1200,
      schedule: [
        {
          id: 'schedule-1',
          dueDate: new Date('2026-05-01'),
          amount: 600,
          principalPart: 500,
          interestPart: 100,
        },
        {
          id: 'schedule-2',
          dueDate: new Date('2026-06-01'),
          amount: 600,
          principalPart: 500,
          interestPart: 100,
        },
      ],
    } as any);

    await service.create(
      {
        clientId: 1,
        productId: 'product-1',
        principal: 1000,
        term: 2,
        startDate: '2026-05-01',
        paidInstallments: 1,
        paidLateFee: 25,
      },
      'user-1',
    );

    expect(prisma.loan.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          balance: 600,
          schedule: {
            create: expect.arrayContaining([
              expect.objectContaining({
                status: 'PAID',
                paidAmount: 600,
              }),
            ]),
          },
        }),
      }),
    );
    expect(prisma.payment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        loanId: 'loan-1',
        amount: 625,
        paymentDate: new Date('2026-05-01'),
        allocations: {
          create: [
            { scheduleId: 'schedule-1', amount: 100, type: 'INTEREST' },
            { scheduleId: 'schedule-1', amount: 500, type: 'PRINCIPAL' },
            { scheduleId: 'schedule-1', amount: 25, type: 'PENALTY' },
          ],
        },
      }),
    });
    expect(prisma.lateFee.create).toHaveBeenCalledWith({
      data: {
        loanId: 'loan-1',
        scheduleId: 'schedule-1',
        amount: 25,
        calculatedDate: new Date('2026-05-01'),
        paid: true,
        paidAmount: 25,
      },
    });
  });

  it('settles source loans and only disburses the re-engagement difference', async () => {
    const amortization = {
      calculate: jest.fn().mockReturnValue([
        {
          dueDate: new Date('2026-08-01'),
          amount: 22000,
          principalPart: 20000,
          interestPart: 2000,
          balanceAfter: 0,
        },
      ]),
    };
    const payoff = { quote: jest.fn().mockReturnValue({ totalToPay: 15000 }) };
    service = new LoansService(amortization as any, payoff as any);
    jest.mocked(prisma.loanProduct.findUnique).mockResolvedValue({
      id: 'product-1',
      active: true,
      interestRate: 10,
      interestType: 'FIXED',
      paymentFrequency: 'MONTHLY',
      maxTerm: 12,
    } as any);
    jest.mocked(prisma.client.findUnique).mockResolvedValue({ id: 1, active: true } as any);
    jest
      .mocked(prisma.loan.findMany)
      .mockResolvedValue([{ id: 'old-loan', clientId: 1, status: 'ACTIVE' }] as any);
    jest.mocked(prisma.loan.create).mockResolvedValue({
      id: 'new-loan',
      loanNumber: 21,
      clientId: 1,
      principal: 20000,
      totalAmount: 22000,
    } as any);

    await service.create(
      {
        clientId: 1,
        productId: 'product-1',
        principal: 20000,
        term: 1,
        startDate: '2026-07-15',
        operationType: 'REENGAGEMENT',
        sourceLoanIds: ['old-loan'],
      },
      'user-1',
    );

    expect(prisma.loan.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          operationType: 'REENGAGEMENT',
          disbursedAmount: 5000,
        }),
      }),
    );
    expect(prisma.loanReplacement.createMany).toHaveBeenCalledWith({
      data: [{ newLoanId: 'new-loan', sourceLoanId: 'old-loan', settlementAmount: 15000 }],
    });
    expect(prisma.loan.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['old-loan'] } },
      data: { status: 'RESTRUCTURED', balance: 0 },
    });
  });

  it('does not persist an end date for an indefinite loan', async () => {
    const amortization = {
      calculate: jest.fn().mockReturnValue([
        {
          dueDate: new Date('2026-07-01'),
          amount: 100,
          principalPart: 0,
          interestPart: 100,
          balanceAfter: 1000,
        },
      ]),
    };
    service = new LoansService(amortization as any, {} as any);
    jest.mocked(prisma.loanProduct.findUnique).mockResolvedValue({
      id: 'product-1',
      active: true,
      interestRate: 12,
      interestType: 'FIXED',
      paymentFrequency: 'MONTHLY',
      maxTerm: 12,
    } as any);
    jest.mocked(prisma.client.findUnique).mockResolvedValue({ id: 1, active: true } as any);
    jest.mocked(prisma.loan.create).mockResolvedValue({
      id: 'loan-1',
      loanNumber: 20,
      clientId: 1,
      principal: 1000,
      totalAmount: 100,
    } as any);

    await service.create(
      {
        clientId: 1,
        productId: 'product-1',
        principal: 1000,
        term: 1,
        startDate: '2026-06-01',
        amortizationType: 'INDEFINITE',
      },
      'user-1',
    );

    expect(prisma.loan.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ endDate: null }) }),
    );
  });

  it('uses manual loan terms when creating the persisted schedule', async () => {
    const amortization = {
      calculate: jest.fn().mockReturnValue([
        {
          dueDate: new Date('2026-07-01'),
          amount: 2000,
          principalPart: 800,
          interestPart: 1200,
          balanceAfter: 29200,
        },
      ]),
    };
    service = new LoansService(amortization as any, {} as any);
    jest.mocked(prisma.loanProduct.findUnique).mockResolvedValue({
      id: 'product-1',
      active: true,
      interestRate: 10,
      interestType: 'FIXED',
      paymentFrequency: 'MONTHLY',
      maxTerm: 12,
    } as any);
    jest.mocked(prisma.client.findUnique).mockResolvedValue({ id: 1, active: true } as any);
    jest.mocked(prisma.loan.create).mockResolvedValue({
      id: 'loan-1',
      loanNumber: 16,
      clientId: 1,
      principal: 30000,
      totalAmount: 2000,
    } as any);

    await service.create(
      {
        clientId: 1,
        productId: 'product-1',
        principal: 30000,
        interestRate: 4,
        term: 12,
        startDate: '2026-08-09',
        paymentFrequency: 'MONTHLY',
        customPayment: 2000,
      },
      'user-1',
    );

    expect(amortization.calculate).toHaveBeenCalledWith(
      expect.objectContaining({
        principal: 30000,
        interestRate: 48,
        paymentFrequency: 'MONTHLY',
        customPayment: 2000,
      }),
    );
    expect(prisma.loan.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          interestRate: 48,
          paymentFreq: 'MONTHLY',
        }),
      }),
    );
  });

  it('adds indefinite-loan capital with atomic increments', async () => {
    const pendingSchedule = {
      id: 'schedule-1',
      dueDate: new Date('2026-08-01T00:00:00.000Z'),
      status: 'PENDING',
    };
    const tx = {
      loan: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'loan-1',
          clientId: 1,
          status: 'ACTIVE',
          interestType: 'INDEFINITE',
          interestRate: 240,
          paymentFreq: 'MONTHLY',
          startDate: new Date('2026-07-01T00:00:00.000Z'),
          principal: 1000,
          balance: 1000,
          schedule: [pendingSchedule],
          capitalMovements: [],
        }),
        update: jest.fn().mockResolvedValue({ principal: 1500, balance: 1500 }),
      },
      paymentSchedule: {
        update: jest.fn(),
        create: jest.fn(),
      },
      loanCapitalMovement: {
        create: jest.fn().mockResolvedValue({ id: 'movement-1' }),
      },
      auditLog: { create: jest.fn() },
    };
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

    await service.addCapital(
      adminScope,
      'loan-1',
      { amount: 500, effectiveDate: '2026-07-13' },
      'user-1',
    );

    expect(tx.loan.findUnique).toHaveBeenCalledWith({
      where: { id: 'loan-1' },
      include: {
        schedule: { orderBy: { dueDate: 'asc' } },
        capitalMovements: { orderBy: { effectiveDate: 'asc' } },
      },
    });
    expect(tx.loan.update).toHaveBeenCalledWith({
      where: { id: 'loan-1' },
      data: {
        principal: { increment: 500 },
        balance: { increment: 500 },
      },
      select: { principal: true, balance: true },
    });
    expect(tx.paymentSchedule.update).toHaveBeenCalledWith({
      where: { id: 'schedule-1' },
      data: {
        amount: 300,
        interestPart: 300,
        balanceAfter: 1500,
      },
    });
  });
  it.each([
    ['MONTHLY', 120, 1000],
    ['WEEKLY', 130, 1071.43],
    ['BIWEEKLY', 130, 1000],
  ] as const)(
    'keeps manual rates consistent through creation, renewal, capital and payoff: %s',
    async (frequency, annualRate, dailyInterest) => {
      service = new LoansService(new AmortizationService(), new LoanPayoffService());
      jest.mocked(prisma.loanProduct.findUnique).mockResolvedValue({
        id: 'p',
        active: true,
        interestRate: 12,
        interestType: 'INDEFINITE',
        paymentFrequency: frequency,
      } as any);
      jest.mocked(prisma.client.findUnique).mockResolvedValue({ id: 1, active: true } as any);
      let persisted: any;
      jest.mocked(prisma.loan.create).mockImplementation((({ data }: any) => {
        persisted = {
          ...data,
          id: 'loan-1',
          loanNumber: 1,
          schedule: (data.schedule.create as Array<Record<string, unknown>>).map((row) => ({
            ...row,
            id: 's1',
          })),
          capitalMovements: [],
          payments: [],
          lateFees: [],
        };
        return Promise.resolve(persisted);
      }) as never);
      const created = await service.create(
        {
          clientId: 1,
          productId: 'p',
          principal: 300000,
          interestRate: 10,
          term: 1,
          startDate: '2026-01-01',
          paymentFrequency: frequency,
        },
        'admin',
      );
      const firstInterest = Number(created.schedule[0].interestPart);
      expect(created.interestRate).toBe(annualRate);
      jest.mocked(prisma.loan.findUnique).mockResolvedValue({
        ...persisted,
        schedule: (persisted.schedule as Array<Record<string, unknown>>).map((row) => ({
          ...row,
          status: 'PAID',
        })),
      });
      jest
        .mocked(prisma.paymentSchedule.upsert)
        .mockImplementation((({ create }: any) =>
          Promise.resolve({ ...create, id: 's2', status: 'PENDING' })) as never);
      await service.findOne(adminScope, 'loan-1');
      expect(prisma.paymentSchedule.upsert).toHaveBeenLastCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ interestPart: firstInterest }),
        }),
      );
      // A capital movement at period start must preserve the same periodic rate.
      const tx = {
        loan: {
          findUnique: jest.fn().mockResolvedValue(persisted),
          update: jest.fn().mockResolvedValue({ principal: 600000, balance: 600000 }),
        },
        loanCapitalMovement: { create: jest.fn() },
        paymentSchedule: { update: jest.fn() },
        auditLog: { create: jest.fn() },
      };
      jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));
      await service.addCapital(
        adminScope,
        'loan-1',
        { amount: 300000, effectiveDate: '2026-01-01' },
        'admin',
      );
      expect(tx.paymentSchedule.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ interestPart: firstInterest * 2 }),
        }),
      );
      const quote = new LoanPayoffService().quote(persisted, new Date('2026-01-02'));
      expect(quote.dailyInterest).toBe(dailyInterest);
    },
  );

  it.each([499, 1001])(
    'enforces configured product amount boundaries for %s',
    async (principal) => {
      jest
        .mocked(prisma.loanProduct.findUnique)
        .mockResolvedValue({ active: true, minAmount: 500, maxAmount: 1000 } as any);
      jest.mocked(prisma.client.findUnique).mockResolvedValue({ active: true } as any);
      await expect(
        service.create(
          { clientId: 1, productId: 'p', principal, term: 1, startDate: '2026-01-01' },
          'admin',
        ),
      ).rejects.toThrow(/minimum|maximum/);
      expect(prisma.loan.create).not.toHaveBeenCalled();
    },
  );

  it.each([500, 1000])('accepts inclusive product amount boundary %s', async (principal) => {
    service = new LoansService(new AmortizationService(), new LoanPayoffService());
    jest.mocked(prisma.loanProduct.findUnique).mockResolvedValue({
      active: true,
      minAmount: 500,
      maxAmount: 1000,
      interestRate: 0,
      interestType: 'FIXED',
      paymentFrequency: 'MONTHLY',
    } as any);
    jest.mocked(prisma.client.findUnique).mockResolvedValue({ active: true } as any);
    jest
      .mocked(prisma.loan.create)
      .mockResolvedValue({ id: 'loan-1', loanNumber: 1, totalAmount: principal } as any);
    await service.create(
      { clientId: 1, productId: 'p', principal, term: 1, startDate: '2026-01-01' },
      'admin',
    );
    expect(prisma.loan.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ principal }) }),
    );
  });

  it.each([
    { status: 'PAID' },
    { status: 'ACTIVE' },
    { status: 'RESTRUCTURED' },
    { interestRate: 1 },
  ] as const)('rejects direct financial term or status edits %j', async (dto) => {
    jest
      .mocked(prisma.loan.findUnique)
      .mockResolvedValue({ portfolioId: 'p', createdById: 'collector' } as any);
    const collector = { userId: 'collector', isAdmin: false, portfolioIds: ['p'] };
    await expect(service.update(collector, 'loan-1', dto)).rejects.toThrow(
      /payment or restructuring/,
    );
    await expect(service.update(adminScope, 'loan-1', dto)).rejects.toThrow(
      /payment or restructuring/,
    );
    expect(prisma.loan.update).not.toHaveBeenCalled();
  });

  it('prevents collectors from changing fees or portfolio through the service', async () => {
    jest
      .mocked(prisma.loan.findUnique)
      .mockResolvedValue({ portfolioId: 'p', createdById: 'collector' } as any);
    for (const dto of [{ portfolioId: null }, { lateFeeEnabled: false }, { lateFeeValue: 0 }]) {
      await expect(
        service.update({ userId: 'collector', isAdmin: false, portfolioIds: ['p'] }, 'loan-1', dto),
      ).rejects.toThrow(/Only administrators/);
    }
    expect(prisma.loan.update).not.toHaveBeenCalled();
  });

  it('uses one Serializable transaction for update, fee cleanup and audit, even without explicit userId', async () => {
    const tx = {
      loan: {
        findUnique: jest.fn().mockResolvedValue({ clientId: 1 }),
        update: jest.fn().mockResolvedValue({ id: 'loan-1' }),
      },
      lateFee: { deleteMany: jest.fn() },
      auditLog: { create: jest.fn() },
    };
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));
    await service.update(adminScope, 'loan-1', { notes: 'corrected', lateFeeEnabled: false });
    expect(tx.loan.update).toHaveBeenCalled();
    expect(tx.lateFee.deleteMany).toHaveBeenCalled();
    expect(tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ userId: 'admin', action: 'LOAN_UPDATED' }),
      }),
    );
    expect(prisma.loan.update).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'Serializable',
    });
  });

  it('fails the update transaction if its audit cannot be written', async () => {
    const tx = {
      loan: { findUnique: jest.fn().mockResolvedValue({ clientId: 1 }), update: jest.fn() },
      auditLog: { create: jest.fn().mockRejectedValue(new Error('audit failed')) },
    };
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));
    await expect(service.update(adminScope, 'loan-1', { notes: 'corrected' })).rejects.toThrow(
      'audit failed',
    );
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('retries loan transactions after serialization conflicts', async () => {
    jest.mocked(prisma.loanReceipt.findUnique).mockResolvedValue({ id: 'receipt-1' } as any);
    jest.mocked(prisma.$transaction).mockRejectedValueOnce({ code: 'P2034' });
    await expect(service.ensureReceipt(adminScope, 'loan-1', 'admin')).resolves.toMatchObject({
      id: 'receipt-1',
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
  });
  it('returns zero progress for a loan with no contracted amount', async () => {
    jest.spyOn(service, 'findOne').mockResolvedValue({
      id: 'loan-zero',
      totalAmount: 0,
      balance: 0,
      payments: [{ amount: 100 }],
      schedule: [],
    } as never);
    await expect(service.getSummary(adminScope, 'loan-zero')).resolves.toMatchObject({
      progress: 0,
    });
  });

  it.each([
    ['2026-01-31', 'MONTHLY', '2026-02-28'],
    ['2024-01-31', 'MONTHLY', '2024-02-29'],
    ['2026-01-31', 'QUARTERLY', '2026-04-30'],
  ] as const)('clamps %s plus a %s interval', (from, frequency, expected) => {
    expect(addPaymentInterval(new Date(from), frequency).toISOString().slice(0, 10)).toBe(expected);
  });

  it('rejects a daily indefinite payoff thousands of years in the future', () => {
    expect(() =>
      new LoanPayoffService().quote(
        {
          id: 'loan-daily',
          principal: 10000,
          interestRate: 24,
          interestType: 'INDEFINITE',
          paymentFreq: 'DAILY',
          startDate: new Date('2026-01-01'),
          schedule: [],
        },
        new Date('9999-12-31'),
      ),
    ).toThrow(/50-year/);
  });
});
