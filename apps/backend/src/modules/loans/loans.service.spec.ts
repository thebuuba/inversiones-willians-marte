import { addPaymentInterval } from './indefinite-loan';
import * as lateFeeSync from './late-fee';
import * as readCache from '../../common/read-cache';
import { BadRequestException } from '@nestjs/common';
import { invalidateSettingsCache } from '../../common/settings-cache';
import { AmortizationService } from './amortization.service';
import { LoanPayoffService } from './loan-payoff.service';
import { invalidateLoanLateFeeSyncMemo, LoansService } from './loans.service';
import { prisma } from '@inversiones/database';
import type { PortfolioScope } from '../../common/portfolio-scope';

const adminScope: PortfolioScope = { userId: 'admin', isAdmin: true, portfolioIds: [] };

function flattenLoanQuery(index: number) {
  const call = jest.mocked(prisma.$queryRaw).mock.calls[index] as unknown as [
    string[],
    ...unknown[],
  ];
  const values: unknown[] = [];
  const renderValue = (node: unknown): string => {
    if (Array.isArray(node)) return node.map(renderValue).join(', ');
    if (node && typeof node === 'object') {
      const record = node as { strings?: unknown; values?: unknown[]; text?: unknown };
      if (Array.isArray(record.strings)) {
        const strings = record.strings as string[];
        return strings
          .map((part, position) =>
            position < strings.length - 1
              ? `${part}${renderValue(record.values?.[position])}`
              : part,
          )
          .join('');
      }
      if (Array.isArray(record.values)) return record.values.map(renderValue).join(', ');
      if (typeof record.text === 'string') return record.text;
    }
    values.push(node);
    return `$${values.length}`;
  };
  const text = call[0]
    .map((part, position) =>
      position < call.length - 1 ? `${part}${renderValue(call[position + 1])}` : part,
    )
    .join('');
  return { sql: text.replace(/\s+/g, ' ').trim(), values };
}

jest.mock('@inversiones/database', () => ({
  Prisma: {
    empty: { text: '', values: [] },
    join: jest.fn((values: unknown[]) => ({ values })),
    sql: jest.fn((strings: TemplateStringsArray, ...values: unknown[]) => ({ strings, values })),
  },
  prisma: {
    loan: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      aggregate: jest.fn(),
    },
    loanCollateral: {
      create: jest.fn(),
      createMany: jest.fn(),
      findUnique: jest.fn(),
      delete: jest.fn(),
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
    portfolio: {
      findUnique: jest.fn(),
    },
    client: {
      findUnique: jest.fn(),
    },
    auditLog: {
      create: jest.fn(),
    },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  },
}));

describe('LoansService', () => {
  let service: LoansService;

  beforeEach(() => {
    invalidateSettingsCache();
    invalidateLoanLateFeeSyncMemo();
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

  it('returns the portfolio cockpit summary from one aggregate query', async () => {
    jest.mocked(prisma.$queryRaw).mockResolvedValueOnce([
      {
        total: 10,
        current: 2,
        upcoming: 1,
        pending: 2,
        late: 2,
        expired: 1,
        paid: 2,
        active: 8,
        principal: 100000,
        balance: 65000,
      },
    ] as never);

    await expect(
      service.getPortfolioSummary({
        userId: 'collector-1',
        isAdmin: false,
        portfolioIds: ['portfolio-1'],
      }),
    ).resolves.toEqual({
      total: 10,
      counts: {
        'Al día': 2,
        Próximos: 1,
        Pendientes: 2,
        Atrasados: 2,
        Vencidos: 1,
        Pagados: 2,
      },
      active: 8,
      principal: 100000,
      balance: 65000,
      risk: 3,
      riskShare: 37.5,
    });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    const summarySql = (jest.mocked(prisma.$queryRaw).mock.calls[0][0] as unknown as string[]).join(
      ' ',
    );
    expect(summarySql).toContain("THEN 'UPCOMING'");
    expect(summarySql).toContain(
      "COUNT(*) FILTER (WHERE collection_status = 'UPCOMING')::int AS upcoming",
    );
  });

  it('filters UPCOMING loans separately from CURRENT and maps client card custody & payrollDay', async () => {
    const dueInTwoDays = new Date();
    dueInTwoDays.setHours(0, 0, 0, 0);
    dueInTwoDays.setDate(dueInTwoDays.getDate() + 2);

    jest
      .mocked(prisma.$queryRaw)
      .mockResolvedValueOnce([
        {
          id: 'loan-upcoming',
          loanNumber: 42,
          clientId: 7,
          productId: 'product-1',
          principal: 15000,
          interestRate: 24,
          interestType: 'FIXED',
          totalAmount: 18000,
          paymentFreq: 'BIWEEKLY',
          term: 6,
          startDate: new Date('2026-01-01'),
          endDate: new Date('2099-06-01'),
          status: 'ACTIVE',
          balance: 12000,
          notes: null,
          createdAt: new Date('2026-01-01'),
          clientFirstName: 'Rosa',
          clientLastName: 'Marte',
          clientIdentification: '031-0001111-2',
          clientHasCard: true,
          clientPayrollDay: '15 y 30',
          productName: 'Nómina',
          portfolioId: null,
          portfolioName: null,
        },
      ] as never)
      .mockResolvedValueOnce([{ count: 1, totalPrincipal: 15000 }] as never)
      .mockResolvedValueOnce([
        {
          loanId: 'loan-upcoming',
          paidInstallments: 2,
          totalInstallments: 6,
          totalScheduled: 18000,
          totalPaid: 6000,
          nextPaymentDate: dueInTwoDays,
        },
      ] as never);

    const upcomingResult = await service.findAll(adminScope, 'UPCOMING');
    expect(upcomingResult.data[0]).toMatchObject({
      id: 'loan-upcoming',
      collectionStatus: 'UPCOMING',
      client: {
        id: 7,
        firstName: 'Rosa',
        lastName: 'Marte',
        identification: '031-0001111-2',
        hasCard: true,
        payrollDay: '15 y 30',
      },
    });

    const upcomingQuerySerialized = JSON.stringify(jest.mocked(prisma.$queryRaw).mock.calls[0]);
    expect(upcomingQuerySerialized).toContain('client_cards');
    expect(upcomingQuerySerialized).toContain('c.payroll_day AS \\"clientPayrollDay\\"');
    expect(upcomingQuerySerialized).toContain('> CURRENT_DATE');
    expect(upcomingQuerySerialized).toContain('<= CURRENT_DATE + (');

    jest.mocked(prisma.$queryRaw).mockClear();
    jest
      .mocked(prisma.$queryRaw)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([{ count: 0, totalPrincipal: 0 }] as never);

    await service.findAll(adminScope, 'CURRENT');
    const currentQuerySerialized = JSON.stringify(jest.mocked(prisma.$queryRaw).mock.calls[0]);
    expect(currentQuerySerialized).toContain('> CURRENT_DATE + (');
  });

  it('uses grouped schedule aggregates instead of loading installment rows', async () => {
    jest
      .mocked(prisma.$queryRaw)
      .mockResolvedValueOnce([
        {
          id: 'loan-1',
          loanNumber: 1,
          clientId: 1,
          productId: 'product-1',
          principal: 1000,
          interestRate: 12,
          interestType: 'FIXED',
          totalAmount: 1200,
          paymentFreq: 'MONTHLY',
          term: 2,
          startDate: new Date('2026-01-01'),
          endDate: new Date('2099-04-01'),
          status: 'ACTIVE',
          balance: 600,
          notes: null,
          createdAt: new Date('2026-01-01'),
          clientFirstName: 'Ana',
          clientLastName: 'Pérez',
          clientIdentification: null,
          productName: 'Personal',
        },
      ] as never)
      .mockResolvedValueOnce([{ count: 1, totalPrincipal: 1000 }] as never)
      .mockResolvedValueOnce([
        {
          loanId: 'loan-1',
          paidInstallments: 1,
          totalInstallments: 2,
          totalScheduled: 1200,
          totalPaid: 600,
          nextPaymentDate: new Date('2099-03-01'),
        },
      ] as never);

    const result = await service.findAll(adminScope);

    expect(prisma.paymentSchedule.findMany).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(3);
    expect(result.data[0]).toMatchObject({
      paidInstallments: 1,
      totalInstallments: 2,
      paymentProgress: 50,
      collectionStatus: 'CURRENT',
      portfolio: null,
    });
  });

  it('references camelCase ps."paidAmount" in findAll SQL and maps portfolio on items', async () => {
    jest
      .mocked(prisma.$queryRaw)
      .mockResolvedValueOnce([
        {
          id: 'loan-pf',
          loanNumber: 2,
          clientId: 1,
          productId: 'product-1',
          principal: 2000,
          interestRate: 12,
          interestType: 'FIXED',
          totalAmount: 2240,
          paymentFreq: 'MONTHLY',
          term: 2,
          startDate: new Date('2026-01-01'),
          endDate: new Date('2099-04-01'),
          status: 'ACTIVE',
          balance: 1120,
          notes: null,
          createdAt: new Date('2026-01-01'),
          clientFirstName: 'Ana',
          clientLastName: 'Pérez',
          clientIdentification: null,
          productName: 'Personal',
          portfolioId: 'pf-1',
          portfolioName: 'Cartera Norte',
          portfolioColor: '#0B756B',
        },
        {
          id: 'loan-no-pf',
          loanNumber: 3,
          clientId: 1,
          productId: 'product-1',
          principal: 1000,
          interestRate: 12,
          interestType: 'FIXED',
          totalAmount: 1120,
          paymentFreq: 'MONTHLY',
          term: 2,
          startDate: new Date('2026-01-01'),
          endDate: new Date('2099-04-01'),
          status: 'ACTIVE',
          balance: 1120,
          notes: null,
          createdAt: new Date('2026-01-01'),
          clientFirstName: 'Luis',
          clientLastName: 'Gómez',
          clientIdentification: null,
          productName: 'Personal',
          portfolioId: null,
          portfolioName: null,
        },
      ] as never)
      .mockResolvedValueOnce([{ count: 2, totalPrincipal: 3000 }] as never)
      .mockResolvedValueOnce([
        {
          loanId: 'loan-pf',
          paidInstallments: 1,
          totalInstallments: 2,
          totalScheduled: 2240,
          totalPaid: 1120,
          nextPaymentDate: new Date('2099-03-01'),
        },
      ] as never);

    const result = await service.findAll(adminScope);

    const listQuerySql = (
      jest.mocked(prisma.$queryRaw).mock.calls[0][0] as unknown as string[]
    ).join(' ');
    expect(listQuerySql).toContain('LEFT JOIN portfolios pf ON pf.id = l.portfolio_id');
    expect(listQuerySql).toContain('pf.id AS "portfolioId"');
    expect(listQuerySql).toContain('pf.name AS "portfolioName"');
    expect(listQuerySql).toContain('pf.color AS "portfolioColor"');

    const aggregationQuerySql = JSON.stringify(jest.mocked(prisma.$queryRaw).mock.calls[1]);
    expect(aggregationQuerySql).toContain('LEFT JOIN portfolios pf ON pf.id = l.portfolio_id');

    const scheduleQuerySql = (
      jest.mocked(prisma.$queryRaw).mock.calls[2][0] as unknown as string[]
    ).join(' ');
    expect(scheduleQuerySql).toContain('ps."paidAmount"');
    expect(scheduleQuerySql).not.toContain('ps.paid_amount');

    expect(result.data[0].portfolio).toEqual({
      id: 'pf-1',
      name: 'Cartera Norte',
      color: '#0B756B',
      defaultPaymentMethod: 'Efectivo',
    });
    expect(result.data[1].portfolio).toBeNull();
  });

  it('filters loans by payment day including the next two biweekly installments', async () => {
    jest
      .mocked(prisma.$queryRaw)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([{ count: 0, totalPrincipal: 0 }] as never);

    await service.findAll(adminScope, undefined, undefined, 50, 0, undefined, 25);

    const listSql = JSON.stringify(jest.mocked(prisma.$queryRaw).mock.calls[0]);
    const aggregationSql = JSON.stringify(jest.mocked(prisma.$queryRaw).mock.calls[1]);
    for (const sql of [listSql, aggregationSql]) {
      expect(sql).toContain('EXTRACT(DAY FROM');
      expect(sql).toContain('\'BIWEEKLY\'::\\"PaymentFrequency\\"');
      expect(sql).toContain('LIMIT 2');
      expect(sql).toContain('biweekly_due.due_date');
      expect(sql).toContain('25');
    }
  });

  it('includes February clamping when filtering by payment day 30', async () => {
    jest
      .mocked(prisma.$queryRaw)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([{ count: 0, totalPrincipal: 0 }] as never);

    await service.findAll(adminScope, undefined, undefined, 50, 0, undefined, '30');

    const listSql = JSON.stringify(jest.mocked(prisma.$queryRaw).mock.calls[0]);
    expect(listSql).toContain('\'MONTHLY\'::\\"PaymentFrequency\\"');
    expect(listSql).toContain('EXTRACT(MONTH FROM');
    expect(listSql).toContain('COALESCE(');
    expect(listSql).toContain('l.start_date::date');
    expect(listSql).toContain('30');
  });

  it.each(['99', 'abc'])(
    'uses a FALSE predicate for invalid payment day %s',
    async (paymentDay) => {
      jest
        .mocked(prisma.$queryRaw)
        .mockResolvedValueOnce([] as never)
        .mockResolvedValueOnce([{ count: 0, totalPrincipal: 0 }] as never);

      await service.findAll(adminScope, undefined, undefined, 50, 0, undefined, paymentDay);

      expect(JSON.stringify(jest.mocked(prisma.$queryRaw).mock.calls[0])).toContain('FALSE');
      expect(JSON.stringify(jest.mocked(prisma.$queryRaw).mock.calls[1])).toContain('FALSE');
    },
  );

  it('filters AT_RISK as collectible expired or past-grace loans in both queries', async () => {
    jest
      .mocked(prisma.$queryRaw)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([{ count: 0, totalPrincipal: 0 }] as never);

    await service.findAll(adminScope, 'AT_RISK');

    for (const index of [0, 1]) {
      const { sql, values } = flattenLoanQuery(index);
      expect(sql).toContain(
        'l.status NOT IN (\'PAID\'::"LoanStatus", \'RESTRUCTURED\'::"LoanStatus", \'WRITTEN_OFF\'::"LoanStatus")',
      );
      expect(sql).toContain('AND (');
      expect(sql).toContain('l.end_date::date < CURRENT_DATE');
      expect(sql).toContain('OR ( SELECT MIN(ps.due_date)::date FROM payment_schedule ps');
      expect(sql).toContain('< CURRENT_DATE - ($');
      expect(values).toContain(5);
    }
  });

  it('trims portfolioId and filters unassigned portfolios with IS NULL in both queries', async () => {
    jest
      .mocked(prisma.$queryRaw)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([{ count: 0, totalPrincipal: 0 }] as never);

    await service.findAll(
      adminScope,
      undefined,
      undefined,
      50,
      0,
      undefined,
      undefined,
      '  NONE  ',
    );

    for (const index of [0, 1]) {
      const { sql, values } = flattenLoanQuery(index);
      expect(sql).toContain('l.portfolio_id IS NULL');
      expect(sql).not.toContain('l.portfolio_id = $');
      expect(values).not.toContain('NONE');
      expect(values).not.toContain('  NONE  ');
    }
  });

  it('parameterizes a trimmed portfolioId equality filter in both queries', async () => {
    jest
      .mocked(prisma.$queryRaw)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([{ count: 0, totalPrincipal: 0 }] as never);

    await service.findAll(
      adminScope,
      undefined,
      undefined,
      50,
      0,
      undefined,
      undefined,
      '  pf-123  ',
    );

    for (const index of [0, 1]) {
      const { sql, values } = flattenLoanQuery(index);
      expect(sql).toContain('l.portfolio_id = $');
      expect(sql).not.toContain('l.portfolio_id IS NULL');
      expect(values).toContain('pf-123');
      expect(values).not.toContain('  pf-123  ');
    }
  });

  it.each([true, 'true', '1'])(
    'filters clients with an active card when hasCard is %p in both queries',
    async (hasCard) => {
      jest
        .mocked(prisma.$queryRaw)
        .mockResolvedValueOnce([] as never)
        .mockResolvedValueOnce([{ count: 0, totalPrincipal: 0 }] as never);

      await service.findAll(
        adminScope,
        undefined,
        undefined,
        50,
        0,
        undefined,
        undefined,
        undefined,
        hasCard,
      );

      for (const index of [0, 1]) {
        const { sql } = flattenLoanQuery(index);
        const cardPredicates = sql.split('SELECT 1 FROM client_cards').length - 1;
        expect(cardPredicates).toBe(index === 0 ? 2 : 1);
        expect(sql).toContain('cc.client_id = c.id AND cc.active = TRUE');
      }
    },
  );

  it('does not add a card filter when hasCard is false', async () => {
    jest
      .mocked(prisma.$queryRaw)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([{ count: 0, totalPrincipal: 0 }] as never);

    await service.findAll(
      adminScope,
      undefined,
      undefined,
      50,
      0,
      undefined,
      undefined,
      undefined,
      false,
    );

    const list = flattenLoanQuery(0);
    expect(list.sql.split('SELECT 1 FROM client_cards').length - 1).toBe(1);
    expect(flattenLoanQuery(1).sql).not.toContain('client_cards');
  });

  it('searches portfolio name, active card last4 and #loan tokens in both queries', async () => {
    jest
      .mocked(prisma.$queryRaw)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([{ count: 0, totalPrincipal: 0 }] as never);

    await service.findAll(adminScope, undefined, '#42');

    for (const index of [0, 1]) {
      const { sql, values } = flattenLoanQuery(index);
      expect(sql).toContain("lower(COALESCE(pf.name, '')) LIKE $");
      expect(sql).toContain('cc.client_id = c.id AND cc.active = TRUE AND cc.last4 ILIKE $');
      expect((sql.match(/l\.loan_number::text ILIKE/g) ?? []).length).toBe(2);
      expect(values).toContain('%#42%');
      expect(values).toContain('%42%');
    }
  });

  it('sorts urgent loans by collection risk tiers and stable tie-breakers', async () => {
    jest
      .mocked(prisma.$queryRaw)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([{ count: 0, totalPrincipal: 0 }] as never);

    await service.findAll(adminScope, undefined, undefined, 50, 0, 'urgent');

    const list = flattenLoanQuery(0);
    const orderStart = list.sql.indexOf('ORDER BY');
    const orderSql = list.sql.slice(orderStart);
    expect(orderSql).toContain('CASE WHEN');
    expect(orderSql).toContain('AND');
    expect(orderSql).toContain('THEN 0');
    expect(orderSql).toContain('THEN 1');
    expect(orderSql).toContain('THEN 2');
    expect(orderSql).toContain('THEN 3');
    expect(orderSql).toContain('THEN 4');
    expect(orderSql).toContain('ELSE 5');
    expect(orderSql).toContain('END ASC');
    expect(orderSql).toContain('< CURRENT_DATE - ($');
    expect(orderSql).toContain('<= CURRENT_DATE THEN 2');
    expect(orderSql).not.toContain(') = CURRENT_DATE THEN 2');
    expect(orderSql).toContain('<= CURRENT_DATE + ($');
    expect(orderSql).toContain('ASC NULLS LAST');
    expect(orderSql).toContain('l.balance DESC');
    expect(orderSql).toContain('l.created_at DESC');
    expect(orderSql).toMatch(/THEN 0 .*THEN 1 .*THEN 2 .*THEN 3 .*THEN 4 .*ELSE 5/);
    expect(orderSql).toMatch(/END ASC, .*ASC NULLS LAST, l.balance DESC, l.created_at DESC/);
    expect(list.values).toContain(5);
    expect(list.values).toContain(3);
  });

  it('memoizes late-fee synchronization for repeated reads outside tests', async () => {
    const previousNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    jest.mocked(prisma.loan.findUnique).mockResolvedValue({ id: 'loan-1' } as any);
    try {
      await service.findOne(adminScope, 'loan-1');
      await service.findOne(adminScope, 'loan-1');

      // First read: late-fee sync + detail. Second read: detail only.
      expect(prisma.loan.findUnique).toHaveBeenCalledTimes(3);
    } finally {
      process.env.NODE_ENV = previousNodeEnv;
      invalidateLoanLateFeeSyncMemo();
    }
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

  it('stores installmentAmount and interestType using the regular installment when row 0 is a prorated interest cut', async () => {
    jest.mocked(prisma.loanReceipt.findUnique).mockResolvedValue(null);
    jest.mocked(prisma.loan.findUnique).mockResolvedValue({
      id: 'loan-prorated',
      loanNumber: 55,
      principal: 50000,
      disbursedAmount: 50000,
      paymentFreq: 'MONTHLY',
      interestType: 'FIXED',
      term: 12,
      totalAmount: 62000,
      operationType: 'NORMAL',
      notes: 'Capital de trabajo',
      createdAt: new Date('2026-07-26T12:00:00.000Z'),
      client: { id: 1, firstName: 'Juan', lastName: 'Pérez', identification: '001' },
      product: { name: 'Préstamo comercial' },
      createdBy: { name: 'Nata' },
      schedule: [
        { dueDate: new Date('2026-08-01T00:00:00.000Z'), amount: 850.555, principalPart: 0 },
        {
          dueDate: new Date('2026-09-01T00:00:00.000Z'),
          amount: 5166.666,
          principalPart: 4166.67,
        },
      ],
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
        Promise.resolve({ id: 'receipt-55', ...data })) as never);

    const receipt = await service.ensureReceipt(adminScope, 'loan-prorated', 'user-1');

    expect(prisma.loan.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          schedule: { orderBy: { dueDate: 'asc' }, take: 2 },
        }),
      }),
    );
    expect(prisma.loanReceipt.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        snapshot: expect.objectContaining({
          loan: expect.objectContaining({
            firstPaymentDate: '2026-08-01T00:00:00.000Z',
            installmentAmount: 5166.67,
            interestType: 'FIXED',
          }),
        }),
      }),
    });
    expect(receipt).toMatchObject({
      snapshot: {
        loan: {
          installmentAmount: 5166.67,
          interestType: 'FIXED',
        },
      },
    });
  });

  it('enriches a legacy stored receipt lacking installmentAmount from the loan schedule', async () => {
    jest.mocked(prisma.loanReceipt.findUnique).mockResolvedValue({
      id: 'receipt-55',
      loanId: 'loan-55',
      receiptNumber: 55,
      snapshot: {
        company: { name: 'Inversiones Willians Marte' },
        client: { id: 1, name: 'Juan Pérez', identification: '001' },
        loan: {
          id: 'loan-55',
          number: 55,
          product: 'Préstamo comercial',
          operationType: 'NORMAL',
          principal: 20000,
          disbursedAmount: 20000,
          paymentFrequency: 'MONTHLY',
          term: 6,
          firstPaymentDate: '2026-08-10T00:00:00.000Z',
          purpose: null,
          createdAt: '2026-07-10T12:00:00.000Z',
        },
        issuance: {
          receiptNumber: 55,
          issuedAt: '2026-07-10T12:00:00.000Z',
          generatedBy: 'Nata',
        },
      },
    } as any);
    jest.mocked(prisma.loan.findUnique).mockResolvedValue({
      interestType: 'REDUCING',
      term: 6,
      totalAmount: 24000,
      schedule: [
        { amount: 500, principalPart: 0 },
        { amount: 4250.25, principalPart: 3500 },
      ],
    } as any);

    const receipt = await service.getReceipt(adminScope, 'loan-55');

    expect(prisma.loan.findUnique).toHaveBeenCalledWith({
      where: { id: 'loan-55' },
      select: {
        interestType: true,
        term: true,
        totalAmount: true,
        schedule: {
          orderBy: { dueDate: 'asc' },
          take: 2,
          select: { amount: true, principalPart: true },
        },
      },
    });
    expect(receipt).toMatchObject({
      snapshot: {
        loan: {
          installmentAmount: 4250.25,
          interestType: 'REDUCING',
          principal: 20000,
        },
      },
    });
  });

  it('does not query the loan when a receipt snapshot already contains installmentAmount', async () => {
    jest.mocked(prisma.loanReceipt.findUnique).mockResolvedValue({
      id: 'receipt-56',
      loanId: 'loan-56',
      receiptNumber: 56,
      snapshot: {
        loan: {
          id: 'loan-56',
          installmentAmount: 3000,
          interestType: 'FLAT',
        },
      },
    } as any);

    const receipt = await service.getReceipt(adminScope, 'loan-56');

    expect(prisma.loan.findUnique).not.toHaveBeenCalled();
    expect(receipt).toMatchObject({
      snapshot: { loan: { installmentAmount: 3000, interestType: 'FLAT' } },
    });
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
  describe('capital addition history and receipts', () => {
    function setupCapitalAddition(status = 'ACTIVE', futureSchedules = false) {
      const schedule = ['2026-02-25', '2026-03-25', '2026-04-25'].map((date, index) => ({
        id: `historical-${index}`,
        dueDate: new Date(date),
        status: 'OVERDUE',
        amount: 2000,
        interestPart: 2000,
        balanceAfter: 20000,
      }));
      if (futureSchedules) {
        schedule.push(
          ...['2026-05-25', '2026-06-25'].map((date, index) => ({
            id: `future-${index}`,
            dueDate: new Date(date),
            status: index === 0 ? 'PARTIAL' : 'PENDING',
            amount: 2000,
            interestPart: 2000,
            balanceAfter: 20000,
          })),
        );
      }
      const loan = {
        id: 'loan-1',
        clientId: 1,
        status,
        interestType: 'INDEFINITE',
        interestRate: 120,
        paymentFreq: 'MONTHLY',
        startDate: new Date('2026-01-25T12:00:00Z'),
        principal: 20000,
        balance: 20000,
        totalAmount: 2000,
        schedule,
        capitalMovements: [] as Array<{ amount: number; effectiveDate: Date }>,
      };
      const tx = {
        loan: {
          findUnique: jest.fn().mockResolvedValue(loan),
          update: jest.fn().mockResolvedValue({ principal: 25000, balance: 25000 }),
        },
        paymentSchedule: { update: jest.fn(), upsert: jest.fn() },
        loanCapitalMovement: {
          create: jest.fn().mockResolvedValue({
            id: 'movement-1',
            loanId: 'loan-1',
            amount: 5000,
            effectiveDate: new Date('2026-05-10'),
            notes: 'Capital adicional',
            createdById: 'user-1',
            createdAt: new Date('2026-05-10'),
          }),
        },
        auditLog: { create: jest.fn() },
      };
      jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));
      return { tx, loan };
    }

    it.each(['ACTIVE', 'OVERDUE'])(
      'preserves three historical unpaid installments on %s loans',
      async (status) => {
        const { tx, loan } = setupCapitalAddition(status);
        const originalSchedule = structuredClone(loan.schedule);
        const invalidate = jest.spyOn(readCache, 'invalidateReadCaches');
        const response = await service.addCapital(
          adminScope,
          'loan-1',
          {
            amount: 5000,
            effectiveDate: '2026-05-10',
            notes: 'Capital adicional',
          },
          'user-1',
        );
        expect(tx.paymentSchedule.update).not.toHaveBeenCalled();
        expect(loan.schedule).toEqual(originalSchedule);
        expect(tx.paymentSchedule.upsert).toHaveBeenCalledWith({
          where: { loanId_dueDate: { loanId: 'loan-1', dueDate: new Date('2026-05-25') } },
          update: { amount: 2200, principalPart: 0, interestPart: 2200, balanceAfter: 25000 },
          create: {
            loanId: 'loan-1',
            dueDate: new Date('2026-05-25'),
            amount: 2200,
            principalPart: 0,
            interestPart: 2200,
            balanceAfter: 25000,
          },
        });
        expect(tx.loan.update).toHaveBeenLastCalledWith({
          where: { id: 'loan-1' },
          data: { totalAmount: 2500 },
        });
        expect(response).toEqual({
          id: 'movement-1',
          loanId: 'loan-1',
          amount: 5000,
          effectiveDate: new Date('2026-05-10'),
          notes: 'Capital adicional',
          createdById: 'user-1',
          createdAt: new Date('2026-05-10'),
          createdBy: null,
          preservedUnpaidCount: 3,
          previousPrincipal: 20000,
          newPrincipal: 25000,
          previousInstallment: 2000,
          newInstallment: 2500,
          movementNumber: 1,
          nextAffectedDueDate: '2026-05-25T00:00:00.000Z',
        });
        expect(tx.loanCapitalMovement.create).toHaveBeenCalledWith(
          expect.objectContaining({
            include: { createdBy: { select: { id: true, name: true } } },
          }),
        );
        expect(invalidate).toHaveBeenCalledTimes(1);
        invalidate.mockRestore();
      },
    );

    it('prorates every future unpaid installment using its own period, preserving earlier rows', async () => {
      const { tx } = setupCapitalAddition('OVERDUE', true);
      const response = await service.addCapital(
        adminScope,
        'loan-1',
        {
          amount: 5000,
          effectiveDate: '2026-05-10',
        },
        'user-1',
      );
      expect(tx.paymentSchedule.update.mock.calls).toEqual([
        [
          {
            where: { id: 'future-0' },
            data: { amount: 2200, interestPart: 2200, balanceAfter: 25000 },
          },
        ],
        [
          {
            where: { id: 'future-1' },
            data: { amount: 2500, interestPart: 2500, balanceAfter: 25000 },
          },
        ],
      ]);
      expect(tx.paymentSchedule.upsert).not.toHaveBeenCalled();
      expect(response).toMatchObject({
        preservedUnpaidCount: 3,
        nextAffectedDueDate: '2026-05-25T00:00:00.000Z',
      });
    });

    it.each([
      ['2026-04-25T12:00:00Z', '2026-05-25T00:00:00.000Z', 2500],
      ['2026-04-26', '2026-05-25T00:00:00.000Z', 2500],
      ['2026-07-10', '2026-07-25T00:00:00.000Z', 2200],
      ['2026-05-25', '2026-06-25T00:00:00.000Z', 2500],
    ])(
      'advances to the first period after effective date %s',
      async (effectiveDate, dueDate, amount) => {
        const { tx } = setupCapitalAddition();
        const response = await service.addCapital(
          adminScope,
          'loan-1',
          { amount: 5000, effectiveDate },
          'user-1',
        );
        expect(tx.paymentSchedule.update).not.toHaveBeenCalled();
        expect(tx.paymentSchedule.upsert).toHaveBeenCalledWith(
          expect.objectContaining({
            create: expect.objectContaining({
              dueDate: new Date(dueDate),
              amount,
              interestPart: amount,
            }),
          }),
        );
        expect(response).toMatchObject({ preservedUnpaidCount: 3, nextAffectedDueDate: dueDate });
      },
    );

    it('rejects capital dated before the loan starts before writing anything', async () => {
      const { tx } = setupCapitalAddition();
      await expect(
        service.addCapital(
          adminScope,
          'loan-1',
          {
            amount: 5000,
            effectiveDate: '2026-01-24T23:59:59Z',
          },
          'user-1',
        ),
      ).rejects.toEqual(
        new BadRequestException(
          'La fecha de adición de capital no puede ser anterior a la fecha de inicio del préstamo',
        ),
      );
      expect(tx.loanCapitalMovement.create).not.toHaveBeenCalled();
      expect(tx.loan.update).not.toHaveBeenCalled();
      expect(tx.paymentSchedule.upsert).not.toHaveBeenCalled();
    });

    it('accepts the start calendar day and returns creator and sequential movement number', async () => {
      const { tx, loan } = setupCapitalAddition();
      loan.capitalMovements.push({ amount: 5000, effectiveDate: new Date('2026-01-25T12:00:00Z') });
      const createdBy = { id: 'user-1', name: 'Ana Pérez' };
      tx.loanCapitalMovement.create.mockResolvedValueOnce({
        createdBy,
      } as any);
      const response = await service.addCapital(
        adminScope,
        'loan-1',
        {
          amount: 5000,
          effectiveDate: '2026-01-25T00:00:00Z',
        },
        'user-1',
      );
      expect(response).toMatchObject({ movementNumber: 2, createdBy, preservedUnpaidCount: 0 });
      expect(tx.paymentSchedule.update).toHaveBeenCalledTimes(3);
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

  it.each([{ status: 'PAID' }, { status: 'ACTIVE' }, { status: 'RESTRUCTURED' }] as const)(
    'rejects direct status edits %j',
    async (dto) => {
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
    },
  );

  it('prevents collectors from changing fees, conditions or portfolio through the service', async () => {
    jest
      .mocked(prisma.loan.findUnique)
      .mockResolvedValue({ portfolioId: 'p', createdById: 'collector' } as any);
    for (const dto of [
      { portfolioId: null },
      { lateFeeEnabled: false },
      { lateFeeValue: 0 },
      { interestRate: 5 },
      { principal: 20000 },
      { term: 6 },
      { customPayment: 3000 },
      { firstPaymentDate: '2027-01-15' },
    ]) {
      await expect(
        service.update({ userId: 'collector', isAdmin: false, portfolioIds: ['p'] }, 'loan-1', dto),
      ).rejects.toThrow(/Only administrators|No tienes permiso/);
    }
    expect(prisma.loan.update).not.toHaveBeenCalled();
  });

  it('allows admin to edit financial conditions on a loan with 0 payments and regenerates schedule', async () => {
    service = new LoansService(new AmortizationService(), new LoanPayoffService());
    const loan = {
      id: 'loan-1',
      clientId: 1,
      portfolioId: null,
      principal: 10000,
      disbursedAmount: 10000,
      interestRate: 60,
      interestType: 'FIXED',
      paymentFreq: 'MONTHLY',
      term: 4,
      startDate: new Date('2026-01-01T00:00:00.000Z'),
      endDate: new Date('2026-05-01T00:00:00.000Z'),
      totalAmount: 12000,
      balance: 12000,
      status: 'ACTIVE',
      operationType: 'NORMAL',
      notes: 'original',
      lateFeeEnabled: false,
      lateFeeMode: 'PER_INSTALLMENT',
      lateFeeCalculation: 'PERCENTAGE',
      lateFeeValue: 5,
      lateFeeGraceDays: 5,
    };
    const tx = {
      loan: {
        findUnique: jest.fn().mockResolvedValue(loan),
        update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ ...loan, ...data })),
      },
      paymentSchedule: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 's1',
            dueDate: new Date('2026-02-01T00:00:00.000Z'),
            amount: 3000,
            principalPart: 2500,
            interestPart: 500,
            status: 'PENDING',
            paidAmount: 0,
            lateFees: [],
            _count: { paymentAllocs: 0 },
          },
          {
            id: 's2',
            dueDate: new Date('2026-03-01T00:00:00.000Z'),
            amount: 3000,
            principalPart: 2500,
            interestPart: 500,
            status: 'PENDING',
            paidAmount: 0,
            lateFees: [],
            _count: { paymentAllocs: 0 },
          },
        ]),
        deleteMany: jest.fn().mockResolvedValue({ count: 2 }),
        createMany: jest.fn().mockResolvedValue({ count: 6 }),
      },
      payment: { count: jest.fn().mockResolvedValue(0) },
      lateFee: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      loanReceipt: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'receipt-1',
          snapshot: {
            company: { name: 'IWM' },
            client: { id: 1, name: 'Test' },
            loan: {
              id: 'loan-1',
              principal: 10000,
              disbursedAmount: 10000,
              paymentFrequency: 'MONTHLY',
              term: 4,
              firstPaymentDate: '2026-02-01T00:00:00.000Z',
              installmentAmount: 3000,
              purpose: 'original',
            },
          },
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    jest.mocked(prisma.loan.findUnique).mockResolvedValue({ portfolioId: null } as any);
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

    await service.update(adminScope, 'loan-1', {
      principal: 12000,
      interestRate: 4,
      term: 6,
      customPayment: 2500,
      startDate: '2026-01-10T00:00:00.000Z',
      firstPaymentDate: '2026-02-15T00:00:00.000Z',
    });

    expect(tx.paymentSchedule.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['s1', 's2'] } },
    });
    expect(tx.paymentSchedule.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.arrayContaining([
          expect.objectContaining({
            loanId: 'loan-1',
            dueDate: new Date('2026-02-15T00:00:00.000Z'),
            status: 'PENDING',
          }),
        ]),
      }),
    );
    const createdRows = (
      tx.paymentSchedule.createMany.mock.calls[0] as [
        { data: Array<{ dueDate: Date; amount: number }> },
      ]
    )[0].data;
    expect(createdRows).toHaveLength(6);
    const expectedTotal = Math.round(createdRows.reduce((s, r) => s + r.amount, 0) * 100) / 100;
    expect(tx.loan.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'loan-1' },
        data: expect.objectContaining({
          principal: 12000,
          disbursedAmount: 12000,
          interestRate: 48,
          term: 6,
          totalAmount: expectedTotal,
          balance: expectedTotal,
          endDate: createdRows[5].dueDate,
        }),
      }),
    );
    expect(tx.loanReceipt.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { loanId: 'loan-1' },
        data: expect.objectContaining({
          snapshot: expect.objectContaining({
            loan: expect.objectContaining({
              principal: 12000,
              disbursedAmount: 12000,
              term: 6,
              firstPaymentDate: '2026-02-15T00:00:00.000Z',
            }),
          }),
        }),
      }),
    );
    expect(tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'LOAN_UPDATED',
          oldValues: expect.objectContaining({ principal: 10000, term: 4, interestRate: 60 }),
          newValues: expect.objectContaining({ principal: 12000, term: 6, interestRate: 48 }),
        }),
      }),
    );
  });

  it('preserves paid installments and rejects principal edits on finite loans with payments', async () => {
    service = new LoansService(new AmortizationService(), new LoanPayoffService());
    const loan = {
      id: 'loan-2',
      clientId: 1,
      portfolioId: null,
      principal: 10000,
      disbursedAmount: 10000,
      interestRate: 60,
      interestType: 'FIXED',
      paymentFreq: 'MONTHLY',
      term: 4,
      startDate: new Date('2026-01-01T00:00:00.000Z'),
      endDate: new Date('2026-05-01T00:00:00.000Z'),
      totalAmount: 12000,
      balance: 9000,
      status: 'ACTIVE',
      operationType: 'NORMAL',
      notes: null,
      lateFeeEnabled: false,
      lateFeeMode: 'PER_INSTALLMENT',
      lateFeeCalculation: 'PERCENTAGE',
      lateFeeValue: 5,
      lateFeeGraceDays: 5,
    };
    const scheduleRows = [
      {
        id: 'paid-1',
        dueDate: new Date('2026-02-01T00:00:00.000Z'),
        amount: 3000,
        principalPart: 2500,
        interestPart: 500,
        status: 'PAID',
        paidAmount: 3000,
        lateFees: [],
        _count: { paymentAllocs: 1 },
      },
      {
        id: 'pending-1',
        dueDate: new Date('2026-03-01T00:00:00.000Z'),
        amount: 3000,
        principalPart: 2500,
        interestPart: 500,
        status: 'PENDING',
        paidAmount: 0,
        lateFees: [],
        _count: { paymentAllocs: 0 },
      },
      {
        id: 'pending-2',
        dueDate: new Date('2026-04-01T00:00:00.000Z'),
        amount: 3000,
        principalPart: 2500,
        interestPart: 500,
        status: 'PENDING',
        paidAmount: 0,
        lateFees: [],
        _count: { paymentAllocs: 0 },
      },
      {
        id: 'pending-3',
        dueDate: new Date('2026-05-01T00:00:00.000Z'),
        amount: 3000,
        principalPart: 2500,
        interestPart: 500,
        status: 'PENDING',
        paidAmount: 0,
        lateFees: [],
        _count: { paymentAllocs: 0 },
      },
    ];
    const tx = {
      loan: {
        findUnique: jest.fn().mockResolvedValue(loan),
        update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ ...loan, ...data })),
      },
      paymentSchedule: {
        findMany: jest.fn().mockResolvedValue(scheduleRows),
        deleteMany: jest.fn().mockResolvedValue({ count: 3 }),
        createMany: jest.fn().mockResolvedValue({ count: 3 }),
      },
      payment: { count: jest.fn().mockResolvedValue(1) },
      lateFee: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      loanReceipt: { findUnique: jest.fn(), update: jest.fn() },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    jest.mocked(prisma.loan.findUnique).mockResolvedValue({ portfolioId: null } as any);
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

    await expect(service.update(adminScope, 'loan-2', { principal: 15000 })).rejects.toThrow(
      /capital original/,
    );
    expect(tx.paymentSchedule.deleteMany).not.toHaveBeenCalled();

    await service.update(adminScope, 'loan-2', {
      interestRate: 3,
      firstPaymentDate: '2026-03-10T00:00:00.000Z',
    });

    expect(tx.paymentSchedule.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['pending-1', 'pending-2', 'pending-3'] } },
    });
    const createdRows = (
      tx.paymentSchedule.createMany.mock.calls[0] as [
        { data: Array<{ dueDate: Date; amount: number }> },
      ]
    )[0].data;
    expect(createdRows).toHaveLength(3);
    expect(createdRows[0].dueDate).toEqual(new Date('2026-03-10T00:00:00.000Z'));
    const newPendingTotal = Math.round(createdRows.reduce((s, r) => s + r.amount, 0) * 100) / 100;
    expect(tx.loan.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          interestRate: 36,
          totalAmount: Math.round((3000 + newPendingTotal) * 100) / 100,
          balance: newPendingTotal,
        }),
      }),
    );
    expect(tx.loanReceipt.update).not.toHaveBeenCalled();
  });

  it('updates pending interest row and preserves balance = principal on indefinite loans', async () => {
    service = new LoansService(new AmortizationService(), new LoanPayoffService());
    const loan = {
      id: 'loan-ind',
      clientId: 1,
      portfolioId: null,
      principal: 20000,
      disbursedAmount: 20000,
      interestRate: 60,
      interestType: 'INDEFINITE',
      paymentFreq: 'MONTHLY',
      term: 1,
      startDate: new Date('2026-01-01T00:00:00.000Z'),
      endDate: null,
      totalAmount: 1000,
      balance: 20000,
      status: 'ACTIVE',
      operationType: 'NORMAL',
      notes: null,
      lateFeeEnabled: false,
      lateFeeMode: 'PER_INSTALLMENT',
      lateFeeCalculation: 'PERCENTAGE',
      lateFeeValue: 5,
      lateFeeGraceDays: 5,
    };
    const tx = {
      loan: {
        findUnique: jest.fn().mockResolvedValue(loan),
        update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ ...loan, ...data })),
      },
      paymentSchedule: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'ind-pending',
            dueDate: new Date('2026-02-01T00:00:00.000Z'),
            amount: 1000,
            principalPart: 0,
            interestPart: 1000,
            status: 'PENDING',
            paidAmount: 0,
            lateFees: [],
            _count: { paymentAllocs: 0 },
          },
        ]),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        create: jest.fn().mockResolvedValue({}),
      },
      payment: { count: jest.fn().mockResolvedValue(0) },
      lateFee: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      loanReceipt: { findUnique: jest.fn().mockResolvedValue(null), update: jest.fn() },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    jest.mocked(prisma.loan.findUnique).mockResolvedValue({ portfolioId: null } as any);
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

    await service.update(adminScope, 'loan-ind', {
      interestRate: 4,
      customPayment: 950,
      firstPaymentDate: '2026-02-20T00:00:00.000Z',
    });

    expect(tx.paymentSchedule.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['ind-pending'] } },
    });
    expect(tx.paymentSchedule.create).toHaveBeenCalledWith({
      data: {
        loanId: 'loan-ind',
        dueDate: new Date('2026-02-20T00:00:00.000Z'),
        amount: 950,
        principalPart: 0,
        interestPart: 950,
        balanceAfter: 20000,
        status: 'PENDING',
      },
    });
    expect(tx.loan.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          interestRate: 48,
          totalAmount: 950,
          balance: 20000,
        }),
      }),
    );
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

  it('assigns, moves, and clears loan portfolio (including whitespace strings and PAID loans)', async () => {
    const makeTx = (
      loanOverride: Record<string, unknown>,
      portfolio: Record<string, unknown> | null,
    ) => ({
      loan: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'loan-1',
          clientId: 1,
          portfolioId: null,
          status: 'ACTIVE',
          notes: null,
          interestRate: 60,
          lateFeeEnabled: true,
          lateFeeMode: 'PER_INSTALLMENT',
          lateFeeCalculation: 'PERCENTAGE',
          lateFeeValue: 5,
          lateFeeGraceDays: 5,
          ...loanOverride,
        }),
        update: jest.fn().mockImplementation(({ data, include }) => {
          expect(include).toEqual({
            portfolio: {
              select: { id: true, name: true, description: true, defaultPaymentMethod: true },
            },
          });
          return Promise.resolve({
            id: 'loan-1',
            ...data,
            portfolio:
              data.portfolioId && portfolio ? { id: portfolio.id, name: portfolio.name } : null,
          });
        }),
      },
      portfolio: {
        findUnique: jest.fn().mockResolvedValue(portfolio),
      },
      lateFee: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    });

    // null -> portfolio-a (trimmed)
    const txAssign = makeTx(
      { portfolioId: null },
      { id: 'pf-a', name: 'Cartera A', description: null },
    );
    jest.mocked(prisma.loan.findUnique).mockResolvedValue({ portfolioId: null } as any);
    jest.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(txAssign as any));
    const assigned = await service.update(adminScope, 'loan-1', { portfolioId: '  pf-a  ' });
    expect(txAssign.portfolio.findUnique).toHaveBeenCalledWith({
      where: { id: 'pf-a' },
      select: { name: true, description: true },
    });
    expect(txAssign.loan.update).toHaveBeenCalledWith({
      where: { id: 'loan-1' },
      data: { portfolioId: 'pf-a' },
      include: {
        portfolio: {
          select: { id: true, name: true, description: true, defaultPaymentMethod: true },
        },
      },
    });
    expect(txAssign.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          newValues: expect.objectContaining({ portfolioId: 'pf-a' }),
        }),
      }),
    );
    expect(assigned).toMatchObject({ portfolioId: 'pf-a' });

    // portfolio-a -> portfolio-b on a PAID loan
    const txMove = makeTx(
      { portfolioId: 'pf-a', status: 'PAID' },
      { id: 'pf-b', name: 'Cartera B', description: null },
    );
    jest.mocked(prisma.loan.findUnique).mockResolvedValue({ portfolioId: 'pf-a' } as any);
    jest.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(txMove as any));
    const moved = await service.update(adminScope, 'loan-1', { portfolioId: 'pf-b' });
    expect(txMove.loan.update).toHaveBeenCalledWith({
      where: { id: 'loan-1' },
      data: { portfolioId: 'pf-b' },
      include: {
        portfolio: {
          select: { id: true, name: true, description: true, defaultPaymentMethod: true },
        },
      },
    });
    expect(moved).toMatchObject({ portfolioId: 'pf-b' });

    // portfolio-b -> null
    const txClearNull = makeTx({ portfolioId: 'pf-b' }, null);
    jest.mocked(prisma.loan.findUnique).mockResolvedValue({ portfolioId: 'pf-b' } as any);
    jest.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(txClearNull as any));
    const clearedNull = await service.update(adminScope, 'loan-1', { portfolioId: null });
    expect(txClearNull.portfolio.findUnique).not.toHaveBeenCalled();
    expect(txClearNull.loan.update).toHaveBeenCalledWith({
      where: { id: 'loan-1' },
      data: { portfolioId: null },
      include: {
        portfolio: {
          select: { id: true, name: true, description: true, defaultPaymentMethod: true },
        },
      },
    });
    expect(txClearNull.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          newValues: expect.objectContaining({ portfolioId: null }),
        }),
      }),
    );
    expect(clearedNull).toMatchObject({ portfolioId: null });

    // portfolio-b -> '' normalized to null
    const txClearEmpty = makeTx({ portfolioId: 'pf-b' }, null);
    jest.mocked(prisma.loan.findUnique).mockResolvedValue({ portfolioId: 'pf-b' } as any);
    jest.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(txClearEmpty as any));
    const clearedEmpty = await service.update(adminScope, 'loan-1', { portfolioId: '   ' });
    expect(txClearEmpty.portfolio.findUnique).not.toHaveBeenCalled();
    expect(txClearEmpty.loan.update).toHaveBeenCalledWith({
      where: { id: 'loan-1' },
      data: { portfolioId: null },
      include: {
        portfolio: {
          select: { id: true, name: true, description: true, defaultPaymentMethod: true },
        },
      },
    });
    expect(txClearEmpty.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          newValues: expect.objectContaining({ portfolioId: null }),
        }),
      }),
    );
    expect(clearedEmpty).toMatchObject({ portfolioId: null });
  });

  it('throws NotFoundException when reassigning to a non-existent portfolio', async () => {
    const tx = {
      loan: {
        findUnique: jest.fn().mockResolvedValue({ id: 'loan-1', clientId: 1, portfolioId: null }),
        update: jest.fn(),
      },
      portfolio: { findUnique: jest.fn().mockResolvedValue(null) },
      lateFee: { deleteMany: jest.fn() },
      auditLog: { create: jest.fn() },
    };
    jest.mocked(prisma.loan.findUnique).mockResolvedValue({ portfolioId: null } as any);
    jest.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(tx as any));

    await expect(
      service.update(adminScope, 'loan-1', { portfolioId: 'missing-pf' }),
    ).rejects.toThrow('La cartera seleccionada no existe');
    expect(tx.loan.update).not.toHaveBeenCalled();
  });

  it('disables late fees and deletes unpaid late fees when moving to Sueldo 14 portfolio', async () => {
    const tx = {
      loan: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'loan-1',
          clientId: 1,
          portfolioId: 'pf-a',
          status: 'ACTIVE',
          notes: null,
          interestRate: 60,
          lateFeeEnabled: true,
          lateFeeMode: 'PER_INSTALLMENT',
          lateFeeCalculation: 'PERCENTAGE',
          lateFeeValue: 5,
          lateFeeGraceDays: 5,
        }),
        update: jest
          .fn()
          .mockImplementation(({ data }) => Promise.resolve({ id: 'loan-1', ...data })),
      },
      portfolio: {
        findUnique: jest.fn().mockResolvedValue({
          name: 'Sueldo 14',
          description: null,
        }),
      },
      lateFee: { deleteMany: jest.fn().mockResolvedValue({ count: 2 }) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    jest.mocked(prisma.loan.findUnique).mockResolvedValue({ portfolioId: 'pf-a' } as any);
    jest.mocked(prisma.$transaction).mockImplementationOnce(async (cb) => cb(tx as any));

    await service.update(adminScope, 'loan-1', { portfolioId: 'pf-s14' });

    expect(tx.loan.update).toHaveBeenCalledWith({
      where: { id: 'loan-1' },
      data: { portfolioId: 'pf-s14', lateFeeEnabled: false },
      include: {
        portfolio: {
          select: { id: true, name: true, description: true, defaultPaymentMethod: true },
        },
      },
    });
    expect(tx.lateFee.deleteMany).toHaveBeenCalledWith({
      where: { loanId: 'loan-1', paid: false },
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          newValues: expect.objectContaining({ portfolioId: 'pf-s14' }),
        }),
      }),
    );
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

  describe('smart lending controls', () => {
    const product = {
      id: 'product-1',
      active: true,
      interestRate: 0,
      interestType: 'REDUCING',
      paymentFrequency: 'MONTHLY',
      maxTerm: 24,
    };
    const baseDto = {
      clientId: 1,
      productId: 'product-1',
      principal: 1000,
      term: 1,
      startDate: '2026-06-01',
    };

    function setupCreate() {
      const amortization = {
        calculate: jest.fn().mockReturnValue([
          {
            installment: 1,
            dueDate: new Date('2026-07-01'),
            amount: 1000,
            principalPart: 1000,
            interestPart: 0,
            balanceAfter: 0,
          },
        ]),
      };
      service = new LoansService(amortization as any, {} as any);
      jest.mocked(prisma.loanProduct.findUnique).mockResolvedValue(product as any);
      jest.mocked(prisma.client.findUnique).mockResolvedValue({ id: 1, active: true } as any);
      jest.mocked(prisma.loan.create).mockResolvedValue({
        id: 'loan-new',
        loanNumber: 100,
        clientId: 1,
        principal: 1000,
        schedule: [],
      } as any);
      jest.mocked(prisma.loanCollateral.createMany).mockResolvedValue({ count: 1 });
      return amortization;
    }

    it('blocks creation for blacklisted clients with the blacklist reason', async () => {
      const amortization = setupCreate();
      jest.mocked(prisma.client.findUnique).mockResolvedValue({
        id: 1,
        active: true,
        blacklisted: true,
        blacklistReason: 'Mora crónica',
      } as any);

      await expect(service.create(baseDto, 'user-1')).rejects.toThrow(
        'Cliente bloqueado en lista negra: Mora crónica',
      );
      expect(amortization.calculate).not.toHaveBeenCalled();
      expect(prisma.loan.create).not.toHaveBeenCalled();
    });

    it('enforces the client credit limit and allows an admin override', async () => {
      setupCreate();
      jest.mocked(prisma.client.findUnique).mockResolvedValue({
        id: 1,
        active: true,
        creditLimit: 5000,
      } as any);
      jest.mocked(prisma.loan.aggregate).mockResolvedValue({
        _sum: { balance: 4000 },
      } as any);

      await expect(service.create({ ...baseDto, principal: 2000 }, 'user-1')).rejects.toThrow(
        /límite de crédito.*RD\$5000\.00/,
      );
      expect(prisma.loan.create).not.toHaveBeenCalled();

      await expect(
        service.create({ ...baseDto, principal: 2000, overrideCreditLimit: true }, 'user-1', {
          isAdmin: false,
        }),
      ).rejects.toThrow(/límite de crédito/);
      expect(prisma.loan.create).not.toHaveBeenCalled();

      await expect(
        service.create({ ...baseDto, principal: 2000, overrideCreditLimit: true }, 'admin-1', {
          isAdmin: true,
        }),
      ).resolves.toMatchObject({ id: 'loan-new' });
      expect(prisma.loan.aggregate).toHaveBeenCalledWith({
        where: { clientId: 1, status: { in: ['ACTIVE', 'OVERDUE'] } },
        _sum: { balance: true },
      });
      expect(prisma.loan.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ principal: 2000, disbursedAmount: 2000 }),
        }),
      );
    });

    it('deducts closing fees from the disbursed amount and rejects fees equal to principal', async () => {
      setupCreate();

      await service.create({ ...baseDto, closingFeeRate: 10 }, 'user-1');
      expect(prisma.loan.create).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            disbursedAmount: 900,
            closingFeeAmount: 100,
            closingFeeRate: 10,
            skipNonWorkingDays: false,
          }),
        }),
      );

      await service.create({ ...baseDto, closingFeeAmount: 150 }, 'user-1');
      expect(prisma.loan.create).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            disbursedAmount: 850,
            closingFeeAmount: 150,
            closingFeeRate: null,
          }),
        }),
      );

      await expect(
        service.create({ ...baseDto, closingFeeAmount: 1000 }, 'user-1'),
      ).rejects.toThrow('Los gastos de cierre no pueden superar el monto del préstamo');
    });

    it('persists guarantor data and collaterals inside the creation transaction', async () => {
      setupCreate();

      await service.create(
        {
          ...baseDto,
          guarantorName: 'Pedro Pérez',
          guarantorIdentification: '001-1234567-8',
          guarantorPhone: '8095550101',
          guarantorRelation: 'Hermano',
          collaterals: [
            {
              type: 'VEHICLE',
              description: 'Toyota Corolla 2020',
              identifier: 'ABC123',
              estimatedValue: 500000,
              notes: 'Libre de gravamen',
            },
          ],
        },
        'user-1',
      );

      expect(prisma.loan.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            guarantorName: 'Pedro Pérez',
            guarantorIdentification: '001-1234567-8',
            guarantorPhone: '8095550101',
            guarantorRelation: 'Hermano',
          }),
        }),
      );
      expect(prisma.loanCollateral.createMany).toHaveBeenCalledWith({
        data: [
          {
            loanId: 'loan-new',
            type: 'VEHICLE',
            description: 'Toyota Corolla 2020',
            identifier: 'ABC123',
            estimatedValue: 500000,
            notes: 'Libre de gravamen',
          },
        ],
      });
    });

    it('passes system holidays to amortization when skipNonWorkingDays is enabled', async () => {
      const amortization = setupCreate();
      jest.mocked(prisma.systemSettings.findUnique).mockResolvedValue({
        id: 1,
        graceDays: 5,
        holidays: ['2026-01-06'],
      } as any);

      await service.create({ ...baseDto, skipNonWorkingDays: true }, 'user-1');

      expect(amortization.calculate).toHaveBeenCalledWith(
        expect.objectContaining({
          skipNonWorkingDays: true,
          holidays: ['2026-01-06'],
        }),
      );
      expect(prisma.loan.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ skipNonWorkingDays: true }),
        }),
      );
    });

    it('adds and removes loan collaterals', async () => {
      const addTx = {
        loan: { findUnique: jest.fn().mockResolvedValue({ id: 'loan-1', clientId: 1 }) },
        loanCollateral: {
          create: jest.fn().mockResolvedValue({
            id: 'collateral-1',
            loanId: 'loan-1',
            type: 'PROPERTY',
            description: 'Casa familiar',
          }),
        },
        auditLog: { create: jest.fn() },
      };
      jest
        .mocked(prisma.$transaction)
        .mockImplementationOnce(async (callback) => callback(addTx as any));

      const created = await service.addCollateral(
        adminScope,
        'loan-1',
        {
          type: 'PROPERTY',
          description: 'Casa familiar',
          identifier: 'REG-001',
          estimatedValue: 250000,
        },
        'user-1',
      );

      expect(addTx.loanCollateral.create).toHaveBeenCalledWith({
        data: {
          loanId: 'loan-1',
          type: 'PROPERTY',
          description: 'Casa familiar',
          identifier: 'REG-001',
          estimatedValue: 250000,
          notes: null,
        },
      });
      expect(addTx.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'LOAN_COLLATERAL_ADDED',
            entityId: 'loan-1',
            clientId: 1,
          }),
        }),
      );
      expect(created).toMatchObject({ id: 'collateral-1' });

      const removeTx = {
        loan: { findUnique: jest.fn().mockResolvedValue({ id: 'loan-1', clientId: 1 }) },
        loanCollateral: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'collateral-1',
            loanId: 'loan-1',
            type: 'PROPERTY',
            description: 'Casa familiar',
            identifier: null,
            estimatedValue: null,
          }),
          delete: jest.fn().mockResolvedValue({ id: 'collateral-1' }),
        },
        auditLog: { create: jest.fn() },
      };
      jest
        .mocked(prisma.$transaction)
        .mockImplementationOnce(async (callback) => callback(removeTx as any));

      await expect(
        service.removeCollateral(adminScope, 'loan-1', 'collateral-1', 'user-1'),
      ).resolves.toEqual({ deleted: true });
      expect(removeTx.loanCollateral.delete).toHaveBeenCalledWith({
        where: { id: 'collateral-1' },
      });
      expect(removeTx.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'LOAN_COLLATERAL_REMOVED',
            entityId: 'loan-1',
          }),
        }),
      );
    });

    it('writes off and restores a loan with audit entries', async () => {
      const writeOffTx = {
        loan: {
          findUnique: jest.fn().mockResolvedValue({ id: 'loan-1', clientId: 1, status: 'ACTIVE' }),
          update: jest.fn().mockResolvedValue({
            id: 'loan-1',
            status: 'WRITTEN_OFF',
            writtenOffReason: 'Incobrable',
          }),
        },
        auditLog: { create: jest.fn() },
      };
      jest
        .mocked(prisma.$transaction)
        .mockImplementationOnce(async (callback) => callback(writeOffTx as any));

      const writtenOff = await service.writeOff(adminScope, 'loan-1', '  Incobrable  ', 'user-1');

      expect(writeOffTx.loan.update).toHaveBeenCalledWith({
        where: { id: 'loan-1' },
        data: {
          status: 'WRITTEN_OFF',
          writtenOffAt: expect.any(Date),
          writtenOffReason: 'Incobrable',
        },
      });
      expect(writeOffTx.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'LOAN_WRITTEN_OFF',
            entityId: 'loan-1',
            oldValues: { status: 'ACTIVE' },
            newValues: expect.objectContaining({
              status: 'WRITTEN_OFF',
              writtenOffReason: 'Incobrable',
            }),
          }),
        }),
      );
      expect(writtenOff).toMatchObject({ status: 'WRITTEN_OFF' });

      const paidTx = {
        loan: {
          findUnique: jest.fn().mockResolvedValue({ id: 'loan-1', clientId: 1, status: 'PAID' }),
          update: jest.fn(),
        },
        auditLog: { create: jest.fn() },
      };
      jest
        .mocked(prisma.$transaction)
        .mockImplementationOnce(async (callback) => callback(paidTx as any));
      await expect(service.writeOff(adminScope, 'loan-1', 'Motivo', 'user-1')).rejects.toThrow(
        /pagado/,
      );
      expect(paidTx.loan.update).not.toHaveBeenCalled();

      const restoreTx = {
        loan: {
          findUnique: jest
            .fn()
            .mockResolvedValue({ id: 'loan-1', clientId: 1, status: 'WRITTEN_OFF' }),
          update: jest.fn().mockResolvedValue({ id: 'loan-1', status: 'ACTIVE' }),
        },
        auditLog: { create: jest.fn() },
      };
      jest
        .mocked(prisma.$transaction)
        .mockImplementationOnce(async (callback) => callback(restoreTx as any));

      const restored = await service.restoreWriteOff(adminScope, 'loan-1', 'user-1');

      expect(restoreTx.loan.update).toHaveBeenCalledWith({
        where: { id: 'loan-1' },
        data: { status: 'ACTIVE', writtenOffAt: null, writtenOffReason: null },
      });
      expect(restoreTx.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'LOAN_WRITE_OFF_RESTORED',
            entityId: 'loan-1',
          }),
        }),
      );
      expect(restored).toMatchObject({ status: 'ACTIVE' });
    });

    it('updates guarantor data and applies holidays when skipNonWorkingDays changes', async () => {
      service = new LoansService(new AmortizationService(), new LoanPayoffService());
      const loan = {
        id: 'loan-1',
        clientId: 1,
        portfolioId: null,
        principal: 1000,
        disbursedAmount: 1000,
        interestRate: 0,
        interestType: 'REDUCING',
        paymentFreq: 'MONTHLY',
        term: 2,
        startDate: new Date('2026-01-01T00:00:00.000Z'),
        endDate: new Date('2026-03-01T00:00:00.000Z'),
        totalAmount: 1000,
        balance: 1000,
        status: 'ACTIVE',
        operationType: 'NORMAL',
        notes: null,
        skipNonWorkingDays: false,
        lateFeeEnabled: false,
        lateFeeMode: 'PER_INSTALLMENT',
        lateFeeCalculation: 'PERCENTAGE',
        lateFeeValue: 5,
        lateFeeGraceDays: 5,
      };
      const tx = {
        loan: {
          findUnique: jest.fn().mockResolvedValue(loan),
          update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ ...loan, ...data })),
        },
        paymentSchedule: {
          findMany: jest.fn().mockResolvedValue([]),
          deleteMany: jest.fn(),
          createMany: jest.fn().mockResolvedValue({ count: 2 }),
        },
        payment: { count: jest.fn().mockResolvedValue(0) },
        lateFee: { deleteMany: jest.fn(), upsert: jest.fn() },
        loanReceipt: { findUnique: jest.fn().mockResolvedValue(null), update: jest.fn() },
        systemSettings: {
          findUnique: jest.fn().mockResolvedValue({ holidays: ['2026-02-02'] }),
        },
        auditLog: { create: jest.fn().mockResolvedValue({}) },
      };
      jest.mocked(prisma.loan.findUnique).mockResolvedValue({ portfolioId: null } as any);
      jest
        .mocked(prisma.$transaction)
        .mockImplementationOnce(async (callback) => callback(tx as any));

      await service.update(adminScope, 'loan-1', {
        guarantorName: 'María Gómez',
        guarantorPhone: null,
        skipNonWorkingDays: true,
      });

      expect(tx.paymentSchedule.createMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: [
            expect.objectContaining({ dueDate: new Date('2026-02-03T00:00:00.000Z') }),
            expect.objectContaining({ dueDate: new Date('2026-03-02T00:00:00.000Z') }),
          ],
        }),
      );
      expect(tx.loan.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            guarantorName: 'María Gómez',
            guarantorPhone: null,
            skipNonWorkingDays: true,
          }),
        }),
      );
    });
  });
});

describe('LoansService manual installment updates', () => {
  const item = (id = 's1', dueDate = '2099-04-01', principalPart = 400, interestPart = 40) => ({
    id,
    dueDate,
    principalPart,
    interestPart,
    amount: principalPart + interestPart,
  });
  const setup = (interestType = 'FIXED') => {
    const loan = {
      id: 'loan-1',
      clientId: 1,
      portfolioId: null,
      principal: 1000,
      balance: 1100,
      totalAmount: 1100,
      interestType,
      status: 'ACTIVE',
      paymentFreq: 'MONTHLY',
      term: 2,
      startDate: new Date('2099-01-01'),
      endDate: new Date('2099-03-01'),
      lateFeeEnabled: true,
      interestRate: 12,
      lateFeeValue: 5,
    };
    const rows = ['s1', 's2'].map((id, index) => ({
      id,
      dueDate: new Date(`2099-0${index + 2}-01T12:00:00.000Z`),
      amount: 550,
      principalPart: 500,
      interestPart: 50,
      balanceAfter: index === 0 ? 500 : 0,
      paidAmount: 0,
      status: 'PENDING',
      lateFees: [] as Array<{ paid: boolean; paidAmount: number }>,
      _count: { paymentAllocs: 0 },
    }));
    const tx = {
      loan: {
        findUnique: jest.fn().mockResolvedValue(loan),
        update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ ...loan, ...data })),
      },
      paymentSchedule: {
        findMany: jest.fn().mockResolvedValue(rows),
        // Simulate the database's exact unique constraint throughout both phases.
        update: jest
          .fn()
          .mockImplementation(
            ({ where, data }: { where: { id: string }; data: Partial<(typeof rows)[number]> }) => {
              if (
                data.dueDate &&
                rows.some(
                  (r) => r.id !== where.id && r.dueDate.getTime() === data.dueDate!.getTime(),
                )
              )
                throw new Error('P2002');
              const row = rows.find((r) => r.id === where.id)!;
              Object.assign(row, data);
              return Promise.resolve({ ...row });
            },
          ),
      },
      payment: { count: jest.fn().mockResolvedValue(0) },
      lateFee: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      loanReceipt: {
        findUnique: jest.fn().mockResolvedValue({ snapshot: { loan: { principal: 1000 } } }),
        update: jest.fn().mockResolvedValue({}),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    jest
      .mocked(prisma.loan.findUnique)
      .mockResolvedValue({ portfolioId: null, createdById: 'collector' } as any);
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));
    return { service: new LoansService({} as any, {} as any), tx, loan, rows };
  };

  beforeEach(() => {
    jest.spyOn(lateFeeSync, 'syncLoanLateFees').mockResolvedValue(undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('updates amounts, downstream balances, aggregates, receipt, late fees and audit snapshots', async () => {
    const { service, tx, rows } = setup();
    rows[0].status = 'OVERDUE';
    const invalidate = jest.spyOn(readCache, 'invalidateReadCaches');
    await service.update(adminScope, 'loan-1', { scheduleUpdates: [item('s1', '2099-02-15')] });
    expect(rows[0]).toMatchObject({
      dueDate: new Date('2099-02-15T12:00:00Z'),
      principalPart: 400,
      interestPart: 40,
      amount: 440,
      balanceAfter: 600,
      status: 'PENDING',
    });
    expect(rows[1].balanceAfter).toBe(100);
    expect(tx.loan.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          totalAmount: 990,
          balance: 990,
          endDate: new Date('2099-03-01T12:00:00Z'),
        }),
      }),
    );
    expect(lateFeeSync.syncLoanLateFees).toHaveBeenCalledWith('loan-1', expect.any(Date), tx);
    expect(tx.loanReceipt.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          snapshot: {
            loan: expect.objectContaining({
              firstPaymentDate: '2099-02-15T12:00:00.000Z',
              installmentAmount: 440,
            }),
          },
        },
      }),
    );
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        oldValues: expect.objectContaining({
          scheduleUpdates: expect.arrayContaining([
            expect.objectContaining({
              id: 's1',
              amount: 550,
              balanceAfter: 500,
              status: 'OVERDUE',
            }),
            expect.objectContaining({ id: 's2', balanceAfter: 0 }),
          ]),
        }),
        newValues: expect.objectContaining({
          scheduleUpdates: expect.arrayContaining([
            expect.objectContaining({ id: 's1', amount: 440, balanceAfter: 600 }),
            expect.objectContaining({ id: 's2', balanceAfter: 100 }),
          ]),
        }),
      }),
    });
    expect(invalidate).toHaveBeenCalled();
  });

  it('swaps dates in two phases without violating the unique constraint', async () => {
    const { service, tx, rows } = setup();
    await service.update(adminScope, 'loan-1', {
      scheduleUpdates: [item('s1', '2099-03-01', 500, 50), item('s2', '2099-02-01', 500, 50)],
    });
    const calls = tx.paymentSchedule.update.mock.calls;
    expect(calls).toHaveLength(4);
    expect(
      calls.slice(0, 2).every(([arg]) => new Date(arg.data.dueDate).getUTCFullYear() === 2999),
    ).toBe(true);
    expect(rows[0].dueDate.toISOString()).toBe('2099-03-01T12:00:00.000Z');
    expect(rows[1].balanceAfter).toBe(500);
  });

  it.each(['PAID', 'PARTIAL', 'ALLOCATED', 'LATE_FEE'])(
    'protects locked rows (%s)',
    async (kind) => {
      const { service, tx, rows } = setup();
      if (kind === 'ALLOCATED') rows[0]._count.paymentAllocs = 1;
      else if (kind === 'LATE_FEE') rows[0].lateFees = [{ paid: false, paidAmount: 10 }];
      else rows[0].status = kind;
      await expect(
        service.update(adminScope, 'loan-1', { scheduleUpdates: [item()] }),
      ).rejects.toThrow('No se puede editar una cuota que ya tiene pagos o mora registrada');
      expect(tx.paymentSchedule.update).not.toHaveBeenCalled();
    },
  );

  it.each([false, true])(
    'rejects duplicate calendar dates against edited or locked rows (%s)',
    async (locked) => {
      const { service, tx, rows } = setup();
      if (locked) rows[1].status = 'PAID';
      const updates = locked
        ? [item('s1', '2099-03-01T00:00:00Z')]
        : [item('s1', '2099-04-01'), item('s2', '2099-04-01T23:00:00Z')];
      await expect(
        service.update(adminScope, 'loan-1', { scheduleUpdates: updates }),
      ).rejects.toThrow('No puede haber dos cuotas con la misma fecha de vencimiento');
      expect(tx.paymentSchedule.update).not.toHaveBeenCalled();
    },
  );

  it.each([{ interestRate: 5 }, { term: 3 }])(
    'rejects simultaneous global conditions (%j)',
    async (conditions) => {
      const { service } = setup();
      await expect(
        service.update(adminScope, 'loan-1', { ...conditions, scheduleUpdates: [item()] }),
      ).rejects.toThrow(
        'Guarda las condiciones generales y los cambios manuales de cuotas por separado',
      );
    },
  );

  it('rejects unauthorized financial edits and permits explicit condition permission', async () => {
    const { service } = setup();
    const scope = { userId: 'collector', isAdmin: false, portfolioIds: [] };
    await expect(service.update(scope, 'loan-1', { scheduleUpdates: [item()] })).rejects.toThrow(
      'Only administrators can change loan financial settings',
    );
    await expect(
      service.update({ ...scope, canEditLoanConditions: true } as PortfolioScope, 'loan-1', {
        scheduleUpdates: [item()],
      }),
    ).resolves.toBeDefined();
  });

  it('keeps indefinite principal balance and updates the regular installment amount', async () => {
    const { service, tx, rows } = setup('INDEFINITE');
    rows.splice(1);
    await service.update(adminScope, 'loan-1', {
      scheduleUpdates: [item('s1', '2099-04-01', 0, 75)],
    });
    expect(rows[0]).toMatchObject({
      amount: 75,
      interestPart: 75,
      principalPart: 0,
      dueDate: new Date('2099-04-01T12:00:00Z'),
      balanceAfter: 1000,
    });
    expect(tx.loan.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ totalAmount: 75, balance: 1000 }),
      }),
    );
  });

  it.each([
    { updates: [item(), item()], message: 'Hay cuotas duplicadas en la solicitud' },
    { updates: [item('foreign')], message: 'Una o más cuotas no pertenecen a este préstamo' },
    { updates: [item('s1', '2099-02-30')], message: 'Fecha de cuota inválida' },
    {
      updates: [item('s1', '2099-04-01', 0, 0)],
      message: 'El total de cada cuota debe ser mayor que cero',
    },
    { updates: [{ ...item(), amount: 1 }], message: 'El total de la cuota debe coincidir' },
    { updates: [item('s1', '2099-04-01', -1, 50)], message: 'El capital y el interés' },
  ])('rejects invalid manual updates: $message', async ({ updates, message }) => {
    const { service, tx } = setup();
    await expect(
      service.update(adminScope, 'loan-1', { scheduleUpdates: updates }),
    ).rejects.toThrow(message);
    expect(tx.paymentSchedule.update).not.toHaveBeenCalled();
  });

  it('protects paid loans and preserves receipts when payments exist', async () => {
    const { service, tx, loan } = setup();
    loan.status = 'PAID';
    await expect(
      service.update(adminScope, 'loan-1', { scheduleUpdates: [item()] }),
    ).rejects.toThrow('No se pueden editar las cuotas de un préstamo ya saldado');
    loan.status = 'ACTIVE';
    tx.payment.count.mockResolvedValue(1);
    await service.update(adminScope, 'loan-1', { scheduleUpdates: [item()] });
    expect(tx.loanReceipt.update).not.toHaveBeenCalled();
  });
});
