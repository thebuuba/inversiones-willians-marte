import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { prisma } from '@inversiones/database';
import { CollectionInteractionsService } from './collection-interactions.service';
import type { PortfolioScope } from '../../common/portfolio-scope';
import { invalidateReadCaches } from '../../common/read-cache';

const adminScope: PortfolioScope = { userId: 'admin', isAdmin: true, portfolioIds: [] };

jest.mock('@inversiones/database', () => ({
  prisma: {
    loan: { findUnique: jest.fn() },
    client: { findUnique: jest.fn() },
    paymentPromise: { updateMany: jest.fn() },
    collectionInteraction: { findMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));

jest.mock('../../common/read-cache', () => ({
  invalidateReadCaches: jest.fn(),
}));

describe('CollectionInteractionsService', () => {
  let service: CollectionInteractionsService;

  beforeEach(() => {
    service = new CollectionInteractionsService();
    jest.mocked(prisma.loan.findUnique).mockResolvedValue({
      id: 'loan-1',
      clientId: 12,
      client: { id: 12, firstName: 'Ana', lastName: 'Pérez' },
    } as never);
  });

  afterEach(() => jest.clearAllMocks());

  it('records a payment promise and creates its follow-up task atomically', async () => {
    const tx = {
      collectionInteraction: {
        create: jest.fn().mockResolvedValue({ id: 'interaction-1' }),
        findUnique: jest.fn().mockResolvedValue({ id: 'interaction-1' }),
      },
      paymentPromise: { create: jest.fn() },
      task: { create: jest.fn() },
      auditLog: { create: jest.fn() },
    };
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as never));

    await service.create(
      adminScope,
      {
        loanId: 'loan-1',
        channel: 'CALL',
        result: 'PAYMENT_PROMISE',
        notes: 'Pagará el viernes',
        promiseAmount: 5000,
        promiseDate: '2026-07-17',
      },
      'collector-1',
    );

    expect(tx.paymentPromise.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        interactionId: 'interaction-1',
        loanId: 'loan-1',
        clientId: 12,
        amount: 5000,
        createdById: 'collector-1',
      }),
    });
    expect(tx.task.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        title: 'Seguimiento de cobro: Ana Pérez',
        dueDate: new Date('2026-07-17T12:00:00.000Z'),
        category: 'cobro',
        priority: 'HIGH',
        collectionInteractionId: 'interaction-1',
      }),
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'COLLECTION_INTERACTION_CREATED' }),
    });
    expect(invalidateReadCaches).toHaveBeenCalledTimes(1);
  });

  it('rejects incomplete promise details', async () => {
    await expect(
      service.create(
        adminScope,
        {
          loanId: 'loan-1',
          channel: 'CALL',
          result: 'PAYMENT_PROMISE',
          notes: 'Prometió pagar',
        },
        'collector-1',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('records a client contact without selecting a loan and schedules it in Agenda', async () => {
    jest.mocked(prisma.client.findUnique).mockResolvedValue({
      id: 12,
      firstName: 'Ana',
      lastName: 'Pérez',
    } as never);
    const tx = {
      collectionInteraction: {
        create: jest.fn().mockResolvedValue({ id: 'interaction-2' }),
        findUnique: jest.fn().mockResolvedValue({ id: 'interaction-2' }),
      },
      paymentPromise: { create: jest.fn() },
      task: { create: jest.fn() },
      auditLog: { create: jest.fn() },
    };
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as never));

    await service.create(
      adminScope,
      {
        clientId: 12,
        channel: 'CALL',
        result: 'CONTACTED',
        notes: 'Pasará el lunes',
        nextFollowUpDate: '2026-07-20',
        nextFollowUpTime: '10:30',
      },
      'collector-1',
    );

    expect(tx.collectionInteraction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ clientId: 12, loanId: null }),
    });
    expect(tx.task.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        title: 'Contactar cliente: Ana Pérez',
        category: 'cliente',
        clientId: 12,
        loanId: null,
        dueDate: new Date('2026-07-20T12:00:00.000Z'),
        time: '10:30',
      }),
    });
    expect(tx.paymentPromise.create).not.toHaveBeenCalled();
  });

  it('marks expired promises broken before returning the history', async () => {
    jest.mocked(prisma.loan.findUnique).mockResolvedValue({ id: 'loan-1' } as never);
    jest.mocked(prisma.collectionInteraction.findMany).mockResolvedValue([]);

    await service.findByLoan(adminScope, 'loan-1');

    expect(prisma.paymentPromise.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        loanId: 'loan-1',
        status: { in: ['PENDING', 'PARTIAL'] },
      }),
      data: { status: 'BROKEN' },
    });
  });

  it("removes today's non-promise interactions and tasks and writes an audit log", async () => {
    const tx = {
      collectionInteraction: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'interaction-1', followUpTask: { id: 'task-1' } },
          { id: 'interaction-2', followUpTask: null },
        ]),
        deleteMany: jest.fn(),
      },
      task: { deleteMany: jest.fn() },
      auditLog: { create: jest.fn() },
    };
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as never));

    await expect(service.unmarkToday(adminScope, 'loan-1', 'collector-1')).resolves.toEqual({
      removedCount: 2,
    });

    expect(tx.collectionInteraction.findMany).toHaveBeenCalledWith({
      where: {
        clientId: 12,
        createdAt: { gte: expect.any(Date), lt: expect.any(Date) },
        OR: [{ loanId: 'loan-1' }, { loanId: null }],
        promise: { is: null },
      },
      select: { id: true, followUpTask: { select: { id: true } } },
    });
    expect(tx.task.deleteMany).toHaveBeenCalledWith({
      where: { collectionInteractionId: { in: ['interaction-1', 'interaction-2'] } },
    });
    expect(tx.collectionInteraction.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['interaction-1', 'interaction-2'] } },
    });
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: {
        userId: 'collector-1',
        action: 'COLLECTION_INTERACTION_REMOVED',
        entityType: 'CollectionInteraction',
        entityId: 'interaction-1',
        clientId: 12,
        oldValues: {
          loanId: 'loan-1',
          removedIds: ['interaction-1', 'interaction-2'],
        },
      },
    });
    expect(invalidateReadCaches).toHaveBeenCalledTimes(1);
  });

  it('returns zero and still invalidates the read cache when no interactions match', async () => {
    const tx = {
      collectionInteraction: { findMany: jest.fn().mockResolvedValue([]) },
    };
    jest.mocked(prisma.$transaction).mockImplementation(async (callback) => callback(tx as never));

    await expect(service.unmarkToday(adminScope, 'loan-1', 'collector-1')).resolves.toEqual({
      removedCount: 0,
    });
    expect(invalidateReadCaches).toHaveBeenCalledTimes(1);
  });

  it('throws NotFoundException when the loan does not exist', async () => {
    jest.mocked(prisma.loan.findUnique).mockResolvedValue(null);

    await expect(service.unmarkToday(adminScope, 'missing', 'collector-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('checks loan access before attempting to remove interactions', async () => {
    const collectorScope: PortfolioScope = {
      userId: 'collector-1',
      isAdmin: false,
      portfolioIds: ['portfolio-1'],
    };
    jest.mocked(prisma.loan.findUnique).mockResolvedValue({
      id: 'loan-1',
      portfolioId: 'portfolio-2',
      createdById: 'other-user',
    } as never);

    await expect(
      service.unmarkToday(collectorScope, 'loan-1', 'collector-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.loan.findUnique).toHaveBeenCalledTimes(1);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
