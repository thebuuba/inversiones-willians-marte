import { invalidateSettingsCache } from '../../common/settings-cache';
import { ReportsService } from './reports.service';
import { prisma } from '@inversiones/database';
import type { PortfolioScope } from '../../common/portfolio-scope';

const adminScope: PortfolioScope = { userId: 'admin', isAdmin: true, portfolioIds: [] };

jest.mock('@inversiones/database', () => ({
  prisma: {
    $queryRaw: jest.fn(),
    systemSettings: { findUnique: jest.fn().mockResolvedValue({ graceDays: 5 }) },
    client: { count: jest.fn() },
    loan: { aggregate: jest.fn(), count: jest.fn(), findMany: jest.fn() },
    investorInvestment: { findMany: jest.fn() },
    payment: { aggregate: jest.fn(), groupBy: jest.fn() },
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

  it('starts every overview section concurrently', async () => {
    const methods = [
      'dashboard',
      'portfolioByStatus',
      'monthlyCollections',
      'dailyIncome',
      'overdueAging',
      'weeklyMovement',
      'upcomingPayments',
      'collectionPriorities',
    ] as const;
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

    for (const method of methods) {
      expect(service[method]).toHaveBeenCalledTimes(1);
      resolvers.get(method)?.([] as never);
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

  it('ranks overdue loans by explainable collection priority', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-06-18T12:00:00.000Z'));
    jest.mocked(prisma.loan.findMany).mockResolvedValue([
      {
        id: 'loan-1',
        loanNumber: 101,
        balance: 5000,
        client: {
          id: 1,
          firstName: 'Ana',
          lastName: 'Pérez',
          phone: '8095550101',
          collectionInteractions: [{ createdAt: new Date('2026-06-03T00:00:00.000Z') }],
        },
        schedule: [
          { dueDate: new Date('2026-05-14T00:00:00.000Z'), amount: 1000, paidAmount: 250 },
          { dueDate: new Date('2026-06-01T00:00:00.000Z'), amount: 1000, paidAmount: null },
        ],
        paymentPromises: [{ id: 'promise-1' }],
      },
    ] as never);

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
            dueDate: { lt: new Date('2026-06-12T00:00:00Z') },
          },
        },
      },
    });
  });

  it('ignores loans whose overdue schedule disappeared during the read', async () => {
    jest.mocked(prisma.loan.findMany).mockResolvedValue([{ schedule: [] }] as never);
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

  it('builds collection center weekly strip, grouped queue, summary, and early alerts', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-15T15:00:00.000Z'));
    jest.mocked(prisma.loan.findMany).mockResolvedValue([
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
          collectionInteractions: [
            {
              createdAt: new Date('2026-12-15T13:00:00.000Z'),
              notes: 'Llamada',
              result: 'CONTACTED',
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
    ] as never);
    jest.mocked(prisma.investorInvestment.findMany).mockResolvedValue([] as never);
    jest.mocked(prisma.$queryRaw).mockResolvedValue([
      { loanId: 'loan-high', paid: 4, total: 12 },
      { loanId: 'loan-upcoming', paid: 2, total: 10 },
    ] as never);

    const center = await service.collectionCenter(adminScope);

    expect(prisma.loan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: 'ACTIVE',
          balance: { gt: 0 },
          OR: expect.arrayContaining([
            {
              schedule: {
                some: {
                  status: { notIn: ['PAID', 'CANCELLED'] },
                  dueDate: { lte: new Date('2026-12-22T00:00:00.000Z') },
                },
              },
            },
            {
              paymentPromises: {
                some: {
                  status: { in: ['PENDING', 'PARTIAL', 'BROKEN'] },
                },
              },
            },
          ]),
        }),
        select: expect.objectContaining({
          schedule: expect.objectContaining({
            where: { status: { notIn: ['PAID', 'CANCELLED'] } },
          }),
        }),
      }),
    );
    expect(prisma.investorInvestment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: 'ACTIVE', capital: { gt: 0 } },
      }),
    );
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    const [sqlStrings] = jest.mocked(prisma.$queryRaw).mock.calls[0];
    expect(Array.from(sqlStrings as TemplateStringsArray).join(' ')).toContain(
      'FROM payment_schedule',
    );

    expect(center.weekDays).toHaveLength(7);
    expect(center.queue).toHaveLength(2);
    expect(center.queue[0]).toEqual(
      expect.objectContaining({
        loanId: 'loan-high',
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
});
