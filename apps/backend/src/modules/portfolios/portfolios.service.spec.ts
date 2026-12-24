import { prisma } from '@inversiones/database';
import { PortfoliosService } from './portfolios.service';
import type { PortfolioScope } from '../../common/portfolio-scope';

const adminScope: PortfolioScope = { userId: 'admin', isAdmin: true, portfolioIds: [] };

jest.mock('@inversiones/database', () => ({
  prisma: {
    portfolio: {
      findUnique: jest.fn(),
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
