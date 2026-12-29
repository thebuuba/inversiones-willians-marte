import { hasPgPool, prisma } from '@inversiones/database';
import {
  hasUserPermission,
  resolvePortfolioScope,
  loanWhereVisible,
  clientWhereVisible,
  loanScopeSql,
  clientScopeSql,
  assertLoanAccess,
  assertClientAccess,
} from '../../common/portfolio-scope';

jest.mock('@inversiones/database', () => ({
  hasPgPool: jest.fn().mockReturnValue(false),
  Prisma: {
    sql: (strings: TemplateStringsArray, ...values: unknown[]) => ({ strings, values }),
    join: (values: unknown[]) => values,
  },
  prisma: {
    userPortfolio: { findMany: jest.fn() },
    loan: { findUnique: jest.fn() },
    client: { findUnique: jest.fn() },
    $queryRaw: jest.fn(),
  },
}));

describe('granular portfolio scope', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(hasPgPool).mockReturnValue(false);
  });

  it.each(['SECRETARIA', 'SECRETARIO'] as const)(
    'grants %s all portfolios without administrator privileges',
    async (role) => {
      const user = { id: 'office', role };
      const scope = await resolvePortfolioScope(user);
      expect(scope).toEqual({
        userId: 'office',
        isAdmin: false,
        unrestricted: true,
        portfolioIds: [],
      });
      expect(hasUserPermission(user, 'loans.delete')).toBe(false);
      expect(hasUserPermission(user, 'loans.editConditions')).toBe(false);
      expect(loanWhereVisible(scope)).toBeUndefined();
      expect(clientWhereVisible(scope)).toBeUndefined();
      expect((loanScopeSql(scope) as unknown as { strings: string[] }).strings.join('')).toBe(
        'TRUE',
      );
      expect((clientScopeSql(scope) as unknown as { strings: string[] }).strings.join('')).toBe(
        'TRUE',
      );
      await assertLoanAccess(scope, 'any');
      await assertClientAccess(scope, 99);
      expect(prisma.loan.findUnique).not.toHaveBeenCalled();
      expect(prisma.client.findUnique).not.toHaveBeenCalled();
    },
  );

  it('supports canonical and legacy permission names and explicit denials', () => {
    const user = { id: 'u', role: 'COLLECTOR' as const, permissions: { canVoidPayments: true } };
    expect(hasUserPermission(user, 'payments.void')).toBe(true);
    expect(hasUserPermission(user, 'canVoidPayments')).toBe(true);
    expect(
      hasUserPermission(
        { ...user, permissions: { canVoidPayments: true, 'payments.void': false } },
        'canVoidPayments',
      ),
    ).toBe(false);
  });

  it('lets a collector access all portfolios only with scope.allPortfolios', async () => {
    const user = {
      id: 'u',
      role: 'COLLECTOR' as const,
      permissions: { 'scope.allPortfolios': true },
    };
    expect(await resolvePortfolioScope(user)).toEqual({
      userId: 'u',
      isAdmin: false,
      unrestricted: true,
      portfolioIds: [],
    });
    expect(hasUserPermission(user, 'users.manage')).toBe(false);
  });

  it('honors scope denial for office staff and restricts visibility', async () => {
    const scope = await resolvePortfolioScope({
      id: 'office',
      role: 'SECRETARIA',
      permissions: { 'scope.allPortfolios': false },
      portfolioIds: ['p1'],
    });
    expect(scope.unrestricted).toBe(false);
    expect(loanWhereVisible(scope)).toEqual({
      OR: [{ portfolioId: { in: ['p1'] } }, { createdById: 'office' }],
    });
    jest
      .mocked(prisma.loan.findUnique)
      .mockResolvedValue({ id: 'loan', createdById: 'other', portfolioId: 'p2' } as any);
    await expect(assertLoanAccess(scope, 'loan')).rejects.toThrow('You cannot access this loan');
  });

  it('loads assignments through both adapters for restricted collectors', async () => {
    jest.mocked(prisma.userPortfolio.findMany).mockResolvedValue([{ portfolioId: 'p1' }] as any);
    expect((await resolvePortfolioScope({ id: 'u', role: 'COLLECTOR' })).portfolioIds).toEqual([
      'p1',
    ]);
    jest.mocked(hasPgPool).mockReturnValue(true);
    jest.mocked(prisma.$queryRaw).mockResolvedValue([{ portfolioId: 'p2' }]);
    expect((await resolvePortfolioScope({ id: 'u', role: 'COLLECTOR' })).portfolioIds).toEqual([
      'p2',
    ]);
  });
});
