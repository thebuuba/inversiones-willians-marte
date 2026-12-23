import { prisma } from '@inversiones/database';
import { clearNotificationsCache, NotificationsService } from './notifications.service';

jest.mock('@inversiones/database', () => ({
  prisma: {
    $transaction: jest.fn((operations: Promise<unknown>[]) => Promise.all(operations)),
    task: { findMany: jest.fn() },
    notificationRead: { findMany: jest.fn(), upsert: jest.fn().mockResolvedValue({}) },
    userPortfolio: { findMany: jest.fn().mockResolvedValue([]) },
    investorInvestment: { findMany: jest.fn().mockResolvedValue([]) },
  },
}));

describe('NotificationsService', () => {
  beforeEach(() => jest.clearAllMocks());
  afterEach(() => clearNotificationsCache());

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
