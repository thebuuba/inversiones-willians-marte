import { Prisma, prisma } from '@inversiones/database';
import { CashService } from './cash.service';

jest.mock('@inversiones/database', () => ({
  Prisma: { sql: jest.fn() },
  prisma: { $transaction: jest.fn(), $queryRaw: jest.fn() },
}));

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
  });

  it('creates the movement and audit record atomically', async () => {
    const tx = {
      cashMovement: {
        create: jest.fn().mockResolvedValue({ id: 'movement-1' }),
      },
      auditLog: { create: jest.fn() },
    };
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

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

  it('deletes only an existing manual movement and records the audit entry', async () => {
    const movement = {
      id: 'movement-1',
      type: 'OUT',
      person: 'Compra de agua',
      amount: 250,
      movementDate: new Date('2026-07-14T16:00:00.000Z'),
      category: 'Salida manual',
      affectsBalance: true,
    };
    const tx = {
      cashMovement: {
        findUnique: jest.fn().mockResolvedValue(movement),
        delete: jest.fn().mockResolvedValue(movement),
      },
      auditLog: { create: jest.fn() },
    };
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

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
      auditLog: { create: jest.fn() },
    };
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

    await expect(service.deleteMovement('missing', 'MANUAL', 'user-1')).rejects.toThrow(
      'Movimiento de caja no encontrado',
    );
    expect(tx.cashMovement.delete).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('excludes generated movements without deleting their source record', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'payment-1' }]),
      cashLedgerExclusion: { upsert: jest.fn() },
      auditLog: { create: jest.fn() },
    };
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as any));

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
});
