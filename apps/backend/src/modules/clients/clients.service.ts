import { getCachedGraceDays } from '../../common/settings-cache';
import { Injectable, NotFoundException } from '@nestjs/common';
import { prisma, Prisma } from '@inversiones/database';
import { CreateClientDto } from './dto/create-client.dto';
import { UpdateClientDto } from './dto/update-client.dto';
import { AuditService } from '../audit/audit.service';
import { formatPersonName } from '../../common/text/name-case';
import { normalizePagination } from '../../common/pagination';
import { getLoanCollectionStatus } from '../../common/loan-collection-status';
import {
  assertClientAccess,
  clientWhereVisible,
  loanWhereVisible,
  type PortfolioScope,
} from '../../common/portfolio-scope';

export type ClientListFilter = 'ALL' | 'CURRENT' | 'OVERDUE' | 'NO_LOANS' | 'NEW';

type ClientLoanRow = {
  id: string;
  loanNumber: number;
  clientId: number;
  productId: string;
  principal: number;
  interestRate: number;
  interestType: string;
  totalAmount: number;
  paymentFreq: string;
  term: number;
  startDate: Date;
  endDate: Date | null;
  status: string;
  balance: number;
  notes: string | null;
  productName: string;
  productInterestType: string;
  productInterestRate: number;
  productPaymentFrequency: string;
  portfolioId: string | null;
  portfolioName: string | null;
  portfolioColor: string | null;
  paymentsCount: number;
  schedule: Array<{
    dueDate: string;
    status: string;
    amount: number;
    paidAmount: number | null;
  }>;
};

type ClientNote = {
  id: string | number;
  text: string;
};

type ClientNameFields = {
  firstName: string;
  lastName: string;
};

@Injectable()
export class ClientsService {
  constructor(private audit: AuditService) {}

  async create(dto: CreateClientDto, userId: string) {
    return prisma.client.create({
      data: {
        ...dto,
        firstName: formatPersonName(dto.firstName),
        lastName: formatPersonName(dto.lastName),
        createdById: userId,
      },
    });
  }

  async findAll(
    scope: PortfolioScope,
    search?: string,
    take = 50,
    skip = 0,
    filter: ClientListFilter = 'ALL',
  ) {
    const pagination = normalizePagination(take, skip);
    const searchWhere = search
      ? {
          OR: [
            { firstName: { contains: search, mode: 'insensitive' as const } },
            { lastName: { contains: search, mode: 'insensitive' as const } },
            { phone: { contains: search } },
            { identification: { contains: search } },
            ...(/^\d+$/.test(search) &&
            Number.isSafeInteger(Number(search)) &&
            Number(search) <= 2147483647
              ? [{ id: Number(search) }]
              : []),
          ],
        }
      : {};
    const scopeWhere = clientWhereVisible(scope);
    const visibleLoan: Prisma.LoanWhereInput = loanWhereVisible(scope) ?? {};
    const openLoan: Prisma.LoanWhereInput = {
      ...visibleLoan,
      status: { in: ['ACTIVE', 'OVERDUE'] },
      balance: { gt: 0 },
    };
    const graceDays = await getCachedGraceDays();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const overdueBefore = new Date(today);
    overdueBefore.setDate(overdueBefore.getDate() - graceDays);
    const overdueLoan: Prisma.LoanWhereInput = {
      ...openLoan,
      OR: [
        { status: 'OVERDUE' },
        { interestType: { not: 'INDEFINITE' }, endDate: { lt: today } },
        {
          schedule: {
            some: { status: { notIn: ['PAID', 'CANCELLED'] }, dueDate: { lt: overdueBefore } },
          },
        },
      ],
    };
    const recentThreshold = new Date(Date.now() - 30 * 86400000);
    const previousRecentThreshold = new Date(Date.now() - 60 * 86400000);
    const baseWhere: Prisma.ClientWhereInput = {
      active: true,
      ...(scopeWhere ?? {}),
    };
    const segmentWhere: Prisma.ClientWhereInput = {
      CURRENT: { loans: { some: openLoan }, NOT: { loans: { some: overdueLoan } } },
      OVERDUE: { loans: { some: overdueLoan } },
      NO_LOANS: { loans: { none: visibleLoan } },
      NEW: { createdAt: { gte: recentThreshold } },
      ALL: {},
    }[filter];
    const where: Prisma.ClientWhereInput = {
      AND: [baseWhere, searchWhere, segmentWhere],
    };

    const [
      data,
      total,
      globalTotal,
      activeTotal,
      current,
      overdue,
      withoutLoans,
      recent,
      previousRecent,
    ] = await Promise.all([
      prisma.client.findMany({
        where,
        include: {
          _count: { select: { loans: { where: visibleLoan } } },
          loans: {
            where: visibleLoan,
            select: {
              balance: true,
              status: true,
              interestType: true,
              endDate: true,
              portfolio: { select: { name: true } },
              schedule: {
                where: { status: { notIn: ['PAID', 'CANCELLED'] } },
                orderBy: { dueDate: 'asc' },
                take: 1,
                select: { dueDate: true, status: true },
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: pagination.take,
        skip: pagination.skip,
      }),
      prisma.client.count({ where }),
      prisma.client.count({ where: baseWhere }),
      prisma.client.count({ where: { AND: [baseWhere, { loans: { some: openLoan } }] } }),
      prisma.client.count({
        where: {
          AND: [baseWhere, { loans: { some: openLoan }, NOT: { loans: { some: overdueLoan } } }],
        },
      }),
      prisma.client.count({ where: { AND: [baseWhere, { loans: { some: overdueLoan } }] } }),
      prisma.client.count({ where: { AND: [baseWhere, { loans: { none: visibleLoan } }] } }),
      prisma.client.count({ where: { AND: [baseWhere, { createdAt: { gte: recentThreshold } }] } }),
      prisma.client.count({
        where: {
          AND: [baseWhere, { createdAt: { gte: previousRecentThreshold, lt: recentThreshold } }],
        },
      }),
    ]);

    return {
      data: data.map((client) => {
        const loans = client.loans ?? [];
        const openLoans = loans.filter(
          (loan) => ['ACTIVE', 'OVERDUE'].includes(loan.status) && Number(loan.balance) > 0,
        );
        const isOverdue = openLoans.some(
          (loan) =>
            loan.status === 'OVERDUE' ||
            ['LATE', 'EXPIRED'].includes(getLoanCollectionStatus(loan, graceDays)),
        );
        const daysOverdue = openLoans.reduce((maxDays, loan) => {
          const earliest = loan.schedule?.[0]?.dueDate ? new Date(loan.schedule[0].dueDate) : null;
          if (!earliest || Number.isNaN(earliest.getTime())) return maxDays;
          const diff = Math.floor((today.getTime() - earliest.getTime()) / 86_400_000);
          return Math.max(maxDays, diff > 0 ? diff : 0);
        }, 0);
        const overdueOpenCount = openLoans.filter(
          (loan) =>
            loan.status === 'OVERDUE' ||
            ['LATE', 'EXPIRED'].includes(getLoanCollectionStatus(loan, graceDays)),
        ).length;
        const portfolioName =
          openLoans.find((loan) => loan.portfolio?.name)?.portfolio?.name ??
          loans.find((loan) => loan.portfolio?.name)?.portfolio?.name ??
          null;
        const loanStatus =
          loans.length === 0
            ? 'NO_LOANS'
            : isOverdue
              ? 'OVERDUE'
              : openLoans.length > 0
                ? 'CURRENT'
                : 'PAID';
        const punctualityScore =
          loanStatus === 'NO_LOANS'
            ? null
            : loanStatus === 'PAID'
              ? 95
              : Math.max(
                  20,
                  Math.min(
                    96,
                    94 -
                      daysOverdue * 2 -
                      (overdueOpenCount > 1 ? 8 : 0) -
                      (isOverdue && daysOverdue === 0 ? 15 : 0),
                  ),
                );
        const clientFields = { ...client, loans: undefined };
        return {
          ...formatClientNames(clientFields),
          activeLoans: openLoans.length,
          balance: openLoans.reduce((sum, loan) => sum + Number(loan.balance), 0),
          loanStatus,
          daysOverdue,
          portfolioName,
          punctualityScore,
        };
      }),
      total,
      stats: {
        total: globalTotal,
        active: activeTotal,
        current,
        overdue,
        withoutLoans,
        recent,
        previousRecent,
      },
    };
  }

  async findBasic(scope: PortfolioScope, id: number) {
    await assertClientAccess(scope, id);
    const client = await prisma.client.findUnique({
      where: { id },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        identification: true,
        phone: true,
        active: true,
      },
    });
    if (!client) throw new NotFoundException('Client not found');
    return formatClientNames(client);
  }

  async findOne(scope: PortfolioScope, id: number) {
    await assertClientAccess(scope, id);
    const [client, loans] = await Promise.all([
      prisma.client.findUnique({ where: { id } }),
      prisma.$queryRaw<ClientLoanRow[]>`
        SELECT
          l.id,
          l.loan_number AS "loanNumber",
          l.client_id AS "clientId",
          l.product_id AS "productId",
          l.principal::float8 AS principal,
          l.interest_rate::float8 AS "interestRate",
          l.interest_type::text AS "interestType",
          l.total_amount::float8 AS "totalAmount",
          l.payment_frequency::text AS "paymentFreq",
          l.term,
          l.start_date AS "startDate",
          l.end_date AS "endDate",
          l.status::text AS status,
          l.balance::float8 AS balance,
          l.notes,
          lp.name AS "productName",
          lp.interest_type::text AS "productInterestType",
          lp.interest_rate::float8 AS "productInterestRate",
          lp.payment_frequency::text AS "productPaymentFrequency",
          pf.id AS "portfolioId",
          pf.name AS "portfolioName",
          pf.color AS "portfolioColor",
          (SELECT COUNT(*)::int FROM payments p WHERE p.loan_id = l.id) AS "paymentsCount",
          (SELECT COALESCE(
            JSONB_AGG(
              JSONB_BUILD_OBJECT(
                'dueDate', ps.due_date,
                'status', ps.status::text,
                'amount', ps.amount::float8,
                'paidAmount', ps."paidAmount"::float8
              )
             ORDER BY ps.due_date),
            '[]'::jsonb
          ) FROM payment_schedule ps WHERE ps.loan_id = l.id) AS schedule
        FROM loans l
        JOIN loan_products lp ON lp.id = l.product_id
        LEFT JOIN portfolios pf ON pf.id = l.portfolio_id
        WHERE l.client_id = ${id}
        ${scope.isAdmin ? Prisma.empty : Prisma.sql`AND (${loanScopeSql(scope)})`}
        ORDER BY l.created_at DESC
      `,
    ]);
    if (!client) throw new NotFoundException('Client not found');
    return {
      ...formatClientNames(client),
      loans: loans.map((loan) => ({
        id: loan.id,
        loanNumber: loan.loanNumber,
        clientId: loan.clientId,
        productId: loan.productId,
        principal: loan.principal,
        interestRate: loan.interestRate,
        interestType: loan.interestType,
        totalAmount: loan.totalAmount,
        paymentFreq: loan.paymentFreq,
        term: loan.term,
        startDate: loan.startDate,
        endDate: loan.endDate,
        status: loan.status,
        balance: loan.balance,
        notes: loan.notes,
        product: {
          id: loan.productId,
          name: loan.productName,
          interestType: loan.productInterestType,
          interestRate: loan.productInterestRate,
          paymentFrequency: loan.productPaymentFrequency,
        },
        portfolio: loan.portfolioId
          ? { id: loan.portfolioId, name: loan.portfolioName, color: loan.portfolioColor }
          : null,
        schedule: loan.schedule
          .map((row) => ({
            dueDate: row.dueDate,
            status: row.status,
            amount: row.amount,
            paidAmount: row.paidAmount,
          }))
          .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime()),
        _count: { payments: loan.paymentsCount },
      })),
    };
  }

  async update(scope: PortfolioScope, id: number, dto: UpdateClientDto, userId?: string) {
    await assertClientAccess(scope, id);
    const previous = await prisma.client.findUnique({ where: { id } });
    if (!previous) throw new NotFoundException('Client not found');
    const data = { ...dto };
    if (dto.firstName !== undefined) data.firstName = formatPersonName(dto.firstName);
    if (dto.lastName !== undefined) data.lastName = formatPersonName(dto.lastName);
    const updated = await prisma.client.update({ where: { id }, data });

    if (userId) {
      const changes = (Object.entries(data) as Array<[string, unknown]>)
        .filter(
          ([field, value]) =>
            field !== 'notes' && previous[field as keyof typeof previous] !== value,
        )
        .map(([field, value]) => ({
          field,
          before: previous[field as keyof typeof previous] ?? null,
          after: value ?? null,
        }));

      if (changes.length > 0) {
        await this.audit.log({
          userId,
          clientId: id,
          entityType: 'Client',
          entityId: String(id),
          action: 'CLIENT_UPDATED',
          newValues: { changes },
        });
      }

      if (data.notes !== undefined && data.notes !== previous.notes) {
        await this.logNoteChanges(id, userId, previous.notes, data.notes);
      }
    }

    return updated;
  }

  private async logNoteChanges(
    clientId: number,
    userId: string,
    previousNotes?: string | null,
    nextNotes?: string | null,
  ) {
    const parse = (value?: string | null): ClientNote[] => {
      try {
        const notes: unknown = value ? JSON.parse(value) : [];
        return Array.isArray(notes) ? notes.filter(isClientNote) : [];
      } catch {
        return [];
      }
    };
    const previous = parse(previousNotes);
    const next = parse(nextNotes);
    const previousById = new Map(previous.map((note) => [note.id, note]));
    const nextById = new Map(next.map((note) => [note.id, note]));

    for (const note of next) {
      const oldNote = previousById.get(note.id);
      if (!oldNote) {
        await this.audit.log({
          userId,
          clientId,
          entityType: 'ClientNote',
          entityId: String(note.id),
          action: 'NOTE_CREATED',
        });
      } else if (oldNote.text !== note.text) {
        await this.audit.log({
          userId,
          clientId,
          entityType: 'ClientNote',
          entityId: String(note.id),
          action: 'NOTE_UPDATED',
        });
      }
    }
    for (const note of previous) {
      if (!nextById.has(note.id)) {
        await this.audit.log({
          userId,
          clientId,
          entityType: 'ClientNote',
          entityId: String(note.id),
          action: 'NOTE_DELETED',
        });
      }
    }
  }

  async remove(scope: PortfolioScope, id: number, userId?: string) {
    await assertClientAccess(scope, id);
    const updated = await prisma.client.update({ where: { id }, data: { active: false } });

    if (userId) {
      await this.audit.log({
        userId,
        clientId: id,
        entityType: 'Client',
        entityId: String(id),
        action: 'CLIENT_DELETED',
        oldValues: { active: true },
        newValues: { active: false },
      });
    }

    return updated;
  }
}

function formatClientNames<T extends ClientNameFields>(client: T): T {
  return {
    ...client,
    firstName: formatPersonName(client.firstName),
    lastName: formatPersonName(client.lastName),
  };
}

function isClientNote(value: unknown): value is ClientNote {
  if (typeof value !== 'object' || value === null) return false;
  const note = value as { id?: unknown; text?: unknown };
  return (
    (typeof note.id === 'string' || typeof note.id === 'number') && typeof note.text === 'string'
  );
}

function loanScopeSql(scope: PortfolioScope) {
  if (scope.portfolioIds.length > 0) {
    return Prisma.sql`(l.portfolio_id IN (${Prisma.join(scope.portfolioIds)}) OR l.created_by = ${scope.userId})`;
  }
  return Prisma.sql`l.created_by = ${scope.userId}`;
}
