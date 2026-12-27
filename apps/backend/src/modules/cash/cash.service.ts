import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, hasPgPool, prisma } from '@inversiones/database';
import { randomUUID } from 'node:crypto';
import { cachedRead, invalidateReadCaches } from '../../common/read-cache';
import { CreateCashMovementDto } from './dto/create-cash-movement.dto';
import { CreateCashAccountDto, UpdateCashAccountDto } from './dto/cash-account.dto';
import { CreateCashTransferDto } from './dto/create-cash-transfer.dto';
import { CloseCashSessionDto, OpenCashSessionDto } from './dto/cash-session.dto';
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
  accountId: string | null;
  transferGroupId: string | null;
};

type CashAggregateRow = {
  income: number;
  expense: number;
};

type CashBalanceRow = {
  accountId: string | null;
  net?: number | string;
  balance?: number | string;
  income?: number | string;
  expense?: number | string;
};

type CashAccountRow = {
  id: string;
  name: string;
  type: 'CASH' | 'BANK';
  bankName: string | null;
  accountNumber: string | null;
  openingBalance: number | string;
  isDefault: boolean;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
};

type CashSessionSqlRow = {
  id: string;
  businessDate: string;
  accountId: string | null;
  openedById: string;
  closedById: string | null;
  openingBalance: number | string;
  expectedBalance: number | string | null;
  countedBalance: number | string | null;
  difference: number | string | null;
  denominations: Prisma.JsonValue | null;
  status: 'OPEN' | 'CLOSED';
  notes: string | null;
  openedAt: Date;
  closedAt: Date | null;
  accountName: string | null;
  accountType: 'CASH' | 'BANK' | null;
  accountBankName: string | null;
  accountNumber: string | null;
  accountOpeningBalance: number | string | null;
  accountIsDefault: boolean | null;
  accountActive: boolean | null;
  accountCreatedAt: Date | null;
  accountUpdatedAt: Date | null;
  openedByName: string;
  closedByName: string | null;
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

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function parseMovementDate(value: string) {
  return new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00.000Z` : value);
}

function ledgerAccountFilter(accountId: string) {
  return Prisma.sql`AND (
    ledger."accountId" = ${accountId}
    OR (
      ledger."accountId" IS NULL
      AND EXISTS (
        SELECT 1 FROM cash_accounts default_account
        WHERE default_account.id = ${accountId}
          AND default_account.is_default = TRUE
      )
    )
  )`;
}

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
      u.name AS "registeredBy",
      cm.account_id AS "accountId",
      cm.transfer_group_id AS "transferGroupId"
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
      u.name AS "registeredBy",
      p.account_id AS "accountId",
      NULL::text AS "transferGroupId"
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
      u.name AS "registeredBy",
      NULL::text AS "accountId",
      NULL::text AS "transferGroupId"
    FROM loans l
    JOIN clients c ON c.id = l.client_id
    JOIN users u ON u.id = l.created_by
    WHERE l.created_at >= ${start} AND l.created_at < ${end}
      AND COALESCE(
        l.disbursed_amount,
        l.principal - COALESCE(
          (SELECT SUM(previous_lcm.amount) FROM loan_capital_movements previous_lcm WHERE previous_lcm.loan_id = l.id),
          0
        )
      ) > 0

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
      u.name AS "registeredBy",
      NULL::text AS "accountId",
      NULL::text AS "transferGroupId"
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
      u.name AS "registeredBy",
      NULL::text AS "accountId",
      NULL::text AS "transferGroupId"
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
      u.name AS "registeredBy",
      NULL::text AS "accountId",
      NULL::text AS "transferGroupId"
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
      u.name AS "registeredBy",
      ip.account_id AS "accountId",
      NULL::text AS "transferGroupId"
    FROM investor_payments ip
    JOIN investors i ON i.id = ip.investor_id
    JOIN users u ON u.id = ip.received_by
    WHERE ip.payment_date >= ${start} AND ip.payment_date < ${end}
  `;
}

@Injectable()
export class CashService {
  async ensureDefaultAccount() {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<CashAccountRow[]>`
        SELECT
          id,
          name,
          type::text AS type,
          bank_name AS "bankName",
          account_number AS "accountNumber",
          opening_balance AS "openingBalance",
          is_default AS "isDefault",
          active,
          created_at AS "createdAt",
          updated_at AS "updatedAt"
        FROM cash_accounts
        WHERE is_default = TRUE
        LIMIT 1
      `;
      if (rows.length > 0) return rows[0];
    } else {
      const existing = await prisma.cashAccount.findFirst({
        where: { isDefault: true },
      });
      if (existing) return existing;
    }

    const created = await prisma.cashAccount.create({
      data: {
        name: 'Caja principal',
        type: 'CASH',
        isDefault: true,
      },
    });
    invalidateReadCaches();
    return created;
  }

  async listAccounts() {
    return cachedRead('cash:accounts', 60_000, async () => {
      const defaultAccount = await this.ensureDefaultAccount();
      const accounts =
        typeof hasPgPool === 'function' && hasPgPool()
          ? await prisma.$queryRaw<CashAccountRow[]>`
              SELECT
                id,
                name,
                type::text AS type,
                bank_name AS "bankName",
                account_number AS "accountNumber",
                opening_balance AS "openingBalance",
                is_default AS "isDefault",
                active,
                created_at AS "createdAt",
                updated_at AS "updatedAt"
              FROM cash_accounts
              ORDER BY is_default DESC, created_at ASC
            `
          : await prisma.cashAccount.findMany({
              orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
            });

      const allTimeStart = new Date('1970-01-01T00:00:00.000Z');
      const allTimeEnd = new Date('2100-01-01T00:00:00.000Z');
      const balanceRows = await prisma.$queryRaw<CashBalanceRow[]>`
        SELECT
          CASE WHEN ledger."accountId" IS NULL THEN ${defaultAccount.id} ELSE ledger."accountId" END AS "accountId",
          COALESCE(SUM(CASE WHEN ledger.type = 'IN' THEN ledger.amount ELSE -ledger.amount END), 0)::float8 AS net
        FROM (${cashLedgerUnion(allTimeStart, allTimeEnd)}) ledger
        WHERE ledger."affectsBalance" = TRUE
          AND NOT EXISTS (
            SELECT 1 FROM cash_ledger_exclusions exclusion
            WHERE exclusion.source_type = ledger."sourceType"
              AND exclusion.source_id = ledger.id
          )
        GROUP BY 1
      `;
      const rows = Array.isArray(balanceRows) ? balanceRows : [];

      const netByAccount = new Map<string, number>();
      for (const row of rows) {
        const accountId = row.accountId ?? defaultAccount.id;
        const net =
          row.net !== undefined
            ? Number(row.net)
            : row.balance !== undefined
              ? Number(row.balance)
              : Number(row.income ?? 0) - Number(row.expense ?? 0);
        netByAccount.set(accountId, (netByAccount.get(accountId) ?? 0) + net);
      }

      return accounts.map((account) => ({
        ...account,
        balance: roundMoney(
          Number(account.openingBalance ?? 0) + (netByAccount.get(account.id) ?? 0),
        ),
      }));
    });
  }

  async createAccount(dto: CreateCashAccountDto, userId: string) {
    const name = dto.name.trim();
    if (name.length < 2) {
      throw new BadRequestException('El nombre de la cuenta es obligatorio');
    }

    const result = await prisma.$transaction(async (tx) => {
      if (dto.isDefault) {
        await tx.cashAccount.updateMany({
          where: { isDefault: true },
          data: { isDefault: false },
        });
      }

      const account = await tx.cashAccount.create({
        data: {
          name,
          type: dto.type,
          bankName: dto.bankName?.trim() || null,
          accountNumber: dto.accountNumber?.trim() || null,
          openingBalance: dto.openingBalance ?? 0,
          isDefault: dto.isDefault ?? false,
        },
      });
      await tx.auditLog.create({
        data: {
          userId,
          action: 'CASH_ACCOUNT_CREATED',
          entityType: 'CashAccount',
          entityId: account.id,
          newValues: {
            name: account.name,
            type: account.type,
            bankName: account.bankName,
            accountNumber: account.accountNumber,
            openingBalance: Number(account.openingBalance ?? 0),
            isDefault: account.isDefault,
            active: account.active,
          },
        },
      });
      return account;
    });
    invalidateReadCaches();
    return result;
  }

  async updateAccount(id: string, dto: UpdateCashAccountDto, userId: string) {
    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.cashAccount.findUnique({ where: { id } });
      if (!existing) throw new NotFoundException('Cuenta de caja no encontrada');

      const data: Prisma.CashAccountUpdateInput = {};
      if (dto.name !== undefined) {
        const name = dto.name.trim();
        if (name.length < 2) {
          throw new BadRequestException('El nombre de la cuenta es obligatorio');
        }
        data.name = name;
      }
      if (dto.type !== undefined) data.type = dto.type;
      if (dto.bankName !== undefined) data.bankName = dto.bankName?.trim() || null;
      if (dto.accountNumber !== undefined) {
        data.accountNumber = dto.accountNumber?.trim() || null;
      }
      if (dto.openingBalance !== undefined) data.openingBalance = dto.openingBalance;
      if (dto.isDefault !== undefined) data.isDefault = dto.isDefault;
      if (dto.active !== undefined) data.active = dto.active;

      if (dto.isDefault) {
        await tx.cashAccount.updateMany({
          where: { isDefault: true, id: { not: id } },
          data: { isDefault: false },
        });
      }

      const account = await tx.cashAccount.update({ where: { id }, data });
      await tx.auditLog.create({
        data: {
          userId,
          action: 'CASH_ACCOUNT_UPDATED',
          entityType: 'CashAccount',
          entityId: id,
          oldValues: {
            name: existing.name,
            type: existing.type,
            bankName: existing.bankName,
            accountNumber: existing.accountNumber,
            openingBalance: Number(existing.openingBalance ?? 0),
            isDefault: existing.isDefault,
            active: existing.active,
          },
          newValues: {
            name: account.name,
            type: account.type,
            bankName: account.bankName,
            accountNumber: account.accountNumber,
            openingBalance: Number(account.openingBalance ?? 0),
            isDefault: account.isDefault,
            active: account.active,
          },
        },
      });
      return account;
    });
    invalidateReadCaches();
    return result;
  }

  async createTransfer(dto: CreateCashTransferDto, userId: string) {
    const fromAccountId = dto.fromAccountId?.trim();
    const toAccountId = dto.toAccountId?.trim();
    if (!fromAccountId || !toAccountId) {
      throw new BadRequestException('Las cuentas de origen y destino son obligatorias');
    }
    if (fromAccountId === toAccountId) {
      throw new BadRequestException('Las cuentas de origen y destino deben ser diferentes');
    }

    const result = await prisma.$transaction(async (tx) => {
      const [fromAccount, toAccount] = await Promise.all([
        tx.cashAccount.findUnique({ where: { id: fromAccountId } }),
        tx.cashAccount.findUnique({ where: { id: toAccountId } }),
      ]);
      if (!fromAccount || !toAccount) {
        throw new NotFoundException('Cuenta de caja no encontrada');
      }
      if (!fromAccount.active || !toAccount.active) {
        throw new BadRequestException('Una de las cuentas está inactiva');
      }

      const transferGroupId = randomUUID();
      const movementDate = parseMovementDate(dto.movementDate);
      const category = 'Transferencia entre cuentas';
      const description =
        dto.description?.trim() || `Transferencia de ${fromAccount.name} a ${toAccount.name}`;

      const outMovement = await tx.cashMovement.create({
        data: {
          type: 'OUT',
          person: fromAccount.name,
          amount: dto.amount,
          movementDate,
          category,
          description,
          affectsBalance: true,
          accountId: fromAccount.id,
          transferGroupId,
          createdById: userId,
        },
        include: { createdBy: { select: { id: true, name: true } } },
      });
      const inMovement = await tx.cashMovement.create({
        data: {
          type: 'IN',
          person: toAccount.name,
          amount: dto.amount,
          movementDate,
          category,
          description,
          affectsBalance: true,
          accountId: toAccount.id,
          transferGroupId,
          createdById: userId,
        },
        include: { createdBy: { select: { id: true, name: true } } },
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'CASH_TRANSFER_CREATED',
          entityType: 'CashTransfer',
          entityId: transferGroupId,
          newValues: {
            transferGroupId,
            fromAccountId: fromAccount.id,
            toAccountId: toAccount.id,
            amount: dto.amount,
            movementDate: dto.movementDate,
            description,
            outMovementId: outMovement.id,
            inMovementId: inMovement.id,
          },
        },
      });

      return {
        transferGroupId,
        outMovement,
        inMovement,
        movements: [outMovement, inMovement],
      };
    });
    invalidateReadCaches();
    return result;
  }

  async findWeek(date?: string, accountId?: string) {
    const officeDate =
      date ?? new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' });
    const { start } = buildCashDayRange(officeDate);
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 7);
    const normalizedAccountId = accountId?.trim() || undefined;
    const cacheKey = normalizedAccountId
      ? `cash:week:${officeDate}:${normalizedAccountId}`
      : `cash:week:${officeDate}`;

    return cachedRead(cacheKey, 20_000, async () => {
      // Prisma stores UTC timestamps without a time zone. Interpret them as UTC first.
      const ledger = cashLedgerUnion(start, end);
      const accountFilter = normalizedAccountId ? ledgerAccountFilter(normalizedAccountId) : null;
      const rows = accountFilter
        ? await prisma.$queryRaw<(CashAggregateRow & { date: Date })[]>`
            SELECT (ledger."movementDate" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Santo_Domingo')::date AS date,
              COALESCE(SUM(ledger.amount) FILTER (WHERE ledger.type = 'IN'), 0) AS income,
              COALESCE(SUM(ledger.amount) FILTER (WHERE ledger.type = 'OUT'), 0) AS expense
            FROM (${ledger}) ledger
            WHERE ledger."movementDate" >= ${start} AND ledger."movementDate" < ${end}
              AND ledger."affectsBalance" = TRUE
              AND NOT EXISTS (
                SELECT 1 FROM cash_ledger_exclusions exclusion
                WHERE exclusion.source_type = ledger."sourceType"
                  AND exclusion.source_id = ledger.id
              )
              ${accountFilter}
            GROUP BY 1
          `
        : await prisma.$queryRaw<(CashAggregateRow & { date: Date })[]>`
            SELECT (ledger."movementDate" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Santo_Domingo')::date AS date,
              COALESCE(SUM(ledger.amount) FILTER (WHERE ledger.type = 'IN'), 0) AS income,
              COALESCE(SUM(ledger.amount) FILTER (WHERE ledger.type = 'OUT'), 0) AS expense
            FROM (${ledger}) ledger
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

  async findDay(date: string, accountId?: string) {
    const { start, end } = buildCashDayRange(date);
    const normalizedAccountId = accountId?.trim() || undefined;
    const cacheKey = normalizedAccountId
      ? `cash:day:${date}:${normalizedAccountId}`
      : `cash:day:${date}`;

    return cachedRead(cacheKey, 20_000, async () => {
      const ledger = cashLedgerUnion(start, end);
      const accountFilter = normalizedAccountId ? ledgerAccountFilter(normalizedAccountId) : null;

      const movements = accountFilter
        ? await prisma.$queryRaw<CashLedgerRow[]>`
            SELECT *
            FROM (${ledger}) ledger
            WHERE ledger."movementDate" >= ${start} AND ledger."movementDate" < ${end}
              AND NOT EXISTS (
                SELECT 1 FROM cash_ledger_exclusions exclusion
                WHERE exclusion.source_type = ledger."sourceType"
                  AND exclusion.source_id = ledger.id
              )
              ${accountFilter}
            ORDER BY ledger."movementDate" DESC, ledger.id DESC
            LIMIT 2000
          `
        : await prisma.$queryRaw<CashLedgerRow[]>`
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
          ? accountFilter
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
                  ${accountFilter}
              `
            : await prisma.$queryRaw<CashAggregateRow[]>`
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

  async getSessions(date: string) {
    buildCashDayRange(date);
    return cachedRead(`cash:sessions:${date}`, 60_000, async () => {
      const sessions =
        typeof hasPgPool === 'function' && hasPgPool()
          ? (
              await prisma.$queryRaw<CashSessionSqlRow[]>`
                SELECT
                  cs.id,
                  cs.business_date AS "businessDate",
                  cs.account_id AS "accountId",
                  cs.opened_by AS "openedById",
                  cs.closed_by AS "closedById",
                  cs.opening_balance AS "openingBalance",
                  cs.expected_balance AS "expectedBalance",
                  cs.counted_balance AS "countedBalance",
                  cs.difference,
                  cs.denominations,
                  cs.status::text AS status,
                  cs.notes,
                  cs.opened_at AS "openedAt",
                  cs.closed_at AS "closedAt",
                  ca.name AS "accountName",
                  ca.type::text AS "accountType",
                  ca.bank_name AS "accountBankName",
                  ca.account_number AS "accountNumber",
                  ca.opening_balance AS "accountOpeningBalance",
                  ca.is_default AS "accountIsDefault",
                  ca.active AS "accountActive",
                  ca.created_at AS "accountCreatedAt",
                  ca.updated_at AS "accountUpdatedAt",
                  opened_by.name AS "openedByName",
                  closed_by.name AS "closedByName"
                FROM cash_sessions cs
                LEFT JOIN cash_accounts ca ON ca.id = cs.account_id
                LEFT JOIN users opened_by ON opened_by.id = cs.opened_by
                LEFT JOIN users closed_by ON closed_by.id = cs.closed_by
                WHERE cs.business_date::date = ${date}::date
                ORDER BY cs.opened_at DESC
              `
            ).map((row) => ({
              id: row.id,
              businessDate: row.businessDate,
              accountId: row.accountId,
              openedById: row.openedById,
              closedById: row.closedById,
              openingBalance: row.openingBalance,
              expectedBalance: row.expectedBalance,
              countedBalance: row.countedBalance,
              difference: row.difference,
              denominations: row.denominations,
              status: row.status,
              notes: row.notes,
              openedAt: row.openedAt,
              closedAt: row.closedAt,
              account:
                row.accountId === null
                  ? null
                  : {
                      id: row.accountId,
                      name: row.accountName!,
                      type: row.accountType!,
                      bankName: row.accountBankName,
                      accountNumber: row.accountNumber,
                      openingBalance: row.accountOpeningBalance!,
                      isDefault: Boolean(row.accountIsDefault),
                      active: Boolean(row.accountActive),
                      createdAt: row.accountCreatedAt!,
                      updatedAt: row.accountUpdatedAt!,
                    },
              openedBy: { id: row.openedById, name: row.openedByName },
              closedBy:
                row.closedById === null ? null : { id: row.closedById, name: row.closedByName! },
            }))
          : await prisma.cashSession.findMany({
              where: { businessDate: date },
              include: {
                account: true,
                openedBy: { select: { id: true, name: true } },
                closedBy: { select: { id: true, name: true } },
              },
              orderBy: { openedAt: 'desc' },
            });

      const netCache = new Map<string, number>();
      const result: Array<(typeof sessions)[number] & { liveExpectedBalance?: number }> = [];
      for (const session of sessions) {
        if (session.status !== 'OPEN') {
          result.push(session);
          continue;
        }
        const accountId = session.accountId ?? null;
        const isDefault = Boolean(session.account?.isDefault);
        const cacheKey = `${accountId ?? 'null'}:${isDefault ? 'default' : 'account'}`;
        let net = netCache.get(cacheKey);
        if (net === undefined) {
          net = await this.computeDayNet(date, accountId, isDefault, prisma);
          netCache.set(cacheKey, net);
        }
        const openingBalance = Number(session.openingBalance ?? 0);
        result.push({
          ...session,
          liveExpectedBalance: roundMoney(openingBalance + net),
        });
      }
      return result;
    });
  }

  async openSession(dto: OpenCashSessionDto, userId: string) {
    buildCashDayRange(dto.businessDate);
    const accountId = dto.accountId?.trim() || (await this.ensureDefaultAccount()).id;

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.cashSession.findFirst({
        where: {
          businessDate: dto.businessDate,
          accountId,
          status: 'OPEN',
        },
      });
      if (existing) {
        throw new BadRequestException(
          'Ya existe una sesión de caja abierta para esta fecha y cuenta',
        );
      }

      const session = await tx.cashSession.create({
        data: {
          businessDate: dto.businessDate,
          accountId,
          openedById: userId,
          openingBalance: dto.openingBalance,
          status: 'OPEN',
          notes: dto.notes?.trim() || null,
        },
        include: {
          account: true,
          openedBy: { select: { id: true, name: true } },
          closedBy: { select: { id: true, name: true } },
        },
      });
      await tx.auditLog.create({
        data: {
          userId,
          action: 'CASH_SESSION_OPENED',
          entityType: 'CashSession',
          entityId: session.id,
          newValues: {
            businessDate: dto.businessDate,
            accountId,
            openingBalance: dto.openingBalance,
            notes: dto.notes?.trim() || null,
          },
        },
      });
      return session;
    });
    invalidateReadCaches();
    return result;
  }

  async closeSession(id: string, dto: CloseCashSessionDto, userId: string) {
    const result = await prisma.$transaction(async (tx) => {
      const session = await tx.cashSession.findUnique({
        where: { id },
        include: { account: true },
      });
      if (!session) throw new NotFoundException('Sesión de caja no encontrada');
      if (session.status !== 'OPEN') {
        throw new BadRequestException('La sesión de caja ya está cerrada');
      }

      let isDefault = Boolean(session.account?.isDefault);
      if (!isDefault && session.accountId) {
        const accountClient =
          (
            tx as unknown as {
              cashAccount?: typeof prisma.cashAccount;
            }
          ).cashAccount ?? prisma.cashAccount;
        if (accountClient && typeof accountClient.findFirst === 'function') {
          const defaultAccount = await accountClient.findFirst({
            where: { isDefault: true },
            select: { id: true },
          });
          if (defaultAccount?.id === session.accountId) isDefault = true;
        }
      }

      const rawClient =
        typeof (tx as unknown as { $queryRaw?: unknown }).$queryRaw === 'function'
          ? (tx as unknown as typeof prisma)
          : prisma;
      const net = await this.computeDayNet(
        session.businessDate,
        session.accountId ?? null,
        isDefault,
        rawClient,
      );
      const openingBalance = Number(session.openingBalance ?? 0);
      const expectedBalance = roundMoney(openingBalance + net);
      const countedBalance = roundMoney(dto.countedBalance);
      const difference = roundMoney(countedBalance - expectedBalance);

      const updated = await tx.cashSession.update({
        where: { id },
        data: {
          status: 'CLOSED',
          closedById: userId,
          closedAt: new Date(),
          expectedBalance,
          countedBalance,
          difference,
          denominations: dto.denominations,
          notes: dto.notes?.trim() || null,
        },
        include: {
          account: true,
          openedBy: { select: { id: true, name: true } },
          closedBy: { select: { id: true, name: true } },
        },
      });
      await tx.auditLog.create({
        data: {
          userId,
          action: 'CASH_SESSION_CLOSED',
          entityType: 'CashSession',
          entityId: id,
          newValues: {
            businessDate: session.businessDate,
            accountId: session.accountId,
            openingBalance,
            expectedBalance,
            countedBalance,
            difference,
            denominations: dto.denominations ?? null,
            notes: dto.notes?.trim() || null,
          },
        },
      });
      return updated;
    });
    invalidateReadCaches();
    return result;
  }

  private async computeDayNet(
    date: string,
    accountId: string | null,
    isDefault: boolean,
    client: Pick<typeof prisma, '$queryRaw'>,
  ): Promise<number> {
    const { start, end } = buildCashDayRange(date);
    const filterSql = accountId
      ? isDefault
        ? Prisma.sql`AND (ledger."accountId" = ${accountId} OR ledger."accountId" IS NULL)`
        : Prisma.sql`AND ledger."accountId" = ${accountId}`
      : Prisma.sql`AND ledger."accountId" IS NULL`;

    const rows = await client.$queryRaw<Array<CashAggregateRow & { net?: number | string }>>`
      SELECT
        COALESCE(SUM(CASE WHEN ledger.type = 'IN' THEN ledger.amount ELSE 0 END), 0)::float8 AS income,
        COALESCE(SUM(CASE WHEN ledger.type = 'OUT' THEN ledger.amount ELSE 0 END), 0)::float8 AS expense
      FROM (${cashLedgerUnion(start, end)}) ledger
      WHERE ledger."movementDate" >= ${start} AND ledger."movementDate" < ${end}
        AND ledger."affectsBalance" = TRUE
        AND NOT EXISTS (
          SELECT 1 FROM cash_ledger_exclusions exclusion
          WHERE exclusion.source_type = ledger."sourceType"
            AND exclusion.source_id = ledger.id
        )
        ${filterSql}
    `;
    if (!Array.isArray(rows)) {
      if (client !== (prisma as unknown as typeof client)) {
        return this.computeDayNet(date, accountId, isDefault, prisma);
      }
      return 0;
    }
    const row = rows[0];
    if (!row) return 0;
    if (row.net !== undefined) return Number(row.net);
    return Number(row.income ?? 0) - Number(row.expense ?? 0);
  }

  async createManual(dto: CreateCashMovementDto, userId: string) {
    const person = dto.person.trim();
    const category =
      dto.category?.trim() || (dto.type === 'IN' ? 'Entrada manual' : 'Salida manual');
    if (!person) {
      throw new BadRequestException('La persona o concepto es obligatorio');
    }
    const accountId = dto.accountId?.trim() || null;

    const result = await prisma.$transaction(async (tx) => {
      const movement = await tx.cashMovement.create({
        data: {
          type: dto.type,
          person,
          amount: dto.amount,
          movementDate: parseMovementDate(dto.movementDate),
          category,
          paymentMethod: dto.paymentMethod?.trim() || null,
          description: dto.description?.trim() || null,
          affectsBalance: dto.affectsBalance ?? true,
          accountId,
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
            accountId,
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
