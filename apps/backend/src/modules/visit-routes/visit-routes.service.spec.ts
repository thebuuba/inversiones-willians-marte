import { ForbiddenException } from '@nestjs/common';
import { hasPgPool, prisma } from '@inversiones/database';
import { VisitRoutesService } from './visit-routes.service';

jest.mock('@inversiones/database', () => ({
  hasPgPool: jest.fn().mockReturnValue(true),
  Prisma: {
    sql: (strings: TemplateStringsArray, ...values: unknown[]) => ({ strings, values }),
    join: (items: unknown[]) => items,
    empty: '',
  },
  prisma: {
    $executeRaw: jest.fn(),
    $queryRaw: jest.fn(),
  },
}));

describe('VisitRoutesService', () => {
  let service: VisitRoutesService;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(hasPgPool).mockReturnValue(true);
    service = new VisitRoutesService();
  });

  it('returns enriched daily stops and summary for a collector', async () => {
    jest
      .mocked(prisma.$queryRaw)
      .mockResolvedValueOnce([{ name: 'Ramon Antonio Peña' }])
      .mockResolvedValueOnce([
        {
          id: 'stop-1',
          collectorId: 'col-1',
          routeDate: '2027-01-01',
          clientId: 12,
          firstName: 'Juan',
          lastName: 'Pérez',
          phone: '8095551111',
          address: 'Calle Duarte #14',
          workplace: 'Colmado Central',
          loanId: 'loan-1',
          loanNumber: 219,
          balance: 15000,
          overdueAmount: 3500,
          daysOverdue: 8,
          nextDueAmount: 3500,
          nextDueDate: new Date('2026-12-24T00:00:00.000Z'),
          sortOrder: 0,
          status: 'PENDING',
          note: 'Pasar después de las 2pm',
          outcomeNote: null,
          visitedAt: null,
        },
        {
          id: 'stop-2',
          collectorId: 'col-1',
          routeDate: '2027-01-01',
          clientId: 15,
          firstName: 'María',
          lastName: 'Gómez',
          phone: '8095552222',
          address: 'Los Jardines #8',
          workplace: null,
          loanId: 'loan-2',
          loanNumber: 224,
          balance: 8000,
          overdueAmount: 0,
          daysOverdue: 0,
          nextDueAmount: 1200,
          nextDueDate: new Date('2027-01-01T00:00:00.000Z'),
          sortOrder: 1,
          status: 'COLLECTED',
          note: null,
          outcomeNote: 'Pagó en efectivo',
          visitedAt: new Date('2027-01-01T14:00:00.000Z'),
        },
      ]);

    const route = await service.getRoute(
      { id: 'col-1', role: 'COLLECTOR', permissions: { 'collections.view': true } },
      undefined,
      '2027-01-01',
    );

    expect(route.collectorId).toBe('col-1');
    expect(route.collectorName).toBe('Ramon Antonio Peña');
    expect(route.summary).toEqual({
      total: 2,
      pending: 1,
      collected: 1,
      promised: 0,
      notHome: 0,
      skipped: 0,
      completed: 1,
      totalDue: 4700,
    });
    expect(route.items[0].clientName).toBe('Juan Pérez');
    expect(route.items[0].address).toBe('Calle Duarte #14');
  });

  it('prevents a collector from updating another collector visit stop', async () => {
    jest.mocked(prisma.$queryRaw).mockResolvedValueOnce([
      {
        id: 'stop-other',
        collectorId: 'col-2',
        routeDate: '2027-01-01',
        status: 'PENDING',
        note: null,
        outcomeNote: null,
        sortOrder: 0,
        visitedAt: null,
      },
    ]);

    await expect(
      service.updateItem(
        { id: 'col-1', role: 'COLLECTOR', permissions: { 'collections.view': true } },
        'stop-other',
        { status: 'COLLECTED' },
      ),
    ).rejects.toThrow(ForbiddenException);
  });
});
