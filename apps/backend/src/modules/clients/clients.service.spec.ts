import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { decryptCardPin, encryptCardPin } from '../../common/card-pin-crypto';
import { ClientsService } from './clients.service';
import { hasPgPool, prisma } from '@inversiones/database';
import { summarizeClientLoanStatuses } from '../../common/loan-collection-status';
import { CreateClientDto } from './dto/create-client.dto';
import { UpdateClientDto } from './dto/update-client.dto';
import { AuditService } from '../audit/audit.service';
import type { PortfolioScope } from '../../common/portfolio-scope';

const adminScope: PortfolioScope = { userId: 'admin', isAdmin: true, portfolioIds: [] };

jest.mock('@inversiones/database', () => ({
  hasPgPool: jest.fn(() => false),
  prisma: {
    client: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
    },
    systemSettings: { findUnique: jest.fn() },
    loan: { findMany: jest.fn() },
    clientCard: { create: jest.fn(), update: jest.fn(), findFirst: jest.fn() },
    auditLog: { create: jest.fn() },
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
  },
  Prisma: {
    empty: '',
    sql: (strings: TemplateStringsArray, ...values: unknown[]) => ({ strings, values }),
    join: (values: unknown[]) => ({ values }),
  },
}));

describe('ClientsService', () => {
  let service: ClientsService;
  const audit = { log: jest.fn() };

  const mockClient = {
    id: 'client-1',
    firstName: 'Juan',
    lastName: 'Pérez',
    phone: '809-555-0101',
    identification: '001-1234567-8',
    active: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(async () => {
    jest.mocked(hasPgPool).mockReturnValue(false);
    jest.mocked(prisma.$queryRaw).mockResolvedValue([]);
    jest.mocked(prisma.systemSettings.findUnique).mockResolvedValue(null);

    const module: TestingModule = await Test.createTestingModule({
      providers: [ClientsService, { provide: AuditService, useValue: audit }],
    }).compile();

    service = module.get<ClientsService>(ClientsService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('create', () => {
    it('should create a client', async () => {
      const dto: CreateClientDto = { firstName: 'juan', lastName: 'pérez', phone: '809-555-0101' };
      jest.mocked(prisma.client.create).mockResolvedValue(mockClient as any);

      const result = await service.create(dto, 'user-1');
      expect(result).toEqual(mockClient);
      expect(prisma.client.create).toHaveBeenCalledWith({
        data: { ...dto, firstName: 'Juan', lastName: 'Pérez', createdById: 'user-1' },
      });
    });
  });

  describe('findAll', () => {
    describe.each([false, true])('collection summary with direct SQL = %s', (direct) => {
      const today = new Date('2026-12-30T12:00:00Z');
      const loan = (daysAgo: number, interestType = 'INDEFINITE') => ({
        status: 'ACTIVE',
        balance: 1000,
        interestType,
        endDate:
          interestType === 'INDEFINITE' ? null : new Date(today.getTime() - daysAgo * 86400000),
        schedule: [{ dueDate: new Date(today.getTime() - daysAgo * 86400000), status: 'PENDING' }],
      });
      const late = { ...loan(109), status: 'OVERDUE' };
      const expired = loan(20, 'FLAT');
      const current = loan(-10);

      it.each([
        {
          name: 'keeps an indefinite loan 109 days late in LATE',
          loans: [late],
          collectionStatus: 'LATE',
          daysOverdue: 109,
          loanStatusBreakdown: { expired: 0, late: 1, pending: 0, upcoming: 0, current: 0 },
        },
        {
          name: 'marks a finite loan past its end date EXPIRED',
          loans: [expired],
          collectionStatus: 'EXPIRED',
          daysOverdue: 20,
          loanStatusBreakdown: { expired: 1, late: 0, pending: 0, upcoming: 0, current: 0 },
        },
        {
          name: 'uses expired loan days when mixed with an older late indefinite loan',
          loans: [expired, late, current],
          collectionStatus: 'EXPIRED',
          daysOverdue: 20,
          loanStatusBreakdown: { expired: 1, late: 1, pending: 0, upcoming: 0, current: 1 },
        },
      ])('$name', async ({ loans, collectionStatus, daysOverdue, loanStatusBreakdown }) => {
        jest.useFakeTimers().setSystemTime(today);
        try {
          jest.mocked(hasPgPool).mockReturnValue(direct);
          const client = { ...mockClient, loans, _count: { loans: loans.length } };
          if (direct) {
            jest
              .mocked(prisma.$queryRaw)
              .mockResolvedValueOnce([
                {
                  ...client,
                  totalLoans: loans.length,
                  cards: [],
                  paidPortfolioName: null,
                  loans: loans.map((item) => ({
                    ...item,
                    endDate: item.endDate?.toISOString() ?? null,
                    schedule: item.schedule.map((row) => ({
                      ...row,
                      dueDate: row.dueDate.toISOString(),
                    })),
                  })),
                },
              ])
              .mockResolvedValueOnce([{ count: 1 }])
              .mockResolvedValueOnce([]);
          } else {
            jest.mocked(prisma.client.findMany).mockResolvedValue([client] as any);
            jest.mocked(prisma.client.count).mockResolvedValue(1);
          }

          const result = await service.findAll(adminScope);

          expect(result.data[0]).toMatchObject({
            collectionStatus,
            loanStatus: 'OVERDUE',
            daysOverdue,
            loanStatusBreakdown,
            activeLoans: loans.length,
            balance: loans.length * 1000,
          });
        } finally {
          jest.useRealTimers();
        }
      });
    });

    it('counts only active or overdue loans with an outstanding balance', async () => {
      const loan = { interestType: 'FLAT', endDate: null, schedule: [] };
      jest.mocked(prisma.client.findMany).mockResolvedValue([
        {
          ...mockClient,
          _count: { loans: 5 },
          loans: [
            { ...loan, status: 'ACTIVE', balance: 1200 },
            { ...loan, status: 'OVERDUE', balance: 500 },
            { ...loan, status: 'PAID', balance: 0 },
            { ...loan, status: 'ACTIVE', balance: 0 },
            { ...loan, status: 'CANCELLED', balance: 100 },
          ],
        },
      ] as any);
      jest.mocked(prisma.client.count).mockResolvedValue(1);
      const result = await service.findAll(adminScope);
      expect(result.data[0]).toEqual(expect.objectContaining({ activeLoans: 2 }));
    });

    it('fetches only open loans and resolves portfolio name for paid-only clients', async () => {
      jest.mocked(prisma.client.findMany).mockResolvedValue([
        {
          ...mockClient,
          id: 10,
          _count: { loans: 3 },
          loans: [],
        },
      ] as any);
      jest.mocked(prisma.client.count).mockResolvedValue(1);
      jest
        .mocked(prisma.loan.findMany)
        .mockResolvedValue([{ clientId: 10, portfolio: { name: 'Cartera Histórica' } }] as any);

      const result = await service.findAll(adminScope);

      expect(prisma.client.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          include: expect.objectContaining({
            loans: expect.objectContaining({
              where: expect.objectContaining({
                status: { in: ['ACTIVE', 'OVERDUE'] },
                balance: { gt: 0 },
              }),
            }),
          }),
        }),
      );
      expect(prisma.loan.findMany).toHaveBeenCalledWith({
        where: { clientId: { in: [10] }, portfolioId: { not: null } },
        orderBy: { createdAt: 'desc' },
        distinct: ['clientId'],
        select: { clientId: true, portfolio: { select: { name: true } } },
      });
      expect(result.data[0]).toEqual(
        expect.objectContaining({
          activeLoans: 0,
          balance: 0,
          loanStatus: 'PAID',
          portfolioName: 'Cartera Histórica',
        }),
      );
    });

    it('should return paginated active clients', async () => {
      jest
        .mocked(prisma.client.findMany)
        .mockResolvedValue([{ ...mockClient, firstName: 'alexauris', lastName: 'diaz' }] as any);
      jest.mocked(prisma.client.count).mockResolvedValue(1);
      jest.mocked(prisma.$queryRaw).mockResolvedValueOnce([
        {
          total: 10,
          active: 6,
          current: 4,
          upcoming: 1,
          overdue: 2,
          withoutLoans: 3,
          recent: 5,
          previousRecent: 2,
        },
      ]);

      const result = await service.findAll(adminScope);
      expect(result.data).toHaveLength(1);
      expect(result.data[0]).toEqual(
        expect.objectContaining({ firstName: 'Alexauris', lastName: 'Diaz' }),
      );
      expect(result.total).toBe(1);
      expect(result.stats).toEqual({
        total: 10,
        active: 6,
        current: 4,
        upcoming: 1,
        overdue: 2,
        withoutLoans: 3,
        recent: 5,
        previousRecent: 2,
      });
      expect(prisma.client.count).toHaveBeenCalledTimes(1);
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
      expect(result.data[0]).toEqual(
        expect.objectContaining({ balance: 0, loanStatus: 'NO_LOANS', nextPaymentDate: null }),
      );
      expect(prisma.client.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ AND: expect.arrayContaining([{ active: true }]) }),
        }),
      );
    });

    it('filters new clients by the same 30-day window as the recent metric', async () => {
      jest.mocked(prisma.client.findMany).mockResolvedValue([]);
      jest.mocked(prisma.client.count).mockResolvedValue(0);
      const before = Date.now() - 30 * 86400000;
      await service.findAll(adminScope, undefined, 50, 0, 'NEW');
      const query = jest.mocked(prisma.client.findMany).mock.calls[0][0] as {
        where: { AND: [unknown, unknown, { createdAt: { gte: Date } }] };
      };
      const threshold = query.where.AND[2].createdAt.gte;
      expect(threshold.getTime()).toBeGreaterThanOrEqual(before);
      expect(threshold.getTime()).toBeLessThanOrEqual(Date.now() - 30 * 86400000);
      expect(prisma.client.count).toHaveBeenCalledWith({
        where: { AND: [{ active: true }, {}, { createdAt: { gte: threshold } }] },
      });
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
      const statsCallValues = jest.mocked(prisma.$queryRaw).mock.calls[0].slice(1);
      expect(statsCallValues).toContainEqual(threshold);
    });

    it('searches numeric IDs without treating text or oversized numbers as IDs', async () => {
      jest.mocked(prisma.client.findMany).mockResolvedValue([]);
      jest.mocked(prisma.client.count).mockResolvedValue(0);
      for (const search of ['46', 'Juan', '99999999999999999999']) {
        jest.mocked(prisma.$queryRaw).mockClear();
        jest
          .mocked(prisma.$queryRaw)
          .mockResolvedValueOnce([{ id: 46 }])
          .mockResolvedValueOnce([]);
        await service.findAll(adminScope, search);
        const searchSql = JSON.stringify(jest.mocked(prisma.$queryRaw).mock.calls[0]);
        if (search === '46') expect(searchSql).toContain('c.id = ');
        else expect(searchSql).not.toContain('c.id = ');
      }
    });

    it('should search clients by multi-word and accent-insensitive name', async () => {
      jest
        .mocked(prisma.$queryRaw)
        .mockResolvedValueOnce([{ id: 837 }])
        .mockResolvedValueOnce([]);
      jest.mocked(prisma.client.findMany).mockResolvedValue([mockClient] as any);
      jest.mocked(prisma.client.count).mockResolvedValue(1);

      const result = await service.findAll(adminScope, 'Juan Bonilla');
      expect(result.data).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(prisma.client.count).toHaveBeenCalledTimes(1);
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
      const searchSerialized = JSON.stringify(jest.mocked(prisma.$queryRaw).mock.calls[0]);
      expect(searchSerialized).toContain('%juan%');
      expect(searchSerialized).toContain('%bonilla%');
      expect(searchSerialized).toContain('translate(lower(COALESCE(');

      const statsTemplate = jest.mocked(prisma.$queryRaw).mock.calls[1][0] as TemplateStringsArray;
      const statsSql = Array.from(statsTemplate).join(' ');
      expect(statsSql).toContain('COUNT(*) FILTER (WHERE has_open_loan)');
      expect(statsSql).toContain('COUNT(*) FILTER (WHERE has_overdue_loan)');
      expect(statsSql).toContain('"withoutLoans"');
      expect(statsSql).toContain('"previousRecent"');
    });

    it('sums open balances and marks a client late when an unpaid installment passed grace', async () => {
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() - 10);
      jest.mocked(prisma.client.findMany).mockResolvedValue([
        {
          ...mockClient,
          _count: { loans: 2 },
          loans: [
            {
              status: 'ACTIVE',
              balance: 1200,
              interestType: 'FLAT',
              endDate: null,
              schedule: [{ dueDate, status: 'PENDING' }],
            },
            { status: 'PAID', balance: 0, interestType: 'FLAT', endDate: null, schedule: [] },
          ],
        },
      ] as any);
      jest.mocked(prisma.client.count).mockResolvedValue(1);

      const result = await service.findAll(adminScope, undefined, 7, 0, 'OVERDUE');

      expect(result.data[0]).toEqual(
        expect.objectContaining({ balance: 1200, loanStatus: 'OVERDUE' }),
      );
      expect(prisma.client.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: expect.arrayContaining([
              expect.objectContaining({ loans: { some: expect.any(Object) } }),
            ]),
          }),
        }),
      );
    });

    it('scopes client metrics and loan summaries to the collector portfolio', async () => {
      jest.mocked(prisma.client.findMany).mockResolvedValue([]);
      jest.mocked(prisma.client.count).mockResolvedValue(0);
      const scope: PortfolioScope = {
        userId: 'collector-1',
        isAdmin: false,
        portfolioIds: ['portfolio-1'],
      };

      await service.findAll(scope);

      expect(prisma.client.count).toHaveBeenCalledTimes(1);
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
      const statsTemplate = jest.mocked(prisma.$queryRaw).mock.calls[0][0] as TemplateStringsArray;
      const statsSql = Array.from(statsTemplate).join(' ');
      expect(statsSql).toContain('has_visible_loan');
      expect(statsSql).toContain('c.active = TRUE');
      expect(prisma.client.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          include: expect.objectContaining({
            loans: expect.objectContaining({
              where: expect.objectContaining({ OR: expect.any(Array) }),
            }),
          }),
        }),
      );
    });

    it('uses bounded defaults when pagination query values are malformed', async () => {
      jest.mocked(prisma.client.findMany).mockResolvedValue([]);
      jest.mocked(prisma.client.count).mockResolvedValue(0);

      await service.findAll(adminScope, undefined, Number.NaN, Number.NaN);

      expect(prisma.client.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ take: 50, skip: 0 }),
      );
    });

    it('filters UPCOMING clients and computes loanStatus UPCOMING and earliest nextPaymentDate within 1..3 days', async () => {
      const dueInTwoDays = new Date();
      dueInTwoDays.setHours(0, 0, 0, 0);
      dueInTwoDays.setDate(dueInTwoDays.getDate() + 2);

      const dueInTenDays = new Date();
      dueInTenDays.setHours(0, 0, 0, 0);
      dueInTenDays.setDate(dueInTenDays.getDate() + 10);

      jest.mocked(prisma.client.findMany).mockResolvedValue([
        {
          ...mockClient,
          id: 51,
          _count: { loans: 2 },
          loans: [
            {
              status: 'ACTIVE',
              balance: 5000,
              interestType: 'FIXED',
              endDate: dueInTenDays,
              schedule: [{ dueDate: dueInTenDays, status: 'PENDING' }],
            },
            {
              status: 'ACTIVE',
              balance: 3000,
              interestType: 'INDEFINITE',
              endDate: null,
              schedule: [{ dueDate: dueInTwoDays, status: 'PENDING' }],
            },
          ],
        },
        {
          ...mockClient,
          id: 52,
          _count: { loans: 1 },
          loans: [
            {
              status: 'ACTIVE',
              balance: 4000,
              interestType: 'FIXED',
              endDate: dueInTenDays,
              schedule: [{ dueDate: dueInTenDays, status: 'PENDING' }],
            },
          ],
        },
      ] as any);
      jest.mocked(prisma.client.count).mockResolvedValue(2);
      jest.mocked(prisma.$queryRaw).mockResolvedValueOnce([
        {
          total: 2,
          active: 2,
          current: 2,
          upcoming: 1,
          overdue: 0,
          withoutLoans: 0,
          recent: 2,
          previousRecent: 0,
        },
      ]);

      const result = await service.findAll(adminScope, undefined, 50, 0, 'UPCOMING');

      expect(result.data[0]).toEqual(
        expect.objectContaining({
          id: 51,
          balance: 8000,
          loanStatus: 'UPCOMING',
          nextPaymentDate: dueInTwoDays.toISOString(),
        }),
      );
      expect(result.data[1]).toEqual(
        expect.objectContaining({
          id: 52,
          balance: 4000,
          loanStatus: 'CURRENT',
          nextPaymentDate: dueInTenDays.toISOString(),
        }),
      );
      expect(result.stats.upcoming).toBe(1);

      const findManyCall = jest.mocked(prisma.client.findMany).mock.calls[0][0] as {
        where: { AND: Array<Record<string, unknown>> };
      };
      expect(findManyCall.where.AND[2]).toEqual(
        expect.objectContaining({
          loans: { some: expect.objectContaining({ schedule: expect.any(Object) }) },
          NOT: { loans: { some: expect.any(Object) } },
        }),
      );

      const statsTemplate = jest.mocked(prisma.$queryRaw).mock.calls[0][0] as TemplateStringsArray;
      const statsSql = Array.from(statsTemplate).join(' ');
      expect(statsSql).toContain('has_upcoming_loan');
      expect(statsSql).toContain(
        'COUNT(*) FILTER (WHERE has_upcoming_loan AND NOT COALESCE(has_overdue_loan, FALSE))::int AS upcoming',
      );
    });
  });

  describe('findOne', () => {
    it('should return a client by id', async () => {
      jest
        .mocked(prisma.client.findUnique)
        .mockResolvedValue({ ...mockClient, firstName: 'maria', lastName: 'jacquez' } as any);

      const result = await service.findOne(adminScope, 1);
      expect(result).toBeDefined();
      expect(result).toEqual(expect.objectContaining({ firstName: 'Maria', lastName: 'Jacquez' }));
      expect(result.loans).toEqual([]);
      expect(prisma.client.findUnique).toHaveBeenCalledWith({
        where: { id: 1 },
        include: { cards: { where: { active: true }, orderBy: { createdAt: 'asc' } } },
      });
      expect(prisma.$queryRaw).toHaveBeenCalled();
    });

    it('should throw NotFoundException when client not found', async () => {
      jest.mocked(prisma.client.findUnique).mockResolvedValue(null);

      await expect(service.findOne(adminScope, 999)).rejects.toThrow(NotFoundException);
    });
  });

  describe('findBasic', () => {
    it('should format old lowercase client names', async () => {
      jest
        .mocked(prisma.client.findUnique)
        .mockResolvedValue({ ...mockClient, firstName: 'maria', lastName: 'jacquez' } as any);

      await expect(service.findBasic(adminScope, 1)).resolves.toEqual(
        expect.objectContaining({ firstName: 'Maria', lastName: 'Jacquez' }),
      );
    });
  });

  describe('update', () => {
    it('should update a client', async () => {
      jest.mocked(prisma.client.findUnique).mockResolvedValue(mockClient as any);
      jest
        .mocked(prisma.client.update)
        .mockResolvedValue({ ...mockClient, phone: '809-555-0202' } as any);

      const dto: UpdateClientDto = { phone: '809-555-0202' };
      const result = await service.update(adminScope, 1, dto);
      expect(result.phone).toBe('809-555-0202');
    });

    it('formats updated client names', async () => {
      jest.mocked(prisma.client.findUnique).mockResolvedValue(mockClient as any);
      jest.mocked(prisma.client.update).mockResolvedValue(mockClient as any);

      await service.update(adminScope, 1, { firstName: 'roberto', lastName: 'lopez' });

      expect(prisma.client.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { firstName: 'Roberto', lastName: 'Lopez' },
      });
    });

    it('should log changed fields and summarized note actions', async () => {
      const previousNotes = JSON.stringify([
        { id: 1, text: 'Anterior' },
        { id: 2, text: 'Eliminar' },
      ]);
      const nextNotes = JSON.stringify([
        { id: 1, text: 'Actualizada' },
        { id: 3, text: 'Nueva' },
      ]);
      jest
        .mocked(prisma.client.findUnique)
        .mockResolvedValue({ ...mockClient, notes: previousNotes, loans: [] } as any);
      jest
        .mocked(prisma.client.update)
        .mockResolvedValue({ ...mockClient, phone: '809-555-0202', notes: nextNotes } as any);

      await service.update(adminScope, 1, { phone: '809-555-0202', notes: nextNotes }, 'user-1');

      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'CLIENT_UPDATED',
          clientId: 1,
          newValues: {
            changes: [{ field: 'phone', before: '809-555-0101', after: '809-555-0202' }],
          },
        }),
      );
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'NOTE_UPDATED', clientId: 1 }),
      );
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'NOTE_CREATED', clientId: 1 }),
      );
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'NOTE_DELETED', clientId: 1 }),
      );
    });
  });

  describe('remove', () => {
    it('should soft-delete a client', async () => {
      jest.mocked(prisma.client.update).mockResolvedValue({ ...mockClient, active: false } as any);

      const result = await service.remove(adminScope, 1, 'user-1');
      expect(result.active).toBe(false);
      expect(audit.log).toHaveBeenCalledWith({
        userId: 'user-1',
        clientId: 1,
        entityType: 'Client',
        entityId: '1',
        action: 'CLIENT_DELETED',
        oldValues: { active: true },
        newValues: { active: false },
      });
    });
  });

  describe('credit limit and blacklist', () => {
    it('persists and returns credit limit and blacklist fields on create and update', async () => {
      jest.mocked(prisma.client.create).mockResolvedValue({
        ...mockClient,
        creditLimit: '15000.50',
        blacklisted: true,
        blacklistReason: 'Mora mayor a 90 días',
      } as any);

      const created = await service.create(
        {
          firstName: 'juan',
          lastName: 'pérez',
          phone: '809-555-0101',
          creditLimit: 15000.5,
          blacklisted: true,
          blacklistReason: 'Mora mayor a 90 días',
        },
        'user-1',
      );

      expect(prisma.client.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          creditLimit: 15000.5,
          blacklisted: true,
          blacklistReason: 'Mora mayor a 90 días',
        }),
      });
      expect(created).toMatchObject({
        creditLimit: 15000.5,
        blacklisted: true,
        blacklistReason: 'Mora mayor a 90 días',
      });

      jest.mocked(prisma.client.findUnique).mockResolvedValue({
        ...mockClient,
        creditLimit: 15000.5,
        blacklisted: false,
        blacklistReason: null,
      } as any);
      jest.mocked(prisma.client.update).mockResolvedValue({
        ...mockClient,
        creditLimit: '22000.75',
        blacklisted: true,
        blacklistReason: 'Cheque protestado',
      } as any);

      const updated = await service.update(
        adminScope,
        1,
        {
          creditLimit: 22000.75,
          blacklisted: true,
          blacklistReason: 'Cheque protestado',
        },
        'user-1',
      );

      expect(prisma.client.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: {
          creditLimit: 22000.75,
          blacklisted: true,
          blacklistReason: 'Cheque protestado',
        },
      });
      expect(updated).toMatchObject({
        creditLimit: 22000.75,
        blacklisted: true,
        blacklistReason: 'Cheque protestado',
      });
    });

    it('returns numeric credit limits in findAll and findOne', async () => {
      const financialClient = {
        ...mockClient,
        creditLimit: '25000.00',
        blacklisted: true,
        blacklistReason: 'Lista restrictiva',
      };
      jest
        .mocked(prisma.client.findMany)
        .mockResolvedValue([{ ...financialClient, _count: { loans: 0 }, loans: [] }] as any);
      jest.mocked(prisma.client.count).mockResolvedValue(1);
      jest.mocked(prisma.client.findUnique).mockResolvedValue(financialClient as any);

      const list = await service.findAll(adminScope);
      expect(list.data[0]).toMatchObject({
        creditLimit: 25000,
        blacklisted: true,
        blacklistReason: 'Lista restrictiva',
      });

      const detail = await service.findOne(adminScope, 1);
      expect(detail).toMatchObject({
        creditLimit: 25000,
        blacklisted: true,
        blacklistReason: 'Lista restrictiva',
      });
    });
  });

  describe('importClients', () => {
    it('normalizes cédulas and skips existing and in-batch duplicates', async () => {
      jest.mocked(prisma.client.findMany).mockResolvedValue([
        {
          firstName: 'Juan',
          lastName: 'Pérez',
          phone: '809-555-0101',
          identification: '001-1234567-8',
        },
      ] as any);
      jest.mocked(prisma.client.create).mockResolvedValue(mockClient as any);

      const result = await service.importClients(
        [
          {
            firstName: 'Carlos',
            lastName: 'Soto',
            phone: '809-555-9999',
            identification: '00112345678',
          },
          {
            firstName: 'juan',
            lastName: 'PÉREZ',
            phone: '809-555-0101',
            identification: null,
          },
          {
            firstName: 'ana',
            lastName: 'gómez',
            phone: '809-555-0202',
            identification: '40212345678',
          },
          {
            firstName: 'Ana',
            lastName: 'Gómez',
            phone: '809-555-0303',
            identification: '402-1234567-8',
          },
        ],
        'user-1',
      );

      expect(result).toEqual({ total: 4, imported: 1, created: 1, skipped: 3, errors: [] });
      expect(prisma.client.create).toHaveBeenCalledTimes(1);
      expect(prisma.client.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          firstName: 'Ana',
          lastName: 'Gómez',
          identification: '402-1234567-8',
          phone: '809-555-0202',
          createdById: 'user-1',
        }),
      });
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-1',
          action: 'CLIENTS_IMPORTED',
          newValues: expect.objectContaining({ created: 1, skipped: 3 }),
        }),
      );
    });
  });

  describe('card PIN vault', () => {
    const originalKey = process.env.CARD_PIN_ENCRYPTION_KEY;
    const card = {
      id: 'card-1',
      clientId: 1,
      bank: 'Banco',
      last4: '5678',
      label: null,
      storageLocation: null,
      encryptedPin: null,
      inCustody: true,
      active: true,
      createdAt: new Date('2026-12-18T12:00:00Z'),
      updatedAt: new Date(),
      createdById: 'admin',
    };

    beforeEach(() => {
      process.env.CARD_PIN_ENCRYPTION_KEY = 'unit-test-key';
      jest
        .mocked(prisma.$transaction)
        .mockImplementation((callback: (tx: typeof prisma) => Promise<unknown>) =>
          callback(prisma),
        );
      jest.mocked(prisma.client.findUnique).mockResolvedValue({ ...mockClient, id: 1 } as any);
      jest.mocked(prisma.clientCard.findFirst).mockResolvedValue(card);
      jest
        .mocked(prisma.clientCard.create)
        .mockImplementation(((args: { data: Record<string, unknown> }) =>
          Promise.resolve({ ...card, ...args.data })) as any);
      jest
        .mocked(prisma.clientCard.update)
        .mockImplementation(((args: { data: Record<string, unknown> }) =>
          Promise.resolve({ ...card, ...args.data })) as any);
    });

    afterEach(() => {
      if (originalKey === undefined) delete process.env.CARD_PIN_ENCRYPTION_KEY;
      else process.env.CARD_PIN_ENCRYPTION_KEY = originalKey;
    });

    it('encrypts added card PINs and returns only safe card fields', async () => {
      const result = await service.addCard(
        adminScope,
        1,
        { bank: 'Banco', last4: '5678', pin: '012345', storageLocation: 'Caja A' },
        'admin',
      );
      const saved = jest.mocked(prisma.clientCard.create).mock.calls[0][0].data;
      expect(saved.encryptedPin).toMatch(/^v1:/);
      expect(decryptCardPin(saved.encryptedPin as string)).toBe('012345');
      expect(result).toMatchObject({ hasPin: true, storageLocation: 'Caja A' });
      expect(result).not.toHaveProperty('encryptedPin');
      expect(JSON.stringify(jest.mocked(prisma.auditLog.create).mock.calls)).not.toContain(
        '012345',
      );
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            newValues: expect.objectContaining({ hasPin: true, storageLocation: 'Caja A' }),
          }),
        }),
      );
    });

    it('updates metadata and encrypts or explicitly clears a card PIN', async () => {
      const result = await service.updateCard(
        adminScope,
        1,
        card.id,
        { pin: '654321', storageLocation: 'Caja B', inCustody: false },
        'admin',
      );
      expect(result).toMatchObject({ hasPin: true, storageLocation: 'Caja B', inCustody: false });
      expect(result).not.toHaveProperty('encryptedPin');
      const saved = jest.mocked(prisma.clientCard.update).mock.calls[0][0].data;
      expect(decryptCardPin(saved.encryptedPin as string)).toBe('654321');
      expect(JSON.stringify(jest.mocked(prisma.auditLog.create).mock.calls)).not.toContain(
        '654321',
      );
      const cleared = await service.updateCard(adminScope, 1, card.id, { pin: null }, 'admin');
      expect(cleared.hasPin).toBe(false);
      expect(prisma.clientCard.update).toHaveBeenLastCalledWith({
        where: { id: card.id },
        data: { encryptedPin: null },
      });
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ action: 'CARD_PIN_UPDATED' }),
        }),
      );
    });

    it('preserves the saved PIN when only metadata changes', async () => {
      await service.updateCard(adminScope, 1, card.id, { label: 'Nueva' }, 'admin');
      expect(prisma.clientCard.update).toHaveBeenCalledWith({
        where: { id: card.id },
        data: { label: 'Nueva' },
      });
    });

    it('reveals a card PIN only with the correct staff PIN and audits no secrets', async () => {
      jest
        .mocked(prisma.clientCard.findFirst)
        .mockResolvedValue({ ...card, encryptedPin: encryptCardPin('012345') });
      jest
        .mocked(prisma.systemSettings.findUnique)
        .mockResolvedValue({ cardPinVaultHash: await bcrypt.hash('87654321', 10) } as any);
      const result = await service.revealCardPin(
        adminScope,
        1,
        card.id,
        { accessPin: '87654321' },
        'admin',
      );
      expect(result).toEqual({ pin: '012345', bank: 'Banco', last4: '5678', expiresInSeconds: 15 });
      expect(audit.log).toHaveBeenCalledWith({
        userId: 'admin',
        clientId: 1,
        entityType: 'ClientCard',
        entityId: card.id,
        action: 'CARD_PIN_REVEALED',
        newValues: { bank: 'Banco', last4: '5678' },
      });
      expect(JSON.stringify(audit.log.mock.calls)).not.toContain('012345');
      expect(JSON.stringify(audit.log.mock.calls)).not.toContain('87654321');
    });

    it('rejects and audits a wrong staff PIN without recording it', async () => {
      jest
        .mocked(prisma.clientCard.findFirst)
        .mockResolvedValue({ ...card, encryptedPin: encryptCardPin('012345') });
      jest
        .mocked(prisma.systemSettings.findUnique)
        .mockResolvedValue({ cardPinVaultHash: await bcrypt.hash('87654321', 10) } as any);
      await expect(
        service.revealCardPin(adminScope, 1, card.id, { accessPin: '11111111' }, 'admin'),
      ).rejects.toThrow(UnauthorizedException);
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'CARD_PIN_REVEAL_FAILED',
          newValues: { bank: 'Banco', last4: '5678' },
        }),
      );
      expect(JSON.stringify(audit.log.mock.calls)).not.toContain('11111111');
    });

    it('rejects reveal when the staff access PIN has not been configured', async () => {
      jest
        .mocked(prisma.clientCard.findFirst)
        .mockResolvedValue({ ...card, encryptedPin: encryptCardPin('012345') });
      await expect(
        service.revealCardPin(adminScope, 1, card.id, { accessPin: '1234' }, 'admin'),
      ).rejects.toThrow('Configura primero el PIN de acceso');
      expect(audit.log).not.toHaveBeenCalled();
    });

    it('rejects missing cards and cards without a PIN', async () => {
      await expect(
        service.revealCardPin(adminScope, 1, card.id, { accessPin: '1234' }, 'admin'),
      ).rejects.toThrow('Esta tarjeta no tiene un PIN guardado');
      jest.mocked(prisma.clientCard.findFirst).mockResolvedValue(null);
      await expect(
        service.revealCardPin(adminScope, 1, card.id, { accessPin: '1234' }, 'admin'),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.updateCard(adminScope, 1, card.id, { pin: '1234' }, 'admin'),
      ).rejects.toThrow(NotFoundException);
    });

    it('checks collector scope before reading or modifying cards', async () => {
      jest
        .mocked(prisma.client.findUnique)
        .mockResolvedValue({ id: 1, createdById: 'someone-else', loans: [] } as any);
      const scope = { userId: 'collector', isAdmin: false, portfolioIds: [] };
      await expect(
        service.revealCardPin(scope, 1, card.id, { accessPin: '1234' }, 'collector'),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        service.updateCard(scope, 1, card.id, { pin: null }, 'collector'),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.clientCard.findFirst).not.toHaveBeenCalled();
    });

    it('strips ciphertext from client list, detail and card removal responses', async () => {
      const savedCard = { ...card, encryptedPin: encryptCardPin('012345') };
      const client = { ...mockClient, cards: [savedCard], loans: [] };
      jest.mocked(prisma.client.findMany).mockResolvedValue([client] as any);
      jest.mocked(prisma.client.count).mockResolvedValue(1);
      jest.mocked(prisma.client.findUnique).mockResolvedValue(client as any);
      const list = await service.findAll(adminScope);
      const detail = await service.findOne(adminScope, 1);
      for (const serialized of [list.data[0].cards[0], detail.cards[0]]) {
        expect(serialized).toMatchObject({ hasPin: true, storageLocation: null });
        expect(serialized).not.toHaveProperty('encryptedPin');
      }
      jest.mocked(prisma.clientCard.update).mockResolvedValue({ ...savedCard, active: false });
      const removed = await service.removeCard(adminScope, 1, card.id, 'admin');
      expect(removed).not.toHaveProperty('encryptedPin');
    });
  });
});

describe('summarizeClientLoanStatuses', () => {
  const today = new Date('2026-12-30T00:15:00Z');
  const baseLoan = { balance: 100, interestType: 'INDEFINITE' };

  it('uses UTC calendar days and ignores paid, cancelled, invalid and unordered schedule rows', () => {
    const result = summarizeClientLoanStatuses(
      [
        {
          ...baseLoan,
          schedule: [
            { dueDate: new Date('2026-12-28T23:45:00Z'), status: 'PENDING' },
            { dueDate: new Date('2026-01-01'), status: 'PAID' },
            { dueDate: new Date('invalid'), status: 'PENDING' },
            { dueDate: new Date('2026-01-02'), status: 'CANCELLED' },
            { dueDate: new Date('2026-12-20T23:45:00Z'), status: 'PENDING' },
          ],
        },
      ],
      1,
      0,
      today,
    );
    expect(result).toMatchObject({
      collectionStatus: 'LATE',
      daysOverdue: 10,
      overdueOpenCount: 1,
      isOverdue: true,
    });
  });

  it('falls back to an expired loan end date when no unpaid row is past due', () => {
    expect(
      summarizeClientLoanStatuses(
        [
          {
            ...baseLoan,
            interestType: 'FLAT',
            endDate: new Date('2026-12-10T12:00:00Z'),
            schedule: [{ dueDate: new Date('2027-01-10'), status: 'PENDING' }],
          },
        ],
        1,
        0,
        today,
      ),
    ).toMatchObject({ collectionStatus: 'EXPIRED', daysOverdue: 20 });
  });

  it.each([
    { total: 0, collectionStatus: 'NO_LOANS' },
    { total: 2, collectionStatus: 'PAID' },
  ])('returns $collectionStatus for an empty open-loan list', ({ total, collectionStatus }) => {
    expect(summarizeClientLoanStatuses([], total, 0, today)).toMatchObject({
      collectionStatus,
      loanStatus: collectionStatus,
      daysOverdue: 0,
      overdueOpenCount: 0,
      isOverdue: false,
    });
  });
});
