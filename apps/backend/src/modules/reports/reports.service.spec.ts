import { BadRequestException } from '@nestjs/common';
import { invalidateSettingsCache } from '../../common/settings-cache';
import type { CashService } from '../cash/cash.service';
import type { AuditService } from '../audit/audit.service';
import { ReportsService } from './reports.service';
import { prisma } from '@inversiones/database';
import type { PortfolioScope } from '../../common/portfolio-scope';

const adminScope: PortfolioScope = { userId: 'admin', isAdmin: true, portfolioIds: [] };

type CollectionCenterFixture = {
  id: string;
  loanNumber: number;
  balance: number;
  paymentFreq: string;
  term: number;
  guarantorName?: string | null;
  guarantorPhone?: string | null;
  portfolio: { name: string } | null;
  client: {
    id: number;
    firstName: string;
    lastName: string;
    phone: string | null;
    payrollDay?: string | null;
    cards?: Array<{ id: string }>;
    collectionInteractions: Array<{
      createdAt: Date;
      notes: string;
      result: string;
      channel: string;
    }>;
  };
  schedule: Array<{
    id: string;
    dueDate: Date;
    amount: number;
    paidAmount: number;
    status: string;
  }>;
  paymentPromises: Array<{
    id: string;
    amount: number;
    fulfilledAmount: number;
    dueDate: Date;
    status: string;
  }>;
};

function mockCollectionCenterQueries(
  loans: CollectionCenterFixture[],
  counts: Record<string, { paid: number; total: number }> = {},
) {
  const loanRows = loans.map((loan) => {
    const interaction = loan.client.collectionInteractions[0];
    const count = counts[loan.id];
    return {
      id: loan.id,
      loanNumber: loan.loanNumber,
      balance: loan.balance,
      paymentFreq: loan.paymentFreq,
      term: loan.term,
      guarantorName: loan.guarantorName ?? null,
      guarantorPhone: loan.guarantorPhone ?? null,
      portfolioName: loan.portfolio?.name ?? null,
      clientId: loan.client.id,
      firstName: loan.client.firstName,
      lastName: loan.client.lastName,
      phone: loan.client.phone,
      payrollDay: loan.client.payrollDay ?? null,
      hasCard: (loan.client.cards?.length ?? 0) > 0,
      lastContactAt: interaction?.createdAt ?? null,
      lastContactNote: interaction?.notes ?? null,
      lastContactResult: interaction?.result ?? null,
      lastContactChannel: interaction?.channel ?? null,
      paidInstallments: count?.paid ?? 0,
      totalInstallments: count?.total ?? loan.schedule.length,
    };
  });
  const scheduleRows = loans.flatMap((loan) =>
    loan.schedule.map((schedule) => ({ ...schedule, loanId: loan.id })),
  );
  const promiseRows = loans.flatMap((loan) =>
    loan.paymentPromises.map((promise) => ({ ...promise, loanId: loan.id })),
  );
  jest
    .mocked(prisma.$queryRaw)
    .mockResolvedValueOnce(loanRows)
    .mockResolvedValueOnce(scheduleRows)
    .mockResolvedValueOnce(promiseRows)
    .mockResolvedValueOnce([]);
}

jest.mock('@inversiones/database', () => ({
  prisma: {
    $queryRaw: jest.fn(),
    systemSettings: { findUnique: jest.fn().mockResolvedValue({ graceDays: 7 }) },
    client: { count: jest.fn() },
    loan: { aggregate: jest.fn(), count: jest.fn(), findMany: jest.fn() },
    investorInvestment: { findMany: jest.fn() },
    investor: { findMany: jest.fn() },
    loanRequest: { count: jest.fn() },
    payment: { aggregate: jest.fn(), groupBy: jest.fn(), findMany: jest.fn() },
    user: { count: jest.fn(), findMany: jest.fn() },
  },
  Prisma: {
    empty: '',
    sql: (strings: TemplateStringsArray, ...values: unknown[]) => ({ strings, values }),
    join: (values: unknown[]) => values.join(', '),
  },
}));

describe('ReportsService', () => {
  const service = new ReportsService();

  afterEach(() => {
    invalidateSettingsCache();
    jest.useRealTimers();
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('loads overview in two sequential waves of four sections', async () => {
    const firstWave = [
      'dashboard',
      'portfolioByStatus',
      'monthlyCollections',
      'upcomingPayments',
    ] as const;
    const secondWave = [
      'dailyIncome',
      'overdueAging',
      'weeklyMovement',
      'collectionPriorities',
    ] as const;
    const methods = [...firstWave, ...secondWave];
    const resolvers = new Map<string, (value: never) => void>();

    for (const method of methods) {
      jest
        .spyOn(service, method)
        .mockImplementation(
          () => new Promise((resolve) => resolvers.set(method, resolve)) as never,
        );
    }

    const result = service.overview(adminScope);
    await Promise.resolve();

    for (const method of firstWave) {
      expect(service[method]).toHaveBeenCalledTimes(1);
    }
    for (const method of secondWave) expect(service[method]).not.toHaveBeenCalled();

    // A slow section must hold back the entire second wave.
    for (const method of firstWave.slice(0, 3)) resolvers.get(method)!([] as never);
    await Promise.resolve();
    for (const method of secondWave) expect(service[method]).not.toHaveBeenCalled();
    resolvers.get('upcomingPayments')!([] as never);
    await Promise.resolve();
    await Promise.resolve();
    for (const method of secondWave) {
      expect(service[method]).toHaveBeenCalledTimes(1);
      resolvers.get(method)!([] as never);
    }

    await expect(result).resolves.toEqual({
      dashboard: [],
      portfolio: [],
      monthlyCollections: [],
      dailyIncome: [],
      overdueAging: [],
      weeklyMovement: [],
      upcomingPayments: [],
      collectionPriorities: [],
    });
  });

  it('loads at most 60 upcoming payments with one scoped flat SQL query', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-15T15:00:00.000Z'));
    jest.mocked(prisma.$queryRaw).mockResolvedValue([
      {
        id: 'schedule-1',
        loanId: 'loan-1',
        phone: '8095550101',
        clientName: 'Ana Pérez',
        dueDate: '2026-12-18',
        amount: '1500',
        paidAmount: '250',
        status: 'PARTIAL',
      },
    ]);
    const scope: PortfolioScope = {
      userId: 'collector-1',
      isAdmin: false,
      portfolioIds: ['portfolio-1'],
    };

    await expect(service.upcomingPayments(scope)).resolves.toEqual([
      {
        id: 'schedule-1',
        loanId: 'loan-1',
        phone: '8095550101',
        clientName: 'Ana Pérez',
        dueDate: new Date('2026-12-18T00:00:00.000Z'),
        amount: 1250,
        status: 'PARTIAL',
      },
    ]);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    const call = jest.mocked(prisma.$queryRaw).mock.calls[0];
    const sql = Array.from(call[0] as TemplateStringsArray).join(' ');
    expect(sql).toContain('JOIN clients');
    expect(sql).toContain('LIMIT 60');
    expect(JSON.stringify(call)).toContain('collector-1');
  });

  it('ranks overdue loans by explainable collection priority', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-06-18T12:00:00.000Z'));
    jest.mocked(prisma.$queryRaw).mockResolvedValue([
      {
        loanId: 'loan-1',
        loanNumber: 101,
        clientId: 1,
        clientName: 'Ana Pérez',
        phone: '8095550101',
        balance: '5000',
        oldest_due: '2026-05-14',
        overdue_amount: '1750',
        overdue_installments: 2,
        broken_promises: 1,
        last_contact_at: new Date('2026-06-03T00:00:00.000Z'),
      },
    ]);

    await expect(service.collectionPriorities(adminScope)).resolves.toEqual([
      expect.objectContaining({
        loanId: 'loan-1',
        loanNumber: 101,
        clientName: 'Ana Pérez',
        overdueAmount: 1750,
        daysOverdue: 35,
        score: 80,
        level: 'URGENT',
        suggestedAction: 'Contactar por promesa incumplida',
      }),
    ]);
  });

  it('returns all six overdue aging buckets with real aggregated amounts', async () => {
    jest.mocked(prisma.$queryRaw).mockResolvedValue([
      { bucket: 0, amount: '250.50', count: 2 },
      { bucket: 5, amount: '18000', count: 1 },
    ]);

    await expect(service.overdueAging(adminScope)).resolves.toEqual([
      { label: '1-15 días', amount: 250.5, count: 2 },
      { label: '16-30 días', amount: 0, count: 0 },
      { label: '31-60 días', amount: 0, count: 0 },
      { label: '61-90 días', amount: 0, count: 0 },
      { label: '91-180 días', amount: 0, count: 0 },
      { label: '+180 días', amount: 18000, count: 1 },
    ]);
  });

  it('binds the six-month cutoff in the monthly collections query', async () => {
    jest.mocked(prisma.$queryRaw).mockResolvedValue([]);

    await service.monthlyCollections(adminScope);

    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(jest.mocked(prisma.$queryRaw).mock.calls[0]).toHaveLength(3);
    expect(jest.mocked(prisma.$queryRaw).mock.calls[0][1]).toBeInstanceOf(Date);
  });

  it('aggregates monthly collections by allocation without duplicating scheduled amounts', async () => {
    jest
      .mocked(prisma.$queryRaw)
      .mockResolvedValue([{ month: '2026-06-01', collected: '1200.50', expected: '2000' }]);

    await expect(service.monthlyCollections(adminScope)).resolves.toEqual([
      { month: 'jun', collected: 1200.5, expected: 2000 },
    ]);

    const queryParts = jest.mocked(prisma.$queryRaw).mock.calls[0][0] as TemplateStringsArray;
    const queryText = Array.from(queryParts).join(' ');
    expect(queryText).toContain('schedule_totals');
    expect(queryText).toContain('SUM(pa.amount)');
    expect(queryText).not.toContain('SUM(p.amount)');
  });

  it('groups portfolio by calculated collection status', async () => {
    jest.mocked(prisma.$queryRaw).mockResolvedValue([
      { status: 'CURRENT', count: 5, balance: 5000, principal: 6000 },
      { status: 'LATE', count: 3, balance: 3000, principal: 4000 },
    ]);

    await expect(service.portfolioByStatus(adminScope)).resolves.toEqual([
      { status: 'CURRENT', count: 5, balance: 5000, principal: 6000 },
      { status: 'LATE', count: 3, balance: 3000, principal: 4000 },
    ]);

    const queryParts = jest.mocked(prisma.$queryRaw).mock.calls[0][0] as TemplateStringsArray;
    const queryText = Array.from(queryParts).join(' ');
    expect(queryText).toContain('oldest_unpaid');
    expect(queryText).toContain("ELSE 'LATE'");
    expect(queryText).toContain('grace_days');
  });

  it('maps daily income allocations into chart values', async () => {
    jest.mocked(prisma.$queryRaw).mockResolvedValue([
      {
        date: new Date('2026-06-18T00:00:00.000Z'),
        capital: '1200.50',
        interest: '300.25',
        lateFee: '75',
      },
    ]);

    await expect(service.dailyIncome(adminScope)).resolves.toEqual([
      {
        date: '2026-06-18',
        label: '18/06',
        capital: 1200.5,
        interest: 300.25,
        lateFee: 75,
      },
    ]);
  });

  it('accepts PostgreSQL date strings returned by the driver', async () => {
    jest.mocked(prisma.$queryRaw).mockResolvedValue([
      {
        date: '2026-06-18',
        capital: '100',
        interest: '20',
        lateFee: '5',
      },
    ]);

    await expect(service.dailyIncome(adminScope)).resolves.toEqual([
      {
        date: '2026-06-18',
        label: '18/06',
        capital: 100,
        interest: 20,
        lateFee: 5,
      },
    ]);
  });

  it('counts active loans from the portfolio aggregate and calculates overdue dates', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-06-18T02:00:00Z'));
    jest.mocked(prisma.loan.count).mockResolvedValue(2);
    jest.mocked(prisma.client.count).mockResolvedValue(3);
    jest.mocked(prisma.payment.aggregate).mockResolvedValue({ _sum: { amount: 0 } } as never);
    jest.mocked(prisma.loan.aggregate).mockResolvedValue({
      _sum: { balance: 40, principal: 50, totalAmount: 80 },
      _count: 4,
    } as never);
    await expect(service.dashboard(adminScope)).resolves.toEqual(
      expect.objectContaining({ activeLoans: 4, overdueLoans: 2, totalContracted: 80 }),
    );
    expect(prisma.loan.count).toHaveBeenCalledTimes(1);
    expect(prisma.loan.count).toHaveBeenCalledWith({
      where: {
        status: 'ACTIVE',
        schedule: {
          some: {
            status: { in: ['PENDING', 'PARTIAL', 'OVERDUE'] },
            dueDate: { lt: new Date('2026-06-10T00:00:00Z') },
          },
        },
      },
    });
  });

  it('ignores loans whose overdue schedule disappeared during the read', async () => {
    jest.mocked(prisma.$queryRaw).mockResolvedValue([]);
    await expect(service.collectionPriorities(adminScope)).resolves.toEqual([]);
  });

  it('keeps Sunday in the week that started on the previous Monday', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-06-21T12:00:00Z'));
    jest.mocked(prisma.$queryRaw).mockResolvedValue([]);
    await service.weeklyMovement(adminScope);
    const parameters = jest.mocked(prisma.$queryRaw).mock.calls[0];
    expect(
      parameters.some(
        (value) => value instanceof Date && value.getDay() === 1 && value.getDate() === 15,
      ),
    ).toBe(true);
  });

  it('uses a UTC calendar-day window for today payments', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-06-18T12:34:56.789Z'));
    jest.mocked(prisma.loan.count).mockResolvedValue(0);
    jest.mocked(prisma.client.count).mockResolvedValue(0);
    jest.mocked(prisma.payment.aggregate).mockResolvedValue({ _sum: { amount: 0 } } as never);
    jest
      .mocked(prisma.loan.aggregate)
      .mockResolvedValue({ _sum: { balance: 0, principal: 0 }, _count: 0 } as never);

    await service.dashboard(adminScope);

    expect(prisma.payment.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          paymentDate: {
            gte: new Date('2026-06-18T00:00:00.000Z'),
            lt: new Date('2026-06-19T00:00:00.000Z'),
          },
        },
      }),
    );
  });

  it('aggregates collector totals in one grouped payment query', async () => {
    jest.mocked(prisma.user.findMany).mockResolvedValue([
      { id: 'collector-1', name: 'Ana', _count: { receivedPayments: 3 } },
      { id: 'collector-2', name: 'Luis', _count: { receivedPayments: 1 } },
    ] as never);
    jest.mocked(prisma.payment.groupBy).mockResolvedValue([
      { receivedById: 'collector-1', _sum: { amount: 1500 } },
      { receivedById: 'collector-2', _sum: { amount: 400 } },
    ] as never);

    await expect(service.collectorPerformance(adminScope)).resolves.toEqual([
      { id: 'collector-1', name: 'Ana', paymentsCount: 3, totalCollected: 1500 },
      { id: 'collector-2', name: 'Luis', paymentsCount: 1, totalCollected: 400 },
    ]);

    expect(prisma.payment.groupBy).toHaveBeenCalledTimes(1);
    expect(prisma.payment.aggregate).not.toHaveBeenCalled();
  });

  it('skips payment aggregation when there are no active collectors', async () => {
    jest.mocked(prisma.user.findMany).mockResolvedValue([] as never);

    await expect(service.collectorPerformance(adminScope)).resolves.toEqual([]);

    expect(prisma.payment.groupBy).not.toHaveBeenCalled();
  });

  it('aggregates weekly movement without per-day lateral scans', async () => {
    jest.mocked(prisma.$queryRaw).mockResolvedValue([]);

    await service.weeklyMovement(adminScope);

    const queryParts = jest.mocked(prisma.$queryRaw).mock.calls[0][0] as TemplateStringsArray;
    const queryText = Array.from(queryParts).join(' ');
    expect(queryText).toContain('EXTRACT(ISODOW FROM start_date)');
    expect(queryText).toContain('EXTRACT(ISODOW FROM end_date)');
    expect(queryText).not.toContain('LATERAL');
    expect(queryText).not.toContain('TO_CHAR');
  });

  it('counts overdue loans and investment periods for admins using the Dominican business day', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-16T03:00:00.000Z'));
    jest.mocked(prisma.$queryRaw).mockResolvedValue([{ count: 2 }]);
    const investment = {
      id: 'investment-overdue',
      capital: 10000,
      rate: 10,
      monthlyPayment: 1000,
      startDate: new Date('2026-11-11T12:00:00.000Z'),
      movements: [],
      payments: [],
    };
    jest.mocked(prisma.investorInvestment.findMany).mockResolvedValue([
      investment,
      { ...investment, id: 'investment-grace', startDate: new Date('2026-11-12T12:00:00Z') },
      {
        ...investment,
        id: 'investment-paid',
        payments: [{ id: 'payment', periodMonth: 12, periodYear: 2026, amount: 1000 }],
      },
    ] as never);

    await expect(service.collectionCount(adminScope)).resolves.toEqual({
      overdueLoansCount: 2,
      overdueInvestmentsCount: 1,
      overdueTotalCount: 3,
    });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    const [strings, today, graceDays, scopeSql] = jest.mocked(prisma.$queryRaw).mock.calls[0];
    const sql = Array.from(strings as TemplateStringsArray).join(' ');
    expect(sql).toContain('COUNT(DISTINCT l.id)');
    expect(sql).toContain("l.status = 'ACTIVE'");
    expect(sql).toContain('l.balance > 0');
    expect(sql).toContain("ps.status NOT IN ('PAID'::\"ScheduleStatus\", 'CANCELLED'");
    expect(sql).toContain('ps.due_date::date < (');
    expect(today).toBe('2026-12-15');
    expect(graceDays).toBe(7);
    expect(scopeSql).toBe('');
    expect(prisma.loan.findMany).not.toHaveBeenCalled();
    expect(prisma.investorInvestment.findMany).toHaveBeenCalledWith({
      where: { status: 'ACTIVE', capital: { gt: 0 } },
      select: {
        id: true,
        capital: true,
        rate: true,
        monthlyPayment: true,
        startDate: true,
        movements: { select: { type: true, amount: true, movementDate: true } },
        payments: {
          select: {
            id: true,
            receiptNumber: true,
            periodMonth: true,
            periodYear: true,
            amount: true,
          },
        },
      },
    });
  });

  it.each([{ portfolioIds: ['portfolio-1'] }, { portfolioIds: [] }])(
    'limits collection counts to collector visibility with portfolios %j and skips investments',
    async ({ portfolioIds }) => {
      jest.mocked(prisma.$queryRaw).mockResolvedValue([{ count: 1 }]);
      const scope: PortfolioScope = { userId: 'collector-1', isAdmin: false, portfolioIds };

      await expect(service.collectionCount(scope)).resolves.toEqual({
        overdueLoansCount: 1,
        overdueInvestmentsCount: 0,
        overdueTotalCount: 1,
      });
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
      const scopeSql = jest.mocked(prisma.$queryRaw).mock.calls[0][3] as unknown as {
        strings: string[];
        values: Array<{ strings: string[]; values: unknown[] }>;
      };
      expect(scopeSql.strings.join(' ')).toContain('AND');
      const visibility = scopeSql.values[0];
      expect(visibility.strings.join(' ')).toContain('l.created_by =');
      expect(visibility.values).toContain('collector-1');
      if (portfolioIds.length) {
        expect(visibility.strings.join(' ')).toContain('l.portfolio_id IN');
        expect(visibility.values).toContain('portfolio-1');
      } else {
        expect(visibility.strings.join(' ')).not.toContain('l.portfolio_id IN');
      }
      expect(prisma.investorInvestment.findMany).not.toHaveBeenCalled();
      expect(prisma.loan.findMany).not.toHaveBeenCalled();
    },
  );

  it('falls back to loan term when collection center has no schedule counts or relevant rows', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-15T15:00:00.000Z'));
    mockCollectionCenterQueries([
      {
        id: 'loan-promise',
        loanNumber: 1,
        balance: 10000,
        paymentFreq: 'MONTHLY',
        term: 12,
        portfolio: null,
        client: {
          id: 1,
          firstName: 'Ana',
          lastName: 'Pérez',
          phone: null,
          collectionInteractions: [],
        },
        schedule: [],
        paymentPromises: [
          {
            id: 'promise',
            amount: 1000,
            fulfilledAmount: 0,
            dueDate: new Date('2026-12-15T00:00:00Z'),
            status: 'PENDING',
          },
        ],
      },
    ]);
    jest.mocked(prisma.investorInvestment.findMany).mockResolvedValue([]);

    const center = await service.collectionCenter(adminScope);

    expect(center.queue).toHaveLength(1);
    expect(center.queue[0]).toEqual(
      expect.objectContaining({ paidInstallments: 0, totalInstallments: 12 }),
    );
  });

  it('builds collection center weekly strip, grouped queue, summary, and early alerts', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-15T15:00:00.000Z'));
    mockCollectionCenterQueries(
      [
        {
          id: 'loan-high',
          loanNumber: 1051,
          balance: 50000,
          paymentFreq: 'WEEKLY',
          term: 12,
          portfolio: { name: 'Ruta Norte' },
          client: {
            id: 1,
            firstName: 'Juan',
            lastName: 'Mejía',
            phone: '8095550101',
            collectionInteractions: [],
          },
          schedule: [
            {
              id: 's-1',
              dueDate: new Date('2026-11-15T00:00:00.000Z'),
              amount: 5000,
              paidAmount: 0,
              status: 'OVERDUE',
            },
          ],
          paymentPromises: [],
        },
        {
          id: 'loan-upcoming',
          loanNumber: 1048,
          balance: 20000,
          paymentFreq: 'BIWEEKLY',
          term: 10,
          portfolio: { name: 'Ruta Este' },
          client: {
            id: 2,
            firstName: 'Ana',
            lastName: 'Tavárez',
            phone: '8095550102',
            payrollDay: '25',
            cards: [{ id: 'card-1' }],
            collectionInteractions: [
              {
                createdAt: new Date('2026-12-15T13:00:00.000Z'),
                notes: 'Llamada',
                result: 'CONTACTED',
                channel: 'PHONE',
              },
            ],
          },
          schedule: [
            {
              id: 's-2',
              dueDate: new Date('2026-12-15T00:00:00.000Z'),
              amount: 3000,
              paidAmount: 0,
              status: 'PENDING',
            },
          ],
          paymentPromises: [],
        },
      ],
      {
        'loan-high': { paid: 4, total: 12 },
        'loan-upcoming': { paid: 2, total: 10 },
      },
    );
    jest.mocked(prisma.investorInvestment.findMany).mockResolvedValue([] as never);

    const center = await service.collectionCenter(adminScope);

    expect(prisma.loan.findMany).not.toHaveBeenCalled();
    expect(prisma.investorInvestment.findMany).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(4);
    const sql = jest
      .mocked(prisma.$queryRaw)
      .mock.calls.map(([strings]) => Array.from(strings as TemplateStringsArray).join(' '));
    expect(sql[0]).toContain('LEFT JOIN LATERAL');
    expect(sql[1]).toContain('FROM payment_schedule');
    expect(sql[2]).toContain('FROM payment_promises');
    expect(sql[3]).toContain('FROM investor_investments');

    expect(center.weekDays).toHaveLength(7);
    expect(center.queue).toHaveLength(2);
    expect(center.queue[0]).toEqual(
      expect.objectContaining({
        loanId: 'loan-high',
        hasCard: false,
        payrollDay: null,
        lastContactAt: null,
        lastContactDaysAgo: null,
        lastContactResult: null,
        lastContactChannel: null,
        lastContactNote: null,
        group: 'HIGH',
        daysOverdue: 30,
        amount: 5000,
        paidInstallments: 4,
        totalInstallments: 12,
      }),
    );
    expect(center.queue[1]).toEqual(
      expect.objectContaining({
        loanId: 'loan-upcoming',
        hasCard: true,
        payrollDay: '25',
        lastContactAt: '2026-12-15T13:00:00.000Z',
        lastContactDaysAgo: 0,
        lastContactResult: 'CONTACTED',
        lastContactChannel: 'PHONE',
        lastContactNote: 'Llamada',
        group: 'UPCOMING',
        managedToday: true,
        amount: 3000,
        paidInstallments: 2,
        totalInstallments: 10,
      }),
    );
    expect(center.summary).toEqual(
      expect.objectContaining({
        totalQueue: 2,
        managedCount: 1,
        queueAmount: 8000,
        urgentCount: 1,
        overdueTotalCount: 1,
      }),
    );
  });

  it('respects the 7-day grace period in collectionCenter (day 3 is pending, day 8 is overdue)', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-15T15:00:00.000Z'));
    mockCollectionCenterQueries(
      [
        {
          id: 'loan-pending-grace',
          loanNumber: 2001,
          balance: 15000,
          paymentFreq: 'WEEKLY',
          term: 10,
          portfolio: { name: 'Ruta Norte' },
          client: {
            id: 10,
            firstName: 'Carlos',
            lastName: 'Díaz',
            phone: '8095550110',
            collectionInteractions: [],
          },
          schedule: [
            {
              id: 's-grace',
              dueDate: new Date('2026-12-12T00:00:00.000Z'), // 3 days ago -> PENDING
              amount: 2500,
              paidAmount: 500,
              status: 'PARTIAL',
            },
            {
              id: 's-future-partial',
              dueDate: new Date('2026-12-20T00:00:00.000Z'), // future -> NOT in dueAmount
              amount: 2500,
              paidAmount: 1000,
              status: 'PARTIAL',
            },
          ],
          paymentPromises: [],
        },
        {
          id: 'loan-overdue-day8',
          loanNumber: 2002,
          balance: 20000,
          paymentFreq: 'WEEKLY',
          term: 10,
          portfolio: { name: 'Ruta Sur' },
          client: {
            id: 11,
            firstName: 'María',
            lastName: 'López',
            phone: '8095550111',
            collectionInteractions: [],
          },
          schedule: [
            {
              id: 's-day8',
              dueDate: new Date('2026-12-07T00:00:00.000Z'), // 8 days ago -> LATE
              amount: 3000,
              paidAmount: 0,
              status: 'PENDING',
            },
          ],
          paymentPromises: [],
        },
      ],
      {
        'loan-pending-grace': { paid: 1, total: 10 },
        'loan-overdue-day8': { paid: 2, total: 10 },
      },
    );
    jest.mocked(prisma.investorInvestment.findMany).mockResolvedValue([] as never);

    const center = await service.collectionCenter(adminScope);

    const pendingItem = center.queue.find((item) => item.loanId === 'loan-pending-grace');
    const overdueItem = center.queue.find((item) => item.loanId === 'loan-overdue-day8');
    expect(pendingItem).toEqual(
      expect.objectContaining({
        group: 'UPCOMING',
        daysOverdue: 0,
        amount: 2000, // remaining balance of s-grace only, NOT s-future-partial
        overdueInstallments: 0,
      }),
    );
    expect(overdueItem).toEqual(
      expect.objectContaining({
        group: 'PROMISE_SHORT',
        daysOverdue: 8,
        amount: 3000,
        overdueInstallments: 1,
      }),
    );
    expect(center.summary.overdueTotalCount).toBe(1);
    expect(center.summary.queueAmount).toBe(5000);
  });

  it('filters collectionPriorities by the 7-day grace cutoff', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-06-18T12:00:00.000Z'));
    jest.mocked(prisma.$queryRaw).mockResolvedValue([
      {
        loanId: 'loan-day8',
        loanNumber: 302,
        clientId: 2,
        clientName: 'Fuera Gracia',
        phone: '8095550102',
        balance: '8000',
        oldest_due: '2026-06-10',
        overdue_amount: '1800',
        overdue_installments: 2,
        broken_promises: 0,
        last_contact_at: null,
      },
    ]);

    const result = await service.collectionPriorities(adminScope);
    const parameters = jest.mocked(prisma.$queryRaw).mock.calls[0];
    const query = Array.from(parameters[0] as TemplateStringsArray).join(' ');
    expect(parameters).toContainEqual(new Date('2026-06-11T00:00:00.000Z'));
    expect(query).toContain('HAVING MIN(ps.due_date) <');
    expect(query).toContain('LIMIT 25');
    expect(query).toContain('SUM(GREATEST(0, ps.amount - COALESCE(ps."paidAmount", 0)))');
    expect(query).toContain('MAX(ci.created_at)');
    expect(prisma.loan.findMany).not.toHaveBeenCalled();
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual(
      expect.objectContaining({
        loanId: 'loan-day8',
        daysOverdue: 8,
        overdueAmount: 1800,
      }),
    );
  });

  it('scopes SQL candidates for collectors and returns only the five highest priority loans', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-06-18T12:00:00Z'));
    const scope: PortfolioScope = {
      userId: 'collector',
      isAdmin: false,
      portfolioIds: ['portfolio-1'],
    };
    jest.mocked(prisma.$queryRaw).mockResolvedValue(
      Array.from({ length: 7 }, (_, i) => ({
        loanId: `loan-${i}`,
        loanNumber: i,
        clientId: i,
        clientName: `Client ${i}`,
        phone: '',
        balance: '1000',
        oldest_due: `2026-05-${String(10 + i).padStart(2, '0')}`,
        overdue_amount: '100',
        overdue_installments: 1,
        broken_promises: 0,
        last_contact_at: null,
      })),
    );
    const result = await service.collectionPriorities(scope);
    expect(result.map((loan) => loan.loanId)).toEqual([
      'loan-0',
      'loan-1',
      'loan-2',
      'loan-3',
      'loan-4',
    ]);
    const parameters = jest.mocked(prisma.$queryRaw).mock.calls[0];
    expect(parameters.some((value) => JSON.stringify(value).includes('portfolio-1'))).toBe(true);
    expect(prisma.loan.findMany).not.toHaveBeenCalled();
  });

  describe('homeBundle', () => {
    it.each([
      { canViewInvestors: false, canViewAudit: false },
      { canViewInvestors: true, canViewAudit: false },
      { canViewInvestors: false, canViewAudit: true },
      { canViewInvestors: true, canViewAudit: true },
    ])('separates all-portfolio visibility from investor and audit access: %j', async (flags) => {
      const audit = { findAll: jest.fn().mockResolvedValue([{ id: 'audit-1' }]) };
      const bundled = new ReportsService(undefined, audit as unknown as AuditService);
      jest.spyOn(bundled, 'overview').mockResolvedValue({} as never);
      const investors = jest
        .spyOn(bundled as any, 'homeInvestorsSummary')
        .mockResolvedValue({ summary: { activeCount: 2 }, overdueInvestmentsCount: 1 });
      jest.mocked(prisma.loanRequest.count).mockResolvedValue(3);
      jest.mocked(prisma.$queryRaw).mockResolvedValue([{ count: 2 }]);
      const result = await bundled.homeBundle(
        { userId: 'office', isAdmin: false, unrestricted: true, portfolioIds: [], ...flags },
        '2026-12-27',
      );
      expect(result.investorsSummary).toEqual(flags.canViewInvestors ? { activeCount: 2 } : null);
      expect(result.audit).toEqual(flags.canViewAudit ? [{ id: 'audit-1' }] : []);
      expect(investors).toHaveBeenCalledTimes(flags.canViewInvestors ? 1 : 0);
      expect(audit.findAll).toHaveBeenCalledTimes(flags.canViewAudit ? 1 : 0);
      expect(prisma.loanRequest.count).toHaveBeenCalledWith({ where: { status: 'PENDING' } });
    });

    it('returns compact admin summaries, all totals, cash and six audit entries', async () => {
      jest.spyOn(service, 'overview').mockResolvedValue({ dashboard: {} } as never);
      const cash = {
        findDay: jest.fn().mockResolvedValue({ balance: 100 }),
        findWeek: jest.fn().mockResolvedValue({ days: [] }),
      };
      const audit = { findAll: jest.fn().mockResolvedValue([{ id: 'audit-1' }]) };
      const bundled = new ReportsService(
        cash as unknown as CashService,
        audit as unknown as AuditService,
      );
      jest.spyOn(bundled, 'overview').mockImplementation((scope) => service.overview(scope));
      jest.mocked(prisma.loanRequest.count).mockResolvedValue(4);
      jest.mocked(prisma.$queryRaw).mockResolvedValue([{ count: 2 }]);
      jest.mocked(prisma.investor.findMany).mockResolvedValue(
        Array.from({ length: 4 }, (_, i) => ({
          id: `investor-${i}`,
          name: `Investor ${i}`,
          status: 'ACTIVE',
          investments: [
            {
              id: `investment-${i}`,
              capital: 10000,
              monthlyPayment: 1000,
              rate: 10,
              status: 'ACTIVE',
              startDate: new Date('2026-11-15T12:00:00Z'),
              createdAt: new Date('2026-11-15T12:00:00Z'),
              payments: [],
              movements: [],
              scheduledWithdrawalDate: new Date('2026-12-28T00:00:00Z'),
              scheduledWithdrawalAmount: 5000,
            },
          ],
        })) as never,
      );

      const result = await bundled.homeBundle(adminScope, '2026-12-27');
      expect(result).toEqual(
        expect.objectContaining({
          date: '2026-12-27',
          cash: { balance: 100 },
          cashWeek: { days: [] },
          audit: [{ id: 'audit-1' }],
          requestsCount: 4,
        }),
      );
      expect(result.investorsSummary).toEqual(
        expect.objectContaining({
          activeCount: 4,
          pendingCount: 4,
          totalCapital: 40000,
          monthlyObligation: 4000,
          pendingAmount: 4000,
          weightedRate: 10,
          scheduledWithdrawalsCount: 4,
          scheduledWithdrawalsTotal: 20000,
        }),
      );
      expect(result.investorsSummary?.pending).toHaveLength(3);
      expect(result.investorsSummary?.pending[0].investor).toEqual({
        id: 'investor-0',
        name: 'Investor 0',
      });
      expect(result.investorsSummary?.upcoming[0]).toEqual(
        expect.objectContaining({ nextDueDate: '2027-01-15', daysUntilDue: 19 }),
      );
      expect(result.investorsSummary?.scheduledWithdrawals).toHaveLength(3);
      expect(result.investorsSummary?.scheduledWithdrawals[0].timing.shortDateLabel).toBe('28 dic');
      expect(audit.findAll).toHaveBeenCalledWith(undefined, undefined, 6);
      expect(cash.findDay).toHaveBeenCalledWith('2026-12-27');
      expect(prisma.loanRequest.count).toHaveBeenCalledWith({ where: { status: 'PENDING' } });
      expect(result.collectionCount).toEqual({
        overdueLoansCount: 2,
        overdueInvestmentsCount: 4,
        overdueTotalCount: 6,
      });
      expect(prisma.investorInvestment.findMany).not.toHaveBeenCalled();
      const selection = jest.mocked(prisma.investor.findMany).mock.calls[0][0];
      expect(JSON.stringify(selection)).not.toMatch(/notes|email|phone|cedula|photo|bank/);
    });

    it.each([{ portfolioIds: [] }, { portfolioIds: ['portfolio-1'] }])(
      'keeps collector scope with portfolios %j and omits privileged data',
      async ({ portfolioIds }) => {
        jest.useFakeTimers().setSystemTime(new Date('2026-12-28T02:00:00Z'));
        jest.spyOn(service, 'overview').mockResolvedValue({} as never);
        jest.spyOn(service, 'collectionCount').mockResolvedValue({
          overdueLoansCount: 1,
          overdueInvestmentsCount: 0,
          overdueTotalCount: 1,
        });
        jest.mocked(prisma.loanRequest.count).mockResolvedValue(2);
        const scope: PortfolioScope = { userId: 'collector', isAdmin: false, portfolioIds };
        const result = await service.homeBundle(scope, 'invalid');
        expect(result).toEqual(
          expect.objectContaining({
            date: '2026-12-27',
            investorsSummary: null,
            audit: [],
            cash: null,
            cashWeek: null,
            requestsCount: 2,
          }),
        );
        expect(prisma.investor.findMany).not.toHaveBeenCalled();
        expect(prisma.loanRequest.count).toHaveBeenCalledWith({
          where: {
            status: 'PENDING',
            OR: [
              { createdById: 'collector' },
              {
                client: {
                  is: {
                    OR: [
                      { loans: { some: { portfolioId: { in: portfolioIds } } } },
                      { createdById: 'collector' },
                    ],
                  },
                },
              },
            ],
          },
        });
      },
    );

    it('uses the Dominican creation date for legacy investments without a start date', async () => {
      jest.spyOn(service, 'overview').mockResolvedValue({} as never);
      jest.mocked(prisma.$queryRaw).mockResolvedValue([{ count: 0 }]);
      jest.mocked(prisma.loanRequest.count).mockResolvedValue(0);
      jest.mocked(prisma.investor.findMany).mockResolvedValue([
        {
          id: 'legacy',
          name: 'Legacy',
          status: 'ACTIVE',
          investments: [
            {
              id: 'investment-legacy',
              capital: 10000,
              monthlyPayment: 1000,
              rate: 10,
              startDate: null,
              createdAt: new Date('2026-11-16T02:00:00Z'),
              movements: [],
              payments: [],
              scheduledWithdrawalDate: null,
            },
          ],
        },
        { id: 'closed', name: 'Closed', status: 'CLOSED', investments: [] },
      ] as never);
      const result = await service.homeBundle(adminScope, '2026-12-15');
      expect(result.investorsSummary).toEqual(
        expect.objectContaining({ activeCount: 1, pendingAmount: 1000, pendingCount: 1 }),
      );
      expect(result.investorsSummary?.upcoming[0]).toEqual(
        expect.objectContaining({ nextDueDate: '2026-12-15', daysUntilDue: 0 }),
      );
    });

    it('propagates section failures instead of returning misleading totals', async () => {
      jest.spyOn(service, 'overview').mockRejectedValue(new Error('database unavailable'));
      await expect(service.homeBundle(adminScope)).rejects.toThrow('database unavailable');
      expect(prisma.loanRequest.count).not.toHaveBeenCalled();
    });
  });

  describe('profitLoss', () => {
    it('summarizes collected income, investor payouts, operating expenses and net profit', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-15T15:00:00.000Z'));
      jest
        .mocked(prisma.$queryRaw)
        .mockResolvedValueOnce([
          {
            interestCollected: '1500.50',
            lateFeesCollected: '75.25',
            closingFeesCollected: '200',
            otherCashIncome: '100',
            investorInterestPaid: '400',
            operatingExpensesTotal: '300.75',
          },
        ])
        .mockResolvedValueOnce([
          { category: 'Renta', amount: '200.50' },
          { category: 'Servicios', amount: '100.25' },
        ]);

      const result = await service.profitLoss(adminScope);

      expect(result).toEqual({
        from: '2026-12-01',
        to: '2026-12-15',
        income: {
          interestCollected: 1500.5,
          lateFeesCollected: 75.25,
          closingFeesCollected: 200,
          otherCashIncome: 100,
          totalIncome: 1875.75,
        },
        expenses: {
          investorInterestPaid: 400,
          operatingExpensesTotal: 300.75,
          operatingByCategory: [
            { category: 'Renta', amount: 200.5 },
            { category: 'Servicios', amount: 100.25 },
          ],
          totalExpenses: 700.75,
        },
        netProfit: 1175,
        netMarginPct: 62.64,
      });
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
      const sqlText = Array.from(
        jest.mocked(prisma.$queryRaw).mock.calls[0][0] as TemplateStringsArray,
      ).join(' ');
      expect(sqlText).toContain('payment_allocations');
      expect(sqlText).toContain('cash_movements');
      expect(sqlText).toContain('closing_fee_amount');
      expect(sqlText).toContain('affects_balance');
      expect(sqlText).toContain('transfer_group_id IS NULL');
    });

    it('scopes loan income queries for collectors', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-15T15:00:00.000Z'));
      jest.mocked(prisma.$queryRaw).mockResolvedValueOnce([]).mockResolvedValueOnce([]);
      const scope: PortfolioScope = {
        userId: 'collector-1',
        isAdmin: false,
        portfolioIds: ['portfolio-1'],
      };

      const result = await service.profitLoss(scope, '2026-12-01', '2026-12-15');

      expect(result.netProfit).toBe(0);
      expect(result.netMarginPct).toBe(0);
      const firstCall = jest.mocked(prisma.$queryRaw).mock.calls[0];
      expect(firstCall.some((value) => JSON.stringify(value).includes('portfolio-1'))).toBe(true);
    });

    it('rejects invalid or reversed date ranges', async () => {
      await expect(service.profitLoss(adminScope, '2026-12-31', '2026-12-01')).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.profitLoss(adminScope, '2026-02-30', '2026-03-01')).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.$queryRaw).not.toHaveBeenCalled();
    });
  });

  describe('cashFlowProjection', () => {
    it('projects scheduled inflows, investor payouts, overdue backlog and daily net cash flow', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-15T15:00:00.000Z'));
      jest
        .mocked(prisma.$queryRaw)
        .mockResolvedValueOnce([
          { date: '2026-12-15', expectedInflow: '1000.50' },
          { date: '2026-12-16', expectedInflow: '500' },
        ])
        .mockResolvedValueOnce([{ overdueBacklog: '300.25' }]);
      jest.mocked(prisma.investorInvestment.findMany).mockResolvedValue([
        {
          id: 'investment-1',
          monthlyPayment: '200',
          startDate: new Date('2026-11-15T00:00:00.000Z'),
        },
      ] as never);

      const result = await service.cashFlowProjection(adminScope, '7');

      expect(result).toEqual({
        overdueBacklog: 300.25,
        totalExpectedInflow: 1500.5,
        totalExpectedInvestorOutflow: 200,
        netProjected: 1300.5,
        days: [
          {
            date: '2026-12-15',
            expectedInflow: 1000.5,
            expectedInvestorOutflow: 200,
            net: 800.5,
          },
          {
            date: '2026-12-16',
            expectedInflow: 500,
            expectedInvestorOutflow: 0,
            net: 500,
          },
          {
            date: '2026-12-17',
            expectedInflow: 0,
            expectedInvestorOutflow: 0,
            net: 0,
          },
          {
            date: '2026-12-18',
            expectedInflow: 0,
            expectedInvestorOutflow: 0,
            net: 0,
          },
          {
            date: '2026-12-19',
            expectedInflow: 0,
            expectedInvestorOutflow: 0,
            net: 0,
          },
          {
            date: '2026-12-20',
            expectedInflow: 0,
            expectedInvestorOutflow: 0,
            net: 0,
          },
          {
            date: '2026-12-21',
            expectedInflow: 0,
            expectedInvestorOutflow: 0,
            net: 0,
          },
        ],
      });

      const sqlText = Array.from(
        jest.mocked(prisma.$queryRaw).mock.calls[0][0] as TemplateStringsArray,
      ).join(' ');
      expect(sqlText).toContain('payment_schedule');
      expect(sqlText).toContain('"paidAmount"');
      expect(sqlText).not.toContain('paid_amount');
      expect(sqlText).toContain('\'ACTIVE\'::"LoanStatus"');
      expect(sqlText).toContain('OVERDUE');
    });

    it('defaults to 30 days and clamps projection windows between 7 and 90 days', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-15T15:00:00.000Z'));
      jest.mocked(prisma.investorInvestment.findMany).mockResolvedValue([] as never);
      jest.mocked(prisma.$queryRaw).mockResolvedValue([]);

      const defaultResult = await service.cashFlowProjection(adminScope);
      expect(defaultResult.days).toHaveLength(30);

      jest.mocked(prisma.$queryRaw).mockResolvedValue([]);
      const shortResult = await service.cashFlowProjection(adminScope, 1);
      expect(shortResult.days).toHaveLength(7);

      jest.mocked(prisma.$queryRaw).mockResolvedValue([]);
      const longResult = await service.cashFlowProjection(adminScope, 999);
      expect(longResult.days).toHaveLength(90);
    });

    it('does not include investor payouts for collector scope', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-15T15:00:00.000Z'));
      jest.mocked(prisma.$queryRaw).mockResolvedValue([]);
      const scope: PortfolioScope = {
        userId: 'collector-1',
        isAdmin: false,
        portfolioIds: ['portfolio-1'],
      };

      const result = await service.cashFlowProjection(scope, 7);

      expect(prisma.investorInvestment.findMany).not.toHaveBeenCalled();
      expect(result.totalExpectedInvestorOutflow).toBe(0);
      const firstCall = jest.mocked(prisma.$queryRaw).mock.calls[0];
      expect(firstCall.some((value) => JSON.stringify(value).includes('portfolio-1'))).toBe(true);
    });
  });

  describe('collectorSettlement', () => {
    it('groups each collector payments by method and estimates commission', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-15T15:00:00.000Z'));
      jest.mocked(prisma.user.findMany).mockResolvedValue([
        { id: 'collector-1', name: 'Ana', role: 'COLLECTOR', commissionRate: '5.00' },
        { id: 'collector-2', name: 'Luis', role: 'COLLECTOR', commissionRate: null },
      ] as never);
      jest.mocked(prisma.payment.findMany).mockResolvedValue([
        {
          id: 'pay-1',
          loanId: 'loan-1',
          clientId: 1,
          amount: '1000',
          paymentDate: new Date('2026-12-15T13:00:00.000Z'),
          paymentMethod: 'CASH',
          reference: 'R1',
          receivedById: 'collector-1',
          loan: { loanNumber: 101 },
          client: { firstName: 'Juan', lastName: 'Pérez' },
        },
        {
          id: 'pay-2',
          loanId: 'loan-1',
          clientId: 1,
          amount: '500',
          paymentDate: new Date('2026-12-15T14:00:00.000Z'),
          paymentMethod: 'Transferencia',
          reference: 'R2',
          receivedById: 'collector-1',
          loan: { loanNumber: 101 },
          client: { firstName: 'Juan', lastName: 'Pérez' },
        },
        {
          id: 'pay-3',
          loanId: 'loan-2',
          clientId: 2,
          amount: '100',
          paymentDate: new Date('2026-12-15T15:00:00.000Z'),
          paymentMethod: 'Cheque',
          reference: null,
          receivedById: 'collector-1',
          loan: { loanNumber: 102 },
          client: { firstName: 'Ana', lastName: 'Gómez' },
        },
        {
          id: 'pay-4',
          loanId: 'loan-3',
          clientId: 3,
          amount: '200',
          paymentDate: new Date('2026-12-15T16:00:00.000Z'),
          paymentMethod: 'Efectivo',
          reference: 'R4',
          receivedById: 'collector-2',
          loan: { loanNumber: 103 },
          client: { firstName: 'Luis', lastName: 'Díaz' },
        },
      ] as never);

      const result = await service.collectorSettlement(adminScope, '2026-12-15');

      expect(result).toEqual(
        expect.objectContaining({
          date: '2026-12-15',
          totalCollected: 1800,
          cashCollected: 1200,
          transferCollected: 500,
          totalCommissions: 80,
        }),
      );
      expect(result.collectors).toHaveLength(2);
      expect(result.collectors[0]).toEqual(
        expect.objectContaining({
          userId: 'collector-1',
          name: 'Ana',
          commissionRate: 5,
          paymentsCount: 3,
          totalCollected: 1600,
          cashCollected: 1000,
          transferCollected: 500,
          otherCollected: 100,
          estimatedCommission: 80,
        }),
      );
      expect(result.collectors[0].payments).toHaveLength(3);
      expect(result.collectors[0].payments[0]).toEqual(
        expect.objectContaining({
          id: 'pay-1',
          loanNumber: 101,
          clientName: 'Juan Pérez',
          amount: 1000,
          paymentMethod: 'CASH',
        }),
      );
      expect(result.collectors[1]).toEqual(
        expect.objectContaining({
          userId: 'collector-2',
          totalCollected: 200,
          cashCollected: 200,
          estimatedCommission: 0,
        }),
      );
    });

    it('limits collector scope to the authenticated collector only', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-15T15:00:00.000Z'));
      jest
        .mocked(prisma.user.findMany)
        .mockResolvedValue([
          { id: 'collector-1', name: 'Ana', role: 'COLLECTOR', commissionRate: '5.00' },
        ] as never);
      jest.mocked(prisma.payment.findMany).mockResolvedValue([] as never);
      const scope: PortfolioScope = {
        userId: 'collector-1',
        isAdmin: false,
        portfolioIds: ['portfolio-1'],
      };

      const result = await service.collectorSettlement(scope, '2026-12-15');

      expect(prisma.user.findMany).toHaveBeenCalledWith({
        where: { id: 'collector-1' },
        select: { id: true, name: true, role: true, commissionRate: true },
        orderBy: { name: 'asc' },
      });
      expect(prisma.payment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            receivedById: { in: ['collector-1'] },
          }),
        }),
      );
      expect(result.totalCollected).toBe(0);
      expect(result.collectors).toHaveLength(1);
    });

    it('returns an empty report when there are no collectors', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-15T15:00:00.000Z'));
      jest.mocked(prisma.user.findMany).mockResolvedValue([] as never);

      const result = await service.collectorSettlement(adminScope);

      expect(result).toEqual({
        date: '2026-12-15',
        collectors: [],
        totalCollected: 0,
        cashCollected: 0,
        transferCollected: 0,
        totalCommissions: 0,
      });
      expect(prisma.payment.findMany).not.toHaveBeenCalled();
    });
  });
  describe('businessIntelligence', () => {
    beforeEach(() => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-15T15:00:00Z'));
      jest.mocked(prisma.$queryRaw).mockReset().mockResolvedValue([]);
      jest.mocked(prisma.investorInvestment.findMany).mockResolvedValue([]);
    });

    it('projects inclusive 7/15/30-day cash coverage and comparative portfolio/payment-day performance', async () => {
      const findDay = jest
        .fn()
        .mockResolvedValue({ totals: { openingBalance: 1000, balance: 500 } });
      const reports = new ReportsService({ findDay } as unknown as CashService);
      jest
        .mocked(prisma.$queryRaw)
        .mockResolvedValueOnce([
          { date: '2026-12-22', amount: '10000' },
          { date: '2026-12-30', amount: '5000' },
          { date: '2027-01-14', amount: '10000' },
        ])
        .mockResolvedValueOnce([{ scheduled: '10000', collected: '8000' }])
        .mockResolvedValueOnce([
          {
            portfolioId: 'north',
            portfolioName: 'Norte',
            activeLoans: 3,
            totalPrincipal: '30000',
            totalBalance: '25000',
            overdueLoans: 1,
            overdueBalance: '5000',
            avgMonthlyRatePct: '5.5',
          },
          {
            portfolioId: '__none__',
            portfolioName: 'Sin cartera',
            activeLoans: 2,
            totalPrincipal: '10000',
            totalBalance: '8000',
            overdueLoans: 0,
            overdueBalance: '0',
            avgMonthlyRatePct: '4',
          },
        ])
        .mockResolvedValueOnce([
          { portfolioId: 'north', collected30d: '5000', interestCollected30d: '500' },
        ])
        .mockResolvedValueOnce([
          { day: 5, activeLoans: 4, overdueLoans: 1, overdueBalance: '1000' },
          { day: 15, activeLoans: 2, overdueLoans: 1, overdueBalance: '2000' },
          { day: 20, activeLoans: 1, overdueLoans: 1, overdueBalance: '9000' },
          { day: 25, activeLoans: 2, overdueLoans: 1, overdueBalance: '3000' },
        ]);
      jest.mocked(prisma.investorInvestment.findMany).mockResolvedValue([
        {
          capital: 20000,
          rate: 2.5,
          monthlyPayment: 500,
          startDate: new Date('2026-11-20T12:00:00Z'),
          scheduledWithdrawalDate: new Date('2026-12-29T12:00:00Z'),
          scheduledWithdrawalAmount: 20000,
          payments: [],
          movements: [],
        },
      ] as never);

      const result = await reports.businessIntelligence(adminScope);

      expect(findDay).toHaveBeenCalledWith('2026-12-15');
      expect(result.cashAvailable).toBe(1500);
      expect(result.collectionReliabilityFactor).toBe(0.8);
      expect(result.horizons).toEqual([
        {
          days: 7,
          expectedInflows: 10000,
          adjustedInflows: 8000,
          investorInterestDue: 500,
          scheduledWithdrawals: 0,
          totalOutflows: 500,
          projectedCash: 9000,
          netGap: 7500,
          coveragePct: 1900,
          status: 'HEALTHY',
        },
        {
          days: 15,
          expectedInflows: 15000,
          adjustedInflows: 12000,
          investorInterestDue: 500,
          scheduledWithdrawals: 20000,
          totalOutflows: 20500,
          projectedCash: -7000,
          netGap: -8500,
          coveragePct: 66,
          status: 'DEFICIT',
        },
        {
          days: 30,
          expectedInflows: 25000,
          adjustedInflows: 20000,
          investorInterestDue: 500,
          scheduledWithdrawals: 20000,
          totalOutflows: 20500,
          projectedCash: 1000,
          netGap: -500,
          coveragePct: 105,
          status: 'TIGHT',
        },
      ]);
      expect(result.alertHeadline).toContain('Déficit');
      expect(result.idleCashAlert).toEqual({ active: false, idleAmount: 0, message: null });
      expect(result.portfolioPerformance).toEqual([
        {
          portfolioId: 'north',
          portfolioName: 'Norte',
          activeLoans: 3,
          totalPrincipal: 30000,
          totalBalance: 25000,
          overdueLoans: 1,
          overdueBalance: 5000,
          delinquencyRatePct: 33.3,
          avgMonthlyRatePct: 5.5,
          collected30d: 5000,
          interestCollected30d: 500,
        },
        {
          portfolioId: null,
          portfolioName: 'Sin cartera',
          activeLoans: 2,
          totalPrincipal: 10000,
          totalBalance: 8000,
          overdueLoans: 0,
          overdueBalance: 0,
          delinquencyRatePct: 0,
          avgMonthlyRatePct: 4,
          collected30d: 0,
          interestCollected30d: 0,
        },
      ]);
      expect(result.paymentDayRisk).toEqual([
        { day: 25, activeLoans: 2, overdueLoans: 1, delinquencyRatePct: 50, overdueBalance: 3000 },
        { day: 15, activeLoans: 2, overdueLoans: 1, delinquencyRatePct: 50, overdueBalance: 2000 },
        { day: 5, activeLoans: 4, overdueLoans: 1, delinquencyRatePct: 25, overdueBalance: 1000 },
      ]);
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(5);
    });

    it('includes arrears once plus the next upcoming interest payment', async () => {
      jest.mocked(prisma.investorInvestment.findMany).mockResolvedValue([
        {
          capital: 20000,
          rate: 2.5,
          monthlyPayment: 500,
          startDate: new Date('2026-10-10T12:00:00Z'),
          scheduledWithdrawalDate: null,
          payments: [],
          movements: [],
        },
      ] as never);
      const result = await service.businessIntelligence(adminScope);
      expect(result.horizons.map((row) => row.investorInterestDue)).toEqual([1000, 1000, 1500]);
    });

    it('detects idle cash and defaults reliability when there is no history', async () => {
      const reports = new ReportsService({
        findDay: jest.fn().mockResolvedValue({ totals: { openingBalance: 100000, balance: 0 } }),
      } as unknown as CashService);
      const result = await reports.businessIntelligence(adminScope);
      expect(result.collectionReliabilityFactor).toBe(0.85);
      expect(result.idleCashAlert).toEqual({
        active: true,
        idleAmount: 100000,
        message: expect.any(String),
      });
      expect(result.alertHeadline).toContain('Capital ocioso');
      expect(
        result.horizons.every((row) => row.status === 'HEALTHY' && row.coveragePct === 100),
      ).toBe(true);
    });

    it.each([
      [0, 0.65],
      [2000, 1],
    ])('bounds historical reliability for collected=%s', async (collected, factor) => {
      jest
        .mocked(prisma.$queryRaw)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ scheduled: 1000, collected }]);
      const result = await service.businessIntelligence(adminScope);
      expect(result.cashAvailable).toBe(0);
      expect(result.collectionReliabilityFactor).toBe(factor);
      expect(result.idleCashAlert.active).toBe(false);
      expect(result.alertHeadline).toContain('Liquidez saludable');
    });

    it('does not expose investor obligations outside admin scope and scopes every loan query', async () => {
      const scope = { userId: 'collector', isAdmin: false, portfolioIds: ['north'] };
      await service.businessIntelligence(scope);
      expect(prisma.investorInvestment.findMany).not.toHaveBeenCalled();
      for (const call of jest.mocked(prisma.$queryRaw).mock.calls) {
        const filter = call.find(
          (value) => value && typeof value === 'object' && 'strings' in value,
        ) as unknown as { strings: string[]; values: unknown[] };
        expect(filter.strings.join('')).toContain('AND');
        expect(JSON.stringify(filter.values)).toContain('collector');
      }
    });
  });

  it.each([
    [30, 0, null, null, 'CRITICAL', '30d atraso crítico', false],
    [30, 0, 'María', null, 'CRITICAL', '30d atraso · Contactar garante', false],
    [8, 2, null, null, 'CRITICAL', '2 promesas incumplidas', false],
    [15, 0, 'María', '8095550100', 'GUARANTOR', 'Escalar a garante (María)', false],
    [8, 1, null, '8095550100', 'GUARANTOR', 'Escalar a garante (8095550100)', false],
    [0, 0, null, null, 'NONE', null, true],
  ])(
    'exposes escalation at %s days with %s broken promises',
    async (days, broken, guarantorName, guarantorPhone, level, reason, future) => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-15T15:00:00Z'));
      const today = new Date('2026-12-15T00:00:00Z');
      mockCollectionCenterQueries([
        {
          id: 'escalation',
          loanNumber: 1,
          balance: 10000,
          paymentFreq: 'MONTHLY',
          term: 12,
          guarantorName,
          guarantorPhone,
          portfolio: null,
          client: {
            id: 1,
            firstName: 'Ana',
            lastName: 'Pérez',
            phone: null,
            collectionInteractions: [],
          },
          schedule: [
            {
              id: 'due',
              amount: 1000,
              paidAmount: 0,
              status: 'PENDING',
              dueDate: new Date(today.getTime() - Number(days) * 86400000),
            },
          ],
          paymentPromises: [
            ...Array.from({ length: Number(broken) }, (_, index) => ({
              id: `broken-${index}`,
              amount: 100,
              fulfilledAmount: 0,
              status: 'BROKEN',
              dueDate: today,
            })),
            ...(future
              ? [
                  {
                    id: 'future',
                    amount: 1000,
                    fulfilledAmount: 0,
                    status: 'PENDING',
                    dueDate: new Date('2026-12-18T00:00:00Z'),
                  },
                ]
              : []),
          ],
        },
      ]);
      jest.mocked(prisma.investorInvestment.findMany).mockResolvedValue([]);
      const center = await service.collectionCenter(adminScope);
      expect(center.queue[0]).toEqual(
        expect.objectContaining({
          brokenPromisesCount: broken,
          hasFuturePromise: future,
          guarantorName,
          guarantorPhone,
          escalationLevel: level,
          escalationReason: reason,
        }),
      );
      expect(prisma.loan.findMany).not.toHaveBeenCalled();
    },
  );
});
