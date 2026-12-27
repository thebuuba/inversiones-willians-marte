import { prisma } from '@inversiones/database';
import { inferDefaultPaymentMethodForPortfolio } from '@inversiones/shared';
import { invalidateReadCaches } from '../../common/read-cache';
import { PortfoliosService } from './portfolios.service';
import type { PortfolioScope } from '../../common/portfolio-scope';

const adminScope: PortfolioScope = { userId: 'admin', isAdmin: true, portfolioIds: [] };

jest.mock('../../common/read-cache', () => ({
  ...jest.requireActual('../../common/read-cache'),
  invalidateReadCaches: jest.fn(),
}));

jest.mock('@inversiones/database', () => ({
  Prisma: jest.requireActual('@inversiones/database').Prisma,
  prisma: {
    $queryRaw: jest.fn(),
    portfolio: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    systemSettings: {
      findUnique: jest.fn(),
    },
    auditLog: {
      create: jest.fn(),
    },
  },
}));

describe('PortfoliosService', () => {
  let service: PortfoliosService;

  beforeEach(() => {
    service = new PortfoliosService();
    jest.mocked(prisma.systemSettings.findUnique).mockResolvedValue({ id: 1, graceDays: 7 } as any);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  it('invalidates cached reads after creating a portfolio', async () => {
    jest.mocked(prisma.portfolio.create).mockResolvedValue({ id: 'new' } as any);
    await expect(service.create({ name: 'Nueva' }, 'admin')).resolves.toEqual({ id: 'new' });
    expect(invalidateReadCaches).toHaveBeenCalledTimes(1);
  });

  it('returns lightweight SQL totals for every loan without loading nested records', async () => {
    const row = {
      id: 'portfolio-1',
      name: 'Principal',
      description: null,
      color: '#0B756B',
      defaultPaymentMethod: 'Efectivo',
      createdAt: new Date(),
      updatedAt: new Date(),
      loanCount: 250,
      principalTotal: '125000.50',
      balanceTotal: '90000.25',
    };
    jest.mocked(prisma.$queryRaw).mockResolvedValue([row]);
    const result = await service.findAll(adminScope, 20, 10, true);
    expect(result[0]).toEqual(
      expect.objectContaining({
        id: row.id,
        loans: [],
        _count: { loans: 250 },
        totals: { principal: 125000.5, balance: 90000.25 },
      }),
    );
    expect(prisma.portfolio.findMany).not.toHaveBeenCalled();
    const query = jest.mocked(prisma.$queryRaw).mock.calls[0][0] as {
      values: unknown[];
      strings: string[];
    };
    expect(query.values).toEqual([20, 10]);
    expect(query.strings.join('')).toContain('GROUP BY p.id');
  });

  it('restricts lightweight SQL results to owned or assigned portfolios', async () => {
    jest.mocked(prisma.$queryRaw).mockResolvedValue([]);
    await service.findAll({ userId: 'collector', isAdmin: false, portfolioIds: [] }, 10, 0, true);
    const query = jest.mocked(prisma.$queryRaw).mock.calls[0][0] as {
      values: unknown[];
      strings: string[];
    };
    expect(query.values).toEqual(['collector', 'collector', 10, 0]);
    expect(query.strings.join('')).toContain('EXISTS (SELECT 1 FROM user_portfolios');
  });

  it('falls back to the ORM when a partial client has no raw-query method', async () => {
    const queryRaw = prisma.$queryRaw;
    Object.defineProperty(prisma, '$queryRaw', { value: undefined, configurable: true });
    try {
      jest.mocked(prisma.portfolio.findMany).mockResolvedValue([
        {
          id: 'portfolio-1',
          name: 'Principal',
          description: null,
          color: '#0B756B',
          createdAt: new Date(),
          updatedAt: new Date(),
          _count: { loans: 0 },
          loans: [],
        },
      ] as any);
      const result = await service.findAll(adminScope, 10, 0, true);
      expect(result[0]).toEqual(
        expect.objectContaining({
          loans: [],
          totals: { principal: 0, balance: 0 },
          _count: { loans: 0 },
        }),
      );
      expect(prisma.portfolio.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          take: 10,
          skip: 0,
        }),
      );
    } finally {
      Object.defineProperty(prisma, '$queryRaw', { value: queryRaw, configurable: true });
    }
  });

  it('preserves access checks before returning a portfolio', async () => {
    jest.mocked(prisma.portfolio.findUnique).mockResolvedValue({
      id: 'private',
      createdById: 'other',
      assignments: [],
    } as any);
    await expect(
      service.findOne({ userId: 'collector', isAdmin: false, portfolioIds: [] }, 'private'),
    ).rejects.toThrow('You cannot access this portfolio');
  });

  it.each([
    ['Cobros 25', 'Tarjeta de crédito'],
    ['15 y 30 con Tarjeta', 'Tarjeta de crédito'],
    ['15 y 30 sin Tarjeta', 'Efectivo'],
  ] as const)('infers the default payment method for %s', (name, expected) => {
    expect(inferDefaultPaymentMethodForPortfolio({ name })).toBe(expected);
  });

  it('honors an explicit Efectivo payment method over name inference', () => {
    expect(
      inferDefaultPaymentMethodForPortfolio({
        name: 'Cobros 25 con Tarjeta',
        defaultPaymentMethod: ' Efectivo ',
      }),
    ).toBe('Efectivo');
  });

  it('updates provided fields and writes an audit event', async () => {
    const portfolio = {
      id: 'portfolio-1',
      name: 'Cobros 25',
      description: null,
      color: '#5FA37D',
      defaultPaymentMethod: 'Efectivo',
      createdAt: new Date(),
      updatedAt: new Date(),
      _count: { loans: 0 },
      loans: [],
    };
    jest
      .mocked(prisma.portfolio.findUnique)
      .mockResolvedValueOnce(portfolio as any)
      .mockResolvedValueOnce({
        ...portfolio,
        name: 'Cobros 25 actualizado',
        defaultPaymentMethod: 'Tarjeta de crédito',
      } as any);
    jest.mocked(prisma.portfolio.update).mockResolvedValue(portfolio as any);

    const result = await service.update(
      adminScope,
      'portfolio-1',
      { name: 'Cobros 25 actualizado', defaultPaymentMethod: 'Tarjeta de crédito' },
      'admin-1',
    );

    expect(prisma.portfolio.update).toHaveBeenCalledWith({
      where: { id: 'portfolio-1' },
      data: {
        name: 'Cobros 25 actualizado',
        defaultPaymentMethod: 'Tarjeta de crédito',
      },
    });
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: {
        userId: 'admin-1',
        action: 'PORTFOLIO_UPDATED',
        entityType: 'Portfolio',
        entityId: 'portfolio-1',
      },
    });
    expect(result.defaultPaymentMethod).toBe('Tarjeta de crédito');
    expect(invalidateReadCaches).toHaveBeenCalledTimes(1);
  });

  it('writes an audit event when a portfolio is deleted', async () => {
    jest.mocked(prisma.portfolio.findUnique).mockResolvedValue({
      id: 'portfolio-1',
      name: 'Principal',
      description: null,
      color: '#5FA37D',
      createdAt: new Date(),
      updatedAt: new Date(),
      _count: { loans: 0 },
      loans: [],
    } as any);
    jest.mocked(prisma.portfolio.delete).mockResolvedValue({ id: 'portfolio-1' } as any);

    await service.remove(adminScope, 'portfolio-1', 'admin-1');
    expect(invalidateReadCaches).toHaveBeenCalledTimes(1);

    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'admin-1',
        action: 'PORTFOLIO_DELETED',
        entityType: 'Portfolio',
        entityId: 'portfolio-1',
        oldValues: { name: 'Principal' },
      }),
    });
  });

  it('returns the next payment and the outstanding overdue amount', async () => {
    const dueDate = new Date('2020-07-30T12:00:00.000Z');
    jest.mocked(prisma.portfolio.findUnique).mockResolvedValue({
      id: 'portfolio-1',
      name: 'Principal',
      description: null,
      color: '#5FA37D',
      createdAt: new Date(),
      updatedAt: new Date(),
      _count: { loans: 1 },
      loans: [
        {
          id: 'loan-1',
          loanNumber: 2,
          clientId: 1,
          principal: 70000,
          interestRate: 10,
          interestType: 'FIXED',
          totalAmount: 80000,
          balance: 66010,
          status: 'OVERDUE',
          createdAt: new Date(),
          schedule: [
            { dueDate, amount: 5000, paidAmount: 1000, status: 'PARTIAL' },
            { dueDate: new Date('2020-08-30'), amount: 5000, paidAmount: null, status: 'PENDING' },
          ],
          client: { id: 1, firstName: 'Ana', lastName: 'Pérez', identification: null, phone: null },
          product: { id: 'product-1', name: 'Préstamo Comercial' },
        },
      ],
    } as any);

    const portfolio = await service.findOne(adminScope, 'portfolio-1');

    expect(portfolio.loans[0]).toEqual(
      expect.objectContaining({
        nextPaymentDate: dueDate,
        amountToCollect: 9000,
      }),
    );
  });

  it('sums pending (0..7d) and overdue (>7d) due installments using remaining balances', async () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 6, 15, 12, 0, 0));
    jest.mocked(prisma.portfolio.findUnique).mockResolvedValue({
      id: 'portfolio-1',
      name: 'Principal',
      description: null,
      color: '#5FA37D',
      createdAt: new Date(),
      updatedAt: new Date(),
      _count: { loans: 1 },
      loans: [
        {
          id: 'loan-1',
          loanNumber: 3,
          clientId: 1,
          principal: 50000,
          interestRate: 10,
          interestType: 'FIXED',
          totalAmount: 60000,
          balance: 40000,
          status: 'ACTIVE',
          createdAt: new Date(),
          schedule: [
            // 10 days past due (overdue > 7d)
            {
              dueDate: new Date(2026, 6, 5, 12, 0, 0),
              amount: 5000,
              paidAmount: 0,
              status: 'PENDING',
            },
            // 3 days past due (pending within grace, partial from overpayment)
            {
              dueDate: new Date(2026, 6, 12, 12, 0, 0),
              amount: 5000,
              paidAmount: 2000,
              status: 'PARTIAL',
            },
            // Future partial installment (must NOT be included)
            {
              dueDate: new Date(2026, 6, 25, 12, 0, 0),
              amount: 5000,
              paidAmount: 1000,
              status: 'PARTIAL',
            },
          ],
          client: { id: 1, firstName: 'Luis', lastName: 'Mora', identification: null, phone: null },
          product: { id: 'product-1', name: 'Préstamo Personal' },
        },
      ],
    } as any);

    const portfolio = await service.findOne(adminScope, 'portfolio-1');

    expect(portfolio.loans[0]).toEqual(
      expect.objectContaining({
        amountToCollect: 8000,
        collectionStatus: 'LATE',
      }),
    );
  });

  it('returns amountToCollect = 0 when only future PARTIAL or PENDING installments exist', async () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 6, 15, 12, 0, 0));
    const futureDate = new Date(2026, 6, 25, 12, 0, 0);
    jest.mocked(prisma.portfolio.findUnique).mockResolvedValue({
      id: 'portfolio-1',
      name: 'Principal',
      description: null,
      color: '#5FA37D',
      createdAt: new Date(),
      updatedAt: new Date(),
      _count: { loans: 1 },
      loans: [
        {
          id: 'loan-2',
          loanNumber: 4,
          clientId: 2,
          principal: 20000,
          interestRate: 10,
          interestType: 'FIXED',
          totalAmount: 24000,
          balance: 17000,
          status: 'ACTIVE',
          createdAt: new Date(),
          schedule: [
            { dueDate: futureDate, amount: 5000, paidAmount: 2000, status: 'PARTIAL' },
            {
              dueDate: new Date(2026, 7, 25, 12, 0, 0),
              amount: 5000,
              paidAmount: 0,
              status: 'PENDING',
            },
          ],
          client: { id: 2, firstName: 'Ana', lastName: 'Gómez', identification: null, phone: null },
          product: { id: 'product-1', name: 'Préstamo Personal' },
        },
      ],
    } as any);

    const portfolio = await service.findOne(adminScope, 'portfolio-1');

    expect(portfolio.loans[0]).toEqual(
      expect.objectContaining({
        nextPaymentDate: futureDate,
        amountToCollect: 0,
        collectionStatus: 'CURRENT',
      }),
    );
  });
});
