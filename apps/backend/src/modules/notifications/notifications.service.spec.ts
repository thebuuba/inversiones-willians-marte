import { hasPgPool, prisma, runPgTransaction } from '@inversiones/database';
import { clearNotificationsCache, NotificationsService } from './notifications.service';

jest.mock('@inversiones/database', () => ({
  hasPgPool: jest.fn().mockReturnValue(false),
  Prisma: jest.requireActual('@inversiones/database').Prisma,
  runPgTransaction: jest.fn(),
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([]),
    paymentPromise: { findMany: jest.fn().mockResolvedValue([]) },
    loanRequest: { findMany: jest.fn().mockResolvedValue([]) },
    payrollEntry: { findMany: jest.fn().mockResolvedValue([]) },
    $transaction: jest.fn((operations: Promise<unknown>[]) => Promise.all(operations)),
    task: { findMany: jest.fn() },
    notificationRead: { findMany: jest.fn(), upsert: jest.fn().mockResolvedValue({}) },
    userPortfolio: { findMany: jest.fn().mockResolvedValue([]) },
    investorInvestment: { findMany: jest.fn().mockResolvedValue([]) },
  },
}));

describe('NotificationsService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(hasPgPool).mockReturnValue(false);
    for (const delegate of [
      prisma.task,
      prisma.paymentPromise,
      prisma.loanRequest,
      prisma.payrollEntry,
      prisma.investorInvestment,
      prisma.notificationRead,
    ]) {
      jest.mocked(delegate.findMany).mockResolvedValue([] as never);
    }
  });
  afterEach(() => {
    clearNotificationsCache();
    jest.useRealTimers();
  });

  it('combines assigned tasks and collection alerts while preserving read state', async () => {
    jest.mocked(prisma.task.findMany).mockResolvedValue([
      {
        id: 'task-1',
        title: 'Llamar al proveedor',
        description: null,
        dueDate: new Date('2026-07-26T12:00:00Z'),
        priority: 'HIGH',
        createdById: 'boss-1',
        createdBy: { id: 'boss-1', name: 'Encargado' },
        createdAt: new Date('2026-07-25T12:00:00Z'),
      } as any,
    ]);
    jest
      .mocked(prisma.notificationRead.findMany)
      .mockResolvedValue([{ key: 'collection:loan-1:URGENT' }] as any);
    const reports = {
      collectionPriorities: jest.fn().mockResolvedValue([
        {
          loanId: 'loan-1',
          clientName: 'Ana Pérez',
          suggestedAction: 'Contactar hoy',
          daysOverdue: 20,
          level: 'URGENT',
          lastContactAt: null,
        },
      ]),
    };

    const items = await new NotificationsService(reports as any).findAll({
      id: 'collector-1',
      role: 'COLLECTOR',
    });

    expect(prisma.task.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { assignedToId: 'collector-1', status: { not: 'COMPLETED' } },
      }),
    );
    expect(items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'TASK', read: false, title: 'Llamar al proveedor' }),
        expect.objectContaining({ kind: 'COLLECTION', read: true, title: 'Contactar a Ana Pérez' }),
      ]),
    );
  });

  it('includes scheduled investor withdrawal reminders for admins immediately', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-20T16:00:00Z'));
    jest.mocked(prisma.task.findMany).mockResolvedValue([]);
    jest.mocked(prisma.notificationRead.findMany).mockResolvedValue([]);
    jest.mocked(prisma.investorInvestment.findMany).mockResolvedValue([
      {
        id: 'inv-1',
        capital: 200000,
        scheduledWithdrawalDate: new Date('2026-07-25T12:00:00.000Z'),
        scheduledWithdrawalAmount: 200000,
        scheduledWithdrawalNotes: 'Avisó hace 1 mes',
        scheduledWithdrawalCreatedAt: new Date('2026-06-25T12:00:00.000Z'),
        investor: { id: 'investor-1', name: 'María Gómez', code: 'INV-0001' },
      } as any,
    ]);
    const reports = { collectionPriorities: jest.fn().mockResolvedValue([]) };

    const items = await new NotificationsService(reports as any).findAll({
      id: 'admin-1',
      role: 'ADMIN',
    });

    expect(items).toEqual([
      expect.objectContaining({
        kind: 'INVESTOR_WITHDRAWAL',
        priority: 'HIGH',
        href: '/inversiones/inv-1',
        title: 'Retiro programado: María Gómez',
        read: false,
      }),
    ]);
    jest.useRealTimers();
  });

  it('caches repeated scope polls and invalidates the cache after marking notifications read', async () => {
    const originalNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    clearNotificationsCache();
    jest.mocked(prisma.task.findMany).mockResolvedValue([]);
    jest.mocked(prisma.notificationRead.findMany).mockResolvedValue([]);
    const reports = { collectionPriorities: jest.fn().mockResolvedValue([]) };
    const service = new NotificationsService(reports as any);
    const user = { id: 'collector-cache', role: 'COLLECTOR' as const, portfolioIds: ['p-1'] };

    try {
      await service.findAll(user);
      await service.findAll(user);
      expect(reports.collectionPriorities).toHaveBeenCalledTimes(1);
      expect(prisma.task.findMany).toHaveBeenCalledTimes(1);

      await service.markRead(user.id, ['collection:loan-1:URGENT']);
      await service.findAll(user);
      expect(reports.collectionPriorities).toHaveBeenCalledTimes(2);
    } finally {
      if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = originalNodeEnv;
      clearNotificationsCache();
    }
  });
});

describe('operational notification sources', () => {
  const now = new Date('2026-07-20T16:00:00Z');
  const client = { firstName: 'Ana', lastName: 'Pérez' };
  const reports = { collectionPriorities: jest.fn().mockResolvedValue([]) };
  const admin = { id: 'admin', role: 'ADMIN' as const };
  const promise = (id: string, date: string) => ({
    id,
    loanId: 'loan-1',
    amount: 1000,
    fulfilledAmount: 250,
    dueDate: new Date(date),
    createdAt: now,
    client,
    loan: { loanNumber: 42 },
  });
  const investment = (id: string, start: string, payments: unknown[] = []) => ({
    id,
    monthlyPayment: 100,
    startDate: new Date(start),
    createdAt: new Date(start),
    payments,
    investor: { id: 'investor-1', name: 'María' },
  });

  beforeEach(() => {
    jest.clearAllMocks();
    clearNotificationsCache();
    jest.useFakeTimers().setSystemTime(now);
    jest.mocked(hasPgPool).mockReturnValue(false);
    jest.mocked(prisma.$queryRaw).mockResolvedValue([]);
    for (const delegate of [
      prisma.task,
      prisma.paymentPromise,
      prisma.loanRequest,
      prisma.payrollEntry,
      prisma.investorInvestment,
      prisma.notificationRead,
    ]) {
      jest.mocked(delegate.findMany).mockResolvedValue([] as never);
    }
  });
  afterEach(() => {
    clearNotificationsCache();
    jest.useRealTimers();
  });

  it('classifies calendar-date promises using Dominican today and remaining balances', async () => {
    jest.setSystemTime(new Date('2026-07-21T02:00:00Z')); // Still July 20 in Santo Domingo.
    jest
      .mocked(prisma.paymentPromise.findMany)
      .mockResolvedValue([
        promise('old', '2026-07-19'),
        promise('today', '2026-07-20'),
        promise('tomorrow', '2026-07-21'),
        promise('later', '2026-07-22'),
        { ...promise('fulfilled', '2026-07-20'), fulfilledAmount: 1000 },
      ] as any);
    const items = await new NotificationsService(reports as any).findAll({
      id: 'collector',
      role: 'COLLECTOR',
      portfolioIds: ['p-1'],
    });
    expect(items.map((item) => [item.key, item.priority])).toEqual([
      ['promise:old:2026-07-19:overdue', 'URGENT'],
      ['promise:today:2026-07-20:today', 'HIGH'],
      ['promise:tomorrow:2026-07-21:tomorrow', 'MEDIUM'],
    ]);
    expect(items[0]).toMatchObject({
      title: 'Promesa vencida: Ana Pérez',
      href: '/prestamos/loan-1',
      description: 'RD$ 750 pendiente · Préstamo #42',
    });
    expect(prisma.paymentPromise.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: { in: ['PENDING', 'PARTIAL'] },
          dueDate: { lte: new Date('2026-07-21T12:00:00Z') },
          loan: { OR: [{ portfolioId: { in: ['p-1'] } }, { createdById: 'collector' }] },
        },
      }),
    );
  });

  it('includes overdue, today and upcoming cuts but skips paid periods and first-month investments', async () => {
    const investments = [
      investment('old', '2026-06-19'),
      investment('today', '2026-06-20'),
      investment('soon', '2026-06-23'),
      investment('later', '2026-06-24'),
      investment('new', '2026-07-20'),
      investment('paid', '2026-06-20', [{ periodYear: 2026, periodMonth: 7, amount: 100 }]),
      investment('partial', '2026-06-20', [{ periodYear: 2026, periodMonth: 7, amount: 50 }]),
    ];
    (prisma.investorInvestment.findMany as jest.Mock).mockImplementation(
      (query: { where: { monthlyPayment?: unknown } }) =>
        Promise.resolve(query.where.monthlyPayment ? investments : []),
    );
    const items = await new NotificationsService(reports as any).findAll(admin);
    expect(items.map((item) => [item.key, item.priority])).toEqual([
      ['investor-interest:old:2026-7:overdue', 'URGENT'],
      ['investor-interest:today:2026-7:today', 'HIGH'],
      ['investor-interest:partial:2026-7:today', 'HIGH'],
      ['investor-interest:soon:2026-7:upcoming', 'MEDIUM'],
    ]);
    expect(items[1]).toMatchObject({
      title: 'Corte de interés hoy: María',
      href: '/inversionistas/pago?investorId=investor-1&investmentId=today',
    });
  });

  it('clamps month end cuts, falls back to createdAt, and allocates multiple paid periods', async () => {
    jest.setSystemTime(new Date('2026-02-28T16:00:00Z'));
    const investments = [
      investment('month-end', '2026-01-31'),
      { ...investment('fallback', '2026-01-28T12:00:00Z'), startDate: null },
      investment('multi-paid', '2025-12-28', [{ periodYear: 2026, periodMonth: 1, amount: 200 }]),
    ];
    (prisma.investorInvestment.findMany as jest.Mock).mockImplementation(
      (query: { where: { monthlyPayment?: unknown } }) =>
        Promise.resolve(query.where.monthlyPayment ? investments : []),
    );
    const items = await new NotificationsService(reports as any).findAll(admin);
    expect(items.map((item) => item.key)).toEqual([
      'investor-interest:month-end:2026-2:today',
      'investor-interest:fallback:2026-2:today',
    ]);
    expect(items[0].description).toContain('2026-02-28');
  });

  it('uses the Dominican creation date for legacy investment cuts crossing UTC midnight', async () => {
    const investments = [{ ...investment('legacy', '2026-06-21T02:00:00Z'), startDate: null }];
    (prisma.investorInvestment.findMany as jest.Mock).mockImplementation(
      (query: { where: { monthlyPayment?: unknown } }) =>
        Promise.resolve(query.where.monthlyPayment ? investments : []),
    );
    const items = await new NotificationsService(reports as any).findAll(admin);
    expect(items).toEqual([
      expect.objectContaining({ key: 'investor-interest:legacy:2026-7:today', priority: 'HIGH' }),
    ]);
  });

  it('summarizes more than five requests and pending payroll with age priorities', async () => {
    jest.mocked(prisma.loanRequest.findMany).mockResolvedValue(
      Array.from({ length: 6 }, (_, index) => ({
        id: `r${index}`,
        amount: 1000,
        firstName: 'Ana',
        lastName: 'Pérez',
        createdAt: new Date('2026-07-18T16:00:00Z'),
      })) as any,
    );
    jest.mocked(prisma.payrollEntry.findMany).mockResolvedValue([
      { id: 'pe1', changeAmount: 250, createdAt: new Date('2026-07-17T16:00:00Z'), client },
      { id: 'pe2', changeAmount: 50, createdAt: now, client },
    ] as any);
    const items = await new NotificationsService(reports as any).findAll(admin);
    expect(items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'LOAN_REQUEST',
          title: '6 solicitudes pendientes por revisar',
          priority: 'HIGH',
          href: '/solicitudes',
        }),
        expect.objectContaining({
          kind: 'PAYROLL_CHANGE',
          title: 'Sobrante de nómina pendiente: 2 entregas',
          description: 'RD$ 300 · 2 entregas pendientes',
          priority: 'HIGH',
          href: '/nomina',
        }),
      ]),
    );
    expect(items.find((item) => item.kind === 'LOAN_REQUEST')?.description).toContain('RD$ 6,000');
    expect(prisma.payrollEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { changeStatus: 'PENDING', changeAmount: { gt: 0 } },
        take: 20,
      }),
    );
  });

  it('scopes individual requests to creator and uses medium priority at exact thresholds', async () => {
    jest.mocked(prisma.loanRequest.findMany).mockResolvedValue([
      {
        id: 'r1',
        amount: 500,
        firstName: null,
        lastName: null,
        client,
        createdAt: new Date(now.getTime() - 86400000),
      },
    ] as any);
    jest
      .mocked(prisma.payrollEntry.findMany)
      .mockResolvedValue([
        { id: 'pe1', changeAmount: 50, createdAt: new Date(now.getTime() - 2 * 86400000), client },
      ] as any);
    const items = await new NotificationsService(reports as any).findAll({
      id: 'reviewer',
      role: 'COLLECTOR',
      portfolioIds: [],
      permissions: { 'requests.view': true, 'payroll.view': true },
    });
    expect(prisma.loanRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: { in: ['PENDING', 'UNDER_REVIEW'] }, createdById: 'reviewer' },
      }),
    );
    expect(items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ title: 'Solicitud pendiente: Ana Pérez', priority: 'MEDIUM' }),
        expect.objectContaining({
          title: 'Sobrante de nómina pendiente: Ana Pérez',
          priority: 'MEDIUM',
        }),
      ]),
    );
  });

  it('does not query sources without corresponding permissions', async () => {
    const items = await new NotificationsService(reports as any).findAll({
      id: 'restricted',
      role: 'COLLECTOR',
      portfolioIds: [],
      permissions: {
        'collections.view': false,
        'investors.view': false,
        'requests.view': false,
        'payroll.view': false,
      },
    });
    expect(items).toEqual([]);
    for (const delegate of [
      prisma.task,
      prisma.paymentPromise,
      prisma.loanRequest,
      prisma.payrollEntry,
      prisma.investorInvestment,
    ])
      expect(delegate.findMany).not.toHaveBeenCalled();
    expect(reports.collectionPriorities).not.toHaveBeenCalled();
  });

  it('supports older Prisma mocks without optional notification delegates', async () => {
    const database = prisma as any;
    const delegates = ['paymentPromise', 'loanRequest', 'payrollEntry', 'investorInvestment'];
    const originals = delegates.map((key) => database[key]);
    try {
      delegates.forEach((key) => {
        database[key] = undefined;
      });
      expect(await new NotificationsService(reports as any).findAll(admin)).toEqual([]);
    } finally {
      delegates.forEach((key, index) => {
        database[key] = originals[index];
      });
    }
  });

  it.each(['collections.view', 'investors.view', 'requests.view', 'payroll.view'])(
    'only queries sources authorized by %s',
    async (permission) => {
      await new NotificationsService(reports as any).findAll({
        id: 'isolated',
        role: 'COLLECTOR',
        portfolioIds: [],
        permissions: {
          'collections.view': false,
          'investors.view': false,
          'requests.view': false,
          'payroll.view': false,
          [permission]: true,
        },
      });
      expect(prisma.paymentPromise.findMany).toHaveBeenCalledTimes(
        permission === 'collections.view' ? 1 : 0,
      );
      expect(prisma.investorInvestment.findMany).toHaveBeenCalledTimes(
        permission === 'investors.view' ? 2 : 0,
      );
      expect(prisma.loanRequest.findMany).toHaveBeenCalledTimes(
        permission === 'requests.view' ? 1 : 0,
      );
      expect(prisma.payrollEntry.findMany).toHaveBeenCalledTimes(
        permission === 'payroll.view' ? 1 : 0,
      );
    },
  );

  it('reads all seven kinds through raw SQL and preserves unread-first sorting', async () => {
    jest.mocked(hasPgPool).mockReturnValue(true);
    reports.collectionPriorities.mockResolvedValue([
      {
        loanId: 'loan',
        clientName: 'Ana',
        suggestedAction: 'Llamar',
        daysOverdue: 3,
        level: 'URGENT',
        lastContactAt: null,
      },
    ] as any);
    const queries: Array<{ sql: string; values: unknown[] }> = [];
    (prisma.$queryRaw as jest.Mock).mockImplementation(
      (query: { sql: string; values: unknown[] }) => {
        queries.push(query);
        const sql = query.sql;
        if (sql.includes('FROM tasks'))
          return [
            {
              id: 'task',
              title: 'Tarea',
              dueDate: null,
              createdAt: now,
              createdById: 'admin',
              priority: 'LOW',
              createdByUserId: 'admin',
              createdByName: 'Admin',
            },
          ];
        if (sql.includes('FROM payment_promises'))
          return [
            { ...promise('p1', '2026-07-20'), firstName: 'Ana', lastName: 'Pérez', loanNumber: 42 },
          ];
        if (sql.includes('scheduled_withdrawal_date IS NOT NULL'))
          return [
            {
              id: 'withdraw',
              capital: 1000,
              scheduledWithdrawalDate: now,
              scheduledWithdrawalAmount: 1000,
              scheduledWithdrawalCreatedAt: now,
              investorId: 'i1',
              investorName: 'María',
              investorCode: 'I1',
            },
          ];
        if (sql.includes('FROM investor_investments'))
          return [
            { ...investment('interest', '2026-06-20'), investorId: 'i1', investorName: 'María' },
          ];
        if (sql.includes('FROM loan_requests'))
          return [{ id: 'r1', firstName: 'Ana', lastName: 'Pérez', amount: 2000, createdAt: now }];
        if (sql.includes('FROM payroll_entries'))
          return [
            { id: 'pe1', changeAmount: 50, createdAt: now, firstName: 'Ana', lastName: 'Pérez' },
          ];
        if (sql.includes('FROM notification_reads')) return [{ key: 'collection:loan:URGENT' }];
        return [];
      },
    );
    const items = await new NotificationsService(reports as any).findAll(admin);
    expect(new Set(items.map((item) => item.kind))).toEqual(
      new Set([
        'TASK',
        'COLLECTION',
        'INVESTOR_WITHDRAWAL',
        'PAYMENT_PROMISE',
        'INVESTOR_INTEREST',
        'LOAN_REQUEST',
        'PAYROLL_CHANGE',
      ]),
    );
    expect(items.at(-1)).toMatchObject({ key: 'collection:loan:URGENT', read: true });
    expect(queries.find((query) => query.sql.includes('FROM payment_promises'))?.sql).toContain(
      "p.status IN ('PENDING', 'PARTIAL')",
    );
    expect(prisma.paymentPromise.findMany).not.toHaveBeenCalled();
    reports.collectionPriorities.mockResolvedValue([]);
  });

  it('applies raw SQL creator and loan portfolio scope and persists unique read keys', async () => {
    jest.mocked(hasPgPool).mockReturnValue(true);
    const queries: Array<{ sql: string; values: unknown[] }> = [];
    (prisma.$queryRaw as jest.Mock).mockImplementation(
      (query: { sql: string; values: unknown[] }) => {
        queries.push(query);
        return [];
      },
    );
    const service = new NotificationsService(reports as any);
    await service.findAll({
      id: 'scoped',
      role: 'COLLECTOR',
      portfolioIds: ['p1'],
      permissions: { 'requests.view': true },
    });
    const promises = queries.find((query) => query.sql.includes('FROM payment_promises'));
    expect(promises?.sql).toContain('l.portfolio_id IN');
    expect(promises?.values).toContain('p1');
    expect(promises?.values).toContain('scoped');
    const requests = queries.find((query) => query.sql.includes('FROM loan_requests'));
    expect(requests?.sql).toContain('r.created_by =');
    expect(requests?.values).toContain('scoped');
    const execute = jest.fn().mockResolvedValue(1);
    (runPgTransaction as jest.Mock).mockImplementation(
      (callback: (transaction: { $executeRaw: typeof execute }) => Promise<unknown>) =>
        callback({ $executeRaw: execute }),
    );
    expect(await service.markRead('scoped', ['a', 'a', '', 'b'])).toEqual({ marked: 2 });
    expect(execute).toHaveBeenCalledWith(
      expect.objectContaining({ values: expect.arrayContaining(['scoped', 'a', 'b']) }),
    );
  });
});
