import { getCachedGraceDays } from '../../common/settings-cache';
import { Injectable, ForbiddenException, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { hasPgPool, Prisma, prisma } from '@inversiones/database';
import { inferDefaultPaymentMethodForPortfolio, isNoLateFeePortfolio } from '@inversiones/shared';
import { CreatePortfolioDto } from './dto/create-portfolio.dto';
import { UpdatePortfolioDto } from './dto/update-portfolio.dto';
import { getLoanCollectionStatus } from '../../common/loan-collection-status';
import { cachedRead, invalidateReadCaches, scopeCacheKey } from '../../common/read-cache';
import type { PortfolioScope } from '../../common/portfolio-scope';

@Injectable()
export class PortfoliosService {
  private mapPortfolio(
    portfolio: {
      id: string;
      name: string;
      description: string | null;
      color: string;
      defaultPaymentMethod?: string | null;
      createdAt: Date;
      updatedAt: Date;
      _count: { loans: number };
      loans?: Array<{
        id: string;
        loanNumber: number;
        clientId: number;
        principal: unknown;
        interestRate: unknown;
        interestType: string;
        totalAmount: unknown;
        balance: unknown;
        status: string;
        endDate: Date | null;
        lateFeeEnabled: boolean;
        createdAt: Date;
        schedule: Array<{
          dueDate: Date;
          amount: unknown;
          paidAmount: unknown;
          status: string;
        }>;
        client: {
          id: number;
          firstName: string;
          lastName: string;
          identification: string | null;
          phone: string | null;
        };
        product: {
          id: string;
          name: string;
        };
      }>;
    },
    graceDays = 7,
  ) {
    const loans = portfolio.loans ?? [];
    const noLateFee = isNoLateFeePortfolio(portfolio);
    const now = new Date();
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());

    return {
      id: portfolio.id,
      name: portfolio.name,
      description: portfolio.description,
      defaultPaymentMethod: inferDefaultPaymentMethodForPortfolio(portfolio),
      noLateFee,
      color: portfolio.color,
      createdAt: portfolio.createdAt,
      updatedAt: portfolio.updatedAt,
      _count: portfolio._count,
      totals: {
        principal: loans.reduce((sum, loan) => sum + Number(loan.principal), 0),
        balance: loans.reduce((sum, loan) => sum + Number(loan.balance), 0),
      },
      loans: loans.map((loan) => {
        const nextPayment = loan.schedule[0] ?? null;
        const duePayments = loan.schedule.filter((item) => {
          if (item.status === 'PAID' || item.status === 'CANCELLED') return false;
          const dueDay = Date.UTC(
            item.dueDate.getFullYear(),
            item.dueDate.getMonth(),
            item.dueDate.getDate(),
          );
          return dueDay <= today;
        });
        const amountToCollect = duePayments.reduce(
          (sum, item) => sum + Math.max(0, Number(item.amount) - Number(item.paidAmount ?? 0)),
          0,
        );

        return {
          id: loan.id,
          loanNumber: loan.loanNumber,
          clientId: loan.clientId,
          principal: Number(loan.principal),
          interestRate: Number(loan.interestRate),
          interestType: loan.interestType,
          totalAmount: Number(loan.totalAmount),
          balance: Number(loan.balance),
          status: loan.status,
          collectionStatus: getLoanCollectionStatus(loan, graceDays),
          endDate: loan.endDate ?? null,
          lateFeeEnabled: noLateFee ? false : Boolean(loan.lateFeeEnabled),
          createdAt: loan.createdAt,
          nextPaymentDate: nextPayment?.dueDate ?? null,
          amountToCollect,
          client: loan.client,
          product: loan.product,
        };
      }),
    };
  }

  async create(dto: CreatePortfolioDto, userId: string) {
    const defaultPaymentMethod =
      dto.defaultPaymentMethod ??
      inferDefaultPaymentMethodForPortfolio({
        name: dto.name,
        description: dto.description,
      });
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const id = randomUUID();
      const rows = await prisma.$queryRaw(Prisma.sql`
        INSERT INTO portfolios (
          id, name, description, color, default_payment_method, created_by, created_at, updated_at
        ) VALUES (
          ${id},
          ${dto.name},
          ${dto.description ?? null},
          ${dto.color ?? '#5FA37D'},
          ${defaultPaymentMethod},
          ${userId},
          NOW(),
          NOW()
        )
        RETURNING
          id, name, description, color,
          default_payment_method AS "defaultPaymentMethod",
          created_by AS "createdById",
          created_at AS "createdAt",
          updated_at AS "updatedAt"
      `);
      invalidateReadCaches();
      return (rows as Array<Record<string, unknown>>)[0];
    }
    const portfolio = await prisma.portfolio.create({
      data: {
        name: dto.name,
        description: dto.description ?? null,
        color: dto.color ?? '#5FA37D',
        defaultPaymentMethod,
        createdById: userId,
      },
    });
    invalidateReadCaches();
    return portfolio;
  }

  private async loadPortfolioLoansWithSchedule(portfolioIds: string[]) {
    if (portfolioIds.length === 0) {
      return new Map<
        string,
        Array<{
          id: string;
          loanNumber: number;
          clientId: number;
          principal: unknown;
          interestRate: unknown;
          interestType: string;
          totalAmount: unknown;
          balance: unknown;
          status: string;
          endDate: Date | null;
          lateFeeEnabled: boolean;
          createdAt: Date;
          schedule: Array<{
            dueDate: Date;
            amount: unknown;
            paidAmount: unknown;
            status: string;
          }>;
          client: {
            id: number;
            firstName: string;
            lastName: string;
            identification: string | null;
            phone: string | null;
          };
          product: { id: string; name: string };
        }>
      >();
    }

    const loanRows = await prisma.$queryRaw<
      Array<{
        id: string;
        loanNumber: number;
        clientId: number;
        portfolioId: string;
        principal: unknown;
        interestRate: unknown;
        interestType: string;
        totalAmount: unknown;
        balance: unknown;
        status: string;
        endDate: Date | null;
        lateFeeEnabled: boolean;
        createdAt: Date;
        clientFirstName: string;
        clientLastName: string;
        clientIdentification: string | null;
        clientPhone: string | null;
        productId: string;
        productName: string;
      }>
    >(Prisma.sql`
      SELECT * FROM (
        SELECT l.id,
               l.loan_number AS "loanNumber",
               l.client_id AS "clientId",
               l.portfolio_id AS "portfolioId",
               l.principal,
               l.interest_rate AS "interestRate",
               l.interest_type AS "interestType",
               l.total_amount AS "totalAmount",
               l.balance,
               l.status,
               l.end_date AS "endDate",
               l.late_fee_enabled AS "lateFeeEnabled",
               l.created_at AS "createdAt",
               c.first_name AS "clientFirstName",
               c.last_name AS "clientLastName",
               c.identification AS "clientIdentification",
               c.phone AS "clientPhone",
               pr.id AS "productId",
               pr.name AS "productName",
               ROW_NUMBER() OVER (PARTITION BY l.portfolio_id ORDER BY l.created_at DESC) AS rn
        FROM loans l
        JOIN clients c ON c.id = l.client_id
        JOIN loan_products pr ON pr.id = l.product_id
        WHERE l.portfolio_id IN (${Prisma.join(portfolioIds)})
      ) ranked
      WHERE ranked.rn <= 200
      ORDER BY ranked."createdAt" DESC
    `);

    const loanIds = loanRows.map((row) => row.id);
    const scheduleByLoan = new Map<
      string,
      Array<{ dueDate: Date; amount: unknown; paidAmount: unknown; status: string }>
    >();

    if (loanIds.length > 0) {
      const scheduleRows = await prisma.$queryRaw<
        Array<{
          loanId: string;
          dueDate: Date;
          amount: unknown;
          paidAmount: unknown;
          status: string;
        }>
      >(Prisma.sql`
        SELECT ps.loan_id AS "loanId",
               ps.due_date AS "dueDate",
               ps.amount,
               ps."paidAmount",
               ps.status
        FROM payment_schedule ps
        WHERE ps.loan_id IN (${Prisma.join(loanIds)})
          AND ps.status IN ('PENDING', 'PARTIAL', 'OVERDUE')
        ORDER BY ps.due_date ASC
      `);
      for (const row of scheduleRows) {
        const list = scheduleByLoan.get(row.loanId) ?? [];
        list.push({
          dueDate: row.dueDate,
          amount: row.amount,
          paidAmount: row.paidAmount,
          status: row.status,
        });
        scheduleByLoan.set(row.loanId, list);
      }
    }

    const loansByPortfolio = new Map<
      string,
      Array<{
        id: string;
        loanNumber: number;
        clientId: number;
        principal: unknown;
        interestRate: unknown;
        interestType: string;
        totalAmount: unknown;
        balance: unknown;
        status: string;
        endDate: Date | null;
        lateFeeEnabled: boolean;
        createdAt: Date;
        schedule: Array<{
          dueDate: Date;
          amount: unknown;
          paidAmount: unknown;
          status: string;
        }>;
        client: {
          id: number;
          firstName: string;
          lastName: string;
          identification: string | null;
          phone: string | null;
        };
        product: { id: string; name: string };
      }>
    >();

    for (const row of loanRows) {
      const list = loansByPortfolio.get(row.portfolioId) ?? [];
      list.push({
        id: row.id,
        loanNumber: Number(row.loanNumber),
        clientId: Number(row.clientId),
        principal: row.principal,
        interestRate: row.interestRate,
        interestType: row.interestType,
        totalAmount: row.totalAmount,
        balance: row.balance,
        status: row.status,
        endDate: row.endDate,
        lateFeeEnabled: Boolean(row.lateFeeEnabled),
        createdAt: row.createdAt,
        schedule: scheduleByLoan.get(row.id) ?? [],
        client: {
          id: Number(row.clientId),
          firstName: row.clientFirstName,
          lastName: row.clientLastName,
          identification: row.clientIdentification,
          phone: row.clientPhone,
        },
        product: {
          id: row.productId,
          name: row.productName,
        },
      });
      loansByPortfolio.set(row.portfolioId, list);
    }

    return loansByPortfolio;
  }

  async findAll(scope: PortfolioScope, take = 100, skip = 0, lite = false) {
    return cachedRead(
      `portfolios:all:${scopeCacheKey(scope)}:${take}:${skip}:${lite ? 'lite' : 'full'}`,
      120_000,
      async () => {
        if (lite && typeof prisma.$queryRaw === 'function') {
          const rows = await prisma.$queryRaw<
            Array<{
              id: string;
              name: string;
              description: string | null;
              color: string;
              defaultPaymentMethod: string | null;
              createdAt: Date;
              updatedAt: Date;
              loanCount: number;
              principalTotal: number;
              balanceTotal: number;
            }>
          >(Prisma.sql`
          SELECT p.id, p.name, p.description, p.color,
                 p.default_payment_method AS "defaultPaymentMethod",
                 p.created_at AS "createdAt", p.updated_at AS "updatedAt",
                 COUNT(l.id)::int AS "loanCount",
                 COALESCE(SUM(l.principal), 0)::float8 AS "principalTotal",
                 COALESCE(SUM(l.balance), 0)::float8 AS "balanceTotal"
          FROM portfolios p
          LEFT JOIN loans l ON l.portfolio_id = p.id
          WHERE ${scope.isAdmin ? Prisma.sql`TRUE` : Prisma.sql`(p.created_by = ${scope.userId} OR EXISTS (SELECT 1 FROM user_portfolios up WHERE up.portfolio_id = p.id AND up.user_id = ${scope.userId}))`}
          GROUP BY p.id
          ORDER BY p.created_at DESC
          LIMIT ${take} OFFSET ${skip}
        `);
          return rows.map((row) => ({
            ...this.mapPortfolio({ ...row, _count: { loans: Number(row.loanCount) }, loans: [] }),
            totals: { principal: Number(row.principalTotal), balance: Number(row.balanceTotal) },
          }));
        }
        if (typeof hasPgPool === 'function' && hasPgPool()) {
          const [graceDays, portfolioRows] = await Promise.all([
            getCachedGraceDays(),
            prisma.$queryRaw<
              Array<{
                id: string;
                name: string;
                description: string | null;
                color: string;
                defaultPaymentMethod: string | null;
                createdAt: Date;
                updatedAt: Date;
                loanCount: number;
              }>
            >(Prisma.sql`
              SELECT p.id, p.name, p.description, p.color,
                     p.default_payment_method AS "defaultPaymentMethod",
                     p.created_at AS "createdAt", p.updated_at AS "updatedAt",
                     (SELECT COUNT(*)::int FROM loans l WHERE l.portfolio_id = p.id) AS "loanCount"
              FROM portfolios p
              WHERE ${scope.isAdmin ? Prisma.sql`TRUE` : Prisma.sql`(p.created_by = ${scope.userId} OR EXISTS (SELECT 1 FROM user_portfolios up WHERE up.portfolio_id = p.id AND up.user_id = ${scope.userId}))`}
              ORDER BY p.created_at DESC
              LIMIT ${take} OFFSET ${skip}
            `),
          ]);
          const loansByPortfolio = await this.loadPortfolioLoansWithSchedule(
            portfolioRows.map((row) => row.id),
          );
          return portfolioRows.map((row) => {
            const mapped = this.mapPortfolio(
              {
                ...row,
                _count: { loans: Number(row.loanCount) },
                loans: loansByPortfolio.get(row.id) ?? [],
              },
              graceDays,
            );
            return lite ? { ...mapped, loans: [] } : mapped;
          });
        }
        const [graceDays, portfolios] = await Promise.all([
          getCachedGraceDays(),
          prisma.portfolio.findMany({
            where: this.scopeWhere(scope),
            include: {
              _count: { select: { loans: true } },
              loans: {
                orderBy: { createdAt: 'desc' },
                take: 200,
                select: {
                  id: true,
                  loanNumber: true,
                  clientId: true,
                  principal: true,
                  interestRate: true,
                  interestType: true,
                  totalAmount: true,
                  balance: true,
                  status: true,
                  endDate: true,
                  lateFeeEnabled: true,
                  createdAt: true,
                  schedule: {
                    where: { status: { in: ['PENDING', 'PARTIAL', 'OVERDUE'] } },
                    orderBy: { dueDate: 'asc' },
                    select: { dueDate: true, amount: true, paidAmount: true, status: true },
                  },
                  client: {
                    select: {
                      id: true,
                      firstName: true,
                      lastName: true,
                      identification: true,
                      phone: true,
                    },
                  },
                  product: {
                    select: {
                      id: true,
                      name: true,
                    },
                  },
                },
              },
            },
            orderBy: { createdAt: 'desc' },
            take,
            skip,
          }),
        ]);

        return portfolios.map((portfolio) => {
          const mapped = this.mapPortfolio(portfolio, graceDays);
          return lite ? { ...mapped, loans: [] } : mapped;
        });
      },
    );
  }

  async findOne(scope: PortfolioScope, id: string) {
    await this.assertPortfolioAccess(scope, id);
    return cachedRead(`portfolios:one:${scopeCacheKey(scope)}:${id}`, 60_000, async () => {
      if (typeof hasPgPool === 'function' && hasPgPool()) {
        const [graceDays, rows] = await Promise.all([
          getCachedGraceDays(),
          prisma.$queryRaw<
            Array<{
              id: string;
              name: string;
              description: string | null;
              color: string;
              defaultPaymentMethod: string | null;
              createdAt: Date;
              updatedAt: Date;
              loanCount: number;
            }>
          >(Prisma.sql`
            SELECT p.id, p.name, p.description, p.color,
                   p.default_payment_method AS "defaultPaymentMethod",
                   p.created_at AS "createdAt", p.updated_at AS "updatedAt",
                   (SELECT COUNT(*)::int FROM loans l WHERE l.portfolio_id = p.id) AS "loanCount"
            FROM portfolios p
            WHERE p.id = ${id}
            LIMIT 1
          `),
        ]);
        const row = rows[0];
        if (!row) throw new NotFoundException('Portfolio not found');
        const loansByPortfolio = await this.loadPortfolioLoansWithSchedule([row.id]);
        return this.mapPortfolio(
          {
            ...row,
            _count: { loans: Number(row.loanCount) },
            loans: loansByPortfolio.get(row.id) ?? [],
          },
          graceDays,
        );
      }
      const [graceDays, portfolio] = await Promise.all([
        getCachedGraceDays(),
        prisma.portfolio.findUnique({
          where: { id },
          include: {
            _count: { select: { loans: true } },
            loans: {
              orderBy: { createdAt: 'desc' },
              take: 200,
              select: {
                id: true,
                loanNumber: true,
                clientId: true,
                principal: true,
                interestRate: true,
                interestType: true,
                totalAmount: true,
                balance: true,
                status: true,
                endDate: true,
                lateFeeEnabled: true,
                createdAt: true,
                schedule: {
                  where: { status: { in: ['PENDING', 'PARTIAL', 'OVERDUE'] } },
                  orderBy: { dueDate: 'asc' },
                  select: { dueDate: true, amount: true, paidAmount: true, status: true },
                },
                client: {
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    identification: true,
                    phone: true,
                  },
                },
                product: {
                  select: {
                    id: true,
                    name: true,
                  },
                },
              },
            },
          },
        }),
      ]);
      if (!portfolio) throw new NotFoundException('Portfolio not found');
      return this.mapPortfolio(portfolio, graceDays);
    });
  }

  async update(scope: PortfolioScope, id: string, dto: UpdatePortfolioDto, userId: string) {
    await this.assertPortfolioAccess(scope, id);
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const existing = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT id FROM portfolios WHERE id = ${id} LIMIT 1
      `);
      if (!existing[0]) throw new NotFoundException('Portfolio not found');

      const sets: Prisma.Sql[] = [Prisma.sql`updated_at = NOW()`];
      if (dto.name !== undefined) sets.push(Prisma.sql`name = ${dto.name}`);
      if (dto.description !== undefined) sets.push(Prisma.sql`description = ${dto.description}`);
      if (dto.color !== undefined) sets.push(Prisma.sql`color = ${dto.color}`);
      if (dto.defaultPaymentMethod !== undefined) {
        sets.push(Prisma.sql`default_payment_method = ${dto.defaultPaymentMethod}`);
      }
      await prisma.$executeRaw(Prisma.sql`
        UPDATE portfolios SET ${Prisma.join(sets, ', ')} WHERE id = ${id}
      `);
      invalidateReadCaches();
      await prisma.$executeRaw(Prisma.sql`
        INSERT INTO audit_logs (
          id, user_id, action, entity_type, entity_id, created_at
        ) VALUES (
          ${randomUUID()},
          ${userId},
          'PORTFOLIO_UPDATED',
          'Portfolio',
          ${id},
          NOW()
        )
      `);
      return this.findOne(scope, id);
    }
    const existing = await prisma.portfolio.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Portfolio not found');

    const data = {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.description !== undefined ? { description: dto.description } : {}),
      ...(dto.color !== undefined ? { color: dto.color } : {}),
      ...(dto.defaultPaymentMethod !== undefined
        ? { defaultPaymentMethod: dto.defaultPaymentMethod }
        : {}),
    };
    await prisma.portfolio.update({ where: { id }, data });
    invalidateReadCaches();
    await prisma.auditLog.create({
      data: {
        userId,
        action: 'PORTFOLIO_UPDATED',
        entityType: 'Portfolio',
        entityId: id,
      },
    });

    return this.findOne(scope, id);
  }

  async remove(scope: PortfolioScope, id: string, userId?: string) {
    await this.assertPortfolioAccess(scope, id);
    const portfolio = await this.findOne(scope, id);
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      await prisma.$executeRaw(Prisma.sql`DELETE FROM portfolios WHERE id = ${id}`);
      invalidateReadCaches();
      if (userId) {
        await prisma.$executeRaw(Prisma.sql`
          INSERT INTO audit_logs (
            id, user_id, action, entity_type, entity_id, old_values, created_at
          ) VALUES (
            ${randomUUID()},
            ${userId},
            'PORTFOLIO_DELETED',
            'Portfolio',
            ${id},
            ${JSON.stringify({ name: portfolio.name })}::jsonb,
            NOW()
          )
        `);
      }
      return;
    }
    await prisma.portfolio.delete({ where: { id } });
    invalidateReadCaches();

    if (userId) {
      await prisma.auditLog.create({
        data: {
          userId,
          action: 'PORTFOLIO_DELETED',
          entityType: 'Portfolio',
          entityId: id,
          oldValues: { name: portfolio.name },
        },
      });
    }
  }

  private scopeWhere(scope: PortfolioScope) {
    if (scope.isAdmin) return {};
    return {
      OR: [{ assignments: { some: { userId: scope.userId } } }, { createdById: scope.userId }],
    };
  }

  private async assertPortfolioAccess(scope: PortfolioScope, id: string) {
    if (scope.isAdmin) return;
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<
        Array<{ id: string; createdById: string; assigned: boolean }>
      >(Prisma.sql`
        SELECT p.id,
               p.created_by AS "createdById",
               EXISTS (
                 SELECT 1 FROM user_portfolios up
                 WHERE up.portfolio_id = p.id AND up.user_id = ${scope.userId}
               ) AS assigned
        FROM portfolios p
        WHERE p.id = ${id}
        LIMIT 1
      `);
      const portfolio = rows[0];
      if (!portfolio) throw new NotFoundException('Portfolio not found');
      if (portfolio.createdById === scope.userId || portfolio.assigned) return;
      throw new ForbiddenException('You cannot access this portfolio');
    }
    const portfolio = await prisma.portfolio.findUnique({
      where: { id },
      select: {
        id: true,
        createdById: true,
        assignments: { select: { userId: true } },
      },
    });
    if (!portfolio) throw new NotFoundException('Portfolio not found');
    if (portfolio.createdById === scope.userId) return;
    if (portfolio.assignments.some((assignment) => assignment.userId === scope.userId)) return;
    throw new ForbiddenException('You cannot access this portfolio');
  }
}
