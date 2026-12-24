import { prisma } from '@inversiones/database';
import type { PortfolioScope } from '../../common/portfolio-scope';

const adminScope: PortfolioScope = { userId: 'admin', isAdmin: true, portfolioIds: [] };
import { SearchService } from './search.service';

jest.mock('@inversiones/database', () => ({
  prisma: {
    client: { findMany: jest.fn() },
    loan: { findMany: jest.fn() },
    investor: { findMany: jest.fn() },
  },
}));

describe('SearchService', () => {
  beforeEach(() => jest.clearAllMocks());

  it.each([
    ['8095551234', undefined],
    ['00112345678', 112345678],
    ['2147483648', undefined],
    ['99999999999999999999', undefined],
    ['0', undefined],
    ['2147483647', 2147483647],
    ['1', 1],
  ])('bounds the numeric loan filter for %s', async (query, expected) => {
    jest.mocked(prisma.client.findMany).mockResolvedValue([]);
    jest.mocked(prisma.loan.findMany).mockResolvedValue([]);
    jest.mocked(prisma.investor.findMany).mockResolvedValue([]);
    await new SearchService().search(adminScope, query);
    const serialized = JSON.stringify(jest.mocked(prisma.loan.findMany).mock.calls[0][0]?.where);
    if (expected === undefined) expect(serialized).not.toContain('"loanNumber":');
    else expect(serialized).toContain('"loanNumber":' + expected);
  });

  it('marks a matched investor with a loan as investor and borrower', async () => {
    jest
      .mocked(prisma.client.findMany)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ identification: '001-1234567-8' }] as never);
    jest.mocked(prisma.loan.findMany).mockResolvedValue([]);
    jest.mocked(prisma.investor.findMany).mockResolvedValueOnce([
      {
        id: 'investor-1',
        name: 'Ana Pérez',
        code: 'INV-0001',
        cedula: '001-1234567-8',
        phone: null,
      },
    ] as never);

    const results = await new SearchService().search(adminScope, 'Ana');

    expect(results).toEqual([
      expect.objectContaining({
        kind: 'INVESTOR',
        href: '/inversionistas/investor-1',
        roles: ['INVESTOR', 'BORROWER'],
      }),
    ]);
  });

  it('matches multi-word names like "juan bonilla" by requiring every word across first/last name', async () => {
    jest.mocked(prisma.client.findMany).mockResolvedValue([]);
    jest.mocked(prisma.loan.findMany).mockResolvedValue([]);
    jest.mocked(prisma.investor.findMany).mockResolvedValue([]);

    await new SearchService().search(adminScope, 'juan bonilla');

    const where = JSON.stringify(jest.mocked(prisma.client.findMany).mock.calls[0][0]?.where);
    expect(where).toContain('"contains":"juan"');
    expect(where).toContain('"contains":"bonilla"');
  });
});
