import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma, hasPgPool, prisma, runPgTransaction } from '@inversiones/database';
import * as readCache from '../../common/read-cache';
import { UpdateCashMovementDto } from './dto/update-cash-movement.dto';
import { resolveCashBusinessDate } from './cash-ledger.helpers';
import { CashService } from './cash.service';

jest.mock('@inversiones/database', () => ({
  Prisma: { sql: jest.fn() },
  hasPgPool: jest.fn().mockReturnValue(false),
  runPgTransaction: jest.fn(),
  prisma: {
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
    $executeRaw: jest.fn(),
    cashAccount: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    cashSession: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
  },
}));

function sqlText(value: unknown) {
  if (Array.isArray(value)) return value.join(' ');
  const candidate = value as { strings?: readonly string[] } | undefined;
  return (candidate?.strings ?? []).join(' ');
}

describe('CashService', () => {
  const service = new CashService();

  afterEach(() => jest.clearAllMocks());

  it('groups one office week in a single query, including Sunday and filling gaps', async () => {
    const query = jest.mocked(prisma.$queryRaw);
    query.mockResolvedValueOnce([
      { date: new Date('2027-01-03'), income: 0, expense: 99 },
      { date: new Date('2026-12-28'), income: 30.5, expense: 10 },
    ]);
    const { days } = await service.findWeek('2027-01-03');
    expect(query).toHaveBeenCalledTimes(1);
    const [template, , start, end] = query.mock.calls[0];
    const sql = (template as TemplateStringsArray).join(' ');
    expect(sql).toContain("AT TIME ZONE 'America/Santo_Domingo'");
    expect(sql).toContain('ledger."affectsBalance" = TRUE');
    expect(sql).toContain('cash_ledger_exclusions');
    expect(sql).toContain('GROUP BY');
    expect(start).toEqual(new Date('2026-12-28T04:00:00Z'));
    expect(end).toEqual(new Date('2027-01-04T04:00:00Z'));
    expect(days).toEqual([
      { date: '2026-12-28', income: 30.5, expense: 10 },
      { date: '2026-12-29', income: 0, expense: 0 },
      { date: '2026-12-30', income: 0, expense: 0 },
      { date: '2026-12-31', income: 0, expense: 0 },
      { date: '2027-01-01', income: 0, expense: 0 },
      { date: '2027-01-02', income: 0, expense: 0 },
      { date: '2027-01-03', income: 0, expense: 99 },
    ]);
  });

  it('defaults to the office date while UTC is already Monday', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2027-01-04T03:59:59Z'));
    try {
      jest.mocked(prisma.$queryRaw).mockResolvedValueOnce([]);
      const { days } = await service.findWeek();
      expect(days).toHaveLength(7);
      expect(days[0]).toEqual({ date: '2026-12-28', income: 0, expense: 0 });
    } finally {
      jest.useRealTimers();
    }
  });

  it('rejects invalid dates before querying', async () => {
    await expect(service.findWeek('2026-02-30')).rejects.toThrow();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('reconstructs initial capital and maps a withdrawal as a cash expense', async () => {
    const row = {
      type: 'OUT',
      category: 'Devolución de capital',
      sourceType: 'INVESTMENT_CAPITAL',
      amount: '250.25',
    };
    jest.mocked(prisma.$queryRaw).mockResolvedValueOnce([row]);
    const result = await service.findDay('2026-03-15');
    const sql = jest.mocked(Prisma.sql).mock.calls[0][0].join(' ').replace(/\s+/g, ' ');
    expect(sql).toContain(
      "ii.capital - COALESCE( SUM(CASE WHEN previous_iim.type = 'CAPITAL_WITHDRAWAL' THEN -previous_iim.amount ELSE previous_iim.amount END)",
    );
    expect(sql).toContain(
      "CASE WHEN iim.type = 'CAPITAL_WITHDRAWAL' THEN 'OUT' ELSE 'IN' END AS type",
    );
    expect(sql).toContain(
      "CASE WHEN iim.type = 'CAPITAL_WITHDRAWAL' THEN 'Devolución de capital' ELSE 'Aporte a inversión' END AS category",
    );
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(result.movements).toEqual([{ ...row, amount: 250.25 }]);
    expect(result.totals).toMatchObject({ expense: 250.25, balance: -250.25 });
  });

  it('pushes date range predicates into all seven union branches', async () => {
    jest.mocked(prisma.$queryRaw).mockResolvedValueOnce([]);
    await service.findDay('2026-03-15');
    const [template, ...params] = jest.mocked(Prisma.sql).mock.calls[0];
    const sql = template.join(' ').replace(/\s+/g, ' ');
    for (const branchFilter of [
      'WHERE cm.movement_date >=',
      'AND cm.movement_date <',
      'WHERE p.payment_date >=',
      'AND p.payment_date <',
      'WHERE l.created_at >=',
      'AND l.created_at <',
      'WHERE lcm.effective_date >=',
      'AND lcm.effective_date <',
      'WHERE ii.created_at >=',
      'AND ii.created_at <',
      'WHERE iim.movement_date >=',
      'AND iim.movement_date <',
      'WHERE ip.payment_date >=',
      'AND ip.payment_date <',
    ]) {
      expect(sql).toContain(branchFilter);
    }
    expect(params).toHaveLength(14);
    expect(sql).toContain("WHEN p.payment_date = DATE_TRUNC('day', p.payment_date)");
    expect(sql).toContain(
      "WHEN (p.created_at - INTERVAL '4 hours')::date = p.payment_date::date THEN p.created_at",
    );
    expect(sql).toContain("ELSE p.payment_date + INTERVAL '12 hours'");
    expect(sql).toContain('WHEN cm.movement_date IN (');
    expect(sql).toContain('THEN cm.created_at');
    const outerSql = sqlText(jest.mocked(prisma.$queryRaw).mock.calls[0][0]).replace(/\s+/g, ' ');
    expect(outerSql).toContain('ORDER BY ledger."movementDate" ASC, ledger.id ASC');
    // Date-only branches (PAYMENT, LOAN_CAPITAL, INVESTMENT_CAPITAL, INVESTOR_PAYMENT) buffer start by 12h
    expect((params[2] as Date).toISOString()).toBe('2026-03-14T16:00:00.000Z');
    expect((params[6] as Date).toISOString()).toBe('2026-03-14T16:00:00.000Z');
    expect((params[10] as Date).toISOString()).toBe('2026-03-14T16:00:00.000Z');
    expect((params[12] as Date).toISOString()).toBe('2026-03-14T16:00:00.000Z');
  });

  it('normalizes UTC-midnight movement dates to their calendar business date without shifting back a day', () => {
    expect(resolveCashBusinessDate(new Date('2026-12-30T00:00:00.000Z'))).toBe('2026-12-30');
    expect(resolveCashBusinessDate(new Date('2026-12-31T01:30:00.000Z'))).toBe('2026-12-30');
    expect(resolveCashBusinessDate(new Date('2026-12-30T21:20:00.000Z'))).toBe('2026-12-30');
  });

  it('reads the day session opening balance into totals', async () => {
    jest.mocked(prisma.cashSession.findMany).mockResolvedValueOnce([
      {
        id: 'session-1',
        businessDate: '2026-07-14',
        accountId: 'acc-default',
        openingBalance: 200,
        status: 'OPEN',
        account: { isDefault: true },
      } as any,
    ]);
    jest
      .mocked(prisma.$queryRaw)
      .mockResolvedValueOnce([{ type: 'IN', amount: '100', affectsBalance: true }]);

    const result = await service.findDay('2026-07-14');

    expect(prisma.cashSession.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ businessDate: '2026-07-14' }),
      }),
    );
    expect(result.totals).toMatchObject({
      openingBalance: 200,
      income: 100,
      expense: 0,
      balance: 100,
    });
  });

  it.each(['Prisma', 'pg'] as const)(
    'rejects an impossible manual movement date before opening a transaction via %s',
    async (driver) => {
      jest.mocked(hasPgPool).mockReturnValue(driver === 'pg');
      try {
        await expect(
          service.createManual(
            {
              type: 'IN',
              person: 'Capital inicial',
              amount: 100,
              movementDate: '2026-02-30',
            },
            'user-1',
          ),
        ).rejects.toThrow('La fecha del movimiento no es válida');
        expect(prisma.$transaction).not.toHaveBeenCalled();
        expect(runPgTransaction).not.toHaveBeenCalled();
      } finally {
        jest.mocked(hasPgPool).mockReturnValue(false);
      }
    },
  );

  it('creates the movement and audit record atomically', async () => {
    const tx = {
      cashMovement: {
        create: jest.fn().mockResolvedValue({ id: 'movement-1' }),
      },
      cashAccount: { findFirst: jest.fn().mockResolvedValue({ id: 'acc-default' }) },
      cashSession: {
        findFirst: jest.fn().mockResolvedValue({ id: 'session-1', status: 'OPEN' }),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        update: jest.fn(),
      },
      auditLog: { create: jest.fn() },
      $queryRaw: jest.fn().mockResolvedValue([]),
      $executeRaw: jest.fn(),
    };
    jest.mocked(prisma.$transaction).mockImplementation((callback) => callback(tx as any));

    await service.createManual(
      {
        type: 'IN',
        person: ' Capital inicial ',
        amount: 5000,
        movementDate: '2026-07-14',
      },
      'user-1',
    );

    expect(tx.cashMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          person: 'Capital inicial',
          amount: 5000,
          movementDate: new Date('2026-07-14T12:00:00.000Z'),
        }),
      }),
    );
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1',
        action: 'CASH_MOVEMENT_CREATED',
        entityId: 'movement-1',
      }),
    });
  });

  describe.each(['Prisma', 'pg'] as const)('manual session auto-opening via %s', (driver) => {
    const dto = {
      type: 'IN' as const,
      person: 'Capital inicial',
      amount: 100,
      movementDate: '2026-07-15T02:00:00.000Z',
    };

    type SessionFixture = {
      id: string;
      status: string;
      openingBalance?: number | string;
      expectedBalance?: number | string;
      countedBalance?: number | string;
      difference?: number | string;
    };

    function setup(
      existing: SessionFixture | null = null,
      priorClosed: SessionFixture | null = null,
    ) {
      const closedSessions = () => {
        if (priorClosed) return [priorClosed];
        return existing?.status === 'CLOSED' ? [existing] : [];
      };
      const tx = {
        cashMovement: { create: jest.fn().mockResolvedValue({ id: 'movement-1' }) },
        cashAccount: {
          findFirst: jest.fn().mockResolvedValue({ id: 'acc-default', isDefault: true }),
        },
        cashSession: {
          findFirst: jest
            .fn()
            .mockImplementation((args?: { where?: { status?: string } }) =>
              Promise.resolve(args?.where?.status === 'CLOSED' ? priorClosed : existing),
            ),
          findMany: jest
            .fn()
            .mockImplementation((args?: { where?: { status?: string } }) =>
              Promise.resolve(
                args?.where?.status === 'CLOSED' ? closedSessions() : existing ? [existing] : [],
              ),
            ),
          create: jest.fn().mockResolvedValue({ id: 'session-1' }),
          update: jest.fn().mockResolvedValue(existing ?? { id: 'session-closed' }),
        },
        auditLog: { create: jest.fn() },
        $queryRaw: jest.fn().mockImplementation((strings: unknown) => {
          const sql = sqlText(strings);
          if (sql.includes('INSERT INTO cash_movements'))
            return Promise.resolve([{ id: 'movement-1' }]);
          if (sql.includes('FROM cash_accounts')) return Promise.resolve([{ id: 'acc-default' }]);
          if (sql.includes('FROM cash_sessions')) {
            if (sql.includes('CLOSED') || sql.includes('counted_balance')) {
              return Promise.resolve(closedSessions());
            }
            return Promise.resolve(existing ? [existing] : []);
          }
          if (sql.includes('SUM(CASE WHEN ledger.type')) {
            return Promise.resolve([{ income: 0, expense: 0 }]);
          }
          if (sql.includes('FROM users')) return Promise.resolve([{ id: 'user-1', name: 'User' }]);
          return Promise.resolve([]);
        }),
        $executeRaw: jest.fn().mockResolvedValue(1),
      };
      jest.mocked(hasPgPool).mockReturnValue(driver === 'pg');
      jest.mocked(prisma.$transaction).mockImplementation((callback) => callback(tx as any));
      jest.mocked(runPgTransaction).mockImplementation((callback) => callback(tx));
      return tx;
    }

    function executeCalls(tx: ReturnType<typeof setup>) {
      return (tx.$executeRaw.mock.calls as unknown[][]).map(([template, ...values]) => ({
        sql: sqlText(template),
        values,
      }));
    }

    afterEach(() => jest.mocked(hasPgPool).mockReturnValue(false));

    it.each([true, false])(
      'opens the first manual movement session when affectsBalance=%s',
      async (affectsBalance) => {
        const tx = setup();
        const accountId = affectsBalance ? 'acc-bank' : undefined;
        const sessionAccountId = accountId ?? 'acc-default';

        await service.createManual({ ...dto, affectsBalance, accountId }, 'user-1');

        if (driver === 'Prisma') {
          expect(tx.cashMovement.create).toHaveBeenCalledWith(
            expect.objectContaining({ data: expect.objectContaining({ affectsBalance }) }),
          );
          if (!accountId) {
            expect(tx.cashAccount.findFirst).toHaveBeenCalledWith({
              where: { active: true },
              orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
              select: { id: true },
            });
          }
          expect(tx.cashSession.findFirst).toHaveBeenCalledWith(
            expect.objectContaining({
              where: expect.objectContaining({
                businessDate: '2026-07-14',
                accountId: sessionAccountId,
              }),
            }),
          );
          expect(tx.cashSession.create).toHaveBeenCalledTimes(1);
          expect(tx.cashSession.create).toHaveBeenCalledWith({
            data: {
              businessDate: '2026-07-14',
              accountId: sessionAccountId,
              openedById: 'user-1',
              openingBalance: 0,
              status: 'OPEN',
              notes: 'Apertura automática',
            },
          });
          expect(tx.auditLog.create).toHaveBeenCalledWith({
            data: expect.objectContaining({
              action: 'CASH_SESSION_OPENED',
              entityType: 'CashSession',
              entityId: 'session-1',
              userId: 'user-1',
            }),
          });
        } else {
          const sessionQuery = tx.$queryRaw.mock.calls.find(([strings]) =>
            sqlText(strings).includes('FROM cash_sessions'),
          )!;
          expect((sessionQuery as unknown[]).slice(1)).toEqual(['2026-07-14', sessionAccountId]);
          expect(sqlText(sessionQuery[0])).not.toContain('status =');

          const rawCalls = executeCalls(tx);
          const sessionInsert = rawCalls.find((call) =>
            call.sql.includes('INSERT INTO cash_sessions'),
          );
          expect(sessionInsert).toBeDefined();
          expect(sessionInsert!.sql).toContain('INSERT INTO cash_sessions');
          expect(sessionInsert!.sql).toContain('\'OPEN\'::"CashSessionStatus"');
          expect(sessionInsert!.sql).toContain('Apertura automática');
          expect(sessionInsert!.values.slice(1, 4)).toEqual([
            '2026-07-14',
            sessionAccountId,
            'user-1',
          ]);
          if (sessionInsert!.values.length > 4) {
            expect(sessionInsert!.values[4]).toBe(0);
          }
          const sessionId = sessionInsert!.values[0];

          const auditSession = rawCalls.find((call) =>
            call.sql.includes("'CASH_SESSION_OPENED', 'CashSession'"),
          );
          expect(auditSession).toBeDefined();
          expect(auditSession!.values).toContain('user-1');
          expect(auditSession!.values).toContain(sessionId);

          const sessionQueryIndex = tx.$queryRaw.mock.calls.findIndex(([strings]) =>
            sqlText(strings).includes('FROM cash_sessions'),
          );
          expect(tx.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
            tx.$queryRaw.mock.invocationCallOrder[sessionQueryIndex],
          );
          expect(rawCalls.some((call) => call.sql.includes('CASH_MOVEMENT_CREATED'))).toBe(true);
        }
      },
    );

    it('carries the latest prior CLOSED counted balance into the auto-opened session', async () => {
      const tx = setup(null, {
        id: 'prior-closed',
        status: 'CLOSED',
        openingBalance: 400,
        expectedBalance: 900,
        countedBalance: '825.35',
        difference: -74.65,
      });

      await service.createManual({ ...dto, accountId: 'acc-bank' }, 'user-1');

      if (driver === 'Prisma') {
        expect(tx.cashSession.create).toHaveBeenCalledTimes(1);
        expect(tx.cashSession.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            businessDate: '2026-07-14',
            accountId: 'acc-bank',
            openingBalance: 825.35,
            status: 'OPEN',
          }),
        });
        expect(tx.auditLog.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            action: 'CASH_SESSION_OPENED',
            newValues: expect.objectContaining({ openingBalance: 825.35 }),
          }),
        });
      } else {
        const priorQuery = tx.$queryRaw.mock.calls.find(([arg]) =>
          sqlText(arg).includes('counted_balance'),
        );
        expect(priorQuery).toBeDefined();
        expect(sqlText(priorQuery![0])).toContain("'CLOSED'");
        const rawCalls = executeCalls(tx);
        const sessionInsert = rawCalls.find((call) =>
          call.sql.includes('INSERT INTO cash_sessions'),
        );
        expect(sessionInsert).toBeDefined();
        expect(sessionInsert!.values).toContain(825.35);
        const auditSession = rawCalls.find((call) =>
          call.sql.includes("'CASH_SESSION_OPENED', 'CashSession'"),
        );
        expect(auditSession).toBeDefined();
        expect(
          auditSession!.values.some(
            (value) => typeof value === 'string' && value.includes('825.35'),
          ),
        ).toBe(true);
      }
    });

    it.each(['OPEN', 'CLOSED'])(
      'does not create a duplicate session for a subsequent movement when one is %s',
      async (status) => {
        const tx = setup({ id: 'existing-session', status });

        await service.createManual({ ...dto, accountId: 'acc-bank' }, 'user-1');

        if (driver === 'Prisma') {
          expect(tx.cashSession.findFirst).toHaveBeenCalledWith(
            expect.objectContaining({
              where: expect.objectContaining({
                businessDate: '2026-07-14',
                accountId: 'acc-bank',
              }),
            }),
          );
          expect(tx.cashSession.create).not.toHaveBeenCalled();
          expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
        } else {
          expect(
            executeCalls(tx).some((call) => call.sql.includes('INSERT INTO cash_sessions')),
          ).toBe(false);
          expect(executeCalls(tx).some((call) => call.sql.includes('CASH_MOVEMENT_CREATED'))).toBe(
            true,
          );
        }
      },
    );
  });

  it('deletes only an existing manual movement and records the audit entry', async () => {
    const movement = {
      id: 'movement-1',
      type: 'OUT',
      person: 'Compra de agua',
      amount: 250,
      movementDate: new Date('2026-07-14T16:00:00.000Z'),
      category: 'Salida manual',
      affectsBalance: true,
      accountId: 'acc-default',
      transferGroupId: null,
    };
    const tx = {
      cashMovement: {
        findUnique: jest.fn().mockResolvedValue(movement),
        delete: jest.fn().mockResolvedValue(movement),
      },
      cashSession: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
      },
      auditLog: { create: jest.fn() },
      $queryRaw: jest.fn().mockResolvedValue([]),
      $executeRaw: jest.fn(),
    };
    jest.mocked(prisma.$transaction).mockImplementation((callback) => callback(tx as any));

    await expect(service.deleteMovement('movement-1', 'MANUAL', 'user-1')).resolves.toEqual({
      id: 'movement-1',
      sourceType: 'MANUAL',
    });
    expect(tx.cashMovement.delete).toHaveBeenCalledWith({ where: { id: 'movement-1' } });
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'CASH_MOVEMENT_DELETED',
        entityId: 'movement-1',
        userId: 'user-1',
      }),
    });
  });

  it('does not create an audit entry when the manual movement does not exist', async () => {
    const tx = {
      cashMovement: { findUnique: jest.fn().mockResolvedValue(null), delete: jest.fn() },
      cashSession: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
      },
      auditLog: { create: jest.fn() },
      $queryRaw: jest.fn().mockResolvedValue([]),
      $executeRaw: jest.fn(),
    };
    jest.mocked(prisma.$transaction).mockImplementation((callback) => callback(tx as any));

    await expect(service.deleteMovement('missing', 'MANUAL', 'user-1')).rejects.toThrow(
      'Movimiento de caja no encontrado',
    );
    expect(tx.cashMovement.delete).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  describe.each(['Prisma', 'pg'] as const)(
    'rejects deleting MANUAL transfer movements via %s',
    (driver) => {
      it('rejects a transfer movement without deleting or auditing', async () => {
        const movement = {
          id: 'transfer-leg-1',
          type: 'OUT',
          person: 'Caja principal',
          amount: 250,
          movementDate: new Date('2026-07-14T16:00:00.000Z'),
          category: 'Transferencia entre cuentas',
          affectsBalance: true,
          accountId: 'acc-1',
          transferGroupId: 'transfer-group-1',
        };
        const tx = {
          cashMovement: {
            findUnique: jest.fn().mockResolvedValue(movement),
            delete: jest.fn(),
          },
          cashSession: {
            findFirst: jest.fn().mockResolvedValue(null),
            findMany: jest.fn().mockResolvedValue([]),
            update: jest.fn(),
          },
          auditLog: { create: jest.fn() },
          $queryRaw: jest.fn().mockResolvedValue([movement]),
          $executeRaw: jest.fn(),
        };
        jest.mocked(hasPgPool).mockReturnValue(driver === 'pg');
        jest.mocked(prisma.$transaction).mockImplementation((callback) => callback(tx as any));
        jest.mocked(runPgTransaction).mockImplementation((callback) => callback(tx));

        try {
          await expect(service.deleteMovement(movement.id, 'MANUAL', 'user-1')).rejects.toThrow(
            BadRequestException,
          );
          expect(tx.cashMovement.delete).not.toHaveBeenCalled();
          expect(tx.auditLog.create).not.toHaveBeenCalled();
          expect(tx.$executeRaw).not.toHaveBeenCalled();
        } finally {
          jest.mocked(hasPgPool).mockReturnValue(false);
        }
      });
    },
  );

  it('excludes generated movements without deleting their source record', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'payment-1' }]),
      cashSession: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
      },
      cashLedgerExclusion: { upsert: jest.fn() },
      auditLog: { create: jest.fn() },
      $executeRaw: jest.fn(),
    };
    jest.mocked(prisma.$transaction).mockImplementation((callback) => callback(tx as any));

    await expect(service.deleteMovement('payment-1', 'PAYMENT', 'user-1')).resolves.toEqual({
      id: 'payment-1',
      sourceType: 'PAYMENT',
    });
    expect(tx.cashLedgerExclusion.upsert).toHaveBeenCalledWith({
      where: { sourceType_sourceId: { sourceType: 'PAYMENT', sourceId: 'payment-1' } },
      update: { createdById: 'user-1' },
      create: { sourceType: 'PAYMENT', sourceId: 'payment-1', createdById: 'user-1' },
    });
  });
  it('uses the full day aggregate when the movement limit is reached', async () => {
    jest
      .mocked(prisma.$queryRaw)
      .mockResolvedValueOnce(
        Array.from({ length: 2000 }, () => ({
          type: 'IN',
          amount: 1,
          affectsBalance: true,
        })),
      )
      .mockResolvedValueOnce([{ income: 2500, expense: 100 }]);
    const result = await service.findDay('2026-07-14');
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
    expect(result.totals).toMatchObject({ income: 2500, expense: 100, balance: 2400 });
  });

  it('ignores informational entries when summarizing a complete day in memory', async () => {
    jest.mocked(prisma.$queryRaw).mockResolvedValueOnce([
      { type: 'IN', amount: '500', affectsBalance: true },
      { type: 'OUT', amount: '100', affectsBalance: true },
      { type: 'OUT', amount: '900', affectsBalance: false },
    ]);
    const result = await service.findDay('2026-07-14');
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(result.totals).toMatchObject({ income: 500, expense: 100, balance: 400 });
  });

  it('reads affects_balance columns from payments, investment movements, and investor payments and excludes false entries from totals', async () => {
    const loanPaymentRow = {
      id: 'payment-1',
      type: 'IN',
      sourceType: 'PAYMENT',
      amount: '1200',
      affectsBalance: false,
    };
    const investorPaymentRow = {
      id: 'inv-pay-1',
      type: 'OUT',
      sourceType: 'INVESTOR_PAYMENT',
      amount: '400',
      affectsBalance: false,
    };
    const countedRow = {
      id: 'manual-1',
      type: 'IN',
      sourceType: 'MANUAL',
      amount: '300',
      affectsBalance: true,
    };
    jest
      .mocked(prisma.$queryRaw)
      .mockResolvedValueOnce([loanPaymentRow, investorPaymentRow, countedRow]);

    const result = await service.findDay('2026-08-20');
    const sql = jest.mocked(Prisma.sql).mock.calls[0][0].join(' ').replace(/\s+/g, ' ');

    expect(sql).toContain('p.affects_balance AS "affectsBalance"');
    expect(sql).toContain('iim.affects_balance AS "affectsBalance"');
    expect(sql).toContain('ip.affects_balance AS "affectsBalance"');
    expect(result.movements).toEqual([
      { ...loanPaymentRow, amount: 1200 },
      { ...investorPaymentRow, amount: 400 },
      { ...countedRow, amount: 300 },
    ]);
    expect(result.totals).toMatchObject({ income: 300, expense: 0, balance: 300 });
  });

  it('auto-creates the default cash account when none exists', async () => {
    const defaultAccount = {
      id: 'acc-default',
      name: 'Caja principal',
      type: 'CASH',
      isDefault: true,
      active: true,
    };
    jest.mocked(prisma.cashAccount.findFirst).mockResolvedValueOnce(null);
    jest.mocked(prisma.cashAccount.create).mockResolvedValueOnce(defaultAccount as any);

    await expect(service.ensureDefaultAccount()).resolves.toEqual(defaultAccount);
    expect(prisma.cashAccount.create).toHaveBeenCalledWith({
      data: { name: 'Caja principal', type: 'CASH', isDefault: true },
    });
  });

  it('lists accounts ordered with opening balance plus their net movements and assigns orphan movements to the default account', async () => {
    const accounts = [
      {
        id: 'acc-default',
        name: 'Caja principal',
        type: 'CASH',
        openingBalance: 100,
        isDefault: true,
        active: true,
        createdAt: new Date('2026-01-01'),
      },
      {
        id: 'acc-bank',
        name: 'Banco Popular',
        type: 'BANK',
        openingBalance: 50,
        isDefault: false,
        active: true,
        createdAt: new Date('2026-01-02'),
      },
    ];
    jest.mocked(prisma.cashAccount.findFirst).mockResolvedValueOnce(accounts[0] as any);
    jest.mocked(prisma.cashAccount.findMany).mockResolvedValueOnce(accounts as any);
    jest.mocked(prisma.$queryRaw).mockResolvedValueOnce([
      { accountId: 'acc-default', net: 300 },
      { accountId: 'acc-bank', net: -75.5 },
    ]);

    const result = await service.listAccounts();

    expect(prisma.cashAccount.findMany).toHaveBeenCalledWith({
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
    expect(result).toEqual([
      { ...accounts[0], balance: 400 },
      { ...accounts[1], balance: -25.5 },
    ]);
    const [template] = jest.mocked(prisma.$queryRaw).mock.calls[0];
    const sql = (template as unknown as TemplateStringsArray).join(' ');
    expect(sql).toContain('cash_ledger_exclusions');
    expect(sql).toContain('ledger."affectsBalance" = TRUE');
  });

  it('creates an account, unsets the previous default and records an audit entry', async () => {
    const tx = {
      cashAccount: {
        updateMany: jest.fn(),
        create: jest.fn().mockResolvedValue({
          id: 'acc-bank',
          name: 'Banco Popular',
          type: 'BANK',
          bankName: 'Popular',
          accountNumber: '123',
          openingBalance: 100,
          isDefault: true,
          active: true,
        }),
      },
      auditLog: { create: jest.fn() },
    };
    jest.mocked(prisma.$transaction).mockImplementation((callback) => callback(tx as any));

    const result = await service.createAccount(
      {
        name: ' Banco Popular ',
        type: 'BANK',
        bankName: ' Popular ',
        accountNumber: ' 123 ',
        openingBalance: 100,
        isDefault: true,
      },
      'admin-1',
    );

    expect(tx.cashAccount.updateMany).toHaveBeenCalledWith({
      where: { isDefault: true },
      data: { isDefault: false },
    });
    expect(tx.cashAccount.create).toHaveBeenCalledWith({
      data: {
        name: 'Banco Popular',
        type: 'BANK',
        bankName: 'Popular',
        accountNumber: '123',
        openingBalance: 100,
        isDefault: true,
      },
    });
    expect(result).toMatchObject({ id: 'acc-bank' });
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'admin-1',
        action: 'CASH_ACCOUNT_CREATED',
        entityId: 'acc-bank',
      }),
    });
  });

  it('rejects a transfer to the same account', async () => {
    await expect(
      service.createTransfer(
        {
          fromAccountId: 'acc-1',
          toAccountId: 'acc-1',
          amount: 100,
          movementDate: '2026-07-14',
        },
        'admin-1',
      ),
    ).rejects.toThrow('deben ser diferentes');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('creates a linked OUT/IN transfer pair atomically with a shared group id and audit entry', async () => {
    const tx = {
      cashAccount: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce({ id: 'acc-1', name: 'Caja principal', active: true })
          .mockResolvedValueOnce({ id: 'acc-2', name: 'Banco Popular', active: true }),
      },
      cashMovement: {
        create: jest
          .fn()
          .mockResolvedValueOnce({ id: 'out-1' })
          .mockResolvedValueOnce({ id: 'in-1' }),
      },
      auditLog: { create: jest.fn() },
    };
    jest.mocked(prisma.$transaction).mockImplementation((callback) => callback(tx as any));

    const result = await service.createTransfer(
      {
        fromAccountId: 'acc-1',
        toAccountId: 'acc-2',
        amount: 250,
        movementDate: '2026-07-14',
        description: ' Deposito ',
      },
      'admin-1',
    );

    expect(tx.cashMovement.create).toHaveBeenCalledTimes(2);
    const outData = tx.cashMovement.create.mock.calls[0][0].data;
    const inData = tx.cashMovement.create.mock.calls[1][0].data;
    expect(outData).toMatchObject({
      type: 'OUT',
      accountId: 'acc-1',
      amount: 250,
      category: 'Transferencia entre cuentas',
      affectsBalance: true,
      description: 'Deposito',
      movementDate: new Date('2026-07-14T12:00:00.000Z'),
    });
    expect(inData).toMatchObject({
      type: 'IN',
      accountId: 'acc-2',
      amount: 250,
      category: 'Transferencia entre cuentas',
      affectsBalance: true,
      description: 'Deposito',
    });
    expect(outData.transferGroupId).toBeTruthy();
    expect(inData.transferGroupId).toBe(outData.transferGroupId);
    expect(result.transferGroupId).toBe(outData.transferGroupId);
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'admin-1',
        action: 'CASH_TRANSFER_CREATED',
        entityId: outData.transferGroupId,
      }),
    });
  });

  it('rejects transfers to or from inactive accounts', async () => {
    const tx = {
      cashAccount: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce({ id: 'acc-1', name: 'Caja principal', active: true })
          .mockResolvedValueOnce({ id: 'acc-2', name: 'Banco', active: false }),
      },
      cashMovement: { create: jest.fn() },
      auditLog: { create: jest.fn() },
    };
    jest.mocked(prisma.$transaction).mockImplementation((callback) => callback(tx as any));

    await expect(
      service.createTransfer(
        {
          fromAccountId: 'acc-1',
          toAccountId: 'acc-2',
          amount: 10,
          movementDate: '2026-07-14',
        },
        'admin-1',
      ),
    ).rejects.toThrow('inactiva');
    expect(tx.cashMovement.create).not.toHaveBeenCalled();
  });

  it('lists sessions for a date and computes live expected balance for open sessions only', async () => {
    const openSession = {
      id: 'session-open',
      businessDate: '2026-07-14',
      accountId: 'acc-default',
      status: 'OPEN',
      openingBalance: 500,
      account: { id: 'acc-default', isDefault: true },
    };
    const closedSession = {
      id: 'session-closed',
      businessDate: '2026-07-14',
      accountId: 'acc-default',
      status: 'CLOSED',
      openingBalance: 100,
      expectedBalance: 200,
      countedBalance: 195,
      difference: -5,
      account: { id: 'acc-default', isDefault: true },
    };
    jest
      .mocked(prisma.cashSession.findMany)
      .mockResolvedValueOnce([openSession, closedSession] as any);
    jest
      .mocked(prisma.$queryRaw)
      .mockResolvedValueOnce([{ accountId: 'acc-default', net: 200, income: 300, expense: 100 }]);

    const result = await service.getSessions('2026-07-14');

    expect(prisma.cashSession.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { businessDate: '2026-07-14' } }),
    );
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(result[0]).toEqual({ ...openSession, liveExpectedBalance: 700 });
    expect(result[1]).toEqual(closedSession);
    expect(result[1]).not.toHaveProperty('liveExpectedBalance');
  });

  it('uses an indexed pg business_date predicate and one grouped day-net query including legacy null accounts', async () => {
    const accountDate = new Date('2026-01-01T00:00:00.000Z');
    const sessionRow = (overrides: Record<string, unknown>) => ({
      id: 'session-default',
      businessDate: '2026-07-14',
      accountId: 'acc-default',
      openedById: 'user-1',
      closedById: null,
      openingBalance: '500',
      expectedBalance: null,
      countedBalance: null,
      difference: null,
      denominations: null,
      status: 'OPEN',
      notes: null,
      openedAt: new Date('2026-07-14T12:00:00.000Z'),
      closedAt: null,
      accountName: 'Caja principal',
      accountType: 'CASH',
      accountBankName: null,
      accountNumber: null,
      accountOpeningBalance: '0',
      accountIsDefault: true,
      accountActive: true,
      accountCreatedAt: accountDate,
      accountUpdatedAt: accountDate,
      openedByName: 'Usuario',
      closedByName: null,
      ...overrides,
    });
    const defaultOpen = sessionRow({});
    const bankOpen = sessionRow({
      id: 'session-bank',
      accountId: 'acc-bank',
      openingBalance: '100',
      accountName: 'Banco Popular',
      accountType: 'BANK',
      accountIsDefault: false,
    });
    const closed = sessionRow({
      id: 'session-closed',
      status: 'CLOSED',
      expectedBalance: '700',
      countedBalance: '690',
      difference: '-10',
    });
    jest.mocked(hasPgPool).mockReturnValue(true);
    jest
      .mocked(prisma.$queryRaw)
      .mockResolvedValueOnce([defaultOpen, bankOpen, closed])
      .mockResolvedValueOnce([
        { accountId: 'acc-default', net: 300, income: 400, expense: 100 },
        { accountId: 'acc-bank', net: 200, income: 200, expense: 0 },
        { accountId: null, net: 50, income: 50, expense: 0 },
      ]);

    try {
      const result = await service.getSessions('2026-07-14');

      expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
      const [sessionsCall, groupedCall] = jest.mocked(prisma.$queryRaw).mock.calls;
      const sessionsSql = sqlText(sessionsCall[0]);
      expect(sessionsSql).toContain('cs.business_date =');
      expect(sessionsSql).not.toContain('cs.business_date::date');
      expect(sessionsCall.slice(1)).toContain('2026-07-14');

      const groupedSql = sqlText(groupedCall[0]);
      expect(groupedSql).toContain('GROUP BY');
      expect(groupedSql).toContain('ledger."accountId"');
      expect(groupedSql).toContain('cash_ledger_exclusions');

      expect(result.find((session) => session.id === 'session-default')).toMatchObject({
        liveExpectedBalance: 850,
      });
      expect(result.find((session) => session.id === 'session-bank')).toMatchObject({
        liveExpectedBalance: 300,
      });
      const closedResult = result.find((session) => session.id === 'session-closed')!;
      expect(closedResult).not.toHaveProperty('liveExpectedBalance');
    } finally {
      jest.mocked(hasPgPool).mockReturnValue(false);
    }
  });

  it('opens a cash session after checking there is no open session for the account and date', async () => {
    const tx = {
      cashSession: {
        findFirst: jest.fn().mockResolvedValueOnce(null),
        create: jest.fn().mockResolvedValueOnce({
          id: 'session-1',
          businessDate: '2026-07-14',
          accountId: 'acc-1',
          status: 'OPEN',
          openingBalance: 500,
        }),
      },
      auditLog: { create: jest.fn() },
    };
    jest.mocked(prisma.$transaction).mockImplementation((callback) => callback(tx as any));

    const result = await service.openSession(
      {
        businessDate: '2026-07-14',
        accountId: 'acc-1',
        openingBalance: 500,
        notes: ' Apertura ',
      },
      'user-1',
    );

    expect(tx.cashSession.findFirst).toHaveBeenCalledWith({
      where: { businessDate: '2026-07-14', accountId: 'acc-1' },
    });
    expect(tx.cashSession.create).toHaveBeenCalledWith({
      data: {
        businessDate: '2026-07-14',
        accountId: 'acc-1',
        openedById: 'user-1',
        openingBalance: 500,
        status: 'OPEN',
        notes: 'Apertura',
      },
      include: expect.any(Object),
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1',
        action: 'CASH_SESSION_OPENED',
        entityId: 'session-1',
      }),
    });
    expect(result).toMatchObject({ id: 'session-1', status: 'OPEN' });
  });

  it('rejects opening a second session for the same date and account', async () => {
    const tx = {
      cashSession: {
        findFirst: jest.fn().mockResolvedValueOnce({ id: 'existing' }),
        create: jest.fn(),
      },
      auditLog: { create: jest.fn() },
    };
    jest.mocked(prisma.$transaction).mockImplementation((callback) => callback(tx as any));

    await expect(
      service.openSession(
        { businessDate: '2026-07-14', accountId: 'acc-1', openingBalance: 0 },
        'user-1',
      ),
    ).rejects.toThrow('Ya existe una sesión de caja abierta');
    expect(tx.cashSession.create).not.toHaveBeenCalled();
  });

  it.each(['Prisma', 'pg'] as const)(
    'rejects opening another full-day session after a CLOSED session via %s',
    async (driver) => {
      const closed = { id: 'session-closed', status: 'CLOSED' };
      const tx = {
        cashSession: { findFirst: jest.fn().mockResolvedValue(closed), create: jest.fn() },
        $queryRaw: jest.fn().mockResolvedValue([closed]),
        $executeRaw: jest.fn(),
      };
      jest.mocked(hasPgPool).mockReturnValue(driver === 'pg');
      jest.mocked(prisma.$transaction).mockImplementation((callback) => callback(tx as any));
      jest.mocked(runPgTransaction).mockImplementation((callback) => callback(tx));
      try {
        await expect(
          service.openSession(
            {
              businessDate: '2026-07-14',
              accountId: 'acc-default',
              openingBalance: 0,
            },
            'user-1',
          ),
        ).rejects.toThrow('Ya existe una sesión de caja cerrada para esta fecha y cuenta');
        expect(tx.cashSession.create).not.toHaveBeenCalled();
        if (driver === 'pg') {
          expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
          expect(sqlText(tx.$executeRaw.mock.calls[0][0])).toContain('pg_advisory_xact_lock');
          expect(tx.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
            tx.$queryRaw.mock.invocationCallOrder[0],
          );
        }
      } finally {
        jest.mocked(hasPgPool).mockReturnValue(false);
      }
    },
  );

  it('closes a cash session computing expected balance and the counted difference', async () => {
    const tx = {
      cashSession: {
        findUnique: jest.fn().mockResolvedValueOnce({
          id: 'session-1',
          businessDate: '2026-07-14',
          accountId: 'acc-1',
          status: 'OPEN',
          openingBalance: 500,
          account: { id: 'acc-1', isDefault: false },
        }),
        update: jest.fn().mockResolvedValueOnce({
          id: 'session-1',
          status: 'CLOSED',
          expectedBalance: 700,
          countedBalance: 650,
          difference: -50,
        }),
      },
      $queryRaw: jest.fn().mockResolvedValueOnce([{ income: 300, expense: 100 }]),
      auditLog: { create: jest.fn() },
    };
    jest.mocked(prisma.$transaction).mockImplementation((callback) => callback(tx as any));

    const result = await service.closeSession(
      'session-1',
      { countedBalance: 650, denominations: { 100: 6, 50: 1 }, notes: ' Cuadre ' },
      'user-1',
    );

    expect(tx.cashSession.update).toHaveBeenCalledWith({
      where: { id: 'session-1' },
      data: expect.objectContaining({
        status: 'CLOSED',
        closedById: 'user-1',
        closedAt: expect.any(Date),
        expectedBalance: 700,
        countedBalance: 650,
        difference: -50,
        denominations: { 100: 6, 50: 1 },
        notes: 'Cuadre',
      }),
      include: expect.any(Object),
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1',
        action: 'CASH_SESSION_CLOSED',
        entityId: 'session-1',
      }),
    });
    expect(result).toMatchObject({ id: 'session-1', status: 'CLOSED', difference: -50 });
  });

  describe.each(['Prisma', 'pg'] as const)('re-editing closed sessions via %s', (driver) => {
    beforeEach(() => jest.mocked(hasPgPool).mockReturnValue(driver === 'pg'));
    afterEach(() => jest.mocked(hasPgPool).mockReturnValue(false));

    it.each(['2026-12-30', '2026-07-14'])(
      'recalculates the session dated %s from current movements and audits previous values',
      async (businessDate) => {
        const session = {
          id: 'session-closed',
          businessDate,
          accountId: 'acc-default',
          status: 'CLOSED',
          openingBalance: '500.10',
          expectedBalance: '700.10',
          countedBalance: '650.10',
          difference: '-50.00',
          notes: 'Cuadre anterior',
          accountIsDefault: true,
          account: { id: 'acc-default', isDefault: true },
        };
        const denominations = { 100: 8, 10: 2 };
        const next = {
          status: 'CLOSED',
          closedById: 'user-2',
          expectedBalance: 825.35,
          countedBalance: 820.12,
          difference: -5.23,
          denominations,
          notes: 'Cuadre corregido',
        };
        const updated = { ...session, ...next };
        const tx = {
          cashSession: {
            findUnique: jest.fn().mockResolvedValueOnce(session),
            update: jest.fn().mockResolvedValueOnce(updated),
          },
          auditLog: { create: jest.fn() },
          $queryRaw: jest.fn(),
          $executeRaw: jest.fn(),
        };
        jest.mocked(prisma.$transaction).mockImplementation((callback) => callback(tx as any));
        jest.mocked(runPgTransaction).mockImplementation((callback) => callback(tx));
        if (driver === 'pg') tx.$queryRaw.mockResolvedValueOnce([session]);
        tx.$queryRaw.mockResolvedValueOnce([{ income: '450.50', expense: '125.25' }]);
        if (driver === 'pg') tx.$queryRaw.mockResolvedValueOnce([updated]);
        const invalidate = jest.spyOn(readCache, 'invalidateReadCaches');

        try {
          const result = await service.closeSession(
            session.id,
            { countedBalance: 820.124, denominations, notes: ' Cuadre corregido ' },
            'user-2',
          );

          expect(result).toMatchObject({ id: session.id, ...next });
          const netCall = tx.$queryRaw.mock.calls[driver === 'pg' ? 1 : 0] as [
            TemplateStringsArray,
            ...unknown[],
          ];
          expect(netCall[0].join(' ')).toContain('SUM(CASE WHEN ledger.type');
          expect(netCall.slice(1)).toContainEqual(new Date(`${businessDate}T04:00:00Z`));
          const oldValues = { countedBalance: 650.1, difference: -50, notes: 'Cuadre anterior' };
          const newValues = {
            businessDate,
            accountId: session.accountId,
            openingBalance: 500.1,
            expectedBalance: next.expectedBalance,
            countedBalance: next.countedBalance,
            difference: next.difference,
            denominations,
            notes: next.notes,
          };
          if (driver === 'Prisma') {
            expect(tx.cashSession.update).toHaveBeenCalledWith({
              where: { id: session.id },
              data: { ...next, closedAt: expect.any(Date) },
              include: expect.any(Object),
            });
            expect(tx.auditLog.create).toHaveBeenCalledWith({
              data: {
                userId: 'user-2',
                action: 'CASH_SESSION_UPDATED',
                entityType: 'CashSession',
                entityId: session.id,
                oldValues,
                newValues,
              },
            });
          } else {
            const updateCall = tx.$executeRaw.mock.calls.find(([arg]) =>
              sqlText(arg).includes('UPDATE cash_sessions'),
            );
            expect(updateCall).toBeDefined();
            const [updateSql, ...updateValues] = updateCall!;
            expect(sqlText(updateSql)).toContain('closed_at = NOW()');
            expect(sqlText(updateSql)).toContain("status = 'CLOSED'");
            expect(updateValues).toEqual([
              'user-2',
              825.35,
              820.12,
              -5.23,
              JSON.stringify(denominations),
              next.notes,
              session.id,
            ]);
            const auditCall = tx.$executeRaw.mock.calls.find(([arg]) =>
              sqlText(arg).includes('INSERT INTO audit_logs'),
            );
            expect(auditCall).toBeDefined();
            expect(auditCall![0]).toEqual(expect.anything());
            expect((auditCall as unknown[]).slice(1)).toEqual([
              expect.any(String),
              'user-2',
              'CASH_SESSION_UPDATED',
              session.id,
              JSON.stringify(oldValues),
              JSON.stringify(newValues),
            ]);
            expect(sqlText(auditCall![0])).toContain('old_values, new_values');
          }
          expect(invalidate).toHaveBeenCalledTimes(1);
        } finally {
          invalidate.mockRestore();
        }
      },
    );
  });

  it('filters the day ledger by account, including null-account rows only for the default account', async () => {
    jest.mocked(prisma.$queryRaw).mockResolvedValueOnce([]);

    await service.findDay('2026-07-14', 'acc-bank');

    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    const filterCall = jest.mocked(Prisma.sql).mock.calls[1];
    const filterSql = (filterCall[0] as unknown as TemplateStringsArray).join(' ');
    expect(filterSql).toContain('ledger."accountId" =');
    expect(filterSql).toContain('ledger."accountId" IS NULL');
    expect(filterSql).toContain('default_account.is_default = TRUE');
    expect(filterCall.slice(1)).toEqual(['acc-bank', 'acc-bank']);
  });

  it('persists accountId when creating a manual cash movement', async () => {
    const tx = {
      cashMovement: {
        create: jest.fn().mockResolvedValue({ id: 'movement-1' }),
      },
      auditLog: { create: jest.fn() },
    };
    jest.mocked(prisma.$transaction).mockImplementation((callback) => callback(tx as any));

    await service.createManual(
      {
        type: 'OUT',
        person: 'Alquiler',
        amount: 100,
        movementDate: '2026-07-14',
        accountId: ' acc-bank ',
      },
      'user-1',
    );

    expect(tx.cashMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ accountId: 'acc-bank' }),
      }),
    );
  });

  describe.each(['Prisma', 'pg'] as const)('updateMovement via %s', (driver) => {
    const movement = {
      id: 'movement-1',
      type: 'IN',
      person: 'Capital inicial',
      amount: 100,
      movementDate: new Date('2026-07-14T16:00:00.000Z'),
      category: 'Entrada manual',
      paymentMethod: 'Efectivo',
      description: 'Original',
      affectsBalance: true,
      accountId: 'acc-default',
      transferGroupId: null,
    };
    const tx = {
      cashMovement: { findUnique: jest.fn(), update: jest.fn() },
      cashAccount: { findFirst: jest.fn().mockResolvedValue({ id: 'acc-default' }) },
      cashSession: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      payment: { findUnique: jest.fn(), update: jest.fn() },
      investorPayment: { findUnique: jest.fn(), update: jest.fn() },
      investorInvestmentMovement: { findUnique: jest.fn(), update: jest.fn() },
      auditLog: { create: jest.fn() },
      $queryRaw: jest.fn(),
      $executeRaw: jest.fn(),
    };
    let invalidate: jest.SpyInstance;

    beforeEach(() => {
      for (const model of [
        tx.cashMovement,
        tx.payment,
        tx.investorPayment,
        tx.investorInvestmentMovement,
      ]) {
        model.findUnique.mockReset();
        model.update.mockReset();
      }
      tx.cashSession.findFirst.mockReset();
      tx.cashSession.findFirst.mockResolvedValue(null);
      tx.cashSession.findMany.mockReset();
      tx.cashSession.findMany.mockResolvedValue([]);
      tx.cashSession.findUnique.mockReset();
      tx.cashSession.create.mockReset();
      tx.cashSession.update.mockReset();
      tx.auditLog.create.mockReset();
      tx.$queryRaw.mockReset();
      tx.$queryRaw.mockImplementation((strings: unknown) => {
        const sql = sqlText(strings);
        if (sql.includes('FROM cash_sessions')) return Promise.resolve([]);
        if (sql.includes('FROM cash_accounts')) {
          return Promise.resolve([{ id: 'acc-default', isDefault: true }]);
        }
        if (sql.includes('SUM(CASE WHEN ledger.type')) {
          return Promise.resolve([{ income: 0, expense: 0 }]);
        }
        return Promise.resolve([]);
      });
      tx.$executeRaw.mockReset();
      jest.mocked(hasPgPool).mockReturnValue(driver === 'pg');
      jest.mocked(prisma.$transaction).mockImplementation((callback) => callback(tx as any));
      jest.mocked(runPgTransaction).mockImplementation((callback) => callback(tx));
      jest
        .mocked(Prisma.sql)
        .mockImplementation((strings, ...values) => ({ strings, values }) as Prisma.Sql);
      invalidate = jest.spyOn(readCache, 'invalidateReadCaches');
    });

    afterEach(() => {
      jest.mocked(hasPgPool).mockReturnValue(false);
      jest.mocked(Prisma.sql).mockReset();
      invalidate.mockRestore();
    });

    type ManualFixture = Omit<typeof movement, 'description' | 'paymentMethod'> & {
      description: string | null;
      paymentMethod: string | null;
    };
    function mockPgManual(existing: ManualFixture = movement, updated: ManualFixture = movement) {
      tx.$queryRaw.mockImplementation((strings: unknown) => {
        const sql = sqlText(strings);
        if (sql.includes('UPDATE cash_movements')) return Promise.resolve([updated]);
        if (sql.includes('FROM cash_movements')) return Promise.resolve([existing]);
        if (sql.includes('FROM cash_sessions')) return Promise.resolve([]);
        if (sql.includes('SUM(CASE WHEN ledger.type')) {
          return Promise.resolve([{ income: 0, expense: 0 }]);
        }
        return Promise.resolve([]);
      });
    }

    function expectAudit(oldValues: object, newValues: object) {
      if (driver === 'Prisma') {
        expect(tx.auditLog.create).toHaveBeenCalledWith({
          data: {
            userId: 'user-1',
            action: 'CASH_MOVEMENT_UPDATED',
            entityType: 'CashMovement',
            entityId: movement.id,
            oldValues,
            newValues,
          },
        });
      } else {
        const auditCall = tx.$executeRaw.mock.calls
          .filter(([arg]) => sqlText(arg).includes("'CASH_MOVEMENT_UPDATED', 'CashMovement'"))
          .at(-1);
        expect(auditCall).toBeDefined();
        expect((auditCall as unknown[]).slice(2)).toEqual([
          'user-1',
          movement.id,
          JSON.stringify(oldValues),
          JSON.stringify(newValues),
        ]);
      }
    }

    it('updates manual fields, trims text and audits both values', async () => {
      const dto = {
        type: 'OUT' as const,
        person: ' Gastos de oficina ',
        amount: 250.75,
        category: ' Servicios ',
        paymentMethod: ' Banco ',
        description: ' Factura corregida ',
        affectsBalance: false,
      };
      const next = {
        type: 'OUT',
        person: 'Gastos de oficina',
        amount: 250.75,
        category: 'Servicios',
        paymentMethod: 'Banco',
        description: 'Factura corregida',
        affectsBalance: false,
      };
      const updated = { ...movement, ...next };
      tx.cashMovement.findUnique.mockResolvedValueOnce(movement);
      tx.cashMovement.update.mockResolvedValueOnce(updated);
      if (driver === 'pg') mockPgManual(movement, updated);

      await expect(service.updateMovement(movement.id, ' manual ', dto, 'user-1')).resolves.toEqual(
        updated,
      );
      if (driver === 'Prisma') {
        expect(tx.cashMovement.update).toHaveBeenCalledWith({
          where: { id: movement.id },
          data: next,
        });
      } else {
        const updateCall = tx.$queryRaw.mock.calls.find(([arg]) =>
          sqlText(arg).includes('UPDATE cash_movements'),
        );
        expect(updateCall).toBeDefined();
        expect((updateCall as unknown[]).slice(1)).toEqual([
          next.type,
          next.person,
          next.amount,
          next.category,
          next.paymentMethod,
          next.description,
          next.affectsBalance,
          movement.id,
        ]);
      }
      const oldValues = { ...movement };
      Reflect.deleteProperty(oldValues, 'id');
      const manualOld = {
        sourceType: 'MANUAL',
        type: oldValues.type,
        person: oldValues.person,
        amount: Number(oldValues.amount),
        category: oldValues.category,
        paymentMethod: oldValues.paymentMethod,
        description: oldValues.description,
        affectsBalance: oldValues.affectsBalance,
      };
      expectAudit(manualOld, { sourceType: 'MANUAL', ...next });
      expect(invalidate).toHaveBeenCalledTimes(1);
    });

    it.each([
      [{ affectsBalance: false }, { ...movement, affectsBalance: false }],
      [
        { description: ' ', paymentMethod: ' ', category: ' ' },
        { ...movement, description: null, paymentMethod: null },
      ],
    ])('preserves omitted fields and clears nullable text: %j', async (dto, updated) => {
      tx.cashMovement.findUnique.mockResolvedValueOnce(movement);
      tx.cashMovement.update.mockResolvedValueOnce(updated);
      if (driver === 'pg') mockPgManual(movement, updated);
      await expect(service.updateMovement(movement.id, 'MANUAL', dto, 'user-1')).resolves.toEqual(
        updated,
      );
      const next = { ...updated };
      Reflect.deleteProperty(next, 'id');
      if (driver === 'Prisma') {
        const data = tx.cashMovement.update.mock.calls[0][0].data;
        if ('affectsBalance' in dto && dto.affectsBalance !== undefined) {
          expect(data).toEqual({ affectsBalance: false });
        } else {
          expect(data).toMatchObject({ description: null, paymentMethod: null });
          expect(data).not.toHaveProperty('type');
          expect(data).not.toHaveProperty('person');
          expect(data).not.toHaveProperty('amount');
          expect(data).not.toHaveProperty('affectsBalance');
        }
      } else {
        const updateCall = tx.$queryRaw.mock.calls.find(([arg]) =>
          sqlText(arg).includes('UPDATE cash_movements'),
        );
        expect(updateCall).toBeDefined();
        expect((updateCall as unknown[]).slice(1)).toEqual([
          next.type,
          next.person,
          next.amount,
          next.category,
          next.paymentMethod,
          next.description,
          next.affectsBalance,
          movement.id,
        ]);
      }
    });

    if (driver === 'Prisma') {
      it('sends only provided fields in Prisma partial manual updates', async () => {
        const updated = { ...movement, amount: 42 };
        tx.cashMovement.findUnique.mockResolvedValueOnce(movement);
        tx.cashMovement.update.mockResolvedValueOnce(updated);

        await expect(
          service.updateMovement(movement.id, 'MANUAL', { amount: 42 }, 'user-1'),
        ).resolves.toEqual(updated);

        expect(tx.cashMovement.update).toHaveBeenCalledWith({
          where: { id: movement.id },
          data: { amount: 42 },
        });
        expect(Object.keys(tx.cashMovement.update.mock.calls[0][0].data)).toEqual(['amount']);
      });

      it('rejects editing a transfer movement from MANUAL without writing', async () => {
        const transfer = {
          ...movement,
          category: 'Transferencia entre cuentas',
          transferGroupId: 'transfer-group-1',
        };
        tx.cashMovement.findUnique.mockResolvedValueOnce(transfer);

        await expect(
          service.updateMovement(movement.id, 'MANUAL', { amount: 10 }, 'user-1'),
        ).rejects.toThrow(BadRequestException);
        expect(tx.cashMovement.update).not.toHaveBeenCalled();
        expect(tx.auditLog.create).not.toHaveBeenCalled();
        expect(tx.$executeRaw).not.toHaveBeenCalled();
        expect(invalidate).not.toHaveBeenCalled();
      });
    }

    if (driver === 'pg') {
      it('rejects editing a transfer movement from MANUAL without writing', async () => {
        const transfer = {
          ...movement,
          category: 'Transferencia entre cuentas',
          transferGroupId: 'transfer-group-1',
        };
        tx.$queryRaw.mockResolvedValueOnce([transfer]);

        await expect(
          service.updateMovement(movement.id, 'MANUAL', { amount: 10 }, 'user-1'),
        ).rejects.toThrow(BadRequestException);
        expect(tx.cashMovement.update).not.toHaveBeenCalled();
        expect(tx.auditLog.create).not.toHaveBeenCalled();
        expect(tx.$executeRaw).not.toHaveBeenCalled();
        expect(invalidate).not.toHaveBeenCalled();
      });
    }

    it.each([
      ['PAYMENT', 'payment', 'payments'],
      ['INVESTOR_PAYMENT', 'investorPayment', 'investor_payments'],
      ['INVESTMENT_CAPITAL', 'investorInvestmentMovement', 'investor_investment_movements'],
    ] as const)('toggles affectsBalance for %s', async (sourceType, model, table) => {
      for (const affectsBalance of [false, true]) {
        tx[model].findUnique.mockResolvedValueOnce({ affectsBalance: !affectsBalance });
        tx.$queryRaw.mockResolvedValueOnce([{ affectsBalance: !affectsBalance }]);
        await expect(
          service.updateMovement(movement.id, sourceType, { affectsBalance }, 'user-1'),
        ).resolves.toEqual({ id: movement.id, sourceType, affectsBalance });
        if (driver === 'Prisma') {
          expect(tx[model].findUnique).toHaveBeenLastCalledWith({
            where: { id: movement.id },
          });
          expect(tx[model].update).toHaveBeenLastCalledWith({
            where: { id: movement.id },
            data: { affectsBalance },
          });
        } else {
          const queryCall = tx.$queryRaw.mock.calls
            .filter(([arg]) => sqlText(arg).includes(`FROM ${table}`))
            .at(-1);
          expect(queryCall).toBeDefined();
          const updateCall = tx.$executeRaw.mock.calls
            .filter(([arg]) => sqlText(arg).includes(`UPDATE ${table} SET affects_balance =`))
            .at(-1);
          expect(updateCall).toBeDefined();
          const update = updateCall![0] as Prisma.Sql;
          expect(sqlText(update)).toContain(`UPDATE ${table} SET affects_balance =`);
          expect(update.values).toEqual([affectsBalance, movement.id]);
        }
        expectAudit(
          { sourceType, affectsBalance: !affectsBalance },
          { sourceType, affectsBalance },
        );
      }
      expect(invalidate).toHaveBeenCalledTimes(2);
    });

    it.each(['MANUAL', 'PAYMENT', 'INVESTOR_PAYMENT', 'INVESTMENT_CAPITAL'])(
      'rejects a missing %s movement without writes or invalidation',
      async (sourceType) => {
        tx.cashMovement.findUnique.mockResolvedValueOnce(null);
        tx.payment.findUnique.mockResolvedValueOnce(null);
        tx.investorPayment.findUnique.mockResolvedValueOnce(null);
        tx.investorInvestmentMovement.findUnique.mockResolvedValueOnce(null);
        tx.$queryRaw.mockResolvedValueOnce([]);
        await expect(
          service.updateMovement(movement.id, sourceType, { affectsBalance: false }, 'user-1'),
        ).rejects.toThrow(NotFoundException);
        expect(tx.cashMovement.update).not.toHaveBeenCalled();
        expect(tx.payment.update).not.toHaveBeenCalled();
        expect(tx.investorPayment.update).not.toHaveBeenCalled();
        expect(tx.investorInvestmentMovement.update).not.toHaveBeenCalled();
        expect(tx.auditLog.create).not.toHaveBeenCalled();
        expect(tx.$executeRaw).not.toHaveBeenCalled();
        expect(invalidate).not.toHaveBeenCalled();
      },
    );

    it('does not invalidate caches when the transaction fails', async () => {
      const error = new Error('Audit write failed');
      tx.cashMovement.findUnique.mockResolvedValueOnce(movement);
      tx.cashMovement.update.mockResolvedValueOnce(movement);
      tx.auditLog.create.mockRejectedValueOnce(error);
      if (driver === 'pg') mockPgManual(movement, movement);
      tx.$executeRaw.mockRejectedValueOnce(error);
      await expect(
        service.updateMovement(movement.id, 'MANUAL', { amount: 10 }, 'user-1'),
      ).rejects.toThrow(error);
      expect(invalidate).not.toHaveBeenCalled();
    });
  });

  describe.each(['Prisma', 'pg'] as const)(
    'recalculates CLOSED sessions after manual mutations via %s',
    (driver) => {
      const closedSession = {
        id: 'session-closed',
        businessDate: '2026-07-14',
        accountId: 'acc-default',
        status: 'CLOSED',
        openingBalance: 500,
        expectedBalance: 700,
        countedBalance: 650,
        difference: -50,
      };
      const movement = {
        id: 'movement-1',
        type: 'IN',
        person: 'Capital inicial',
        amount: 100,
        movementDate: new Date('2026-07-14T16:00:00.000Z'),
        category: 'Entrada manual',
        paymentMethod: 'Efectivo',
        description: 'Original',
        affectsBalance: true,
        accountId: 'acc-default',
        transferGroupId: null,
      };

      beforeEach(() => {
        jest
          .mocked(Prisma.sql)
          .mockImplementation((strings, ...values) => ({ strings, values }) as Prisma.Sql);
      });

      afterEach(() => {
        jest.mocked(hasPgPool).mockReturnValue(false);
        jest.mocked(Prisma.sql).mockReset();
      });

      function makeTx() {
        const tx = {
          cashMovement: {
            create: jest.fn().mockResolvedValue({ id: movement.id }),
            findUnique: jest.fn().mockResolvedValue(movement),
            update: jest.fn().mockResolvedValue(movement),
            delete: jest.fn().mockResolvedValue(movement),
          },
          cashAccount: {
            findFirst: jest.fn().mockResolvedValue({ id: 'acc-default', isDefault: true }),
            findUnique: jest.fn().mockResolvedValue({ id: 'acc-default', isDefault: true }),
          },
          cashSession: {
            findFirst: jest.fn().mockResolvedValue(closedSession),
            findMany: jest.fn().mockResolvedValue([closedSession]),
            findUnique: jest.fn().mockResolvedValue(closedSession),
            create: jest.fn().mockResolvedValue({ id: 'session-new' }),
            update: jest.fn().mockResolvedValue(closedSession),
          },
          auditLog: { create: jest.fn() },
          $queryRaw: jest.fn().mockImplementation((strings: unknown) => {
            const sql = sqlText(strings);
            if (sql.includes('INSERT INTO cash_movements')) {
              return Promise.resolve([{ id: movement.id }]);
            }
            if (sql.includes('UPDATE cash_sessions')) return Promise.resolve([closedSession]);
            if (sql.includes('UPDATE cash_movements')) return Promise.resolve([movement]);
            if (sql.includes('FROM cash_movements')) return Promise.resolve([movement]);
            if (sql.includes('FROM cash_accounts')) {
              return Promise.resolve([{ id: 'acc-default', isDefault: true, is_default: true }]);
            }
            if (sql.includes('FROM cash_sessions')) return Promise.resolve([closedSession]);
            if (sql.includes('SUM(CASE WHEN ledger.type')) {
              return Promise.resolve([{ income: 200, expense: 100 }]);
            }
            if (sql.includes('FROM users')) {
              return Promise.resolve([{ id: 'user-1', name: 'Usuario' }]);
            }
            return Promise.resolve([]);
          }),
          $executeRaw: jest.fn().mockResolvedValue(1),
        };
        jest.mocked(hasPgPool).mockReturnValue(driver === 'pg');
        jest.mocked(prisma.$transaction).mockImplementation((callback) => callback(tx as any));
        jest.mocked(runPgTransaction).mockImplementation((callback) => callback(tx));
        return tx;
      }

      function rawUpdateCalls(tx: ReturnType<typeof makeTx>) {
        const extract = (calls: unknown[][]) =>
          calls.map((args) => {
            const [first, ...rest] = args;
            const prismaSql = first as { strings?: readonly string[]; values?: unknown[] };
            if (prismaSql && !Array.isArray(first) && Array.isArray(prismaSql.values)) {
              return { sql: sqlText(prismaSql), values: prismaSql.values };
            }
            return { sql: sqlText(first), values: rest };
          });
        return [...extract(tx.$executeRaw.mock.calls), ...extract(tx.$queryRaw.mock.calls)].filter(
          (call) => call.sql.includes('UPDATE cash_sessions'),
        );
      }

      function expectRecalculated(tx: ReturnType<typeof makeTx>) {
        if (driver === 'Prisma') {
          expect(tx.cashSession.update).toHaveBeenCalledWith({
            where: { id: closedSession.id },
            data: { expectedBalance: 600, difference: 50 },
          });
        } else {
          const call = rawUpdateCalls(tx)[0];
          expect(call).toBeDefined();
          expect(call.sql).toContain('expected_balance');
          expect(call.values).toEqual([600, 50, closedSession.id]);
          for (const column of ['counted_balance', 'denominations', 'notes']) {
            expect(call.sql).not.toContain(column);
          }
          expect(tx.$executeRaw).toHaveBeenCalledWith(
            expect.anything(),
            'cash-session:2026-07-14:acc-default',
          );
        }
      }

      it('recalculates the closed session after creating a manual movement', async () => {
        const tx = makeTx();

        await service.createManual(
          {
            type: 'IN',
            person: 'Capital inicial',
            amount: 100,
            movementDate: '2026-07-14T16:00:00.000Z',
            accountId: 'acc-default',
            affectsBalance: true,
          },
          'user-1',
        );

        expectRecalculated(tx);
      });

      it('recalculates the closed session after updating a manual movement', async () => {
        const tx = makeTx();

        await service.updateMovement(movement.id, 'MANUAL', { amount: 150 }, 'user-1');

        expectRecalculated(tx);
      });

      it('recalculates the closed session after deleting a manual movement', async () => {
        const tx = makeTx();

        await service.deleteMovement(movement.id, 'MANUAL', 'user-1');

        expectRecalculated(tx);
      });
    },
  );

  describe('updateMovement validation', () => {
    it.each(['LOAN', 'LOAN_CAPITAL', 'INVESTMENT'])(
      'rejects unsupported source %s',
      async (sourceType) => {
        await expect(
          service.updateMovement('id', sourceType, { affectsBalance: false }, 'user-1'),
        ).rejects.toThrow('Este tipo de movimiento no se puede editar desde Caja');
        expect(prisma.$transaction).not.toHaveBeenCalled();
        expect(runPgTransaction).not.toHaveBeenCalled();
      },
    );

    it('rejects an unknown source type', async () => {
      await expect(service.updateMovement('id', 'invalid', {}, 'user-1')).rejects.toThrow(
        'Tipo de movimiento de caja inválido',
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects an empty manual person', async () => {
      await expect(
        service.updateMovement('id', 'MANUAL', { person: '  ' }, 'user-1'),
      ).rejects.toThrow('La persona o concepto es obligatorio');
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it.each(['PAYMENT', 'INVESTOR_PAYMENT', 'INVESTMENT_CAPITAL'])(
      'rejects every non-affectsBalance field on %s',
      async (sourceType) => {
        const forbidden: UpdateCashMovementDto[] = [
          { type: 'IN' },
          { person: '' },
          { amount: 0 },
          { category: '' },
          { paymentMethod: '' },
          { description: '' },
        ];
        for (const dto of forbidden) {
          await expect(
            service.updateMovement('id', sourceType, { ...dto, affectsBalance: false }, 'user-1'),
          ).rejects.toThrow('Solo se puede editar si este movimiento cuenta en caja');
        }
        expect(prisma.$transaction).not.toHaveBeenCalled();
      },
    );

    it.each(['PAYMENT', 'INVESTOR_PAYMENT', 'INVESTMENT_CAPITAL'])(
      'requires affectsBalance on %s',
      async (sourceType) => {
        const result = service.updateMovement('id', sourceType, {}, 'user-1');
        await expect(result).rejects.toThrow(BadRequestException);
        await expect(result).rejects.toThrow('Debe indicar si el movimiento cuenta en caja');
        expect(prisma.$transaction).not.toHaveBeenCalled();
      },
    );
  });
});
