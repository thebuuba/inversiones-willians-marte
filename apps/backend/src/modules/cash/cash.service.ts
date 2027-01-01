import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  Prisma,
  type PgTransactionClient,
  hasPgPool,
  prisma,
  runPgTransaction,
} from '@inversiones/database';
import { randomUUID } from 'node:crypto';
import { cachedRead, invalidateReadCaches } from '../../common/read-cache';
import { CreateCashMovementDto } from './dto/create-cash-movement.dto';
import { UpdateCashMovementDto } from './dto/update-cash-movement.dto';
import { CreateCashAccountDto, UpdateCashAccountDto } from './dto/cash-account.dto';
import { CreateCashTransferDto } from './dto/create-cash-transfer.dto';
import { CloseCashSessionDto, OpenCashSessionDto } from './dto/cash-session.dto';
import {
  buildCashDayRange,
  resolveCashBusinessDate,
  summarizeCashMovements,
} from './cash-ledger.helpers';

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
  const calendarDate = /^(\d{4}-\d{2}-\d{2})(?:$|T)/.exec(value);
  const parsed = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00.000Z` : value);
  const calendar = calendarDate && new Date(`${calendarDate[1]}T12:00:00.000Z`);
  if (
    !calendarDate ||
    !calendar ||
    Number.isNaN(parsed.getTime()) ||
    Number.isNaN(calendar.getTime()) ||
    calendar.toISOString().slice(0, 10) !== calendarDate[1]
  ) {
    throw new BadRequestException('La fecha del movimiento no es válida');
  }
  return parsed;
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
  // Date-only records (YYYY-MM-DD) stored at UTC midnight (00:00:00Z) precede
  // Santo Domingo day start (04:00:00Z) by 4 hours. Buffer the inner scan by 12h
  // and normalize midnight rows to created_at (when created the same local day)
  // or noon UTC (8:00 AM local) so outer [start, end) filters place them on
  // their true Santo Domingo business day without double-counting.
  const dateOnlyStart = new Date(start.getTime() - 12 * 60 * 60 * 1000);
  return Prisma.sql`
    SELECT
      cm.id,
      cm.type::text AS type,
      cm.person,
      'MOV-' || UPPER(LEFT(cm.id, 6)) AS code,
      COALESCE(cm.description, 'Movimiento manual de caja') AS description,
      cm.amount::float8 AS amount,
      CASE
        WHEN cm.movement_date IN (
          DATE_TRUNC('day', cm.movement_date),
          DATE_TRUNC('day', cm.movement_date) + INTERVAL '12 hours'
        )
          AND (cm.created_at - INTERVAL '4 hours')::date = (cm.movement_date - INTERVAL '4 hours')::date
          THEN cm.created_at
        ELSE cm.movement_date
      END AS "movementDate",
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
      CASE
        WHEN p.payment_date = DATE_TRUNC('day', p.payment_date) THEN
          CASE
            WHEN (p.created_at - INTERVAL '4 hours')::date = p.payment_date::date THEN p.created_at
            ELSE p.payment_date + INTERVAL '12 hours'
          END
        ELSE p.payment_date
      END AS "movementDate",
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
    WHERE p.payment_date >= ${dateOnlyStart} AND p.payment_date < ${end}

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
      CASE
        WHEN lcm.effective_date = DATE_TRUNC('day', lcm.effective_date) THEN
          CASE
            WHEN (lcm.created_at - INTERVAL '4 hours')::date = lcm.effective_date::date THEN lcm.created_at
            ELSE lcm.effective_date + INTERVAL '12 hours'
          END
        ELSE lcm.effective_date
      END AS "movementDate",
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
    WHERE lcm.effective_date >= ${dateOnlyStart} AND lcm.effective_date < ${end}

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
      CASE
        WHEN iim.movement_date = DATE_TRUNC('day', iim.movement_date) THEN
          CASE
            WHEN (iim.created_at - INTERVAL '4 hours')::date = iim.movement_date::date THEN iim.created_at
            ELSE iim.movement_date + INTERVAL '12 hours'
          END
        ELSE iim.movement_date
      END AS "movementDate",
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
    WHERE iim.movement_date >= ${dateOnlyStart} AND iim.movement_date < ${end}

    UNION ALL

    SELECT
      ip.id,
      'OUT' AS type,
      i.name AS person,
      '#' || ip.receipt_number::text AS code,
      COALESCE(ip.notes, 'Pago de rendimiento a inversionista') AS description,
      ip.amount::float8 AS amount,
      CASE
        WHEN ip.payment_date = DATE_TRUNC('day', ip.payment_date) THEN
          CASE
            WHEN (ip.created_at - INTERVAL '4 hours')::date = ip.payment_date::date THEN ip.created_at
            ELSE ip.payment_date + INTERVAL '12 hours'
          END
        ELSE ip.payment_date
      END AS "movementDate",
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
    WHERE ip.payment_date >= ${dateOnlyStart} AND ip.payment_date < ${end}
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

      const id = randomUUID();
      const inserted = await prisma.$queryRaw<CashAccountRow[]>`
        INSERT INTO cash_accounts (
          id, name, type, opening_balance, is_default, active, created_at, updated_at
        )
        VALUES (
          ${id}, 'Caja principal', 'CASH'::"CashAccountType", 0, TRUE, TRUE, NOW(), NOW()
        )
        RETURNING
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
      `;
      invalidateReadCaches();
      return inserted[0];
    }

    const existing = await prisma.cashAccount.findFirst({
      where: { isDefault: true },
    });
    if (existing) return existing;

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

    const result =
      typeof hasPgPool === 'function' && hasPgPool()
        ? await runPgTransaction(async (tx) => {
            if (dto.isDefault) {
              await tx.$executeRaw`
                UPDATE cash_accounts
                SET is_default = FALSE, updated_at = NOW()
                WHERE is_default = TRUE
              `;
            }

            const id = randomUUID();
            const bankName = dto.bankName?.trim() || null;
            const accountNumber = dto.accountNumber?.trim() || null;
            const openingBalance = dto.openingBalance ?? 0;
            const isDefault = dto.isDefault ?? false;

            const inserted = await tx.$queryRaw<CashAccountRow[]>`
              INSERT INTO cash_accounts (
                id, name, type, bank_name, account_number, opening_balance,
                is_default, active, created_at, updated_at
              )
              VALUES (
                ${id}, ${name}, ${dto.type}::"CashAccountType", ${bankName}, ${accountNumber},
                ${openingBalance}, ${isDefault}, TRUE, NOW(), NOW()
              )
              RETURNING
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
            `;
            const account = inserted[0];
            const auditNewValues = JSON.stringify({
              name: account.name,
              type: account.type,
              bankName: account.bankName,
              accountNumber: account.accountNumber,
              openingBalance: Number(account.openingBalance ?? 0),
              isDefault: account.isDefault,
              active: account.active,
            });
            await tx.$executeRaw`
              INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, new_values, created_at)
              VALUES (${randomUUID()}, ${userId}, 'CASH_ACCOUNT_CREATED', 'CashAccount', ${account.id}, ${auditNewValues}::jsonb, NOW())
            `;
            return account;
          })
        : await prisma.$transaction(async (tx) => {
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
    const result =
      typeof hasPgPool === 'function' && hasPgPool()
        ? await runPgTransaction(async (tx) => {
            const existingRows = await tx.$queryRaw<CashAccountRow[]>`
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
              WHERE id = ${id}
              LIMIT 1
            `;
            const existing = existingRows[0];
            if (!existing) throw new NotFoundException('Cuenta de caja no encontrada');

            const setClauses: Prisma.Sql[] = [Prisma.sql`updated_at = NOW()`];
            if (dto.name !== undefined) {
              const name = dto.name.trim();
              if (name.length < 2) {
                throw new BadRequestException('El nombre de la cuenta es obligatorio');
              }
              setClauses.push(Prisma.sql`name = ${name}`);
            }
            if (dto.type !== undefined) {
              setClauses.push(Prisma.sql`type = ${dto.type}::"CashAccountType"`);
            }
            if (dto.bankName !== undefined) {
              setClauses.push(Prisma.sql`bank_name = ${dto.bankName?.trim() || null}`);
            }
            if (dto.accountNumber !== undefined) {
              setClauses.push(Prisma.sql`account_number = ${dto.accountNumber?.trim() || null}`);
            }
            if (dto.openingBalance !== undefined) {
              setClauses.push(Prisma.sql`opening_balance = ${dto.openingBalance}`);
            }
            if (dto.isDefault !== undefined) {
              setClauses.push(Prisma.sql`is_default = ${dto.isDefault}`);
            }
            if (dto.active !== undefined) {
              setClauses.push(Prisma.sql`active = ${dto.active}`);
            }

            if (dto.isDefault) {
              await tx.$executeRaw`
                UPDATE cash_accounts
                SET is_default = FALSE, updated_at = NOW()
                WHERE is_default = TRUE AND id <> ${id}
              `;
            }

            const updatedRows = await tx.$queryRaw<CashAccountRow[]>(
              Prisma.sql`
                UPDATE cash_accounts
                SET ${Prisma.join(setClauses, ', ')}
                WHERE id = ${id}
                RETURNING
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
              `,
            );
            const account = updatedRows[0];
            const auditOldValues = JSON.stringify({
              name: existing.name,
              type: existing.type,
              bankName: existing.bankName,
              accountNumber: existing.accountNumber,
              openingBalance: Number(existing.openingBalance ?? 0),
              isDefault: existing.isDefault,
              active: existing.active,
            });
            const auditNewValues = JSON.stringify({
              name: account.name,
              type: account.type,
              bankName: account.bankName,
              accountNumber: account.accountNumber,
              openingBalance: Number(account.openingBalance ?? 0),
              isDefault: account.isDefault,
              active: account.active,
            });
            await tx.$executeRaw`
              INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, old_values, new_values, created_at)
              VALUES (${randomUUID()}, ${userId}, 'CASH_ACCOUNT_UPDATED', 'CashAccount', ${id}, ${auditOldValues}::jsonb, ${auditNewValues}::jsonb, NOW())
            `;
            return account;
          })
        : await prisma.$transaction(async (tx) => {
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

    const result =
      typeof hasPgPool === 'function' && hasPgPool()
        ? await runPgTransaction(async (tx) => {
            const [fromRows, toRows, userRows] = await Promise.all([
              tx.$queryRaw<CashAccountRow[]>`
                SELECT id, name, active FROM cash_accounts WHERE id = ${fromAccountId} LIMIT 1
              `,
              tx.$queryRaw<CashAccountRow[]>`
                SELECT id, name, active FROM cash_accounts WHERE id = ${toAccountId} LIMIT 1
              `,
              tx.$queryRaw<Array<{ id: string; name: string }>>`
                SELECT id, name FROM users WHERE id = ${userId} LIMIT 1
              `,
            ]);
            const fromAccount = fromRows[0];
            const toAccount = toRows[0];
            if (!fromAccount || !toAccount) {
              throw new NotFoundException('Cuenta de caja no encontrada');
            }
            if (!fromAccount.active || !toAccount.active) {
              throw new BadRequestException('Una de las cuentas está inactiva');
            }
            const createdBy = userRows[0] ?? { id: userId, name: '' };

            const transferGroupId = randomUUID();
            const movementDate = parseMovementDate(dto.movementDate);
            const category = 'Transferencia entre cuentas';
            const description =
              dto.description?.trim() || `Transferencia de ${fromAccount.name} a ${toAccount.name}`;

            const outId = randomUUID();
            const inId = randomUUID();

            const outRows = await tx.$queryRaw<
              Array<{
                id: string;
                type: 'IN' | 'OUT';
                person: string;
                amount: Prisma.Decimal;
                movementDate: Date;
                category: string;
                paymentMethod: string | null;
                description: string | null;
                affectsBalance: boolean;
                accountId: string | null;
                transferGroupId: string | null;
                createdById: string;
                createdAt: Date;
              }>
            >`
              INSERT INTO cash_movements (
                id, type, person, amount, movement_date, category, description,
                affects_balance, account_id, transfer_group_id, created_by, created_at
              )
              VALUES (
                ${outId}, 'OUT'::"CashMovementType", ${fromAccount.name}, ${dto.amount},
                ${movementDate}, ${category}, ${description}, TRUE, ${fromAccount.id},
                ${transferGroupId}, ${userId}, NOW()
              )
              RETURNING
                id, type::text AS type, person, amount, movement_date AS "movementDate",
                category, payment_method AS "paymentMethod", description,
                affects_balance AS "affectsBalance", account_id AS "accountId",
                transfer_group_id AS "transferGroupId", created_by AS "createdById",
                created_at AS "createdAt"
            `;
            const inRows = await tx.$queryRaw<
              Array<{
                id: string;
                type: 'IN' | 'OUT';
                person: string;
                amount: Prisma.Decimal;
                movementDate: Date;
                category: string;
                paymentMethod: string | null;
                description: string | null;
                affectsBalance: boolean;
                accountId: string | null;
                transferGroupId: string | null;
                createdById: string;
                createdAt: Date;
              }>
            >`
              INSERT INTO cash_movements (
                id, type, person, amount, movement_date, category, description,
                affects_balance, account_id, transfer_group_id, created_by, created_at
              )
              VALUES (
                ${inId}, 'IN'::"CashMovementType", ${toAccount.name}, ${dto.amount},
                ${movementDate}, ${category}, ${description}, TRUE, ${toAccount.id},
                ${transferGroupId}, ${userId}, NOW()
              )
              RETURNING
                id, type::text AS type, person, amount, movement_date AS "movementDate",
                category, payment_method AS "paymentMethod", description,
                affects_balance AS "affectsBalance", account_id AS "accountId",
                transfer_group_id AS "transferGroupId", created_by AS "createdById",
                created_at AS "createdAt"
            `;

            const outMovement = { ...outRows[0], createdBy };
            const inMovement = { ...inRows[0], createdBy };

            const auditNewValues = JSON.stringify({
              transferGroupId,
              fromAccountId: fromAccount.id,
              toAccountId: toAccount.id,
              amount: dto.amount,
              movementDate: dto.movementDate,
              description,
              outMovementId: outMovement.id,
              inMovementId: inMovement.id,
            });
            await tx.$executeRaw`
              INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, new_values, created_at)
              VALUES (${randomUUID()}, ${userId}, 'CASH_TRANSFER_CREATED', 'CashTransfer', ${transferGroupId}, ${auditNewValues}::jsonb, NOW())
            `;

            return {
              transferGroupId,
              outMovement,
              inMovement,
              movements: [outMovement, inMovement],
            };
          })
        : await prisma.$transaction(async (tx) => {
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

    return cachedRead(cacheKey, 2_000, async () => {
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

    return cachedRead(cacheKey, 2_000, async () => {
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
            ORDER BY ledger."movementDate" ASC, ledger.id ASC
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
            ORDER BY ledger."movementDate" ASC, ledger.id ASC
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

      const daySessions =
        typeof hasPgPool === 'function' && hasPgPool()
          ? await prisma.$queryRaw<Array<{ openingBalance: number | string }>>`
            SELECT opening_balance AS "openingBalance" FROM cash_sessions
            WHERE business_date = ${date}
              AND (${normalizedAccountId ?? null}::text IS NULL OR account_id = ${normalizedAccountId ?? null})
              AND status IN ('OPEN'::"CashSessionStatus", 'CLOSED'::"CashSessionStatus")
          `
          : await prisma.cashSession.findMany({
              where: {
                businessDate: date,
                ...(normalizedAccountId ? { accountId: normalizedAccountId } : {}),
              },
              select: { openingBalance: true },
            });
      totals.openingBalance = roundMoney(
        (daySessions ?? []).reduce((sum, session) => sum + Number(session.openingBalance ?? 0), 0),
      );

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
                WHERE cs.business_date = ${date}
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

      const openSessions = sessions.filter((session) => session.status === 'OPEN');
      const netByAccount = new Map<string | null, number>();
      if (openSessions.length > 0) {
        const { start, end } = buildCashDayRange(date);
        const rows = await prisma.$queryRaw<CashBalanceRow[]>`
          SELECT ledger."accountId",
            SUM(CASE WHEN ledger.type = 'IN' THEN ledger.amount ELSE -ledger.amount END)::float8 AS net
          FROM (${cashLedgerUnion(start, end)}) ledger
          WHERE ledger."movementDate" >= ${start} AND ledger."movementDate" < ${end}
            AND ledger."affectsBalance" = TRUE
            AND NOT EXISTS (
              SELECT 1 FROM cash_ledger_exclusions exclusion
              WHERE exclusion.source_type = ledger."sourceType"
                AND exclusion.source_id = ledger.id
            )
          GROUP BY ledger."accountId"
        `;
        for (const row of rows) {
          netByAccount.set(row.accountId, Number(row.net ?? 0));
        }
      }
      const result = sessions.map((session) => {
        if (session.status !== 'OPEN') return session;
        const accountId = session.accountId ?? null;
        const net =
          (netByAccount.get(accountId) ?? 0) +
          (accountId !== null && session.account?.isDefault ? (netByAccount.get(null) ?? 0) : 0);
        return {
          ...session,
          liveExpectedBalance: roundMoney(Number(session.openingBalance ?? 0) + net),
        };
      });
      return result;
    });
  }

  async openSession(dto: OpenCashSessionDto, userId: string) {
    buildCashDayRange(dto.businessDate);
    const accountId = dto.accountId?.trim() || (await this.ensureDefaultAccount()).id;

    const result =
      typeof hasPgPool === 'function' && hasPgPool()
        ? await runPgTransaction(async (tx) => {
            await this.lockSession(tx, dto.businessDate, accountId);
            const existingRows = await tx.$queryRaw<Array<{ id: string; status: string }>>`
              SELECT id, status::text AS status
              FROM cash_sessions
              WHERE business_date = ${dto.businessDate}
                AND account_id = ${accountId}
              LIMIT 1
            `;
            if (existingRows.length > 0) {
              throw new BadRequestException(
                existingRows[0].status === 'CLOSED'
                  ? 'Ya existe una sesión de caja cerrada para esta fecha y cuenta'
                  : 'Ya existe una sesión de caja abierta para esta fecha y cuenta',
              );
            }

            const id = randomUUID();
            const notes = dto.notes?.trim() || null;
            await tx.$executeRaw`
              INSERT INTO cash_sessions (
                id, business_date, account_id, opened_by, opening_balance,
                status, notes, opened_at
              )
              VALUES (
                ${id}, ${dto.businessDate}, ${accountId}, ${userId},
                ${dto.openingBalance}, 'OPEN'::"CashSessionStatus", ${notes}, NOW()
              )
            `;
            const sessionRows = await tx.$queryRaw<CashSessionSqlRow[]>`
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
              WHERE cs.id = ${id}
              LIMIT 1
            `;
            const row = sessionRows[0];
            const auditNewValues = JSON.stringify({
              businessDate: dto.businessDate,
              accountId,
              openingBalance: dto.openingBalance,
              notes,
            });
            await tx.$executeRaw`
              INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, new_values, created_at)
              VALUES (${randomUUID()}, ${userId}, 'CASH_SESSION_OPENED', 'CashSession', ${id}, ${auditNewValues}::jsonb, NOW())
            `;
            return {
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
            };
          })
        : await prisma.$transaction(async (tx) => {
            const existing = await tx.cashSession.findFirst({
              where: {
                businessDate: dto.businessDate,
                accountId,
              },
            });
            if (existing) {
              throw new BadRequestException(
                existing.status === 'CLOSED'
                  ? 'Ya existe una sesión de caja cerrada para esta fecha y cuenta'
                  : 'Ya existe una sesión de caja abierta para esta fecha y cuenta',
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
    const result =
      typeof hasPgPool === 'function' && hasPgPool()
        ? await runPgTransaction(async (tx) => {
            const sessionRows = await tx.$queryRaw<
              Array<{
                id: string;
                businessDate: string;
                accountId: string | null;
                openingBalance: number | string;
                countedBalance: number | string | null;
                difference: number | string | null;
                notes: string | null;
                status: 'OPEN' | 'CLOSED';
                accountIsDefault: boolean | null;
              }>
            >`
              SELECT
                cs.id,
                cs.business_date AS "businessDate",
                cs.account_id AS "accountId",
                cs.opening_balance AS "openingBalance",
                cs.counted_balance AS "countedBalance",
                cs.difference,
                cs.notes,
                cs.status::text AS status,
                ca.is_default AS "accountIsDefault"
              FROM cash_sessions cs
              LEFT JOIN cash_accounts ca ON ca.id = cs.account_id
              WHERE cs.id = ${id}
              LIMIT 1
            `;
            const session = sessionRows[0];
            if (!session) throw new NotFoundException('Sesión de caja no encontrada');
            await this.lockSession(tx, session.businessDate, session.accountId);

            let isDefault = Boolean(session.accountIsDefault);
            if (!isDefault && session.accountId) {
              const defaultRows = await tx.$queryRaw<Array<{ id: string }>>`
                SELECT id FROM cash_accounts WHERE is_default = TRUE LIMIT 1
              `;
              if (defaultRows[0]?.id === session.accountId) isDefault = true;
            }

            const net = await this.computeDayNet(
              session.businessDate,
              session.accountId ?? null,
              isDefault,
              tx,
            );
            const openingBalance = Number(session.openingBalance ?? 0);
            const expectedBalance = roundMoney(openingBalance + net);
            const countedBalance = roundMoney(dto.countedBalance);
            const difference = roundMoney(countedBalance - expectedBalance);
            const notes = dto.notes?.trim() || null;
            const denominationsJson =
              dto.denominations !== undefined ? JSON.stringify(dto.denominations) : null;

            await tx.$executeRaw`
              UPDATE cash_sessions
              SET
                status = 'CLOSED'::"CashSessionStatus",
                closed_by = ${userId},
                closed_at = NOW(),
                expected_balance = ${expectedBalance},
                counted_balance = ${countedBalance},
                difference = ${difference},
                denominations = ${denominationsJson}::jsonb,
                notes = ${notes}
              WHERE id = ${id}
            `;
            const updatedRows = await tx.$queryRaw<CashSessionSqlRow[]>`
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
              WHERE cs.id = ${id}
              LIMIT 1
            `;
            const row = updatedRows[0];
            const auditNewValues = JSON.stringify({
              businessDate: session.businessDate,
              accountId: session.accountId,
              openingBalance,
              expectedBalance,
              countedBalance,
              difference,
              denominations: dto.denominations ?? null,
              notes,
            });
            const auditAction =
              session.status === 'CLOSED' ? 'CASH_SESSION_UPDATED' : 'CASH_SESSION_CLOSED';
            const auditOldValues =
              session.status === 'CLOSED'
                ? JSON.stringify({
                    countedBalance:
                      session.countedBalance == null ? null : Number(session.countedBalance),
                    difference: session.difference == null ? null : Number(session.difference),
                    notes: session.notes ?? null,
                  })
                : null;
            await tx.$executeRaw`
              INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, old_values, new_values, created_at)
              VALUES (${randomUUID()}, ${userId}, ${auditAction}, 'CashSession', ${id}, ${auditOldValues}::jsonb, ${auditNewValues}::jsonb, NOW())
            `;
            return {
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
            };
          })
        : await prisma.$transaction(async (tx) => {
            const session = await tx.cashSession.findUnique({
              where: { id },
              include: { account: true },
            });
            if (!session) throw new NotFoundException('Sesión de caja no encontrada');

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
                action:
                  session.status === 'CLOSED' ? 'CASH_SESSION_UPDATED' : 'CASH_SESSION_CLOSED',
                ...(session.status === 'CLOSED'
                  ? {
                      oldValues: {
                        countedBalance:
                          session.countedBalance == null ? null : Number(session.countedBalance),
                        difference: session.difference == null ? null : Number(session.difference),
                        notes: session.notes ?? null,
                      },
                    }
                  : {}),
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

  private async lockSession(
    tx: PgTransactionClient,
    businessDate: string,
    accountId: string | null,
  ) {
    if (accountId === null) {
      const accounts = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM cash_accounts WHERE is_default = TRUE LIMIT 1
      `;
      if (accounts[0]) await this.lockSession(tx, businessDate, accounts[0].id);
    }
    await tx.$executeRaw`
      SELECT pg_advisory_xact_lock(hashtext(${'cash-session:' + businessDate + ':' + accountId}))
    `;
  }

  private async recalculateClosedSessions(
    tx: PgTransactionClient | Prisma.TransactionClient,
    movement: { movementDate?: Date; accountId?: string | null },
    pg: boolean,
  ) {
    if (!movement.movementDate) return;
    const businessDate = resolveCashBusinessDate(movement.movementDate);
    const accountId = movement.accountId ?? null;
    if (pg) {
      const client = tx as PgTransactionClient;
      const sessions = await client.$queryRaw<
        Array<{
          id: string;
          accountId: string | null;
          openingBalance: number | string;
          countedBalance: number | string | null;
          isDefault: boolean;
        }>
      >`
        SELECT cs.id, cs.account_id AS "accountId", cs.opening_balance AS "openingBalance",
          cs.counted_balance AS "countedBalance", ca.is_default AS "isDefault"
        FROM cash_sessions cs
        LEFT JOIN cash_accounts ca ON ca.id = cs.account_id
        WHERE cs.business_date = ${businessDate} AND cs.status = 'CLOSED'::"CashSessionStatus"
          AND (cs.account_id = ${accountId} OR (
            ${accountId}::text IS NULL AND (cs.account_id IS NULL OR ca.is_default = TRUE)
          ))
      `;
      for (const session of sessions) {
        const net = await this.computeDayNet(
          businessDate,
          session.accountId,
          session.isDefault,
          client,
        );
        const expectedBalance = roundMoney(Number(session.openingBalance) + net);
        const difference =
          session.countedBalance === null
            ? null
            : roundMoney(Number(session.countedBalance) - expectedBalance);
        await client.$executeRaw`
          UPDATE cash_sessions SET expected_balance = ${expectedBalance}, difference = ${difference}
          WHERE id = ${session.id}
        `;
      }
    } else {
      const client = tx as Prisma.TransactionClient;
      if (!client.cashSession?.findMany) return;
      const sessions = await client.cashSession.findMany({
        where: {
          businessDate,
          status: 'CLOSED',
          ...(accountId
            ? { accountId }
            : { OR: [{ accountId: null }, { account: { isDefault: true } }] }),
        },
        include: { account: true },
      });
      for (const session of sessions ?? []) {
        const net = await this.computeDayNet(
          businessDate,
          session.accountId,
          Boolean(session.account?.isDefault),
          client,
        );
        const expectedBalance = roundMoney(Number(session.openingBalance) + net);
        await client.cashSession.update({
          where: { id: session.id },
          data: {
            expectedBalance,
            difference:
              session.countedBalance === null
                ? null
                : roundMoney(Number(session.countedBalance) - expectedBalance),
          },
        });
      }
    }
  }

  private async lockMovementDay(
    tx: PgTransactionClient,
    movement: { movementDate?: Date; accountId?: string | null },
  ) {
    if (!movement.movementDate) return;
    await this.lockSession(
      tx,
      resolveCashBusinessDate(movement.movementDate),
      movement.accountId ?? null,
    );
  }

  private async computeDayNet(
    date: string,
    accountId: string | null,
    isDefault: boolean,
    client: Pick<typeof prisma, '$queryRaw'> | Pick<PgTransactionClient, '$queryRaw'>,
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
    const movementDate = parseMovementDate(dto.movementDate);

    const result =
      typeof hasPgPool === 'function' && hasPgPool()
        ? await runPgTransaction(async (tx) => {
            const id = randomUUID();
            const paymentMethod = dto.paymentMethod?.trim() || null;
            const description = dto.description?.trim() || null;
            const affectsBalance = dto.affectsBalance ?? true;

            await this.lockMovementDay(tx, { movementDate, accountId });
            const inserted = await tx.$queryRaw<
              Array<{
                id: string;
                type: 'IN' | 'OUT';
                person: string;
                amount: Prisma.Decimal;
                movementDate: Date;
                category: string;
                paymentMethod: string | null;
                description: string | null;
                affectsBalance: boolean;
                accountId: string | null;
                transferGroupId: string | null;
                createdById: string;
                createdAt: Date;
              }>
            >`
              INSERT INTO cash_movements (
                id, type, person, amount, movement_date, category, payment_method,
                description, affects_balance, account_id, created_by, created_at
              )
              VALUES (
                ${id}, ${dto.type}::"CashMovementType", ${person}, ${dto.amount},
                ${movementDate}, ${category}, ${paymentMethod}, ${description},
                ${affectsBalance}, ${accountId}, ${userId}, NOW()
              )
              RETURNING
                id, type::text AS type, person, amount, movement_date AS "movementDate",
                category, payment_method AS "paymentMethod", description,
                affects_balance AS "affectsBalance", account_id AS "accountId",
                transfer_group_id AS "transferGroupId", created_by AS "createdById",
                created_at AS "createdAt"
            `;
            const businessDate = movementDate.toLocaleDateString('en-CA', {
              timeZone: 'America/Santo_Domingo',
            });
            let sessionAccountId = accountId;
            if (!sessionAccountId) {
              const accounts = await tx.$queryRaw<Array<{ id: string }>>`
                SELECT id FROM cash_accounts WHERE active = TRUE
                ORDER BY is_default DESC, created_at ASC LIMIT 1
              `;
              sessionAccountId = accounts[0]?.id ?? null;
            }
            if (sessionAccountId) {
              if (sessionAccountId !== accountId)
                await this.lockSession(tx, businessDate, sessionAccountId);
              const sessions = await tx.$queryRaw<Array<{ id: string }>>`
                SELECT id FROM cash_sessions
                WHERE business_date = ${businessDate} AND account_id = ${sessionAccountId}
                LIMIT 1
              `;
              if (sessions.length === 0) {
                const prior = await tx.$queryRaw<Array<{ countedBalance: number | string | null }>>`
                  SELECT counted_balance AS "countedBalance" FROM cash_sessions
                  WHERE business_date < ${businessDate} AND account_id = ${sessionAccountId}
                    AND status = 'CLOSED'::"CashSessionStatus"
                  ORDER BY business_date DESC, closed_at DESC LIMIT 1
                `;
                const openingBalance = Number(prior[0]?.countedBalance ?? 0);
                const sessionId = randomUUID();
                await tx.$executeRaw`
                  INSERT INTO cash_sessions (
                    id, business_date, account_id, opened_by, opening_balance,
                    status, notes, opened_at
                  )
                  VALUES (
                    ${sessionId}, ${businessDate}, ${sessionAccountId}, ${userId},
                    ${openingBalance}, 'OPEN'::"CashSessionStatus", 'Apertura automática', NOW()
                  )
                `;
                const sessionAuditValues = JSON.stringify({
                  businessDate,
                  accountId: sessionAccountId,
                  openingBalance,
                  notes: 'Apertura automática',
                });
                await tx.$executeRaw`
                  INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, new_values, created_at)
                  VALUES (${randomUUID()}, ${userId}, 'CASH_SESSION_OPENED', 'CashSession', ${sessionId}, ${sessionAuditValues}::jsonb, NOW())
                `;
              }
            }
            await this.recalculateClosedSessions(tx, { movementDate, accountId }, true);
            const userRows = await tx.$queryRaw<Array<{ id: string; name: string }>>`
              SELECT id, name FROM users WHERE id = ${userId} LIMIT 1
            `;
            const movement = {
              ...inserted[0],
              createdBy: userRows[0] ?? { id: userId, name: '' },
            };
            const auditNewValues = JSON.stringify({
              type: dto.type,
              person,
              amount: dto.amount,
              movementDate: dto.movementDate,
              category,
              affectsBalance,
              accountId,
            });
            await tx.$executeRaw`
              INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, new_values, created_at)
              VALUES (${randomUUID()}, ${userId}, 'CASH_MOVEMENT_CREATED', 'CashMovement', ${movement.id}, ${auditNewValues}::jsonb, NOW())
            `;
            return movement;
          })
        : await prisma.$transaction(async (tx) => {
            const movement = await tx.cashMovement.create({
              data: {
                type: dto.type,
                person,
                amount: dto.amount,
                movementDate,
                category,
                paymentMethod: dto.paymentMethod?.trim() || null,
                description: dto.description?.trim() || null,
                affectsBalance: dto.affectsBalance ?? true,
                accountId,
                createdById: userId,
              },
              include: { createdBy: { select: { id: true, name: true } } },
            });
            if (tx.cashSession?.findFirst && tx.cashSession?.create) {
              const businessDate = movementDate.toLocaleDateString('en-CA', {
                timeZone: 'America/Santo_Domingo',
              });
              const sessionAccountId =
                accountId ||
                (tx.cashAccount?.findFirst
                  ? (
                      await tx.cashAccount.findFirst({
                        where: { active: true },
                        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
                        select: { id: true },
                      })
                    )?.id
                  : null);
              if (sessionAccountId) {
                const existing = await tx.cashSession.findFirst({
                  where: { businessDate, accountId: sessionAccountId },
                  select: { id: true },
                });
                if (!existing) {
                  const prior = await tx.cashSession.findFirst({
                    where: {
                      accountId: sessionAccountId,
                      businessDate: { lt: businessDate },
                      status: 'CLOSED',
                    },
                    orderBy: [{ businessDate: 'desc' }, { closedAt: 'desc' }],
                    select: { countedBalance: true },
                  });
                  const openingBalance = Number(prior?.countedBalance ?? 0);
                  const session = await tx.cashSession.create({
                    data: {
                      businessDate,
                      accountId: sessionAccountId,
                      openedById: userId,
                      openingBalance,
                      status: 'OPEN',
                      notes: 'Apertura automática',
                    },
                  });
                  await tx.auditLog.create({
                    data: {
                      userId,
                      action: 'CASH_SESSION_OPENED',
                      entityType: 'CashSession',
                      entityId: session.id,
                      newValues: {
                        businessDate,
                        accountId: sessionAccountId,
                        openingBalance,
                        notes: 'Apertura automática',
                      },
                    },
                  });
                }
              }
            }
            await this.recalculateClosedSessions(tx, { movementDate, accountId }, false);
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

  async updateMovement(
    id: string,
    sourceTypeValue: string,
    dto: UpdateCashMovementDto,
    userId: string,
  ) {
    const sourceType = sourceTypeValue.trim().toUpperCase();
    if (!cashSourceTypes.has(sourceType)) {
      throw new BadRequestException('Tipo de movimiento de caja inválido');
    }
    if (['LOAN', 'LOAN_CAPITAL', 'INVESTMENT'].includes(sourceType)) {
      throw new BadRequestException('Este tipo de movimiento no se puede editar desde Caja');
    }
    if (sourceType === 'MANUAL') {
      if (dto.person !== undefined && !dto.person.trim()) {
        throw new BadRequestException('La persona o concepto es obligatorio');
      }
    } else {
      if (
        [dto.type, dto.person, dto.amount, dto.category, dto.paymentMethod, dto.description].some(
          (value) => value !== undefined,
        )
      ) {
        throw new BadRequestException('Solo se puede editar si este movimiento cuenta en caja');
      }
      if (dto.affectsBalance === undefined) {
        throw new BadRequestException('Debe indicar si el movimiento cuenta en caja');
      }
    }

    type ManualMovement = Prisma.CashMovementGetPayload<Record<string, never>>;
    type ManualValues = Pick<
      ManualMovement,
      'type' | 'person' | 'amount' | 'category' | 'paymentMethod' | 'description' | 'affectsBalance'
    >;
    const nextManualValues = (existing: ManualValues) => ({
      type: dto.type ?? existing.type,
      person: dto.person !== undefined ? dto.person.trim() : existing.person,
      amount: dto.amount ?? existing.amount,
      category:
        dto.category !== undefined ? dto.category.trim() || existing.category : existing.category,
      paymentMethod:
        dto.paymentMethod !== undefined ? dto.paymentMethod.trim() || null : existing.paymentMethod,
      description:
        dto.description !== undefined ? dto.description.trim() || null : existing.description,
      affectsBalance: dto.affectsBalance ?? existing.affectsBalance,
    });
    const manualAuditValues = (movement: ReturnType<typeof nextManualValues>) => ({
      sourceType,
      type: movement.type,
      person: movement.person,
      amount: Number(movement.amount),
      category: movement.category,
      paymentMethod: movement.paymentMethod,
      description: movement.description,
      affectsBalance: movement.affectsBalance,
    });

    const result =
      typeof hasPgPool === 'function' && hasPgPool()
        ? await runPgTransaction(async (tx) => {
            let oldValues: Prisma.InputJsonObject;
            let newValues: Prisma.InputJsonObject;
            let updated:
              | ManualMovement
              | { id: string; sourceType: string; affectsBalance: boolean };
            if (sourceType === 'MANUAL') {
              const rows = await tx.$queryRaw<ManualMovement[]>`
                SELECT type::text AS type, person, amount, category,
                  payment_method AS "paymentMethod", description,
                  affects_balance AS "affectsBalance", movement_date AS "movementDate",
                  account_id AS "accountId", transfer_group_id AS "transferGroupId"
                FROM cash_movements WHERE id = ${id} FOR UPDATE
              `;
              const existing = rows[0];
              if (!existing) throw new NotFoundException('Movimiento de caja no encontrado');
              if (existing.transferGroupId != null) {
                throw new BadRequestException(
                  'Los movimientos de transferencia no se pueden editar ni eliminar individualmente.',
                );
              }
              const next = nextManualValues(existing);
              await this.lockMovementDay(tx, existing);
              const updatedRows = await tx.$queryRaw<ManualMovement[]>`
                UPDATE cash_movements SET
                  type = ${next.type}::"CashMovementType", person = ${next.person},
                  amount = ${next.amount}, category = ${next.category},
                  payment_method = ${next.paymentMethod}, description = ${next.description},
                  affects_balance = ${next.affectsBalance}
                WHERE id = ${id}
                RETURNING id, type::text AS type, person, amount,
                  movement_date AS "movementDate", category, payment_method AS "paymentMethod",
                  description, affects_balance AS "affectsBalance", account_id AS "accountId",
                  transfer_group_id AS "transferGroupId", created_by AS "createdById",
                  created_at AS "createdAt"
              `;
              updated = updatedRows[0];
              await this.recalculateClosedSessions(tx, existing, true);
              oldValues = manualAuditValues(existing);
              newValues = manualAuditValues(next);
            } else {
              const sources: Record<string, Prisma.Sql> = {
                PAYMENT: Prisma.sql`SELECT affects_balance AS "affectsBalance", payment_date AS "movementDate", account_id AS "accountId" FROM payments WHERE id = ${id} FOR UPDATE`,
                INVESTOR_PAYMENT: Prisma.sql`SELECT affects_balance AS "affectsBalance", payment_date AS "movementDate", account_id AS "accountId" FROM investor_payments WHERE id = ${id} FOR UPDATE`,
                INVESTMENT_CAPITAL: Prisma.sql`SELECT affects_balance AS "affectsBalance", movement_date AS "movementDate", NULL::text AS "accountId" FROM investor_investment_movements WHERE id = ${id} FOR UPDATE`,
              };
              const rows = await tx.$queryRaw<
                Array<{ affectsBalance: boolean; movementDate: Date; accountId: string | null }>
              >(sources[sourceType]);
              const existing = rows[0];
              if (!existing) throw new NotFoundException('Movimiento de caja no encontrado');
              await this.lockMovementDay(tx, existing);
              const affectsBalance = dto.affectsBalance!;
              const updates: Record<string, Prisma.Sql> = {
                PAYMENT: Prisma.sql`UPDATE payments SET affects_balance = ${affectsBalance} WHERE id = ${id}`,
                INVESTOR_PAYMENT: Prisma.sql`UPDATE investor_payments SET affects_balance = ${affectsBalance} WHERE id = ${id}`,
                INVESTMENT_CAPITAL: Prisma.sql`UPDATE investor_investment_movements SET affects_balance = ${affectsBalance} WHERE id = ${id}`,
              };
              await tx.$executeRaw(updates[sourceType]);
              await this.recalculateClosedSessions(tx, existing, true);
              oldValues = { sourceType, affectsBalance: existing.affectsBalance };
              newValues = { sourceType, affectsBalance };
              updated = { id, sourceType, affectsBalance };
            }
            const auditOldValues = JSON.stringify(oldValues);
            const auditNewValues = JSON.stringify(newValues);
            await tx.$executeRaw`
              INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, old_values, new_values, created_at)
              VALUES (${randomUUID()}, ${userId}, 'CASH_MOVEMENT_UPDATED', 'CashMovement', ${id}, ${auditOldValues}::jsonb, ${auditNewValues}::jsonb, NOW())
            `;
            return updated;
          })
        : await prisma.$transaction(async (tx) => {
            if (sourceType === 'MANUAL') {
              const existing = await tx.cashMovement.findUnique({ where: { id } });
              if (!existing) throw new NotFoundException('Movimiento de caja no encontrado');
              if (existing.transferGroupId != null) {
                throw new BadRequestException(
                  'Los movimientos de transferencia no se pueden editar ni eliminar individualmente.',
                );
              }
              const next = nextManualValues(existing);
              const data: Prisma.CashMovementUpdateInput = {};
              if (dto.type !== undefined) data.type = dto.type;
              if (dto.person !== undefined) data.person = dto.person.trim();
              if (dto.amount !== undefined) data.amount = dto.amount;
              if (dto.category !== undefined && dto.category.trim())
                data.category = dto.category.trim();
              if (dto.paymentMethod !== undefined)
                data.paymentMethod = dto.paymentMethod.trim() || null;
              if (dto.description !== undefined) data.description = dto.description.trim() || null;
              if (dto.affectsBalance !== undefined) data.affectsBalance = dto.affectsBalance;
              const updated = await tx.cashMovement.update({ where: { id }, data });
              await this.recalculateClosedSessions(tx, existing, false);
              await tx.auditLog.create({
                data: {
                  userId,
                  action: 'CASH_MOVEMENT_UPDATED',
                  entityType: 'CashMovement',
                  entityId: id,
                  oldValues: manualAuditValues(existing),
                  newValues: manualAuditValues(next),
                },
              });
              return updated;
            }
            const args = { where: { id } };
            const existing =
              sourceType === 'PAYMENT'
                ? await tx.payment.findUnique(args)
                : sourceType === 'INVESTOR_PAYMENT'
                  ? await tx.investorPayment.findUnique(args)
                  : await tx.investorInvestmentMovement.findUnique(args);
            if (!existing) throw new NotFoundException('Movimiento de caja no encontrado');
            const affectsBalance = dto.affectsBalance!;
            const update = { where: { id }, data: { affectsBalance } };
            if (sourceType === 'PAYMENT') {
              await tx.payment.update(update);
            } else if (sourceType === 'INVESTOR_PAYMENT') {
              await tx.investorPayment.update(update);
            } else {
              await tx.investorInvestmentMovement.update(update);
            }
            const movementDate =
              'paymentDate' in existing ? existing.paymentDate : existing.movementDate;
            const accountId = 'accountId' in existing ? existing.accountId : null;
            await this.recalculateClosedSessions(tx, { movementDate, accountId }, false);
            await tx.auditLog.create({
              data: {
                userId,
                action: 'CASH_MOVEMENT_UPDATED',
                entityType: 'CashMovement',
                entityId: id,
                oldValues: { sourceType, affectsBalance: existing.affectsBalance },
                newValues: { sourceType, affectsBalance },
              },
            });
            return { id, sourceType, affectsBalance };
          });
    invalidateReadCaches();
    return result;
  }

  async deleteMovement(id: string, sourceTypeValue: string, userId: string) {
    const sourceType = sourceTypeValue.trim().toUpperCase();
    if (!cashSourceTypes.has(sourceType)) {
      throw new BadRequestException('Tipo de movimiento de caja inválido');
    }

    const result =
      typeof hasPgPool === 'function' && hasPgPool()
        ? await runPgTransaction(async (tx) => {
            if (sourceType === 'MANUAL') {
              const rows = await tx.$queryRaw<
                Array<{
                  id: string;
                  type: 'IN' | 'OUT';
                  person: string;
                  amount: Prisma.Decimal;
                  movementDate: Date;
                  category: string;
                  affectsBalance: boolean;
                  accountId: string | null;
                  transferGroupId: string | null;
                }>
              >`
                SELECT
                  id, type::text AS type, person, amount,
                  movement_date AS "movementDate", category,
                  affects_balance AS "affectsBalance", account_id AS "accountId",
                  transfer_group_id AS "transferGroupId"
                FROM cash_movements
                WHERE id = ${id}
                LIMIT 1
              `;
              const movement = rows[0];
              if (!movement) throw new NotFoundException('Movimiento de caja no encontrado');
              if (movement.transferGroupId != null) {
                throw new BadRequestException(
                  'Los movimientos de transferencia no se pueden editar ni eliminar individualmente.',
                );
              }

              await this.lockMovementDay(tx, movement);
              await tx.$executeRaw`DELETE FROM cash_movements WHERE id = ${id}`;
              await this.recalculateClosedSessions(tx, movement, true);
              const auditOldValues = JSON.stringify({
                sourceType,
                type: movement.type,
                person: movement.person,
                amount: Number(movement.amount),
                movementDate: movement.movementDate.toISOString(),
                category: movement.category,
                affectsBalance: movement.affectsBalance,
              });
              await tx.$executeRaw`
                INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, old_values, created_at)
                VALUES (${randomUUID()}, ${userId}, 'CASH_MOVEMENT_DELETED', 'CashMovement', ${id}, ${auditOldValues}::jsonb, NOW())
              `;

              return { id, sourceType };
            }

            const sources: Record<string, Prisma.Sql> = {
              PAYMENT: Prisma.sql`SELECT id, payment_date AS "movementDate", account_id AS "accountId" FROM payments WHERE id = ${id}`,
              LOAN: Prisma.sql`SELECT id, created_at AS "movementDate", NULL::text AS "accountId" FROM loans WHERE id = ${id}`,
              LOAN_CAPITAL: Prisma.sql`SELECT id, effective_date AS "movementDate", NULL::text AS "accountId" FROM loan_capital_movements WHERE id = ${id}`,
              INVESTMENT: Prisma.sql`SELECT ii.id, ii.created_at AS "movementDate", NULL::text AS "accountId" FROM investor_investments ii WHERE ii.id = ${id}
                AND ii.capital - COALESCE((SELECT SUM(CASE WHEN type = 'CAPITAL_WITHDRAWAL'
                  THEN -amount ELSE amount END) FROM investor_investment_movements
                  WHERE investment_id = ii.id), 0) > 0`,
              INVESTMENT_CAPITAL: Prisma.sql`SELECT id, movement_date AS "movementDate", NULL::text AS "accountId" FROM investor_investment_movements WHERE id = ${id}`,
              INVESTOR_PAYMENT: Prisma.sql`SELECT id, payment_date AS "movementDate", account_id AS "accountId" FROM investor_payments WHERE id = ${id}`,
            };
            const existing = await tx.$queryRaw<
              Array<{ id: string; movementDate: Date; accountId: string | null }>
            >(sources[sourceType]);
            if (!existing[0]) throw new NotFoundException('Movimiento de caja no encontrado');

            await this.lockMovementDay(tx, existing[0]);
            await tx.$executeRaw`
              INSERT INTO cash_ledger_exclusions (id, source_type, source_id, created_by, created_at)
              VALUES (${randomUUID()}, ${sourceType}, ${id}, ${userId}, NOW())
              ON CONFLICT (source_type, source_id)
              DO UPDATE SET created_by = EXCLUDED.created_by
            `;
            await this.recalculateClosedSessions(tx, existing[0], true);
            const auditOldValues = JSON.stringify({ sourceType });
            await tx.$executeRaw`
              INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, old_values, created_at)
              VALUES (${randomUUID()}, ${userId}, 'CASH_MOVEMENT_DELETED', 'CashMovement', ${id}, ${auditOldValues}::jsonb, NOW())
            `;

            return { id, sourceType };
          })
        : await prisma.$transaction(async (tx) => {
            if (sourceType === 'MANUAL') {
              const movement = await tx.cashMovement.findUnique({ where: { id } });
              if (!movement) throw new NotFoundException('Movimiento de caja no encontrado');
              if (movement.transferGroupId != null) {
                throw new BadRequestException(
                  'Los movimientos de transferencia no se pueden editar ni eliminar individualmente.',
                );
              }

              await tx.cashMovement.delete({ where: { id } });
              await this.recalculateClosedSessions(tx, movement, false);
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
              PAYMENT: Prisma.sql`SELECT id, payment_date AS "movementDate", account_id AS "accountId" FROM payments WHERE id = ${id}`,
              LOAN: Prisma.sql`SELECT id, created_at AS "movementDate", NULL::text AS "accountId" FROM loans WHERE id = ${id}`,
              LOAN_CAPITAL: Prisma.sql`SELECT id, effective_date AS "movementDate", NULL::text AS "accountId" FROM loan_capital_movements WHERE id = ${id}`,
              INVESTMENT: Prisma.sql`SELECT ii.id, ii.created_at AS "movementDate", NULL::text AS "accountId" FROM investor_investments ii WHERE ii.id = ${id}
                AND ii.capital - COALESCE((SELECT SUM(CASE WHEN type = 'CAPITAL_WITHDRAWAL'
                  THEN -amount ELSE amount END) FROM investor_investment_movements
                  WHERE investment_id = ii.id), 0) > 0`,
              INVESTMENT_CAPITAL: Prisma.sql`SELECT id, movement_date AS "movementDate", NULL::text AS "accountId" FROM investor_investment_movements WHERE id = ${id}`,
              INVESTOR_PAYMENT: Prisma.sql`SELECT id, payment_date AS "movementDate", account_id AS "accountId" FROM investor_payments WHERE id = ${id}`,
            };
            const existing = await tx.$queryRaw<
              Array<{ id: string; movementDate: Date; accountId: string | null }>
            >(sources[sourceType]);
            if (!existing[0]) throw new NotFoundException('Movimiento de caja no encontrado');

            await tx.cashLedgerExclusion.upsert({
              where: { sourceType_sourceId: { sourceType, sourceId: id } },
              update: { createdById: userId },
              create: { sourceType, sourceId: id, createdById: userId },
            });
            await this.recalculateClosedSessions(tx, existing[0], false);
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
