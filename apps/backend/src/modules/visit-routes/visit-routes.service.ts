import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { hasPgPool, Prisma, prisma } from '@inversiones/database';
import { invalidateReadCaches } from '../../common/read-cache';
import { hasUserPermission, type ScopeUser } from '../../common/portfolio-scope';
import type {
  CreateVisitRouteItemDto,
  GenerateVisitRouteDto,
  UpdateVisitRouteItemDto,
  VisitRouteStatus,
} from './dto/visit-routes.dto';

export interface VisitRouteItemResponse {
  id: string;
  collectorId: string;
  routeDate: string;
  clientId: number;
  clientName: string;
  phone: string | null;
  address: string | null;
  workplace: string | null;
  loanId: string | null;
  loanNumber: number | null;
  balance: number;
  overdueAmount: number;
  daysOverdue: number;
  nextDueAmount: number;
  nextDueDate: string | null;
  sortOrder: number;
  status: VisitRouteStatus;
  note: string | null;
  outcomeNote: string | null;
  visitedAt: string | null;
}

export interface VisitRouteResponse {
  collectorId: string;
  collectorName: string;
  routeDate: string;
  summary: {
    total: number;
    pending: number;
    collected: number;
    promised: number;
    notHome: number;
    skipped: number;
    completed: number;
    totalDue: number;
  };
  items: VisitRouteItemResponse[];
}

function todaySantoDomingoIso(): string {
  const shifted = new Date(Date.now() - 4 * 3_600_000);
  return shifted.toISOString().slice(0, 10);
}

function normalizeRouteDate(input?: string | null): string {
  if (!input) return todaySantoDomingoIso();
  const trimmed = input.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new BadRequestException('La fecha de ruta debe tener formato YYYY-MM-DD');
  }
  return trimmed;
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toISOString();
}

function roundMoney(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

function cleanOptionalText(value: string | null | undefined): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

@Injectable()
export class VisitRoutesService {
  private canManageRoutes(user: ScopeUser): boolean {
    if (user.role === 'ADMIN') return true;
    return (
      hasUserPermission(user, 'users.manage') ||
      (user.role !== 'COLLECTOR' && hasUserPermission(user, 'collections.manage'))
    );
  }

  async getRoute(
    user: ScopeUser,
    collectorIdInput?: string,
    dateInput?: string,
  ): Promise<VisitRouteResponse> {
    const routeDate = normalizeRouteDate(dateInput);
    const canManage = this.canManageRoutes(user);
    const collectorId = canManage && collectorIdInput?.trim() ? collectorIdInput.trim() : user.id;

    if (!canManage && collectorId !== user.id) {
      throw new ForbiddenException('Solo puedes ver tu propia ruta de visitas');
    }

    const collectorName = await this.resolveUserName(collectorId);
    const items = await this.loadEnrichedItems(collectorId, routeDate);

    let pending = 0;
    let collected = 0;
    let promised = 0;
    let notHome = 0;
    let skipped = 0;
    let totalDue = 0;

    for (const item of items) {
      if (item.status === 'PENDING') pending++;
      else if (item.status === 'COLLECTED') collected++;
      else if (item.status === 'PROMISED') promised++;
      else if (item.status === 'NOT_HOME') notHome++;
      else if (item.status === 'SKIPPED') skipped++;
      totalDue += item.overdueAmount > 0 ? item.overdueAmount : item.nextDueAmount;
    }

    return {
      collectorId,
      collectorName,
      routeDate,
      summary: {
        total: items.length,
        pending,
        collected,
        promised,
        notHome,
        skipped,
        completed: items.length - pending,
        totalDue: roundMoney(totalDue),
      },
      items,
    };
  }

  async generateRoute(user: ScopeUser, dto: GenerateVisitRouteDto): Promise<VisitRouteResponse> {
    const canManage = this.canManageRoutes(user);
    const collectorId = canManage ? dto.collectorId.trim() : user.id;
    if (!collectorId) throw new BadRequestException('Selecciona un cobrador');
    if (!canManage && collectorId !== user.id) {
      throw new ForbiddenException('No tienes permiso para generar rutas para otro usuario');
    }

    const routeDate = normalizeRouteDate(dto.routeDate);
    const maxStops = Math.min(100, Math.max(1, dto.maxStops ?? 25));
    const portfolioId = dto.portfolioId?.trim() || null;

    // Determine portfolio filter: explicit portfolioId > collector's assigned portfolios (if any) > all active loans
    let effectivePortfolioIds: string[] = [];
    if (portfolioId) {
      effectivePortfolioIds = [portfolioId];
    } else {
      const assigned = await this.getAssignedPortfolioIds(collectorId);
      if (assigned.length > 0) {
        effectivePortfolioIds = assigned;
      }
    }

    if (dto.replacePending) {
      if (typeof hasPgPool === 'function' && hasPgPool()) {
        await prisma.$executeRaw`
          DELETE FROM visit_route_items
          WHERE collector_id = ${collectorId}
            AND route_date = ${routeDate}
            AND status = 'PENDING'
        `;
      } else {
        await prisma.visitRouteItem.deleteMany({
          where: { collectorId, routeDate, status: 'PENDING' },
        });
      }
    }

    const candidates = await this.findCandidateStops(routeDate, effectivePortfolioIds, maxStops);
    const now = new Date();

    if (candidates.length > 0) {
      const startOrder = await this.getNextSortOrder(collectorId, routeDate);
      let order = startOrder;

      for (const candidate of candidates) {
        const id = randomUUID();
        const defaultNote =
          candidate.daysOverdue > 0
            ? `${candidate.daysOverdue} días en atraso`
            : 'Cuota programada';
        if (typeof hasPgPool === 'function' && hasPgPool()) {
          await prisma.$executeRaw`
            INSERT INTO visit_route_items (
              id, collector_id, route_date, client_id, loan_id,
              sort_order, status, note, created_by, created_at, updated_at
            )
            VALUES (
              ${id}, ${collectorId}, ${routeDate}, ${candidate.clientId}, ${candidate.loanId},
              ${order}, 'PENDING', ${defaultNote}, ${user.id}, ${now}, ${now}
            )
            ON CONFLICT (collector_id, route_date, client_id) DO NOTHING
          `;
        } else {
          await prisma.visitRouteItem.upsert({
            where: {
              collectorId_routeDate_clientId: {
                collectorId,
                routeDate,
                clientId: candidate.clientId,
              },
            },
            create: {
              id,
              collectorId,
              routeDate,
              clientId: candidate.clientId,
              loanId: candidate.loanId,
              sortOrder: order,
              status: 'PENDING',
              note: defaultNote,
              createdById: user.id,
            },
            update: {},
          });
        }
        order++;
      }
    }

    invalidateReadCaches();
    return this.getRoute(user, collectorId, routeDate);
  }

  async addItem(user: ScopeUser, dto: CreateVisitRouteItemDto): Promise<VisitRouteItemResponse> {
    const canManage = this.canManageRoutes(user);
    const collectorId = canManage ? dto.collectorId.trim() : user.id;
    if (!canManage && collectorId !== user.id) {
      throw new ForbiddenException('No tienes permiso para agregar visitas a otro cobrador');
    }

    const routeDate = normalizeRouteDate(dto.routeDate);
    const note = cleanOptionalText(dto.note);
    let loanId = dto.loanId?.trim() || null;

    if (!loanId) {
      loanId = await this.findPrimaryLoanForClient(dto.clientId);
    }

    const id = randomUUID();
    const sortOrder = await this.getNextSortOrder(collectorId, routeDate);
    const now = new Date();

    let savedId: string = id;
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<Array<{ id: string }>>`
        INSERT INTO visit_route_items (
          id, collector_id, route_date, client_id, loan_id,
          sort_order, status, note, created_by, created_at, updated_at
        )
        VALUES (
          ${id}, ${collectorId}, ${routeDate}, ${dto.clientId}, ${loanId},
          ${sortOrder}, 'PENDING', ${note}, ${user.id}, ${now}, ${now}
        )
        ON CONFLICT (collector_id, route_date, client_id) DO UPDATE SET
          loan_id = COALESCE(EXCLUDED.loan_id, visit_route_items.loan_id),
          note = COALESCE(EXCLUDED.note, visit_route_items.note),
          updated_at = EXCLUDED.updated_at
        RETURNING id
      `;
      savedId = rows[0]?.id ?? id;
    } else {
      const upserted = await prisma.visitRouteItem.upsert({
        where: {
          collectorId_routeDate_clientId: {
            collectorId,
            routeDate,
            clientId: dto.clientId,
          },
        },
        create: {
          id,
          collectorId,
          routeDate,
          clientId: dto.clientId,
          loanId,
          sortOrder,
          status: 'PENDING',
          note,
          createdById: user.id,
        },
        update: {
          ...(loanId ? { loanId } : {}),
          ...(note !== null ? { note } : {}),
        },
      });
      savedId = upserted.id;
    }

    invalidateReadCaches();
    const items = await this.loadEnrichedItems(collectorId, routeDate);
    const found = items.find((item) => item.id === savedId);
    if (!found) throw new NotFoundException('No se pudo cargar la visita agregada');
    return found;
  }

  async updateItem(
    user: ScopeUser,
    id: string,
    dto: UpdateVisitRouteItemDto,
  ): Promise<VisitRouteItemResponse> {
    const existing = await this.findItemHeader(id);
    if (!existing) throw new NotFoundException('Parada de visita no encontrada');

    const canManage = this.canManageRoutes(user);
    if (!canManage && existing.collectorId !== user.id) {
      throw new ForbiddenException('Solo puedes actualizar tus propias visitas');
    }

    const nextStatus: VisitRouteStatus = dto.status ?? existing.status;
    const nextOutcomeNote =
      dto.outcomeNote !== undefined ? cleanOptionalText(dto.outcomeNote) : existing.outcomeNote;
    const nextNote =
      canManage && dto.note !== undefined ? cleanOptionalText(dto.note) : existing.note;
    const nextSortOrder =
      canManage && dto.sortOrder !== undefined ? dto.sortOrder : existing.sortOrder;
    const now = new Date();
    const nextVisitedAt = nextStatus === 'PENDING' ? null : (existing.visitedAt ?? now);

    if (typeof hasPgPool === 'function' && hasPgPool()) {
      await prisma.$executeRaw`
        UPDATE visit_route_items
        SET status = ${nextStatus},
            outcome_note = ${nextOutcomeNote},
            note = ${nextNote},
            sort_order = ${nextSortOrder},
            visited_at = ${nextVisitedAt},
            updated_at = ${now}
        WHERE id = ${id}
      `;
    } else {
      await prisma.visitRouteItem.update({
        where: { id },
        data: {
          status: nextStatus,
          outcomeNote: nextOutcomeNote,
          note: nextNote,
          sortOrder: nextSortOrder,
          visitedAt: nextVisitedAt,
        },
      });
    }

    invalidateReadCaches();
    const items = await this.loadEnrichedItems(existing.collectorId, existing.routeDate);
    const updated = items.find((item) => item.id === id);
    if (!updated) throw new NotFoundException('Parada de visita no encontrada');
    return updated;
  }

  async deleteItem(user: ScopeUser, id: string) {
    const existing = await this.findItemHeader(id);
    if (!existing) throw new NotFoundException('Parada de visita no encontrada');

    const canManage = this.canManageRoutes(user);
    if (!canManage && existing.collectorId !== user.id) {
      throw new ForbiddenException('No tienes permiso para eliminar esta parada');
    }

    if (typeof hasPgPool === 'function' && hasPgPool()) {
      await prisma.$executeRaw`DELETE FROM visit_route_items WHERE id = ${id}`;
    } else {
      await prisma.visitRouteItem.delete({ where: { id } });
    }

    invalidateReadCaches();
    return { deleted: true };
  }

  private async resolveUserName(userId: string): Promise<string> {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<Array<{ name: string }>>`
        SELECT name FROM users WHERE id = ${userId} LIMIT 1
      `;
      return rows[0]?.name ?? 'Cobrador';
    }
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { name: true },
    });
    return user?.name ?? 'Cobrador';
  }

  private async getAssignedPortfolioIds(collectorId: string): Promise<string[]> {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<Array<{ portfolioId: string }>>`
        SELECT portfolio_id AS "portfolioId"
        FROM user_portfolios
        WHERE user_id = ${collectorId}
      `;
      return rows.map((row) => row.portfolioId);
    }
    const rows = await prisma.userPortfolio.findMany({
      where: { userId: collectorId },
      select: { portfolioId: true },
    });
    return rows.map((row) => row.portfolioId);
  }

  private async getNextSortOrder(collectorId: string, routeDate: string): Promise<number> {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<Array<{ maxOrder: number | null }>>`
        SELECT MAX(sort_order)::int AS "maxOrder"
        FROM visit_route_items
        WHERE collector_id = ${collectorId}
          AND route_date = ${routeDate}
      `;
      return (rows[0]?.maxOrder ?? -1) + 1;
    }
    const agg = await prisma.visitRouteItem.aggregate({
      where: { collectorId, routeDate },
      _max: { sortOrder: true },
    });
    return (agg._max.sortOrder ?? -1) + 1;
  }

  private async findPrimaryLoanForClient(clientId: number): Promise<string | null> {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM loans
        WHERE client_id = ${clientId}
          AND status IN ('OVERDUE'::"LoanStatus", 'ACTIVE'::"LoanStatus")
        ORDER BY CASE WHEN status = 'OVERDUE'::"LoanStatus" THEN 0 ELSE 1 END, balance DESC
        LIMIT 1
      `;
      return rows[0]?.id ?? null;
    }
    const loan = await prisma.loan.findFirst({
      where: { clientId, status: { in: ['OVERDUE', 'ACTIVE'] } },
      orderBy: [{ status: 'desc' }, { balance: 'desc' }],
      select: { id: true },
    });
    return loan?.id ?? null;
  }

  private async findItemHeader(id: string) {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<
        Array<{
          id: string;
          collectorId: string;
          routeDate: string;
          status: VisitRouteStatus;
          note: string | null;
          outcomeNote: string | null;
          sortOrder: number;
          visitedAt: Date | null;
        }>
      >`
        SELECT id,
               collector_id AS "collectorId",
               route_date AS "routeDate",
               status,
               note,
               outcome_note AS "outcomeNote",
               sort_order AS "sortOrder",
               visited_at AS "visitedAt"
        FROM visit_route_items
        WHERE id = ${id}
        LIMIT 1
      `;
      return rows[0] ?? null;
    }
    const row = await prisma.visitRouteItem.findUnique({ where: { id } });
    if (!row) return null;
    return {
      id: row.id,
      collectorId: row.collectorId,
      routeDate: row.routeDate,
      status: row.status as VisitRouteStatus,
      note: row.note,
      outcomeNote: row.outcomeNote,
      sortOrder: row.sortOrder,
      visitedAt: row.visitedAt,
    };
  }

  private async findCandidateStops(
    routeDate: string,
    portfolioIds: string[],
    maxStops: number,
  ): Promise<Array<{ clientId: number; loanId: string; daysOverdue: number }>> {
    const portfolioFilter =
      portfolioIds.length > 0
        ? Prisma.sql`AND l.portfolio_id IN (${Prisma.join(portfolioIds)})`
        : Prisma.empty;

    const rows = await prisma.$queryRaw<
      Array<{ clientId: number; loanId: string; daysOverdue: number }>
    >`
      WITH due_loans AS (
        SELECT
          l.id AS "loanId",
          l.client_id AS "clientId",
          GREATEST(0, (${routeDate}::date - MIN(ps.due_date)::date))::int AS "daysOverdue",
          SUM(GREATEST(ps.amount - COALESCE(ps."paidAmount", 0), 0))::float8 AS "dueAmount"
        FROM loans l
        JOIN payment_schedule ps ON ps.loan_id = l.id
        WHERE l.status IN ('ACTIVE'::"LoanStatus", 'OVERDUE'::"LoanStatus")
          AND l.balance > 0
          AND ps.status IN ('PENDING'::"ScheduleStatus", 'PARTIAL'::"ScheduleStatus", 'OVERDUE'::"ScheduleStatus")
          AND ps.due_date::date <= (${routeDate}::date + INTERVAL '3 days')
          ${portfolioFilter}
        GROUP BY l.id, l.client_id
      ),
      ranked AS (
        SELECT
          "clientId",
          "loanId",
          "daysOverdue",
          "dueAmount",
          ROW_NUMBER() OVER (PARTITION BY "clientId" ORDER BY "daysOverdue" DESC, "dueAmount" DESC) AS rn
        FROM due_loans
      )
      SELECT "clientId", "loanId", "daysOverdue"
      FROM ranked
      WHERE rn = 1
      ORDER BY "daysOverdue" DESC, "dueAmount" DESC
      LIMIT ${maxStops}
    `;

    return rows;
  }

  private async loadEnrichedItems(
    collectorId: string,
    routeDate: string,
  ): Promise<VisitRouteItemResponse[]> {
    const rows = await prisma.$queryRaw<
      Array<{
        id: string;
        collectorId: string;
        routeDate: string;
        clientId: number;
        firstName: string;
        lastName: string;
        phone: string | null;
        address: string | null;
        workplace: string | null;
        loanId: string | null;
        loanNumber: number | null;
        balance: number | null;
        overdueAmount: number | null;
        daysOverdue: number | null;
        nextDueAmount: number | null;
        nextDueDate: Date | string | null;
        sortOrder: number;
        status: VisitRouteStatus;
        note: string | null;
        outcomeNote: string | null;
        visitedAt: Date | null;
      }>
    >`
      SELECT
        vr.id,
        vr.collector_id AS "collectorId",
        vr.route_date AS "routeDate",
        vr.client_id AS "clientId",
        c.first_name AS "firstName",
        c.last_name AS "lastName",
        c.phone,
        c.address,
        c.workplace,
        COALESCE(vr.loan_id, active_loan.id) AS "loanId",
        l.loan_number AS "loanNumber",
        COALESCE(l.balance, 0)::float8 AS balance,
        COALESCE(sched."overdueAmount", 0)::float8 AS "overdueAmount",
        COALESCE(sched."daysOverdue", 0)::int AS "daysOverdue",
        COALESCE(sched."nextDueAmount", 0)::float8 AS "nextDueAmount",
        sched."nextDueDate" AS "nextDueDate",
        vr.sort_order AS "sortOrder",
        vr.status,
        vr.note,
        vr.outcome_note AS "outcomeNote",
        vr.visited_at AS "visitedAt"
      FROM visit_route_items vr
      JOIN clients c ON c.id = vr.client_id
      LEFT JOIN LATERAL (
        SELECT l2.id
        FROM loans l2
        WHERE l2.client_id = vr.client_id
          AND l2.status IN ('OVERDUE'::"LoanStatus", 'ACTIVE'::"LoanStatus")
        ORDER BY CASE WHEN l2.status = 'OVERDUE'::"LoanStatus" THEN 0 ELSE 1 END, l2.balance DESC
        LIMIT 1
      ) active_loan ON vr.loan_id IS NULL
      LEFT JOIN loans l ON l.id = COALESCE(vr.loan_id, active_loan.id)
      LEFT JOIN LATERAL (
        SELECT
          COALESCE(SUM(GREATEST(ps.amount - COALESCE(ps."paidAmount", 0), 0)) FILTER (
            WHERE ps.due_date::date <= ${routeDate}::date
          ), 0)::float8 AS "overdueAmount",
          COALESCE(MAX(GREATEST(0, (${routeDate}::date - ps.due_date::date))) FILTER (
            WHERE ps.due_date::date < ${routeDate}::date
          ), 0)::int AS "daysOverdue",
          (
            SELECT GREATEST(ps2.amount - COALESCE(ps2."paidAmount", 0), 0)::float8
            FROM payment_schedule ps2
            WHERE ps2.loan_id = l.id
              AND ps2.status IN ('PENDING'::"ScheduleStatus", 'PARTIAL'::"ScheduleStatus", 'OVERDUE'::"ScheduleStatus")
            ORDER BY ps2.due_date ASC
            LIMIT 1
          ) AS "nextDueAmount",
          (
            SELECT ps2.due_date
            FROM payment_schedule ps2
            WHERE ps2.loan_id = l.id
              AND ps2.status IN ('PENDING'::"ScheduleStatus", 'PARTIAL'::"ScheduleStatus", 'OVERDUE'::"ScheduleStatus")
            ORDER BY ps2.due_date ASC
            LIMIT 1
          ) AS "nextDueDate"
        FROM payment_schedule ps
        WHERE ps.loan_id = l.id
          AND ps.status IN ('PENDING'::"ScheduleStatus", 'PARTIAL'::"ScheduleStatus", 'OVERDUE'::"ScheduleStatus")
      ) sched ON l.id IS NOT NULL
      WHERE vr.collector_id = ${collectorId}
        AND vr.route_date = ${routeDate}
      ORDER BY vr.sort_order ASC, vr.created_at ASC
    `;

    return rows.map((row) => ({
      id: row.id,
      collectorId: row.collectorId,
      routeDate: row.routeDate,
      clientId: row.clientId,
      clientName: `${row.firstName} ${row.lastName}`.trim(),
      phone: row.phone,
      address: row.address,
      workplace: row.workplace,
      loanId: row.loanId,
      loanNumber: row.loanNumber,
      balance: roundMoney(Number(row.balance ?? 0)),
      overdueAmount: roundMoney(Number(row.overdueAmount ?? 0)),
      daysOverdue: Number(row.daysOverdue ?? 0),
      nextDueAmount: roundMoney(Number(row.nextDueAmount ?? 0)),
      nextDueDate: toIso(row.nextDueDate),
      sortOrder: Number(row.sortOrder ?? 0),
      status: row.status,
      note: row.note,
      outcomeNote: row.outcomeNote,
      visitedAt: toIso(row.visitedAt),
    }));
  }
}
