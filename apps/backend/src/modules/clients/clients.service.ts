import { getCachedGraceDays } from '../../common/settings-cache';
import { cachedRead, invalidateReadCaches, scopeCacheKey } from '../../common/read-cache';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { encryptCardPin, decryptCardPin } from '../../common/card-pin-crypto';
import { serializeClientCard } from '../../common/serialize-client-card';
import { UpdateClientCardDto } from './dto/update-client-card.dto';
import { RevealClientCardPinDto } from './dto/reveal-client-card-pin.dto';
import {
  hasPgPool,
  prisma,
  Prisma,
  runPgTransaction,
  type PgTransactionClient,
} from '@inversiones/database';
import { randomUUID } from 'node:crypto';
import { CreateClientDto } from './dto/create-client.dto';
import { CreateClientCardDto } from './dto/create-client-card.dto';
import { UpdateClientDto } from './dto/update-client.dto';
import { ImportClientRowDto } from './dto/import-clients.dto';
import {
  formatDominicanCedula,
  normalizeDominicanPhone,
  normalizePersonLookupKey,
  stripCedulaDigits,
} from '@inversiones/shared';
import { AuditService } from '../audit/audit.service';
import { formatPersonName } from '../../common/text/name-case';
import {
  buildClientNameRankSql,
  buildClientTokenSearchSql,
  buildPrismaClientTokenSearchWhere,
  scoreClientSearchMatch,
} from '../../common/text/search-tokens';
import { normalizePagination } from '../../common/pagination';
import {
  DEFAULT_UPCOMING_WINDOW_DAYS,
  getLoanCollectionStatus,
} from '../../common/loan-collection-status';
import {
  assertClientAccess,
  clientScopeSql,
  clientWhereVisible,
  loanScopeSql,
  loanWhereVisible,
  type PortfolioScope,
} from '../../common/portfolio-scope';

export type ClientListFilter = 'ALL' | 'CURRENT' | 'UPCOMING' | 'OVERDUE' | 'NO_LOANS' | 'NEW';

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

type ClientStatsRow = {
  total: number;
  active: number;
  current: number;
  upcoming: number;
  overdue: number;
  withoutLoans: number;
  recent: number;
  previousRecent: number;
};

type DirectClientRow = Record<string, unknown> & {
  id: number;
  firstName: string;
  lastName: string;
  createdAt: Date;
  cards: Array<Record<string, unknown> & { createdAt: string | Date }>;
  loans: Array<{
    balance: number;
    status: string;
    interestType: string;
    endDate: string | Date | null;
    portfolio: { name: string } | null;
    schedule: Array<{ dueDate: string | Date; status: string }>;
  }>;
  totalLoans: number;
  paidPortfolioName: string | null;
};

type DirectClientCardRow = {
  id: string;
  clientId: number;
  bank: string;
  last4: string;
  label: string | null;
  storageLocation: string | null;
  encryptedPin: string | null;
  inCustody: boolean;
  active: boolean;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
};

type DirectMutableClientRow = Record<string, unknown> &
  ClientNameFields & {
    id: number;
    notes: string | null;
    creditLimit: number | null;
    blacklisted: boolean;
    blacklistReason: string | null;
    active: boolean;
  };

@Injectable()
export class ClientsService {
  constructor(private audit: AuditService) {}

  private async findAllDirect(
    scope: PortfolioScope,
    trimmedSearch: string,
    take: number,
    skip: number,
    filter: ClientListFilter,
  ) {
    const graceDays = await getCachedGraceDays();
    const recentThreshold = new Date(Date.now() - 30 * 86_400_000);
    const previousRecentThreshold = new Date(Date.now() - 60 * 86_400_000);
    const tokenSql = trimmedSearch
      ? buildClientTokenSearchSql(trimmedSearch, { includeId: true })
      : null;
    const nameRankSql = trimmedSearch ? buildClientNameRankSql(trimmedSearch) : null;
    const visibleLoan = scope.isAdmin ? Prisma.sql`TRUE` : loanScopeSql(scope, 'l2');
    const openLoan = Prisma.sql`
      l2.status IN ('ACTIVE'::"LoanStatus", 'OVERDUE'::"LoanStatus") AND l2.balance > 0
    `;
    const overdueLoan = Prisma.sql`
      ${openLoan} AND (
        l2.status = 'OVERDUE'::"LoanStatus"
        OR (l2.interest_type <> 'INDEFINITE'::"InterestType" AND l2.end_date::date < CURRENT_DATE)
        OR EXISTS (
          SELECT 1 FROM payment_schedule overdue_ps
          WHERE overdue_ps.loan_id = l2.id
            AND overdue_ps.status NOT IN ('PAID'::"ScheduleStatus", 'CANCELLED'::"ScheduleStatus")
            AND overdue_ps.due_date::date < CURRENT_DATE - (${graceDays} * INTERVAL '1 day')
        )
      )
    `;
    const baseFilters: Prisma.Sql[] = [Prisma.sql`c.active = TRUE`];
    if (!scope.isAdmin) baseFilters.push(clientScopeSql(scope));
    if (tokenSql) baseFilters.push(tokenSql);
    if (filter === 'CURRENT') {
      baseFilters.push(Prisma.sql`
        EXISTS (SELECT 1 FROM loans l2 WHERE l2.client_id = c.id AND ${visibleLoan} AND ${openLoan})
        AND NOT EXISTS (SELECT 1 FROM loans l2 WHERE l2.client_id = c.id AND ${visibleLoan} AND ${overdueLoan})
      `);
    } else if (filter === 'UPCOMING') {
      baseFilters.push(Prisma.sql`
        EXISTS (
          SELECT 1 FROM loans l2
          WHERE l2.client_id = c.id AND ${visibleLoan} AND ${openLoan}
            AND EXISTS (
              SELECT 1 FROM payment_schedule upcoming_ps
              WHERE upcoming_ps.loan_id = l2.id
                AND upcoming_ps.status NOT IN ('PAID'::"ScheduleStatus", 'CANCELLED'::"ScheduleStatus")
                AND upcoming_ps.due_date::date > CURRENT_DATE
                AND upcoming_ps.due_date::date <= CURRENT_DATE + (${DEFAULT_UPCOMING_WINDOW_DAYS} * INTERVAL '1 day')
            )
        )
        AND NOT EXISTS (SELECT 1 FROM loans l2 WHERE l2.client_id = c.id AND ${visibleLoan} AND ${overdueLoan})
      `);
    } else if (filter === 'OVERDUE') {
      baseFilters.push(
        Prisma.sql`EXISTS (SELECT 1 FROM loans l2 WHERE l2.client_id = c.id AND ${visibleLoan} AND ${overdueLoan})`,
      );
    } else if (filter === 'NO_LOANS') {
      baseFilters.push(
        Prisma.sql`NOT EXISTS (SELECT 1 FROM loans l2 WHERE l2.client_id = c.id AND ${visibleLoan})`,
      );
    } else if (filter === 'NEW') {
      baseFilters.push(Prisma.sql`c.created_at >= ${recentThreshold}`);
    }
    const whereSql = Prisma.sql`WHERE ${Prisma.join(baseFilters, ' AND ')}`;
    const orderSql = nameRankSql
      ? Prisma.sql`${nameRankSql}, c.created_at DESC`
      : Prisma.sql`c.created_at DESC`;
    const visibilityJoin = scope.isAdmin ? Prisma.empty : Prisma.sql`AND (${loanScopeSql(scope)})`;

    const [rows, countRows, statsRows] = await Promise.all([
      prisma.$queryRaw<DirectClientRow[]>`
        SELECT
          c.id,
          c.first_name AS "firstName",
          c.last_name AS "lastName",
          c.phone,
          c.alt_phone AS "altPhone",
          c.email,
          c.identification,
          c.address,
          c.city,
          c.birth_date AS "birthDate",
          c.gender,
          c.marital_status AS "maritalStatus",
          c.nationality,
          c.dependents,
          c.income_type AS "incomeType",
          c.occupation,
          c.workplace,
          c.monthly_income::float8 AS "monthlyIncome",
          c.work_tenure AS "workTenure",
          c.guarantor_name AS "guarantorName",
          c.guarantor_relation AS "guarantorRelation",
          c.guarantor_phone AS "guarantorPhone",
          c.guarantor_identification AS "guarantorIdentification",
          c.reference_name AS "referenceName",
          c.reference_phone AS "referencePhone",
          c.tags,
          c.payroll_day AS "payrollDay",
          c.photo,
          c.notes,
          c.credit_limit::float8 AS "creditLimit",
          c.blacklisted,
          c.blacklist_reason AS "blacklistReason",
          c.created_by AS "createdById",
          c.active,
          c.created_at AS "createdAt",
          c.updated_at AS "updatedAt",
          COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'id', cc.id, 'clientId', cc.client_id, 'bank', cc.bank, 'last4', cc.last4,
              'label', cc.label, 'storageLocation', cc.storage_location,
              'encryptedPin', cc.encrypted_pin, 'inCustody', cc.in_custody,
              'active', cc.active, 'createdById', cc.created_by,
              'createdAt', cc.created_at, 'updatedAt', cc.updated_at
            ) ORDER BY cc.created_at ASC)
            FROM client_cards cc WHERE cc.client_id = c.id AND cc.active = TRUE
          ), '[]'::jsonb) AS cards,
          COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'balance', l2.balance::float8,
              'status', l2.status::text,
              'interestType', l2.interest_type::text,
              'endDate', l2.end_date,
              'portfolio', CASE WHEN pf.id IS NULL THEN NULL ELSE jsonb_build_object('name', pf.name) END,
              'schedule', COALESCE((
                SELECT jsonb_agg(jsonb_build_object('dueDate', ps.due_date, 'status', ps.status::text) ORDER BY ps.due_date)
                FROM (
                  SELECT due_date, status FROM payment_schedule
                  WHERE loan_id = l2.id AND status NOT IN ('PAID'::"ScheduleStatus", 'CANCELLED'::"ScheduleStatus")
                  ORDER BY due_date ASC LIMIT 1
                ) ps
              ), '[]'::jsonb)
            ))
            FROM loans l2 LEFT JOIN portfolios pf ON pf.id = l2.portfolio_id
            WHERE l2.client_id = c.id AND ${visibleLoan} AND ${openLoan}
          ), '[]'::jsonb) AS loans,
          (SELECT COUNT(*)::int FROM loans l2 WHERE l2.client_id = c.id AND ${visibleLoan}) AS "totalLoans",
          (SELECT pf.name FROM loans l2 JOIN portfolios pf ON pf.id = l2.portfolio_id
           WHERE l2.client_id = c.id AND ${visibleLoan} ORDER BY l2.created_at DESC LIMIT 1) AS "paidPortfolioName"
        FROM clients c
        ${whereSql}
        ORDER BY ${orderSql}
        LIMIT ${take} OFFSET ${skip}
      `,
      prisma.$queryRaw<Array<{ count: number }>>`
        SELECT COUNT(*)::int AS count FROM clients c ${whereSql}
      `,
      prisma.$queryRaw<ClientStatsRow[]>`
        WITH client_flags AS (
          SELECT c.id, c.created_at,
            BOOL_OR(l.id IS NOT NULL) AS has_visible_loan,
            BOOL_OR(l.status IN ('ACTIVE'::"LoanStatus", 'OVERDUE'::"LoanStatus") AND l.balance > 0) AS has_open_loan,
            BOOL_OR(l.status IN ('ACTIVE'::"LoanStatus", 'OVERDUE'::"LoanStatus") AND l.balance > 0 AND (
              l.status = 'OVERDUE'::"LoanStatus"
              OR (l.interest_type <> 'INDEFINITE'::"InterestType" AND l.end_date::date < CURRENT_DATE)
              OR EXISTS (SELECT 1 FROM payment_schedule ps WHERE ps.loan_id = l.id
                AND ps.status NOT IN ('PAID'::"ScheduleStatus", 'CANCELLED'::"ScheduleStatus")
                AND ps.due_date::date < CURRENT_DATE - (${graceDays} * INTERVAL '1 day'))
            )) AS has_overdue_loan,
            BOOL_OR(l.status IN ('ACTIVE'::"LoanStatus", 'OVERDUE'::"LoanStatus") AND l.balance > 0
              AND EXISTS (SELECT 1 FROM payment_schedule ps WHERE ps.loan_id = l.id
                AND ps.status NOT IN ('PAID'::"ScheduleStatus", 'CANCELLED'::"ScheduleStatus")
                AND ps.due_date::date > CURRENT_DATE
                AND ps.due_date::date <= CURRENT_DATE + (${DEFAULT_UPCOMING_WINDOW_DAYS} * INTERVAL '1 day'))
            ) AS has_upcoming_loan
          FROM clients c LEFT JOIN loans l ON l.client_id = c.id ${visibilityJoin}
          WHERE c.active = TRUE ${scope.isAdmin ? Prisma.empty : Prisma.sql`AND (${clientScopeSql(scope)})`}
          GROUP BY c.id, c.created_at
        )
        SELECT COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE has_open_loan)::int AS active,
          COUNT(*) FILTER (WHERE has_open_loan AND NOT COALESCE(has_overdue_loan, FALSE))::int AS current,
          COUNT(*) FILTER (WHERE has_upcoming_loan AND NOT COALESCE(has_overdue_loan, FALSE))::int AS upcoming,
          COUNT(*) FILTER (WHERE has_overdue_loan)::int AS overdue,
          COUNT(*) FILTER (WHERE NOT COALESCE(has_visible_loan, FALSE))::int AS "withoutLoans",
          COUNT(*) FILTER (WHERE created_at >= ${recentThreshold})::int AS recent,
          COUNT(*) FILTER (WHERE created_at >= ${previousRecentThreshold} AND created_at < ${recentThreshold})::int AS "previousRecent"
        FROM client_flags
      `,
    ]);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayDay = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
    const data = rows.map((client) => {
      const openLoans = (client.loans ?? []).map((loan) => ({
        ...loan,
        endDate: loan.endDate ? new Date(loan.endDate) : null,
        schedule: (loan.schedule ?? []).map((schedule) => ({
          ...schedule,
          dueDate: new Date(schedule.dueDate),
        })),
      }));
      const statuses = openLoans.map((loan) => getLoanCollectionStatus(loan, graceDays, today));
      const isOverdue = openLoans.some(
        (loan, index) =>
          loan.status === 'OVERDUE' || statuses[index] === 'LATE' || statuses[index] === 'EXPIRED',
      );
      const isPendingLate = statuses.includes('PENDING');
      let earliestDueDate: Date | null = null;
      let hasUpcomingDue = false;
      for (const loan of openLoans)
        for (const schedule of loan.schedule) {
          if (!earliestDueDate || schedule.dueDate < earliestDueDate)
            earliestDueDate = schedule.dueDate;
          const dueDay = Date.UTC(
            schedule.dueDate.getFullYear(),
            schedule.dueDate.getMonth(),
            schedule.dueDate.getDate(),
          );
          const daysUntilDue = Math.floor((dueDay - todayDay) / 86_400_000);
          if (daysUntilDue >= 1 && daysUntilDue <= DEFAULT_UPCOMING_WINDOW_DAYS)
            hasUpcomingDue = true;
        }
      const daysOverdue = openLoans.reduce((max, loan) => {
        const due = loan.schedule[0]?.dueDate;
        return due
          ? Math.max(max, Math.max(0, Math.floor((today.getTime() - due.getTime()) / 86_400_000)))
          : max;
      }, 0);
      const overdueOpenCount = openLoans.filter(
        (loan, index) =>
          loan.status === 'OVERDUE' || statuses[index] === 'LATE' || statuses[index] === 'EXPIRED',
      ).length;
      const baseStatus =
        client.totalLoans === 0
          ? 'NO_LOANS'
          : isOverdue
            ? 'OVERDUE'
            : openLoans.length
              ? 'CURRENT'
              : 'PAID';
      const loanStatus =
        baseStatus === 'CURRENT' && !isPendingLate && hasUpcomingDue ? 'UPCOMING' : baseStatus;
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
      const { totalLoans: _totalLoans, paidPortfolioName, ...fields } = client;
      void _totalLoans;
      return {
        ...formatClientNames(
          serializeClientFinancials(fields) as unknown as typeof fields & ClientNameFields,
        ),
        cards: (client.cards ?? []).map((card) =>
          serializeClientCard({ ...card, createdAt: new Date(card.createdAt) } as never),
        ),
        activeLoans: openLoans.length,
        balance: openLoans.reduce((sum, loan) => sum + Number(loan.balance), 0),
        loanStatus,
        nextPaymentDate: earliestDueDate?.toISOString() ?? null,
        daysOverdue,
        portfolioName:
          openLoans.find((loan) => loan.portfolio?.name)?.portfolio?.name ??
          paidPortfolioName ??
          null,
        punctualityScore,
      };
    });
    const stats = statsRows[0];
    return {
      data,
      total: Number(countRows[0]?.count ?? 0),
      stats: {
        total: Number(stats?.total ?? 0),
        active: Number(stats?.active ?? 0),
        current: Number(stats?.current ?? 0),
        upcoming: Number(stats?.upcoming ?? 0),
        overdue: Number(stats?.overdue ?? 0),
        withoutLoans: Number(stats?.withoutLoans ?? 0),
        recent: Number(stats?.recent ?? 0),
        previousRecent: Number(stats?.previousRecent ?? 0),
      },
    };
  }

  async create(dto: CreateClientDto, userId: string) {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const firstName = formatPersonName(dto.firstName);
      const lastName = formatPersonName(dto.lastName);
      const [created] = await runPgTransaction(
        (tx) =>
          tx.$queryRaw<DirectMutableClientRow[]>`
          INSERT INTO clients (
            first_name, last_name, phone, alt_phone, email, identification, address, city,
            birth_date, gender, marital_status, nationality, dependents, income_type,
            occupation, workplace, monthly_income, work_tenure, guarantor_name,
            guarantor_relation, guarantor_phone, guarantor_identification, reference_name,
            reference_phone, tags, payroll_day, photo, notes, credit_limit, blacklisted,
            blacklist_reason, created_by, updated_at
          ) VALUES (
            ${firstName}, ${lastName}, ${dto.phone ?? null}, ${dto.altPhone ?? null},
            ${dto.email ?? null}, ${dto.identification ?? null}, ${dto.address ?? null},
            ${dto.city ?? null}, ${dto.birthDate ?? null}, ${dto.gender ?? null},
            ${dto.maritalStatus ?? null}, ${dto.nationality ?? null}, ${dto.dependents ?? null},
            ${dto.incomeType ?? null}, ${dto.occupation ?? null}, ${dto.workplace ?? null},
            ${dto.monthlyIncome ?? null}, ${dto.workTenure ?? null}, ${dto.guarantorName ?? null},
            ${dto.guarantorRelation ?? null}, ${dto.guarantorPhone ?? null},
            ${dto.guarantorIdentification ?? null}, ${dto.referenceName ?? null},
            ${dto.referencePhone ?? null}, ${dto.tags ?? []}, ${dto.payrollDay ?? null},
            ${dto.photo ?? null}, ${dto.notes ?? null}, ${dto.creditLimit ?? null},
            ${dto.blacklisted ?? false}, ${dto.blacklistReason ?? null}, ${userId}, NOW()
          )
          RETURNING id, first_name AS "firstName", last_name AS "lastName", phone,
            alt_phone AS "altPhone", email, identification, address, city,
            birth_date AS "birthDate", gender, marital_status AS "maritalStatus", nationality,
            dependents, income_type AS "incomeType", occupation, workplace,
            monthly_income::float8 AS "monthlyIncome", work_tenure AS "workTenure",
            guarantor_name AS "guarantorName", guarantor_relation AS "guarantorRelation",
            guarantor_phone AS "guarantorPhone", guarantor_identification AS "guarantorIdentification",
            reference_name AS "referenceName", reference_phone AS "referencePhone", tags,
            payroll_day AS "payrollDay", photo, notes, credit_limit::float8 AS "creditLimit",
            blacklisted, blacklist_reason AS "blacklistReason", created_by AS "createdById",
            active, created_at AS "createdAt", updated_at AS "updatedAt"
        `,
      );
      invalidateReadCaches();
      return serializeClientFinancials(created);
    }
    const created = await prisma.client.create({
      data: {
        ...dto,
        firstName: formatPersonName(dto.firstName),
        lastName: formatPersonName(dto.lastName),
        createdById: userId,
      },
    });
    invalidateReadCaches();
    return serializeClientFinancials({
      ...created,
      ...(dto.creditLimit !== undefined ? { creditLimit: dto.creditLimit } : {}),
      ...(dto.blacklisted !== undefined ? { blacklisted: dto.blacklisted } : {}),
      ...(dto.blacklistReason !== undefined ? { blacklistReason: dto.blacklistReason } : {}),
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
    const trimmedSearch = search?.trim() ?? '';
    const run = async () => {
      if (typeof hasPgPool === 'function' && hasPgPool()) {
        return this.findAllDirect(scope, trimmedSearch, pagination.take, pagination.skip, filter);
      }
      let searchWhere: Prisma.ClientWhereInput = {};
      let rankedMatchedIds: number[] | null = null;
      if (trimmedSearch) {
        const tokenSql = buildClientTokenSearchSql(trimmedSearch, { includeId: true });
        const nameRankSql = buildClientNameRankSql(trimmedSearch);
        if (tokenSql && typeof prisma.$queryRaw === 'function') {
          const matched = await prisma.$queryRaw<Array<{ id: number }>>`
          SELECT c.id
          FROM clients c
          WHERE c.active = TRUE AND ${tokenSql}
          ${nameRankSql ? Prisma.sql`ORDER BY ${nameRankSql}, c.created_at DESC` : Prisma.empty}
        `;
          if (Array.isArray(matched)) {
            rankedMatchedIds = matched.map((row) => row.id);
            searchWhere = { id: { in: rankedMatchedIds } };
          } else {
            searchWhere = buildPrismaClientTokenSearchWhere(trimmedSearch, { includeId: true });
          }
        } else {
          searchWhere = buildPrismaClientTokenSearchWhere(trimmedSearch, { includeId: true });
        }
      }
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
      const upcomingEnd = new Date(today);
      upcomingEnd.setDate(upcomingEnd.getDate() + DEFAULT_UPCOMING_WINDOW_DAYS);
      const overdueBefore = new Date(today);
      overdueBefore.setDate(overdueBefore.getDate() - graceDays);
      const upcomingLoan: Prisma.LoanWhereInput = {
        ...openLoan,
        schedule: {
          some: {
            status: { notIn: ['PAID', 'CANCELLED'] },
            dueDate: { gt: today, lte: upcomingEnd },
          },
        },
      };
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
        UPCOMING: { loans: { some: upcomingLoan }, NOT: { loans: { some: overdueLoan } } },
        OVERDUE: { loans: { some: overdueLoan } },
        NO_LOANS: { loans: { none: visibleLoan } },
        NEW: { createdAt: { gte: recentThreshold } },
        ALL: {},
      }[filter];
      const where: Prisma.ClientWhereInput = {
        AND: [baseWhere, searchWhere, segmentWhere],
      };
      const dataSearchWhere =
        filter === 'ALL' &&
        pagination.skip === 0 &&
        (rankedMatchedIds?.length ?? 0) > pagination.take
          ? { id: { in: (rankedMatchedIds ?? []).slice(0, pagination.take) } }
          : searchWhere;
      const dataWhere: Prisma.ClientWhereInput = {
        AND: [baseWhere, dataSearchWhere, segmentWhere],
      };

      const [data, total, stats] = await Promise.all([
        prisma.client.findMany({
          where: dataWhere,
          include: {
            cards: { where: { active: true }, orderBy: { createdAt: 'asc' } },
            _count: { select: { loans: { where: visibleLoan } } },
            loans: {
              where: openLoan,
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
        cachedRead(`clients:stats:${scopeCacheKey(scope)}`, 20_000, async () => {
          const [row] = await prisma.$queryRaw<ClientStatsRow[]>`
          WITH client_flags AS (
            SELECT
              c.id,
              c.created_at,
              BOOL_OR(l.id IS NOT NULL) AS has_visible_loan,
              BOOL_OR(
                l.status IN ('ACTIVE'::"LoanStatus", 'OVERDUE'::"LoanStatus")
                AND l.balance > 0
              ) AS has_open_loan,
              BOOL_OR(
                l.status IN ('ACTIVE'::"LoanStatus", 'OVERDUE'::"LoanStatus")
                AND l.balance > 0
                AND (
                  l.status = 'OVERDUE'::"LoanStatus"
                  OR (l.interest_type <> 'INDEFINITE'::"InterestType" AND l.end_date < ${today})
                  OR EXISTS (
                    SELECT 1 FROM payment_schedule ps
                    WHERE ps.loan_id = l.id
                      AND ps.status NOT IN ('PAID'::"ScheduleStatus", 'CANCELLED'::"ScheduleStatus")
                      AND ps.due_date < ${overdueBefore}
                  )
                )
              ) AS has_overdue_loan,
              BOOL_OR(
                l.status IN ('ACTIVE'::"LoanStatus", 'OVERDUE'::"LoanStatus")
                AND l.balance > 0
                AND EXISTS (
                  SELECT 1 FROM payment_schedule ps
                  WHERE ps.loan_id = l.id
                    AND ps.status NOT IN ('PAID'::"ScheduleStatus", 'CANCELLED'::"ScheduleStatus")
                    AND ps.due_date::date > CURRENT_DATE
                    AND ps.due_date::date <= CURRENT_DATE + (${DEFAULT_UPCOMING_WINDOW_DAYS} * INTERVAL '1 day')
                )
              ) AS has_upcoming_loan
            FROM clients c
            LEFT JOIN loans l
              ON l.client_id = c.id
              ${scope.isAdmin ? Prisma.empty : Prisma.sql`AND (${loanScopeSql(scope)})`}
            WHERE c.active = TRUE
              ${scope.isAdmin ? Prisma.empty : Prisma.sql`AND (${clientScopeSql(scope)})`}
            GROUP BY c.id, c.created_at
          )
          SELECT
            COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE has_open_loan)::int AS active,
            COUNT(*) FILTER (WHERE has_open_loan AND NOT COALESCE(has_overdue_loan, FALSE))::int AS current,
            COUNT(*) FILTER (WHERE has_upcoming_loan AND NOT COALESCE(has_overdue_loan, FALSE))::int AS upcoming,
            COUNT(*) FILTER (WHERE has_overdue_loan)::int AS overdue,
            COUNT(*) FILTER (WHERE NOT COALESCE(has_visible_loan, FALSE))::int AS "withoutLoans",
            COUNT(*) FILTER (WHERE created_at >= ${recentThreshold})::int AS recent,
            COUNT(*) FILTER (WHERE created_at >= ${previousRecentThreshold} AND created_at < ${recentThreshold})::int AS "previousRecent"
          FROM client_flags
        `;
          return {
            total: Number(row?.total ?? 0),
            active: Number(row?.active ?? 0),
            current: Number(row?.current ?? 0),
            upcoming: Number(row?.upcoming ?? 0),
            overdue: Number(row?.overdue ?? 0),
            withoutLoans: Number(row?.withoutLoans ?? 0),
            recent: Number(row?.recent ?? 0),
            previousRecent: Number(row?.previousRecent ?? 0),
          };
        }),
      ]);

      const rankedData = trimmedSearch
        ? [...data].sort((a, b) => {
            const scoreDifference =
              scoreClientSearchMatch(b, trimmedSearch) - scoreClientSearchMatch(a, trimmedSearch);
            if (scoreDifference !== 0) return scoreDifference;
            const aCreatedAt = a.createdAt ? new Date(a.createdAt).getTime() : 0;
            const bCreatedAt = b.createdAt ? new Date(b.createdAt).getTime() : 0;
            return bCreatedAt - aCreatedAt;
          })
        : data;

      const paidOnlyClientIds = rankedData
        .filter((client) => {
          const loans = client.loans ?? [];
          const openCount = loans.filter(
            (loan) => ['ACTIVE', 'OVERDUE'].includes(loan.status) && Number(loan.balance) > 0,
          ).length;
          const totalLoans = client._count?.loans ?? loans.length;
          return openCount === 0 && totalLoans > 0;
        })
        .map((client) => client.id);

      const paidPortfolioByClient = new Map<number, string>();
      if (paidOnlyClientIds.length > 0 && typeof prisma.loan?.findMany === 'function') {
        const paidPortfolioRows = await prisma.loan.findMany({
          where: {
            ...visibleLoan,
            clientId: { in: paidOnlyClientIds },
            portfolioId: { not: null },
          },
          orderBy: { createdAt: 'desc' },
          distinct: ['clientId'],
          select: {
            clientId: true,
            portfolio: { select: { name: true } },
          },
        });
        if (Array.isArray(paidPortfolioRows)) {
          for (const row of paidPortfolioRows) {
            if (row.portfolio?.name) {
              paidPortfolioByClient.set(row.clientId, row.portfolio.name);
            }
          }
        }
      }

      const todayDay = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());

      return {
        data: rankedData.map((client) => {
          const loans = client.loans ?? [];
          const openLoans = loans
            .filter(
              (loan) => ['ACTIVE', 'OVERDUE'].includes(loan.status) && Number(loan.balance) > 0,
            )
            .map((loan) => ({
              ...loan,
              schedule: (loan.schedule ?? []).map((row) => ({
                ...row,
                dueDate: row.dueDate instanceof Date ? row.dueDate : new Date(row.dueDate),
              })),
            }));
          const totalLoans = client._count?.loans ?? loans.length;
          const collectionStatuses = openLoans.map((loan) =>
            getLoanCollectionStatus(loan, graceDays, today),
          );
          const isOverdue = openLoans.some(
            (loan, idx) =>
              loan.status === 'OVERDUE' ||
              collectionStatuses[idx] === 'LATE' ||
              collectionStatuses[idx] === 'EXPIRED',
          );
          const isPendingLate = openLoans.some(
            (_loan, idx) => collectionStatuses[idx] === 'PENDING',
          );
          let earliestDueDate: Date | null = null;
          let hasUpcomingDue = false;
          for (const loan of openLoans) {
            for (const row of loan.schedule) {
              if (row.status === 'PAID' || row.status === 'CANCELLED') continue;
              if (Number.isNaN(row.dueDate.getTime())) continue;
              if (!earliestDueDate || row.dueDate.getTime() < earliestDueDate.getTime()) {
                earliestDueDate = row.dueDate;
              }
              const dueDay = Date.UTC(
                row.dueDate.getFullYear(),
                row.dueDate.getMonth(),
                row.dueDate.getDate(),
              );
              const daysUntilDue = Math.floor((dueDay - todayDay) / 86_400_000);
              if (daysUntilDue >= 1 && daysUntilDue <= DEFAULT_UPCOMING_WINDOW_DAYS) {
                hasUpcomingDue = true;
              }
            }
          }
          const daysOverdue = openLoans.reduce((maxDays, loan) => {
            const earliest = loan.schedule?.[0]?.dueDate
              ? new Date(loan.schedule[0].dueDate)
              : null;
            if (!earliest || Number.isNaN(earliest.getTime())) return maxDays;
            const diff = Math.floor((today.getTime() - earliest.getTime()) / 86_400_000);
            return Math.max(maxDays, diff > 0 ? diff : 0);
          }, 0);
          const overdueOpenCount = openLoans.filter(
            (loan, idx) =>
              loan.status === 'OVERDUE' ||
              collectionStatuses[idx] === 'LATE' ||
              collectionStatuses[idx] === 'EXPIRED',
          ).length;
          const portfolioName =
            openLoans.find((loan) => loan.portfolio?.name)?.portfolio?.name ??
            loans.find((loan) => loan.portfolio?.name)?.portfolio?.name ??
            paidPortfolioByClient.get(client.id) ??
            null;
          const baseLoanStatus =
            totalLoans === 0
              ? 'NO_LOANS'
              : isOverdue
                ? 'OVERDUE'
                : openLoans.length > 0
                  ? 'CURRENT'
                  : 'PAID';
          const loanStatus =
            baseLoanStatus === 'CURRENT' && !isPendingLate && hasUpcomingDue
              ? 'UPCOMING'
              : baseLoanStatus;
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
          const clientFields = serializeClientFinancials({ ...client, loans: undefined });
          return {
            ...formatClientNames(clientFields),
            cards: (client.cards ?? []).map(serializeClientCard),
            activeLoans: openLoans.length,
            balance: openLoans.reduce((sum, loan) => sum + Number(loan.balance), 0),
            loanStatus,
            nextPaymentDate: earliestDueDate?.toISOString() ?? null,
            daysOverdue,
            portfolioName,
            punctualityScore,
          };
        }),
        total,
        stats,
      };
    };

    if (!trimmedSearch) {
      return cachedRead(
        `clients:list:${scopeCacheKey(scope)}:${pagination.take}:${pagination.skip}:${filter}`,
        45_000,
        run,
      );
    }
    return run();
  }

  async findBasic(scope: PortfolioScope, id: number) {
    return cachedRead(`clients:basic:${scopeCacheKey(scope)}:${id}`, 60_000, async () => {
      if (typeof hasPgPool === 'function' && hasPgPool()) {
        const [client] = await prisma.$queryRaw<
          Array<{
            id: number;
            firstName: string;
            lastName: string;
            identification: string | null;
            phone: string | null;
            active: boolean;
            visible: boolean;
          }>
        >`
          SELECT c.id, c.first_name AS "firstName", c.last_name AS "lastName",
                 c.identification, c.phone, c.active,
                 ${scope.isAdmin ? Prisma.sql`TRUE` : clientScopeSql(scope)} AS visible
          FROM clients c WHERE c.id = ${id} LIMIT 1
        `;
        if (!client) throw new NotFoundException('Client not found');
        if (!client.visible) throw new ForbiddenException('You cannot access this client');
        const { visible: _visible, ...result } = client;
        void _visible;
        return formatClientNames(result);
      }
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
    });
  }

  async findOne(scope: PortfolioScope, id: number) {
    return cachedRead(`clients:detail:${scopeCacheKey(scope)}:${id}`, 45_000, async () => {
      const direct = typeof hasPgPool === 'function' && hasPgPool();
      if (!direct) await assertClientAccess(scope, id);
      const [client, loans] = await Promise.all([
        direct
          ? prisma.$queryRaw<
              Array<
                Record<string, unknown> & {
                  visible: boolean;
                  cards: Array<Record<string, unknown> & { createdAt: string | Date }>;
                }
              >
            >`
              SELECT c.id, c.first_name AS "firstName", c.last_name AS "lastName", c.phone,
                c.alt_phone AS "altPhone", c.email, c.identification, c.address, c.city,
                c.birth_date AS "birthDate", c.gender, c.marital_status AS "maritalStatus",
                c.nationality, c.dependents, c.income_type AS "incomeType", c.occupation,
                c.workplace, c.monthly_income::float8 AS "monthlyIncome", c.work_tenure AS "workTenure",
                c.guarantor_name AS "guarantorName", c.guarantor_relation AS "guarantorRelation",
                c.guarantor_phone AS "guarantorPhone", c.guarantor_identification AS "guarantorIdentification",
                c.reference_name AS "referenceName", c.reference_phone AS "referencePhone", c.tags,
                c.payroll_day AS "payrollDay", c.photo, c.notes, c.credit_limit::float8 AS "creditLimit",
                c.blacklisted, c.blacklist_reason AS "blacklistReason", c.created_by AS "createdById",
                c.active, c.created_at AS "createdAt", c.updated_at AS "updatedAt",
                ${scope.isAdmin ? Prisma.sql`TRUE` : clientScopeSql(scope)} AS visible,
                COALESCE((SELECT jsonb_agg(jsonb_build_object(
                  'id', cc.id, 'clientId', cc.client_id, 'bank', cc.bank, 'last4', cc.last4,
                  'label', cc.label, 'storageLocation', cc.storage_location,
                  'encryptedPin', cc.encrypted_pin, 'inCustody', cc.in_custody,
                  'active', cc.active, 'createdById', cc.created_by,
                  'createdAt', cc.created_at, 'updatedAt', cc.updated_at
                ) ORDER BY cc.created_at) FROM client_cards cc
                  WHERE cc.client_id = c.id AND cc.active = TRUE), '[]'::jsonb) AS cards
              FROM clients c WHERE c.id = ${id} LIMIT 1
            `.then((rows) => rows[0] ?? null)
          : prisma.client.findUnique({
              where: { id },
              include: { cards: { where: { active: true }, orderBy: { createdAt: 'asc' } } },
            }),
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
      if (direct && 'visible' in client && !client.visible) {
        throw new ForbiddenException('You cannot access this client');
      }
      const { visible: _visible, ...clientFields } = client as typeof client & {
        visible?: boolean;
      };
      void _visible;
      return serializeClientFinancials({
        ...formatClientNames(clientFields as typeof clientFields & ClientNameFields),
        cards: (client.cards ?? []).map((card) =>
          serializeClientCard(
            direct ? ({ ...card, createdAt: new Date(card.createdAt) } as never) : (card as never),
          ),
        ),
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
      });
    });
  }

  async addCard(scope: PortfolioScope, clientId: number, dto: CreateClientCardDto, userId: string) {
    await assertClientAccess(scope, clientId);
    // Validate again at the persistence boundary, including callers outside HTTP.
    if (typeof dto.last4 !== 'string' || dto.last4.length !== 4 || !/^\d{4}$/.test(dto.last4)) {
      throw new BadRequestException('Card last4 must contain exactly four digits');
    }
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const saved = await runPgTransaction(async (tx) => {
        const clients = await tx.$queryRaw<Array<{ id: number }>>`
          SELECT id FROM clients WHERE id = ${clientId} AND active = TRUE LIMIT 1
        `;
        if (!clients[0]) throw new NotFoundException('Client not found');
        const cardId = randomUUID();
        const encryptedPin = dto.pin === undefined ? null : encryptCardPin(dto.pin);
        const [card] = await tx.$queryRaw<DirectClientCardRow[]>`
          INSERT INTO client_cards (
            id, client_id, bank, last4, label, storage_location, encrypted_pin,
            in_custody, created_by, updated_at
          ) VALUES (
            ${cardId}, ${clientId}, ${dto.bank}, ${dto.last4}, ${dto.label ?? null},
            ${dto.storageLocation ?? null}, ${encryptedPin}, ${dto.inCustody ?? true}, ${userId}, NOW()
          )
          RETURNING id, client_id AS "clientId", bank, last4, label,
            storage_location AS "storageLocation", encrypted_pin AS "encryptedPin",
            in_custody AS "inCustody", active, created_by AS "createdById",
            created_at AS "createdAt", updated_at AS "updatedAt"
        `;
        await this.insertAudit(tx, {
          userId,
          clientId,
          entityType: 'ClientCard',
          entityId: card.id,
          action: 'CLIENT_CARD_CREATED',
          newValues: {
            bank: card.bank,
            last4: card.last4,
            hasPin: Boolean(dto.pin),
            storageLocation: card.storageLocation ?? null,
          },
        });
        return serializeClientCard(card);
      });
      invalidateReadCaches();
      return saved;
    }
    const client = await prisma.client.findUnique({ where: { id: clientId } });
    if (!client || !client.active) throw new NotFoundException('Client not found');
    const saved = await prisma.$transaction(async (tx) => {
      const card = await tx.clientCard.create({
        data: {
          clientId,
          bank: dto.bank,
          last4: dto.last4,
          label: dto.label,
          storageLocation: dto.storageLocation,
          encryptedPin: dto.pin === undefined ? null : encryptCardPin(dto.pin),
          inCustody: dto.inCustody ?? true,
          createdById: userId,
        },
      });
      await tx.auditLog.create({
        data: {
          userId,
          clientId,
          entityType: 'ClientCard',
          entityId: card.id,
          action: 'CLIENT_CARD_CREATED',
          newValues: {
            bank: card.bank,
            last4: card.last4,
            hasPin: Boolean(dto.pin),
            storageLocation: card.storageLocation ?? null,
          },
        },
      });
      return serializeClientCard(card);
    });
    invalidateReadCaches();
    return saved;
  }

  async removeCard(scope: PortfolioScope, clientId: number, cardId: string, userId: string) {
    await assertClientAccess(scope, clientId);
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const saved = await runPgTransaction(async (tx) => {
        const [updated] = await tx.$queryRaw<DirectClientCardRow[]>`
          UPDATE client_cards SET active = FALSE, updated_at = NOW()
          WHERE id = ${cardId} AND client_id = ${clientId} AND active = TRUE
          RETURNING id, client_id AS "clientId", bank, last4, label,
            storage_location AS "storageLocation", encrypted_pin AS "encryptedPin",
            in_custody AS "inCustody", active, created_by AS "createdById",
            created_at AS "createdAt", updated_at AS "updatedAt"
        `;
        if (!updated) throw new NotFoundException('Card not found');
        await this.insertAudit(tx, {
          userId,
          clientId,
          entityType: 'ClientCard',
          entityId: cardId,
          action: 'CLIENT_CARD_REMOVED',
          newValues: { active: false },
        });
        return serializeClientCard(updated);
      });
      invalidateReadCaches();
      return saved;
    }
    const saved = await prisma.$transaction(async (tx) => {
      const card = await tx.clientCard.findFirst({ where: { id: cardId, clientId, active: true } });
      if (!card) throw new NotFoundException('Card not found');
      const updated = await tx.clientCard.update({
        where: { id: cardId },
        data: { active: false },
      });
      await tx.auditLog.create({
        data: {
          userId,
          clientId,
          entityType: 'ClientCard',
          entityId: cardId,
          action: 'CLIENT_CARD_REMOVED',
          newValues: { active: false },
        },
      });
      return serializeClientCard(updated);
    });
    invalidateReadCaches();
    return saved;
  }

  async updateCard(
    scope: PortfolioScope,
    clientId: number,
    cardId: string,
    dto: UpdateClientCardDto,
    userId: string,
  ) {
    await assertClientAccess(scope, clientId);
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const saved = await runPgTransaction(async (tx) => {
        const assignments: Prisma.Sql[] = [];
        if (dto.bank !== undefined) assignments.push(Prisma.sql`bank = ${dto.bank}`);
        if (dto.label !== undefined) assignments.push(Prisma.sql`label = ${dto.label}`);
        if (dto.storageLocation !== undefined)
          assignments.push(Prisma.sql`storage_location = ${dto.storageLocation}`);
        if (dto.inCustody !== undefined)
          assignments.push(Prisma.sql`in_custody = ${dto.inCustody}`);
        if (dto.pin !== undefined)
          assignments.push(
            Prisma.sql`encrypted_pin = ${dto.pin === null ? null : encryptCardPin(dto.pin)}`,
          );
        assignments.push(Prisma.sql`updated_at = NOW()`);
        const [updated] = await tx.$queryRaw<DirectClientCardRow[]>(Prisma.sql`
          UPDATE client_cards SET ${Prisma.join(assignments, ', ')}
          WHERE id = ${cardId} AND client_id = ${clientId} AND active = TRUE
          RETURNING id, client_id AS "clientId", bank, last4, label,
            storage_location AS "storageLocation", encrypted_pin AS "encryptedPin",
            in_custody AS "inCustody", active, created_by AS "createdById",
            created_at AS "createdAt", updated_at AS "updatedAt"
        `);
        if (!updated) throw new NotFoundException('Card not found');
        const newValues = {
          bank: updated.bank,
          last4: updated.last4,
          label: updated.label,
          storageLocation: updated.storageLocation ?? null,
          inCustody: updated.inCustody,
          hasPin: Boolean(updated.encryptedPin),
        };
        await this.insertAudit(tx, {
          userId,
          clientId,
          entityType: 'ClientCard',
          entityId: cardId,
          action: 'CLIENT_CARD_UPDATED',
          newValues,
        });
        if (dto.pin !== undefined)
          await this.insertAudit(tx, {
            userId,
            clientId,
            entityType: 'ClientCard',
            entityId: cardId,
            action: 'CARD_PIN_UPDATED',
            newValues: { hasPin: Boolean(updated.encryptedPin) },
          });
        return serializeClientCard(updated);
      });
      invalidateReadCaches();
      return saved;
    }
    const saved = await prisma.$transaction(async (tx) => {
      const card = await tx.clientCard.findFirst({ where: { id: cardId, clientId, active: true } });
      if (!card) throw new NotFoundException('Card not found');
      const data: Prisma.ClientCardUpdateInput = {};
      if (dto.bank !== undefined) data.bank = dto.bank;
      if (dto.label !== undefined) data.label = dto.label;
      if (dto.storageLocation !== undefined) data.storageLocation = dto.storageLocation;
      if (dto.inCustody !== undefined) data.inCustody = dto.inCustody;
      if (dto.pin !== undefined) {
        data.encryptedPin = dto.pin === null ? null : encryptCardPin(dto.pin);
      }
      const updated = await tx.clientCard.update({ where: { id: cardId }, data });
      const newValues = {
        bank: updated.bank,
        last4: updated.last4,
        label: updated.label,
        storageLocation: updated.storageLocation ?? null,
        inCustody: updated.inCustody,
        hasPin: Boolean(updated.encryptedPin),
      };
      await tx.auditLog.create({
        data: {
          userId,
          clientId,
          entityType: 'ClientCard',
          entityId: card.id,
          action: 'CLIENT_CARD_UPDATED',
          newValues,
        },
      });
      if (dto.pin !== undefined) {
        await tx.auditLog.create({
          data: {
            userId,
            clientId,
            entityType: 'ClientCard',
            entityId: card.id,
            action: 'CARD_PIN_UPDATED',
            newValues: { hasPin: Boolean(updated.encryptedPin) },
          },
        });
      }
      return serializeClientCard(updated);
    });
    invalidateReadCaches();
    return saved;
  }

  async revealCardPin(
    scope: PortfolioScope,
    clientId: number,
    cardId: string,
    dto: RevealClientCardPinDto,
    userId: string,
  ) {
    await assertClientAccess(scope, clientId);
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const [card] = await prisma.$queryRaw<DirectClientCardRow[]>`
          SELECT id, client_id AS "clientId", bank, last4, label,
            storage_location AS "storageLocation", encrypted_pin AS "encryptedPin",
            in_custody AS "inCustody", active, created_by AS "createdById",
            created_at AS "createdAt", updated_at AS "updatedAt"
          FROM client_cards
          WHERE id = ${cardId} AND client_id = ${clientId} AND active = TRUE
          LIMIT 1
        `;
      if (!card) throw new NotFoundException('Card not found');
      if (!card.encryptedPin)
        throw new BadRequestException('Esta tarjeta no tiene un PIN guardado');
      const [settings] = await prisma.$queryRaw<Array<{ cardPinVaultHash: string | null }>>`
          SELECT card_pin_vault_hash AS "cardPinVaultHash" FROM system_settings WHERE id = 1
        `;
      if (!settings?.cardPinVaultHash) {
        throw new BadRequestException(
          'Configura primero el PIN de acceso del personal en Configuración → Préstamos',
        );
      }
      const audit = {
        userId,
        clientId,
        entityType: 'ClientCard',
        entityId: card.id,
        newValues: { bank: card.bank, last4: card.last4 },
      };
      if (!(await bcrypt.compare(dto.accessPin, settings.cardPinVaultHash))) {
        await runPgTransaction((tx) =>
          this.insertAudit(tx, { ...audit, action: 'CARD_PIN_REVEAL_FAILED' }),
        );
        throw new UnauthorizedException('PIN de acceso incorrecto');
      }
      const pin = decryptCardPin(card.encryptedPin);
      await runPgTransaction((tx) =>
        this.insertAudit(tx, { ...audit, action: 'CARD_PIN_REVEALED' }),
      );
      return { pin, bank: card.bank, last4: card.last4, expiresInSeconds: 15 };
    }
    const card = await prisma.clientCard.findFirst({
      where: { id: cardId, clientId, active: true },
    });
    if (!card) throw new NotFoundException('Card not found');
    if (!card.encryptedPin) throw new BadRequestException('Esta tarjeta no tiene un PIN guardado');
    const settings = await prisma.systemSettings.findUnique({
      where: { id: 1 },
      select: { cardPinVaultHash: true },
    });
    if (!settings?.cardPinVaultHash) {
      throw new BadRequestException(
        'Configura primero el PIN de acceso del personal en Configuración → Préstamos',
      );
    }
    const audit = {
      userId,
      clientId,
      entityType: 'ClientCard',
      entityId: card.id,
      newValues: { bank: card.bank, last4: card.last4 },
    };
    if (!(await bcrypt.compare(dto.accessPin, settings.cardPinVaultHash))) {
      await this.audit.log({ ...audit, action: 'CARD_PIN_REVEAL_FAILED' });
      throw new UnauthorizedException('PIN de acceso incorrecto');
    }
    const pin = decryptCardPin(card.encryptedPin);
    await this.audit.log({ ...audit, action: 'CARD_PIN_REVEALED' });
    return { pin, bank: card.bank, last4: card.last4, expiresInSeconds: 15 };
  }

  async update(scope: PortfolioScope, id: number, dto: UpdateClientDto, userId?: string) {
    await assertClientAccess(scope, id);
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const data = { ...dto };
      if (dto.firstName !== undefined) data.firstName = formatPersonName(dto.firstName);
      if (dto.lastName !== undefined) data.lastName = formatPersonName(dto.lastName);
      const updated = await runPgTransaction(async (tx) => {
        const [previous] = await tx.$queryRaw<DirectMutableClientRow[]>`
          SELECT id, first_name AS "firstName", last_name AS "lastName", phone,
            alt_phone AS "altPhone", email, identification, address, city,
            birth_date AS "birthDate", gender, marital_status AS "maritalStatus", nationality,
            dependents, income_type AS "incomeType", occupation, workplace,
            monthly_income::float8 AS "monthlyIncome", work_tenure AS "workTenure",
            guarantor_name AS "guarantorName", guarantor_relation AS "guarantorRelation",
            guarantor_phone AS "guarantorPhone", guarantor_identification AS "guarantorIdentification",
            reference_name AS "referenceName", reference_phone AS "referencePhone", tags,
            payroll_day AS "payrollDay", photo, notes, credit_limit::float8 AS "creditLimit",
            blacklisted, blacklist_reason AS "blacklistReason", created_by AS "createdById",
            active, created_at AS "createdAt", updated_at AS "updatedAt"
          FROM clients WHERE id = ${id} LIMIT 1
        `;
        if (!previous) throw new NotFoundException('Client not found');
        const columnByField: Record<string, string> = {
          firstName: 'first_name',
          lastName: 'last_name',
          phone: 'phone',
          altPhone: 'alt_phone',
          email: 'email',
          identification: 'identification',
          address: 'address',
          city: 'city',
          birthDate: 'birth_date',
          gender: 'gender',
          maritalStatus: 'marital_status',
          nationality: 'nationality',
          dependents: 'dependents',
          incomeType: 'income_type',
          occupation: 'occupation',
          workplace: 'workplace',
          monthlyIncome: 'monthly_income',
          workTenure: 'work_tenure',
          guarantorName: 'guarantor_name',
          guarantorRelation: 'guarantor_relation',
          guarantorPhone: 'guarantor_phone',
          guarantorIdentification: 'guarantor_identification',
          referenceName: 'reference_name',
          referencePhone: 'reference_phone',
          tags: 'tags',
          payrollDay: 'payroll_day',
          photo: 'photo',
          notes: 'notes',
          creditLimit: 'credit_limit',
          blacklisted: 'blacklisted',
          blacklistReason: 'blacklist_reason',
        };
        const assignments = Object.entries(data).map(
          ([field, value]) => Prisma.sql`${Prisma.raw(columnByField[field])} = ${value}`,
        );
        assignments.push(Prisma.sql`updated_at = NOW()`);
        const [saved] = await tx.$queryRaw<DirectMutableClientRow[]>(Prisma.sql`
          UPDATE clients SET ${Prisma.join(assignments, ', ')} WHERE id = ${id}
          RETURNING id, first_name AS "firstName", last_name AS "lastName", phone,
            alt_phone AS "altPhone", email, identification, address, city,
            birth_date AS "birthDate", gender, marital_status AS "maritalStatus", nationality,
            dependents, income_type AS "incomeType", occupation, workplace,
            monthly_income::float8 AS "monthlyIncome", work_tenure AS "workTenure",
            guarantor_name AS "guarantorName", guarantor_relation AS "guarantorRelation",
            guarantor_phone AS "guarantorPhone", guarantor_identification AS "guarantorIdentification",
            reference_name AS "referenceName", reference_phone AS "referencePhone", tags,
            payroll_day AS "payrollDay", photo, notes, credit_limit::float8 AS "creditLimit",
            blacklisted, blacklist_reason AS "blacklistReason", created_by AS "createdById",
            active, created_at AS "createdAt", updated_at AS "updatedAt"
        `);
        if (userId) {
          const changes = Object.entries(data)
            .filter(([field, value]) => field !== 'notes' && previous[field] !== value)
            .map(([field, value]) => ({
              field,
              before: previous[field] ?? null,
              after: value ?? null,
            }));
          if (changes.length > 0)
            await this.insertAudit(tx, {
              userId,
              clientId: id,
              entityType: 'Client',
              entityId: String(id),
              action: 'CLIENT_UPDATED',
              newValues: { changes },
            });
          if (data.notes !== undefined && data.notes !== previous.notes) {
            await this.logNoteChangesDirect(tx, id, userId, previous.notes, data.notes);
          }
        }
        return saved;
      });
      invalidateReadCaches();
      return serializeClientFinancials(updated);
    }
    const previous = await prisma.client.findUnique({ where: { id } });
    if (!previous) throw new NotFoundException('Client not found');
    const data = { ...dto };
    if (dto.firstName !== undefined) data.firstName = formatPersonName(dto.firstName);
    if (dto.lastName !== undefined) data.lastName = formatPersonName(dto.lastName);
    const updated = await prisma.client.update({ where: { id }, data });
    invalidateReadCaches();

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

    return serializeClientFinancials({
      ...updated,
      ...(dto.creditLimit !== undefined ? { creditLimit: dto.creditLimit } : {}),
      ...(dto.blacklisted !== undefined ? { blacklisted: dto.blacklisted } : {}),
      ...(dto.blacklistReason !== undefined ? { blacklistReason: dto.blacklistReason } : {}),
    });
  }

  async importClients(clients: ImportClientRowDto[], userId: string) {
    const direct = typeof hasPgPool === 'function' && hasPgPool();
    const existingClients = direct
      ? await prisma.$queryRaw<
          Array<{
            firstName: string;
            lastName: string;
            phone: string | null;
            identification: string | null;
          }>
        >`
          SELECT first_name AS "firstName", last_name AS "lastName", phone, identification FROM clients
        `
      : ((await prisma.client.findMany({
          select: { firstName: true, lastName: true, phone: true, identification: true },
        })) ?? []);

    const existingCedulaDigits = new Set<string>();
    const existingNamePhones = new Set<string>();
    for (const existing of existingClients) {
      const digits = extractValidCedulaDigits(existing.identification);
      if (digits) existingCedulaDigits.add(digits);
      existingNamePhones.add(
        clientNamePhoneKey(existing.firstName, existing.lastName, existing.phone),
      );
    }

    let created = 0;
    let skipped = 0;
    const errors: Array<{ row: number; reason: string; identification?: string | null }> = [];
    const toCreate: Array<{
      rowNumber: number;
      identification: string | null;
      data: Prisma.ClientCreateManyInput;
    }> = [];

    for (const [index, row] of clients.entries()) {
      const rowNumber = index + 1;
      const rawFirstName = row.firstName?.trim() ?? '';
      const rawLastName = row.lastName?.trim() ?? '';
      const identification = normalizeClientIdentification(row.identification);

      if (!rawFirstName || !rawLastName) {
        errors.push({
          row: rowNumber,
          reason: 'Nombre y apellido son obligatorios',
          identification,
        });
        continue;
      }

      const firstName = formatPersonName(rawFirstName);
      const lastName = formatPersonName(rawLastName);
      const { phone, altPhone } = normalizeClientPhones(row.phone, row.altPhone);
      const email = normalizeOptionalText(row.email);
      const identificationDigits = extractValidCedulaDigits(identification);
      const namePhoneKey = clientNamePhoneKey(firstName, lastName, phone);

      if (
        (identificationDigits && existingCedulaDigits.has(identificationDigits)) ||
        existingNamePhones.has(namePhoneKey)
      ) {
        skipped += 1;
        continue;
      }

      if (identificationDigits) existingCedulaDigits.add(identificationDigits);
      existingNamePhones.add(namePhoneKey);

      toCreate.push({
        rowNumber,
        identification,
        data: {
          firstName,
          lastName,
          identification,
          phone,
          altPhone,
          email,
          address: normalizeOptionalText(row.address),
          city: normalizeOptionalText(row.city),
          birthDate: normalizeOptionalBirthDate(row.birthDate),
          gender: normalizeOptionalText(row.gender),
          nationality: normalizeOptionalText(row.nationality),
          occupation: normalizeClientOccupation(row.occupation),
          workplace: normalizeOptionalText(row.workplace),
          referenceName: normalizeOptionalText(row.referenceName),
          monthlyIncome: normalizeOptionalNumber(row.monthlyIncome),
          creditLimit: normalizeOptionalNumber(row.creditLimit),
          tags: normalizeClientTags(row.tags),
          notes: normalizeOptionalText(row.notes),
          createdById: userId,
        },
      });
    }

    const BATCH_SIZE = 250;
    if (direct) {
      for (const item of toCreate) {
        try {
          await runPgTransaction(async (tx) => {
            const data = item.data;
            await tx.$executeRaw`
              INSERT INTO clients (
                first_name, last_name, identification, phone, alt_phone, email, address, city,
                birth_date, gender, nationality, occupation, workplace, reference_name,
                monthly_income, credit_limit, tags, notes, created_by, updated_at
              ) VALUES (
                ${data.firstName}, ${data.lastName}, ${data.identification ?? null},
                ${data.phone ?? null}, ${data.altPhone ?? null}, ${data.email ?? null},
                ${data.address ?? null}, ${data.city ?? null}, ${data.birthDate ?? null},
                ${data.gender ?? null}, ${data.nationality ?? null}, ${data.occupation ?? null},
                ${data.workplace ?? null}, ${data.referenceName ?? null},
                ${data.monthlyIncome ?? null}, ${data.creditLimit ?? null}, ${data.tags ?? []},
                ${data.notes ?? null}, ${userId}, NOW()
              )
            `;
          });
          created += 1;
        } catch (error) {
          errors.push({
            row: item.rowNumber,
            reason: error instanceof Error ? error.message : 'No se pudo importar el cliente',
            identification: item.identification,
          });
        }
      }
      if (created > 0) invalidateReadCaches();
      await runPgTransaction((tx) =>
        this.insertAudit(tx, {
          userId,
          entityType: 'Client',
          entityId: 'import',
          action: 'CLIENTS_IMPORTED',
          newValues: {
            total: clients.length,
            imported: created,
            created,
            skipped,
            errors: errors.length,
          },
        }),
      );
      return {
        total: clients.length,
        imported: created,
        created,
        skipped,
        errors: errors.map((e) => ({
          row: e.row,
          message: e.reason,
          reason: e.reason,
          identification: e.identification ?? null,
        })),
      };
    }
    const hasCreateMany =
      typeof (prisma.client as unknown as { createMany?: unknown }).createMany === 'function';

    for (let offset = 0; offset < toCreate.length; offset += BATCH_SIZE) {
      const chunk = toCreate.slice(offset, offset + BATCH_SIZE);
      if (hasCreateMany) {
        try {
          const result = await prisma.client.createMany({
            data: chunk.map((item) => item.data),
          });
          created += typeof result?.count === 'number' ? result.count : chunk.length;
          continue;
        } catch {
          // Fall back to per-row insertion so partial batch failures report exact row errors.
        }
      }

      for (const item of chunk) {
        try {
          await prisma.client.create({ data: item.data });
          created += 1;
        } catch (error) {
          errors.push({
            row: item.rowNumber,
            reason: error instanceof Error ? error.message : 'No se pudo importar el cliente',
            identification: item.identification,
          });
        }
      }
    }

    if (created > 0) {
      invalidateReadCaches();
    }

    await this.audit.log({
      userId,
      entityType: 'Client',
      entityId: 'import',
      action: 'CLIENTS_IMPORTED',
      newValues: {
        total: clients.length,
        imported: created,
        created,
        skipped,
        errors: errors.length,
      },
    });

    return {
      total: clients.length,
      imported: created,
      created,
      skipped,
      errors: errors.map((e) => ({
        row: e.row,
        message: e.reason,
        reason: e.reason,
        identification: e.identification ?? null,
      })),
    };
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

  private async insertAudit(
    tx: PgTransactionClient,
    params: {
      userId: string;
      action: string;
      entityType: string;
      entityId: string;
      clientId?: number;
      oldValues?: Record<string, unknown>;
      newValues?: Record<string, unknown>;
    },
  ) {
    const id = randomUUID();
    const oldValues = params.oldValues === undefined ? null : JSON.stringify(params.oldValues);
    const newValues = params.newValues === undefined ? null : JSON.stringify(params.newValues);
    await tx.$executeRaw`
      INSERT INTO audit_logs (
        id, user_id, action, entity_type, entity_id, old_values, new_values, client_id
      ) VALUES (
        ${id}, ${params.userId}, ${params.action}, ${params.entityType}, ${params.entityId},
        ${oldValues}::jsonb, ${newValues}::jsonb, ${params.clientId ?? null}
      )
    `;
  }

  private async logNoteChangesDirect(
    tx: PgTransactionClient,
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
        await this.insertAudit(tx, {
          userId,
          clientId,
          entityType: 'ClientNote',
          entityId: String(note.id),
          action: 'NOTE_CREATED',
        });
      } else if (oldNote.text !== note.text) {
        await this.insertAudit(tx, {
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
        await this.insertAudit(tx, {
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
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const updated = await runPgTransaction(async (tx) => {
        const [row] = await tx.$queryRaw<DirectMutableClientRow[]>`
          UPDATE clients SET active = FALSE, updated_at = NOW() WHERE id = ${id}
          RETURNING id, first_name AS "firstName", last_name AS "lastName", phone,
            alt_phone AS "altPhone", email, identification, address, city,
            birth_date AS "birthDate", gender, marital_status AS "maritalStatus", nationality,
            dependents, income_type AS "incomeType", occupation, workplace,
            monthly_income::float8 AS "monthlyIncome", work_tenure AS "workTenure",
            guarantor_name AS "guarantorName", guarantor_relation AS "guarantorRelation",
            guarantor_phone AS "guarantorPhone", guarantor_identification AS "guarantorIdentification",
            reference_name AS "referenceName", reference_phone AS "referencePhone", tags,
            payroll_day AS "payrollDay", photo, notes, credit_limit::float8 AS "creditLimit",
            blacklisted, blacklist_reason AS "blacklistReason", created_by AS "createdById",
            active, created_at AS "createdAt", updated_at AS "updatedAt"
        `;
        if (!row) throw new NotFoundException('Client not found');
        if (userId)
          await this.insertAudit(tx, {
            userId,
            clientId: id,
            entityType: 'Client',
            entityId: String(id),
            action: 'CLIENT_DELETED',
            oldValues: { active: true },
            newValues: { active: false },
          });
        return row;
      });
      invalidateReadCaches();
      return updated;
    }
    const updated = await prisma.client.update({ where: { id }, data: { active: false } });
    invalidateReadCaches();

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

type ClientFinancialFields = {
  creditLimit?: Prisma.Decimal | number | string | null;
  blacklisted?: boolean | null;
  blacklistReason?: string | null;
};

function serializeClientFinancials<T extends object>(client: T) {
  const serialized = { ...client } as Record<string, unknown>;
  const financials = client as ClientFinancialFields;
  if ('creditLimit' in client) {
    serialized.creditLimit =
      financials.creditLimit === null || financials.creditLimit === undefined
        ? null
        : Number(financials.creditLimit);
  }
  if ('blacklisted' in client) {
    serialized.blacklisted = Boolean(financials.blacklisted);
  }
  if ('blacklistReason' in client) {
    serialized.blacklistReason = financials.blacklistReason ?? null;
  }
  return serialized as Omit<T, keyof ClientFinancialFields> & {
    creditLimit: number | null;
    blacklisted: boolean;
    blacklistReason: string | null;
  };
}

function normalizeOptionalText(value?: string | null): string | null {
  const trimmed = (value ?? '').trim();
  return trimmed ? trimmed : null;
}

function normalizeOptionalNumber(value?: number | null): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function extractValidCedulaDigits(value?: string | null): string {
  const digits = stripCedulaDigits(value);
  if (!digits || /^0+$/.test(digits)) return '';
  return digits;
}

function normalizeClientIdentification(value?: string | null): string | null {
  const trimmed = normalizeOptionalText(value);
  if (!trimmed) return null;
  const digits = stripCedulaDigits(trimmed);
  if (!digits || /^0+$/.test(digits)) return null;
  return digits.length === 11 ? formatDominicanCedula(digits) : trimmed;
}

function normalizeClientPhones(
  rawPhone?: string | null,
  rawAltPhone?: string | null,
): { phone: string | null; altPhone: string | null } {
  let phone = normalizeDominicanPhone(rawPhone);
  let altPhone = normalizeDominicanPhone(rawAltPhone);
  if (!phone && altPhone) {
    phone = altPhone;
    altPhone = null;
  } else if (phone && altPhone && phone.replace(/\D/g, '') === altPhone.replace(/\D/g, '')) {
    altPhone = null;
  }
  return { phone, altPhone };
}

function normalizeClientOccupation(value?: string | null): string | null {
  const trimmed = normalizeOptionalText(value);
  if (!trimmed) return null;
  if (/^(ninguno|ninguna|n\/a|na|none|-)$/i.test(trimmed)) return null;
  return trimmed;
}

function normalizeOptionalBirthDate(value?: string | null): Date | null {
  const trimmed = normalizeOptionalText(value);
  if (!trimmed) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const iso = `${match[1]}-${match[2]}-${match[3]}`;
  const parsed = new Date(`${iso}T00:00:00.000Z`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }
  return parsed;
}

function normalizeClientTags(tags?: string[] | null): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of tags) {
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim();
    if (!trimmed) continue;
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
}

function clientNamePhoneKey(firstName: string, lastName: string, phone?: string | null): string {
  const nameKey = normalizePersonLookupKey(`${firstName} ${lastName}`);
  const normalizedPhone = normalizeDominicanPhone(phone);
  const phoneDigits = normalizedPhone ? normalizedPhone.replace(/\D/g, '') : '';
  return `${nameKey}\u0000${phoneDigits}`;
}

function isClientNote(value: unknown): value is ClientNote {
  if (typeof value !== 'object' || value === null) return false;
  const note = value as { id?: unknown; text?: unknown };
  return (
    (typeof note.id === 'string' || typeof note.id === 'number') && typeof note.text === 'string'
  );
}
