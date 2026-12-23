import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, prisma } from '@inversiones/database';
import { cachedRead, invalidateReadCaches } from '../../common/read-cache';
import { CreateCashMovementDto } from './dto/create-cash-movement.dto';
import { buildCashDayRange, summarizeCashMovements } from './cash-ledger.helpers';

type CashLedgerRow = {
  id: string;
  type: 'IN' | 'OUT';
  person: string;
  code: string;
  description: string;
  amount: number;
  movementDate: Date;
  category: string;
  paymentMethod: string | null;
  affectsBalance: boolean;
  sourceType: string;
  registeredBy: string;
};

type CashAggregateRow = {
  income: number;
  expense: number;
};

const cashSourceTypes = new Set([
  'MANUAL',
  'PAYMENT',
  'LOAN',
  'LOAN_CAPITAL',
  'INVESTMENT',
  'INVESTMENT_CAPITAL',
  'INVESTOR_PAYMENT',
]);

function cashLedgerUnion(start: Date, end: Date) {
  return Prisma.sql`
    SELECT
      cm.id,
      cm.type::text AS type,
      cm.person,
      'MOV-' || UPPER(LEFT(cm.id, 6)) AS code,
      COALESCE(cm.description, 'Movimiento manual de caja') AS description,
      cm.amount::float8 AS amount,
      cm.movement_date AS "movementDate",
      cm.category,
      cm.payment_method AS "paymentMethod",
      cm.affects_balance AS "affectsBalance",
      'MANUAL' AS "sourceType",
      u.name AS "registeredBy"
    FROM cash_movements cm
    JOIN users u ON u.id = cm.created_by
    WHERE cm.movement_date >= ${start} AND cm.movement_date < ${end}

    UNION ALL

    SELECT
      p.id,
      'IN' AS type,
      TRIM(c.first_name || ' ' || c.last_name) AS person,
      '#' || l.loan_number::text AS code,
      COALESCE(p.notes, 'Pago del préstamo #' || l.loan_number::text) AS description,
      p.amount::float8 AS amount,
      p.payment_date AS "movementDate",
      'Pago de préstamo' AS category,
      p.payment_method AS "paymentMethod",
      p.affects_balance AS "affectsBalance",
      'PAYMENT' AS "sourceType",
      u.name AS "registeredBy"
    FROM payments p
    JOIN clients c ON c.id = p.client_id
    JOIN loans l ON l.id = p.loan_id
    JOIN users u ON u.id = p.received_by
    WHERE p.payment_date >= ${start} AND p.payment_date < ${end}

    UNION ALL

    SELECT
      l.id,
      'OUT' AS type,
      TRIM(c.first_name || ' ' || c.last_name) AS person,
      '#' || l.loan_number::text AS code,
      'Desembolso del préstamo #' || l.loan_number::text AS description,
      COALESCE(
        l.disbursed_amount,
        l.principal - COALESCE(
          (SELECT SUM(previous_lcm.amount) FROM loan_capital_movements previous_lcm WHERE previous_lcm.loan_id = l.id),
          0
        )
      )::float8 AS amount,
      l.created_at AS "movementDate",
      'Desembolso' AS category,
      NULL::text AS "paymentMethod",
      TRUE AS "affectsBalance",
      'LOAN' AS "sourceType",
      u.name AS "registeredBy"
    FROM loans l
    JOIN clients c ON c.id = l.client_id
    JOIN users u ON u.id = l.created_by
    WHERE l.created_at >= ${start} AND l.created_at < ${end}

    UNION ALL

    SELECT
      lcm.id,
      'OUT' AS type,
      TRIM(c.first_name || ' ' || c.last_name) AS person,
      '#' || l.loan_number::text AS code,
      COALESCE(lcm.notes, 'Capital adicional del préstamo #' || l.loan_number::text) AS description,
      lcm.amount::float8 AS amount,
      lcm.effective_date AS "movementDate",
      'Desembolso' AS category,
      NULL::text AS "paymentMethod",
      TRUE AS "affectsBalance",
      'LOAN_CAPITAL' AS "sourceType",
      u.name AS "registeredBy"
    FROM loan_capital_movements lcm
    JOIN loans l ON l.id = lcm.loan_id
    JOIN clients c ON c.id = l.client_id
    JOIN users u ON u.id = lcm.created_by
    WHERE lcm.effective_date >= ${start} AND lcm.effective_date < ${end}

    UNION ALL

    SELECT
      ii.id,
      'IN' AS type,
      i.name AS person,
      COALESCE('#' || NULLIF(LTRIM(SPLIT_PART(ii.code, '-', 3), '0'), ''), '#' || NULLIF(LTRIM(SPLIT_PART(ii.code, '-', 2), '0'), ''), ii.code) AS code,
      COALESCE(ii.notes, 'Capital recibido de inversionista') AS description,
      initial.capital::float8 AS amount,
      ii.created_at AS "movementDate",
      'Ingreso de inversionista' AS category,
      NULL::text AS "paymentMethod",
      TRUE AS "affectsBalance",
      'INVESTMENT' AS "sourceType",
      u.name AS "registeredBy"
    FROM investor_investments ii
    JOIN investors i ON i.id = ii.investor_id
    JOIN users u ON u.id = ii.created_by
    CROSS JOIN LATERAL (
      SELECT ii.capital - COALESCE(
        SUM(CASE WHEN previous_iim.type = 'CAPITAL_WITHDRAWAL' THEN -previous_iim.amount ELSE previous_iim.amount END),
        0
      ) AS capital
      FROM investor_investment_movements previous_iim
      WHERE previous_iim.investment_id = ii.id
    ) initial
    WHERE ii.created_at >= ${start} AND ii.created_at < ${end} AND initial.capital > 0

    UNION ALL

    SELECT
      iim.id,
      CASE WHEN iim.type = 'CAPITAL_WITHDRAWAL' THEN 'OUT' ELSE 'IN' END AS type,
      i.name AS person,
      COALESCE('#' || NULLIF(LTRIM(SPLIT_PART(ii.code, '-', 3), '0'), ''), '#' || NULLIF(LTRIM(SPLIT_PART(ii.code, '-', 2), '0'), ''), ii.code) AS code,
      COALESCE(iim.notes, CASE WHEN iim.type = 'CAPITAL_WITHDRAWAL'
        THEN 'Capital devuelto a inversionista' ELSE 'Capital adicional recibido de inversionista' END) AS description,
      iim.amount::float8 AS amount,
      iim.movement_date AS "movementDate",
      CASE WHEN iim.type = 'CAPITAL_WITHDRAWAL' THEN 'Devolución de capital' ELSE 'Aporte a inversión' END AS category,
      NULL::text AS "paymentMethod",
      iim.affects_balance AS "affectsBalance",
      'INVESTMENT_CAPITAL' AS "sourceType",
      u.name AS "registeredBy"
    FROM investor_investment_movements iim
    JOIN investor_investments ii ON ii.id = iim.investment_id
    JOIN investors i ON i.id = ii.investor_id
    JOIN users u ON u.id = iim.created_by
    WHERE iim.movement_date >= ${start} AND iim.movement_date < ${end}

    UNION ALL

    SELECT
      ip.id,
      'OUT' AS type,
      i.name AS person,
      '#' || ip.receipt_number::text AS code,
      COALESCE(ip.notes, 'Pago de rendimiento a inversionista') AS description,
      ip.amount::float8 AS amount,
      ip.payment_date AS "movementDate",
      'Pago a inversionista' AS category,
      ip.payment_method AS "paymentMethod",
      ip.affects_balance AS "affectsBalance",
      'INVESTOR_PAYMENT' AS "sourceType",
      u.name AS "registeredBy"
    FROM investor_payments ip
    JOIN investors i ON i.id = ip.investor_id
    JOIN users u ON u.id = ip.received_by
    WHERE ip.payment_date >= ${start} AND ip.payment_date < ${end}
  `;
}

@Injectable()
export class CashService {
  async findWeek(date?: string) {
    const officeDate =
      date ?? new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' });
    const { start } = buildCashDayRange(officeDate);
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 7);

    return cachedRead(`cash:week:${officeDate}`, 20_000, async () => {
      // Prisma stores UTC timestamps without a time zone. Interpret them as UTC first.
      const rows = await prisma.$queryRaw<(CashAggregateRow & { date: Date })[]>`
        SELECT (ledger."movementDate" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Santo_Domingo')::date AS date,
          COALESCE(SUM(ledger.amount) FILTER (WHERE ledger.type = 'IN'), 0) AS income,
          COALESCE(SUM(ledger.amount) FILTER (WHERE ledger.type = 'OUT'), 0) AS expense
        FROM (${cashLedgerUnion(start, end)}) ledger
        WHERE ledger."movementDate" >= ${start} AND ledger."movementDate" < ${end}
          AND ledger."affectsBalance" = TRUE
          AND NOT EXISTS (
            SELECT 1 FROM cash_ledger_exclusions exclusion
            WHERE exclusion.source_type = ledger."sourceType"
              AND exclusion.source_id = ledger.id
          )
        GROUP BY 1
      `;
      const byDate = new Map(rows.map((row) => [row.date.toISOString().slice(0, 10), row]));
      const days = Array.from({ length: 7 }, (_, index) => {
        const day = new Date(start);
        day.setUTCDate(day.getUTCDate() + index);
        const date = day.toISOString().slice(0, 10);
        const row = byDate.get(date);
        return { date, income: Number(row?.income ?? 0), expense: Number(row?.expense ?? 0) };
      });
      return { days };
    });
  }

  async findDay(date: string) {
    const { start, end } = buildCashDayRange(date);

    return cachedRead(`cash:day:${date}`, 20_000, async () => {
      const ledger = cashLedgerUnion(start, end);

      const movements = await prisma.$queryRaw<CashLedgerRow[]>`
          SELECT *
          FROM (${ledger}) ledger
          WHERE ledger."movementDate" >= ${start} AND ledger."movementDate" < ${end}
            AND NOT EXISTS (
              SELECT 1 FROM cash_ledger_exclusions exclusion
              WHERE exclusion.source_type = ledger."sourceType"
                AND exclusion.source_id = ledger.id
            )
          ORDER BY ledger."movementDate" DESC, ledger.id DESC
          LIMIT 2000
        `;
      const dayAggregate =
        movements.length === 2000
          ? await prisma.$queryRaw<CashAggregateRow[]>`
          SELECT
            COALESCE(SUM(CASE WHEN ledger."affectsBalance" AND ledger.type = 'IN' THEN ledger.amount ELSE 0 END), 0)::float8 AS income,
            COALESCE(SUM(CASE WHEN ledger."affectsBalance" AND ledger.type = 'OUT' THEN ledger.amount ELSE 0 END), 0)::float8 AS expense
          FROM (${ledger}) ledger
          WHERE ledger."movementDate" >= ${start} AND ledger."movementDate" < ${end}
            AND NOT EXISTS (
              SELECT 1 FROM cash_ledger_exclusions exclusion
              WHERE exclusion.source_type = ledger."sourceType"
                AND exclusion.source_id = ledger.id
            )
        `
          : [
              summarizeCashMovements(
                movements.map((movement) => ({
                  ...movement,
                  amount: Number(movement.amount),
                })),
              ),
            ];

      const aggregate = dayAggregate[0] ?? { income: 0, expense: 0 };
      const totals = summarizeCashMovements([
        { type: 'IN', amount: Number(aggregate.income) },
        { type: 'OUT', amount: Number(aggregate.expense) },
      ]);

      return {
        date,
        movements: movements.map((movement) => ({
          ...movement,
          amount: Number(movement.amount),
        })),
        totals,
      };
    });
  }

  async createManual(dto: CreateCashMovementDto, userId: string) {
    const person = dto.person.trim();
    const category =
      dto.category?.trim() || (dto.type === 'IN' ? 'Entrada manual' : 'Salida manual');
    if (!person) {
      throw new BadRequestException('La persona o concepto es obligatorio');
    }

    const result = await prisma.$transaction(async (tx) => {
      const movement = await tx.cashMovement.create({
        data: {
          type: dto.type,
          person,
          amount: dto.amount,
          movementDate: new Date(
            /^\d{4}-\d{2}-\d{2}$/.test(dto.movementDate)
              ? dto.movementDate + 'T12:00:00.000Z'
              : dto.movementDate,
          ),
          category,
          paymentMethod: dto.paymentMethod?.trim() || null,
          description: dto.description?.trim() || null,
          affectsBalance: dto.affectsBalance ?? true,
          createdById: userId,
        },
        include: { createdBy: { select: { id: true, name: true } } },
      });
      await tx.auditLog.create({
        data: {
          userId,
          action: 'CASH_MOVEMENT_CREATED',
          entityType: 'CashMovement',
          entityId: movement.id,
          newValues: {
            type: dto.type,
            person,
            amount: dto.amount,
            movementDate: dto.movementDate,
            category,
            affectsBalance: dto.affectsBalance ?? true,
          },
        },
      });
      return movement;
    });
    invalidateReadCaches();
    return result;
  }

  async deleteMovement(id: string, sourceTypeValue: string, userId: string) {
    const sourceType = sourceTypeValue.trim().toUpperCase();
    if (!cashSourceTypes.has(sourceType)) {
      throw new BadRequestException('Tipo de movimiento de caja inválido');
    }

    const result = await prisma.$transaction(async (tx) => {
      if (sourceType === 'MANUAL') {
        const movement = await tx.cashMovement.findUnique({ where: { id } });
        if (!movement) throw new NotFoundException('Movimiento de caja no encontrado');

        await tx.cashMovement.delete({ where: { id } });
        await tx.auditLog.create({
          data: {
            userId,
            action: 'CASH_MOVEMENT_DELETED',
            entityType: 'CashMovement',
            entityId: id,
            oldValues: {
              sourceType,
              type: movement.type,
              person: movement.person,
              amount: Number(movement.amount),
              movementDate: movement.movementDate.toISOString(),
              category: movement.category,
              affectsBalance: movement.affectsBalance,
            },
          },
        });

        return { id, sourceType };
      }

      const sources: Record<string, Prisma.Sql> = {
        PAYMENT: Prisma.sql`SELECT id FROM payments WHERE id = ${id}`,
        LOAN: Prisma.sql`SELECT id FROM loans WHERE id = ${id}`,
        LOAN_CAPITAL: Prisma.sql`SELECT id FROM loan_capital_movements WHERE id = ${id}`,
        INVESTMENT: Prisma.sql`SELECT ii.id FROM investor_investments ii WHERE ii.id = ${id}
          AND ii.capital - COALESCE((SELECT SUM(CASE WHEN type = 'CAPITAL_WITHDRAWAL'
            THEN -amount ELSE amount END) FROM investor_investment_movements
            WHERE investment_id = ii.id), 0) > 0`,
        INVESTMENT_CAPITAL: Prisma.sql`SELECT id FROM investor_investment_movements WHERE id = ${id}`,
        INVESTOR_PAYMENT: Prisma.sql`SELECT id FROM investor_payments WHERE id = ${id}`,
      };
      const existing = await tx.$queryRaw<Array<{ id: string }>>(sources[sourceType]);
      if (!existing[0]) throw new NotFoundException('Movimiento de caja no encontrado');

      await tx.cashLedgerExclusion.upsert({
        where: { sourceType_sourceId: { sourceType, sourceId: id } },
        update: { createdById: userId },
        create: { sourceType, sourceId: id, createdById: userId },
      });
      await tx.auditLog.create({
        data: {
          userId,
          action: 'CASH_MOVEMENT_DELETED',
          entityType: 'CashMovement',
          entityId: id,
          oldValues: { sourceType },
        },
      });

      return { id, sourceType };
    });
    invalidateReadCaches();
    return result;
  }
}
