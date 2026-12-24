import { Test, TestingModule } from '@nestjs/testing';
import { prisma } from '@inversiones/database';
import { LoansService, splitImportFullName } from './loans.service';
import { AmortizationService } from './amortization.service';
import { LoanPayoffService } from './loan-payoff.service';
import type { PortfolioScope } from '../../common/portfolio-scope';

jest.mock('@inversiones/database', () => ({
  prisma: {
    loanProduct: {
      findMany: jest.fn(),
      create: jest.fn(),
    },
    client: {
      findMany: jest.fn(),
      create: jest.fn(),
    },
    portfolio: {
      findMany: jest.fn(),
      create: jest.fn(),
    },
    loan: {
      findMany: jest.fn(),
      create: jest.fn(),
    },
    lateFee: {
      create: jest.fn(),
    },
    auditLog: {
      create: jest.fn(),
    },
  },
  Prisma: {
    empty: '',
    sql: (strings: TemplateStringsArray, ...values: unknown[]) => ({ strings, values }),
    join: (values: unknown[]) => ({ values }),
  },
}));

describe('LoansService.importLoans', () => {
  let service: LoansService;
  const adminScope: PortfolioScope = { userId: 'admin-1', isAdmin: true, portfolioIds: [] };

  beforeEach(async () => {
    jest.clearAllMocks();

    jest.mocked(prisma.loanProduct.findMany).mockResolvedValue([
      {
        id: 'prod-indef',
        name: 'Rédito Indefinido',
        interestType: 'INDEFINITE',
        interestRate: 120,
        paymentFrequency: 'MONTHLY',
        active: true,
      },
      {
        id: 'prod-fixed',
        name: 'Cuota Fija',
        interestType: 'FIXED',
        interestRate: 60,
        paymentFrequency: 'BIWEEKLY',
        active: true,
      },
    ] as any);

    jest
      .mocked(prisma.portfolio.findMany)
      .mockResolvedValue([{ id: 'port-main', name: 'Cartera Central', description: null }] as any);

    jest.mocked(prisma.loan.findMany).mockResolvedValue([]);
    jest.mocked(prisma.auditLog.create).mockResolvedValue({ id: 'audit-1' } as any);

    let loanCounter = 0;
    jest.mocked(prisma.loan.create).mockImplementation(((args: {
      data: { schedule?: { create?: Array<{ status: string; dueDate: Date }> } };
    }) => {
      loanCounter += 1;
      const createdSchedules = (args.data.schedule?.create ?? []).map((row, idx) => ({
        id: `sched-${loanCounter}-${idx + 1}`,
        status: row.status,
        dueDate: row.dueDate,
      }));
      return Promise.resolve({
        id: `loan-${loanCounter}`,
        ...args.data,
        schedule: createdSchedules,
      });
    }) as any);

    const module: TestingModule = await Test.createTestingModule({
      providers: [LoansService, AmortizationService, LoanPayoffService],
    }).compile();

    service = module.get<LoansService>(LoansService);
  });

  it('splits 1, 2, 3, and 4+ word names properly via splitImportFullName', () => {
    expect(splitImportFullName('MADONNA')).toEqual({ firstName: 'Madonna', lastName: '.' });
    expect(splitImportFullName('juan   pérez')).toEqual({
      firstName: 'Juan',
      lastName: 'Pérez',
    });
    expect(splitImportFullName('MARIA DE JESUS')).toEqual({
      firstName: 'Maria',
      lastName: 'De Jesus',
    });
    expect(splitImportFullName('JUAN CARLOS MARTINEZ GOMEZ')).toEqual({
      firstName: 'Juan Carlos',
      lastName: 'Martinez Gomez',
    });
  });

  it('matches clients by cédula OR normalized full name (with accents & double spaces), auto-creates missing clients and no-late-fee Regalia 2026 portfolio', async () => {
    jest.mocked(prisma.client.findMany).mockResolvedValue([
      {
        id: 10,
        firstName: 'José',
        lastName: 'Peña',
        identification: '031-1234567-8',
        phone: '809-555-0100',
        altPhone: null,
      },
      {
        id: 20,
        firstName: 'María',
        lastName: 'Gómez',
        identification: null,
        phone: '829-555-0200',
        altPhone: null,
      },
    ] as any);

    jest.mocked(prisma.client.create).mockResolvedValue({
      id: 30,
      firstName: 'Luis Alberto',
      lastName: 'Rojas Diaz',
      identification: '402-7654321-0',
      phone: '849-333-4444',
      altPhone: null,
    } as any);

    jest.mocked(prisma.portfolio.create).mockResolvedValue({
      id: 'port-regalia',
      name: 'Regalia 2026',
      description: null,
    } as any);

    const result = await service.importLoans(
      {
        loans: [
          {
            legacyLoanNumber: '101',
            clientFullName: 'OTRO NOMBRE DISTINTO',
            clientIdentification: '03112345678',
            interestType: 'INDEFINITE',
            paymentFrequency: 'WEEKLY',
            principal: 1400,
            monthlyInterestRate: 10,
            installmentAmount: 140,
            term: 1,
            paidInstallments: 5,
            pendingInstallments: 0,
            startDate: '2026-01-10',
            nextPaymentDate: '2027-01-15',
            createdAt: '2026-01-10',
            portfolioName: 'cartera central',
          },
          {
            legacyLoanNumber: '102',
            clientFullName: '  MARIA    GOMEZ ',
            clientIdentification: '000-0000000-0',
            interestType: 'INDEFINITE',
            paymentFrequency: 'MONTHLY',
            principal: 16500,
            remainingPrincipal: 16500,
            monthlyInterestRate: 10,
            installmentAmount: 1650,
            term: 1,
            paidInstallments: 12,
            pendingInstallments: 2,
            remainingInterest: 2800,
            startDate: '2025-02-01',
            nextPaymentDate: '2026-03-01',
            portfolioName: 'Regalia 2026',
          },
          {
            legacyLoanNumber: '103',
            clientFullName: 'LUIS ALBERTO ROJAS DIAZ',
            clientIdentification: '40276543210',
            clientPhone: '000-000-0000',
            clientAltPhone: '1-849-333-4444',
            interestType: 'INDEFINITE',
            paymentFrequency: 'BIWEEKLY',
            principal: 2600,
            monthlyInterestRate: 5,
            installmentAmount: 130,
            term: 1,
            paidInstallments: 0,
            startDate: '2026-02-01',
            nextPaymentDate: '2026-02-15',
          },
        ],
      },
      'admin-1',
      adminScope,
    );

    expect(result).toEqual({
      total: 3,
      imported: 3,
      createdClients: 1,
      createdPortfolios: 1,
      skipped: 0,
      errors: [],
    });

    const loanCalls = jest.mocked(prisma.loan.create).mock.calls;
    expect(loanCalls).toHaveLength(3);

    // Loan #101: matched by cédula to client 10, 140 rounded to 100, disbursedAmount 0
    const loan101 = loanCalls[0][0].data;
    expect(loan101.clientId).toBe(10);
    expect(loan101.portfolioId).toBe('port-main');
    expect(loan101.disbursedAmount).toBe(0);
    expect(loan101.totalAmount).toBe(100);
    expect(loan101.balance).toBe(1400);
    expect(loan101.lateFeeEnabled).toBe(true);
    expect(loan101.createdAt).toEqual(new Date('2026-01-10T00:00:00.000Z'));
    expect((loan101.schedule as any).create).toEqual([
      expect.objectContaining({
        amount: 100,
        interestPart: 100,
        principalPart: 0,
        status: 'PENDING',
      }),
    ]);

    // Loan #102: matched by normalized full name to client 20, Regalia 2026 -> lateFeeEnabled: false, 1650 rounded to 1700 with partial row 0
    const loan102 = loanCalls[1][0].data;
    expect(loan102.clientId).toBe(20);
    expect(loan102.portfolioId).toBe('port-regalia');
    expect(loan102.lateFeeEnabled).toBe(false);
    expect(loan102.disbursedAmount).toBe(0);
    expect(loan102.totalAmount).toBe(1700);
    expect(loan102.balance).toBe(16500);
    const sched102 = (loan102.schedule as any).create;
    expect(sched102).toHaveLength(2);
    // rawExpectedTotal = 3300, remainingInterest = 2800 -> alreadyPaidOnFirst = 500 -> PARTIAL
    expect(sched102[0]).toMatchObject({
      amount: 1700,
      paidAmount: 500,
      status: 'PARTIAL',
    });
    expect(sched102[1]).toMatchObject({
      amount: 1700,
      paidAmount: null,
      status: 'OVERDUE',
    });

    // Loan #103: auto-created client 30 with promoted altPhone
    expect(prisma.client.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          firstName: 'Luis Alberto',
          lastName: 'Rojas Diaz',
          identification: '402-7654321-0',
          phone: '849-333-4444',
          altPhone: null,
        }),
      }),
    );
    expect(loanCalls[2][0].data.clientId).toBe(30);
    expect(loanCalls[2][0].data.disbursedAmount).toBe(0);
  });

  it('reconstructs FIXED 16/24 loan with exact peso installment, partial payment on row 17, pending late fee 7.00, and skips duplicate legacy #', async () => {
    jest.mocked(prisma.client.findMany).mockResolvedValue([
      {
        id: 77,
        firstName: 'Carlos',
        lastName: 'Santana',
        identification: '001-9876543-2',
        phone: '809-777-8888',
        altPhone: null,
      },
    ] as any);

    jest
      .mocked(prisma.loan.findMany)
      .mockResolvedValue([{ notes: '[Importado #999] · Préstamo anterior' }] as any);

    // 16/24 FIXED loan: installment = 11333, unpaidCount = 8 (8 * 11333 = 90664)
    // remainingBalance = 79472.39 -> paid on first unpaid row (index 16) = 11191.61
    const result = await service.importLoans(
      {
        loans: [
          {
            legacyLoanNumber: '999',
            clientFullName: 'Carlos Santana',
            interestType: 'FIXED',
            paymentFrequency: 'BIWEEKLY',
            principal: 200000,
            monthlyInterestRate: 3,
            installmentAmount: 11333,
            term: 24,
            paidInstallments: 16,
            startDate: '2025-06-01',
          },
          {
            legacyLoanNumber: '2113',
            clientFullName: 'Carlos Santana',
            clientIdentification: '001-9876543-2',
            interestType: 'FIXED',
            paymentFrequency: 'BIWEEKLY',
            principal: 200000,
            remainingPrincipal: 66666.67,
            remainingInterest: 12805.72,
            remainingBalance: 79472.39,
            monthlyInterestRate: 3,
            installmentAmount: 11333,
            term: 24,
            paidInstallments: 16,
            pendingInstallments: 2,
            pendingLateFee: 7,
            startDate: '2025-06-01',
            nextPaymentDate: '2026-02-15',
            createdAt: '2025-06-01',
          },
          {
            legacyLoanNumber: '2113',
            clientFullName: 'Carlos Santana',
            interestType: 'FIXED',
            paymentFrequency: 'BIWEEKLY',
            principal: 200000,
            monthlyInterestRate: 3,
            installmentAmount: 11333,
            term: 24,
            paidInstallments: 16,
            startDate: '2025-06-01',
          },
        ],
      },
      'admin-1',
      adminScope,
    );

    expect(result).toEqual({
      total: 3,
      imported: 1,
      createdClients: 0,
      createdPortfolios: 0,
      skipped: 2,
      errors: [],
    });

    expect(prisma.loan.create).toHaveBeenCalledTimes(1);
    const createdData = jest.mocked(prisma.loan.create).mock.calls[0][0].data;
    expect(createdData.disbursedAmount).toBe(0);
    expect(createdData.term).toBe(24);
    expect(createdData.balance).toBe(79208.39);
    expect(createdData.status).toBe('ACTIVE');

    const rows = (createdData.schedule as any).create as Array<{
      dueDate: Date;
      amount: number;
      status: string;
      paidAmount: number | null;
    }>;
    expect(rows).toHaveLength(24);

    // First 16 rows are PAID with strictly unique ascending dates prior to nextPaymentDate
    const paidRows = rows.filter((r) => r.status === 'PAID');
    expect(paidRows).toHaveLength(16);
    const uniqueDates = new Set(rows.map((r) => r.dueDate.toISOString().slice(0, 10)));
    expect(uniqueDates.size).toBe(24);

    // Row 16 (first unpaid) is anchored at 2026-02-15, rounded to 11300, and PARTIAL with paidAmount = 11191.61
    expect(rows[16].dueDate.toISOString().slice(0, 10)).toBe('2026-02-15');
    expect(rows[16].amount).toBe(11300);
    expect(rows[16].status).toBe('PARTIAL');
    expect(rows[16].paidAmount).toBe(11191.61);

    // Pending late fee 7.00 rounded up to RD$50 attached to oldest unpaid schedule row (index 16 -> sched-1-17)
    expect(prisma.lateFee.create).toHaveBeenCalledTimes(1);
    expect(prisma.lateFee.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        loanId: 'loan-1',
        scheduleId: 'sched-1-17',
        amount: 50,
        paid: false,
        paidAmount: 0,
      }),
    });
  });

  it('back-shifts overdue rows when legacy Prox. Cuota is the next future installment', async () => {
    jest.mocked(prisma.client.findMany).mockResolvedValue([
      {
        id: 88,
        firstName: 'Bianca',
        lastName: 'Paredes Marte',
        identification: null,
        phone: null,
        altPhone: null,
      },
    ] as any);

    const futureDate = new Date();
    futureDate.setUTCMonth(futureDate.getUTCMonth() + 1);
    const futureIso = futureDate.toISOString().slice(0, 10);

    const result = await service.importLoans(
      {
        loans: [
          {
            legacyLoanNumber: '3440',
            clientFullName: 'Bianca Paredes Marte',
            interestType: 'FIXED',
            paymentFrequency: 'MONTHLY',
            principal: 10000,
            remainingPrincipal: 8000,
            remainingInterest: 1600,
            remainingBalance: 9600,
            monthlyInterestRate: 4,
            installmentAmount: 2400,
            term: 5,
            paidInstallments: 1,
            pendingInstallments: 2,
            pendingLateFee: 120,
            startDate: '2026-10-18',
            nextPaymentDate: futureIso,
          },
        ],
      },
      'admin-1',
      adminScope,
    );

    expect(result.imported).toBe(1);
    const createdData = jest.mocked(prisma.loan.create).mock.calls[0][0].data;
    const rows = (createdData.schedule as any).create as Array<{
      dueDate: Date;
      status: string;
    }>;
    expect(rows).toHaveLength(5);
    expect(rows[0].status).toBe('PAID');
    // Unpaid rows 1 & 2 were shifted backward behind futureIso so they are strictly OVERDUE
    expect(rows[1].status).toBe('OVERDUE');
    expect(rows[2].status).toBe('OVERDUE');
    // Unpaid row 3 lands on futureIso (PENDING)
    expect(rows[3].dueDate.toISOString().slice(0, 10)).toBe(futureIso);
    expect(rows[3].status).toBe('PENDING');
    expect(rows[4].status).toBe('PENDING');
  });

  it('rounds fixed imported installments like 14,906 to 14,900 across every schedule row', async () => {
    jest.mocked(prisma.client.findMany).mockResolvedValue([
      {
        id: 90,
        firstName: 'Felix',
        lastName: 'Hidalgo Martínez',
        identification: '061-0010000-1',
        phone: null,
        altPhone: null,
      },
    ] as any);

    const result = await service.importLoans(
      {
        loans: [
          {
            legacyLoanNumber: '3610',
            clientFullName: 'FELIX HIDALGO MARTÍNEZ',
            interestType: 'FIXED',
            paymentFrequency: 'MONTHLY',
            principal: 304000,
            remainingPrincipal: 293866.67,
            remainingInterest: 138407.43,
            remainingBalance: 432274.1,
            monthlyInterestRate: 1.57,
            installmentAmount: 14906,
            term: 30,
            paidInstallments: 1,
            pendingInstallments: 0,
            startDate: '2026-11-30',
            nextPaymentDate: '2026-12-30',
            endDate: '2029-04-30',
          },
        ],
      },
      'admin-1',
      adminScope,
    );

    expect(result.imported).toBe(1);
    const createdData = jest.mocked(prisma.loan.create).mock.calls[0][0].data;
    const rows = (createdData.schedule as any).create as Array<{ amount: number }>;
    expect(rows).toHaveLength(30);
    expect(rows.every((r) => r.amount === 14900)).toBe(true);
    expect(createdData.totalAmount).toBe(30 * 14900);
    expect(createdData.balance).toBe(29 * 14900);
  });

  it('uses the earlier calendar day of createdAt and startDate so legacy disbursement startDate is never a future first-installment date', async () => {
    jest.mocked(prisma.client.findMany).mockResolvedValue([
      {
        id: 95,
        firstName: 'Ramón',
        lastName: 'Valdez',
        identification: '031-1122334-5',
        phone: '809-555-3344',
        altPhone: null,
      },
    ] as any);

    const result = await service.importLoans(
      {
        loans: [
          {
            legacyLoanNumber: '4001',
            clientFullName: 'Ramón Valdez',
            interestType: 'FIXED',
            paymentFrequency: 'BIWEEKLY',
            principal: 20000,
            monthlyInterestRate: 5,
            installmentAmount: 6000,
            term: 4,
            paidInstallments: 0,
            startDate: '2026-03-15',
            nextPaymentDate: '2026-03-15',
            createdAt: '2026-03-01T15:30:00.000Z',
          },
          {
            legacyLoanNumber: '4002',
            clientFullName: 'Ramón Valdez',
            interestType: 'INDEFINITE',
            paymentFrequency: 'MONTHLY',
            principal: 10000,
            monthlyInterestRate: 10,
            installmentAmount: 1000,
            term: 1,
            paidInstallments: 2,
            startDate: '2026-01-10',
            nextPaymentDate: '2026-04-10',
            createdAt: '2026-02-05T10:00:00.000Z',
          },
        ],
      },
      'admin-1',
      adminScope,
    );

    expect(result.imported).toBe(2);
    const loanCalls = jest.mocked(prisma.loan.create).mock.calls;
    // #4001: createdAt (2026-03-01) < startDate (2026-03-15) -> startDate becomes 2026-03-01 UTC
    expect(loanCalls[0][0].data.startDate).toEqual(new Date('2026-03-01T00:00:00.000Z'));
    expect(loanCalls[0][0].data.createdAt).toEqual(new Date('2026-03-01T15:30:00.000Z'));
    // #4002: startDate (2026-01-10) < createdAt (2026-02-05) -> startDate stays 2026-01-10 UTC
    expect(loanCalls[1][0].data.startDate).toEqual(new Date('2026-01-10T00:00:00.000Z'));
    expect(loanCalls[1][0].data.createdAt).toEqual(new Date('2026-02-05T10:00:00.000Z'));
  });

  it('does not create false PARTIAL rows when upward RD$100 rounding exceeds raw remaining balance', async () => {
    jest.mocked(prisma.client.findMany).mockResolvedValue([
      {
        id: 96,
        firstName: 'Milagros',
        lastName: 'Espinal',
        identification: '061-0099999-1',
        phone: null,
        altPhone: null,
      },
    ] as any);

    const result = await service.importLoans(
      {
        loans: [
          {
            legacyLoanNumber: '2559',
            clientFullName: 'MILAGROS ESPINAL',
            interestType: 'FIXED',
            paymentFrequency: 'MONTHLY',
            principal: 100000,
            remainingPrincipal: 49999.96,
            remainingInterest: 30000,
            remainingBalance: 79999.96,
            monthlyInterestRate: 2.5,
            installmentAmount: 6667,
            term: 24,
            paidInstallments: 12,
            pendingInstallments: 0,
            startDate: '2025-12-01',
            nextPaymentDate: '2027-01-25',
          },
          {
            legacyLoanNumber: '2560',
            clientFullName: 'MILAGROS ESPINAL',
            interestType: 'INDEFINITE',
            paymentFrequency: 'MONTHLY',
            principal: 2500,
            remainingPrincipal: 2500,
            remainingInterest: 150,
            monthlyInterestRate: 6,
            installmentAmount: 150,
            term: 1,
            paidInstallments: 2,
            pendingInstallments: 1,
            startDate: '2026-10-01',
            nextPaymentDate: '2026-12-01',
          },
        ],
      },
      'admin-1',
      adminScope,
    );

    expect(result.imported).toBe(2);
    const fixedRows = (jest.mocked(prisma.loan.create).mock.calls[0][0].data.schedule as any)
      .create as Array<{ amount: number; status: string; paidAmount: number | null }>;
    expect(fixedRows[12]).toMatchObject({ amount: 6700, status: 'PENDING', paidAmount: null });

    const indefRows = (jest.mocked(prisma.loan.create).mock.calls[1][0].data.schedule as any)
      .create as Array<{ amount: number; status: string; paidAmount: number | null }>;
    expect(indefRows[0]).toMatchObject({ amount: 200, status: 'OVERDUE', paidAmount: null });
  });
});
