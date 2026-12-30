import {
  getCachedEarlyPayoffMinInterestDays,
  getCachedGraceDays,
} from '../../common/settings-cache';
import { cachedRead, invalidateReadCaches, scopeCacheKey } from '../../common/read-cache';
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  hasPgPool,
  prisma,
  Prisma,
  runPgTransaction,
  type PgTransactionClient,
} from '@inversiones/database';
import {
  adjustToNextWorkingDay,
  formatDominicanCedula,
  inferDefaultPaymentMethodForPortfolio,
  isNoLateFeePortfolio,
  normalizeDominicanPhone,
  normalizePersonLookupKey,
  stripCedulaDigits,
  type ImportLoansResult,
  type PaymentFrequency,
  type ScheduleStatus,
} from '@inversiones/shared';
import { runSerializableTransaction } from '../payments/serializable-transaction';
import { CreateLoanDto } from './dto/create-loan.dto';
import { ImportLoansDto } from './dto/import-loans.dto';
import { formatPersonName } from '../../common/text/name-case';
import { buildClientTokenSearchSql } from '../../common/text/search-tokens';
import { CreateLoanCollateralDto } from './dto/loan-collateral.dto';
import { AmortizationService } from './amortization.service';
import { AddLoanCapitalDto } from './dto/add-loan-capital.dto';
import { LoanPayoffService } from './loan-payoff.service';
import {
  addPaymentInterval,
  calculateIndefiniteInterest,
  calculateProratedIndefiniteInterest,
  utcDay,
} from './indefinite-loan';
import { normalizePagination } from '../../common/pagination';
import { moneyToCents } from '../../common/money';
import {
  DEFAULT_UPCOMING_WINDOW_DAYS,
  getLoanCollectionStatus,
} from '../../common/loan-collection-status';
import { UpdateLoanDto } from './dto/update-loan.dto';
import { syncLoanLateFees } from './late-fee';
import { assertLoanAccess, loanScopeSql, type PortfolioScope } from '../../common/portfolio-scope';

type LoanListRow = {
  id: string;
  loanNumber: number;
  clientId: number;
  productId: string;
  principal: number;
  interestRate: number;
  interestType: string;
  totalAmount: number;
  paymentFreq: PaymentFrequency;
  term: number;
  startDate: Date;
  endDate: Date | null;
  status: string;
  balance: number;
  notes: string | null;
  createdAt: Date;
  clientFirstName: string;
  clientLastName: string;
  clientIdentification: string | null;
  clientHasCard: boolean;
  clientPayrollDay: string | null;
  productName: string;
  portfolioId: string | null;
  portfolioName: string | null;
  portfolioDescription: string | null;
  portfolioColor: string | null;
  portfolioDefaultPaymentMethod: string | null;
};

type LoanScheduleSummaryRow = {
  loanId: string;
  paidInstallments: number;
  totalInstallments: number;
  totalScheduled: number;
  totalPaid: number;
  nextPaymentDate: Date | null;
};

type LoanPortfolioSummaryRow = {
  total: number;
  current: number;
  upcoming: number;
  pending: number;
  late: number;
  expired: number;
  paid: number;
  active: number;
  principal: number;
  balance: number;
};

type VoidedPayment = {
  id: string;
  paymentId: string;
  amount: number;
  paymentDate: string | null;
  paymentMethod: string | null;
  reference: string | null;
  reason: string;
  voidedAt: Date;
  voidedBy: { id: string; name: string } | null;
};

type DirectLoanDetail = Record<string, unknown> & {
  id: string;
  status: string;
  interestType: string;
  startDate: Date;
  paymentFreq: PaymentFrequency;
  principal: number;
  interestRate: number;
  totalAmount: number;
  balance: number;
  closingFeeAmount: number;
  closingFeeRate: number | null;
  portfolio: {
    id: string;
    name: string;
    description: string | null;
    defaultPaymentMethod: string | null;
  } | null;
  schedule: Array<Record<string, unknown> & { dueDate: Date; status: string }>;
  lateFees: Array<Record<string, unknown>>;
  payments: Array<
    Record<string, unknown> & { amount: number; allocations: Array<Record<string, unknown>> }
  >;
  capitalMovements: Array<Record<string, unknown>>;
  collectionInteractions: Array<Record<string, unknown>>;
  collaterals: Array<Record<string, unknown>>;
  receipt: (Record<string, unknown> & { loanId: string; snapshot: unknown }) | null;
};

const LOAN_STATUS_VALUES = new Set(['ACTIVE', 'PAID', 'OVERDUE', 'RESTRUCTURED', 'WRITTEN_OFF']);
const LATE_FEE_SYNC_TTL_MS = 60_000;
export const syncedLateFeesAt = new Map<string, { dayKey: string; at: number }>();

export function invalidateLoanLateFeeSyncMemo(loanId?: string) {
  if (loanId === undefined) syncedLateFeesAt.clear();
  else syncedLateFeesAt.delete(loanId);
}

async function syncLoanLateFeesMemoized(loanId: string) {
  const now = new Date();
  const dayKey = now.toISOString().slice(0, 10);
  const memo = syncedLateFeesAt.get(loanId);
  if (
    process.env.NODE_ENV !== 'test' &&
    memo?.dayKey === dayKey &&
    now.getTime() - memo.at < LATE_FEE_SYNC_TTL_MS
  ) {
    return;
  }

  await syncLoanLateFees(loanId, now);
  if (process.env.NODE_ENV !== 'test') {
    syncedLateFeesAt.set(loanId, { dayKey, at: now.getTime() });
  }
}

function annualizedManualRate(monthlyRate: number, frequency: string): number {
  if (frequency === 'WEEKLY') return monthlyRate * 13;
  if (frequency === 'BIWEEKLY') return monthlyRate * 13;
  if (frequency === 'DAILY') return monthlyRate * 12;
  if (frequency === 'QUARTERLY') return monthlyRate * 12;
  return monthlyRate * 12;
}

function monthlyRateFromAnnual(annualRate: number, frequency: string): number {
  if (frequency === 'WEEKLY' || frequency === 'BIWEEKLY') return annualRate / 13;
  return annualRate / 12;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

type ReceiptInstallmentLoan = {
  interestType?: string | null;
  term?: number | null;
  totalAmount?: unknown;
  schedule?: Array<{ amount?: unknown; principalPart?: unknown }>;
};

export function resolveReceiptInstallmentAmount(loan: ReceiptInstallmentLoan): number | null {
  const schedule = loan.schedule ?? [];
  let candidate: unknown;

  if (
    schedule.length >= 2 &&
    loan.interestType !== 'INDEFINITE' &&
    Number(schedule[0].principalPart) === 0 &&
    Number(schedule[1].principalPart) > 0
  ) {
    candidate = schedule[1].amount;
  } else if (schedule.length >= 1) {
    candidate = schedule[0].amount;
  }

  const parsed = Number(candidate);
  if (candidate != null && Number.isFinite(parsed) && parsed > 0) {
    return Math.round(parsed * 100) / 100;
  }

  const term = Number(loan.term);
  const totalAmount = Number(loan.totalAmount);
  if (
    loan.interestType !== 'INDEFINITE' &&
    Number.isFinite(term) &&
    term > 0 &&
    Number.isFinite(totalAmount) &&
    totalAmount > 0
  ) {
    return Math.round((totalAmount / term) * 100) / 100;
  }

  return null;
}

// Only the operations used by LoansService are supported. The PostgreSQL path never
// constructs a Prisma model delegate; this repository shares the financial code
// with the existing ORM fallback while keeping every statement on the same client.
type LoanSqlRecord = Record<string, unknown>;
type LoanSqlArgs = {
  where?: LoanSqlRecord;
  data?: LoanSqlRecord | LoanSqlRecord[];
  create?: LoanSqlRecord;
  update?: LoanSqlRecord;
  select?: LoanSqlRecord;
  include?: LoanSqlRecord;
  orderBy?: Record<string, 'asc' | 'desc'>;
  take?: number;
  _sum?: Record<string, boolean>;
};
type LoanSqlTable = {
  table: string;
  fields: string;
  casts?: Record<string, string>;
  uuid?: boolean;
  updatedAt?: boolean;
};
const LOAN_SQL_TABLES = {
  loan: {
    table: 'loans',
    fields:
      'id loanNumber:loan_number clientId:client_id productId:product_id principal interestRate:interest_rate interestType:interest_type totalAmount:total_amount paymentFreq:payment_frequency term startDate:start_date endDate:end_date status balance notes createdById:created_by createdAt:created_at updatedAt:updated_at operationType:operation_type disbursedAmount:disbursed_amount lateFeeEnabled:late_fee_enabled lateFeeMode:late_fee_mode lateFeeCalculation:late_fee_calculation lateFeeValue:late_fee_value lateFeeGraceDays:late_fee_grace_days closingFeeAmount:closing_fee_amount closingFeeRate:closing_fee_rate skipNonWorkingDays:skip_non_working_days guarantorName:guarantor_name guarantorIdentification:guarantor_identification guarantorPhone:guarantor_phone guarantorRelation:guarantor_relation writtenOffAt:written_off_at writtenOffReason:written_off_reason portfolioId:portfolio_id',
    casts: {
      interestType: 'InterestType',
      paymentFreq: 'PaymentFrequency',
      status: 'LoanStatus',
      operationType: 'LoanOperationType',
    },
    uuid: true,
    updatedAt: true,
  },
  paymentSchedule: {
    table: 'payment_schedule',
    fields:
      'id loanId:loan_id dueDate:due_date amount principalPart:principal_part interestPart:interest_part balanceAfter:balance_after status paidDate:paid_date paidAmount createdAt:created_at updatedAt:updated_at',
    casts: { status: 'ScheduleStatus' },
    uuid: true,
    updatedAt: true,
  },
  loanReceipt: {
    table: 'loan_receipts',
    fields:
      'id loanId:loan_id receiptNumber:receipt_number snapshot generatedById:generated_by createdAt:created_at',
    casts: { snapshot: 'jsonb' },
    uuid: true,
  },
  loanCapitalMovement: {
    table: 'loan_capital_movements',
    fields:
      'id loanId:loan_id amount effectiveDate:effective_date notes createdById:created_by createdAt:created_at',
    uuid: true,
  },
  loanCollateral: {
    table: 'loan_collaterals',
    fields:
      'id loanId:loan_id type description identifier estimatedValue:estimated_value notes createdAt:created_at',
    casts: { type: 'CollateralType' },
    uuid: true,
  },
  client: {
    table: 'clients',
    fields:
      'id firstName:first_name lastName:last_name phone altPhone:alt_phone email identification address city birthDate:birth_date gender maritalStatus:marital_status nationality dependents incomeType:income_type occupation workplace monthlyIncome:monthly_income workTenure:work_tenure guarantorName:guarantor_name guarantorRelation:guarantor_relation guarantorPhone:guarantor_phone guarantorIdentification:guarantor_identification referenceName:reference_name referencePhone:reference_phone tags payrollDay:payroll_day photo notes creditLimit:credit_limit blacklisted blacklistReason:blacklist_reason createdById:created_by active createdAt:created_at updatedAt:updated_at',
    updatedAt: true,
  },
  loanProduct: {
    table: 'loan_products',
    fields:
      'id name interestType:interest_type interestRate:interest_rate interestFrequency:interest_frequency paymentFrequency:payment_frequency maxAmount:max_amount minAmount:min_amount maxTerm:max_term latePenaltyType:late_penalty_type latePenaltyValue:late_penalty_value active createdAt:created_at updatedAt:updated_at',
    casts: {
      interestType: 'InterestType',
      interestFrequency: 'PaymentFrequency',
      paymentFrequency: 'PaymentFrequency',
    },
    uuid: true,
    updatedAt: true,
  },
  portfolio: {
    table: 'portfolios',
    fields:
      'id name description color defaultPaymentMethod:default_payment_method createdById:created_by createdAt:created_at updatedAt:updated_at',
    uuid: true,
    updatedAt: true,
  },
  payment: {
    table: 'payments',
    fields:
      'id loanId:loan_id clientId:client_id amount discountAmount:discount_amount discountReason:discount_reason paymentDate:payment_date paymentMethod:payment_method reference notes affectsBalance:affects_balance accountId:account_id latitude longitude receivedById:received_by createdAt:created_at',
    uuid: true,
  },
  paymentAllocation: {
    table: 'payment_allocations',
    fields: 'id paymentId:payment_id scheduleId:schedule_id amount type',
    casts: { type: 'AllocationType' },
    uuid: true,
  },
  lateFee: {
    table: 'late_fees',
    fields:
      'id loanId:loan_id scheduleId:schedule_id amount calculatedDate:calculated_date paid paidAmount:paid_amount createdAt:created_at',
    uuid: true,
  },
  auditLog: {
    table: 'audit_logs',
    fields:
      'id userId:user_id action entityType:entity_type entityId:entity_id oldValues:old_values newValues:new_values createdAt:created_at clientId:client_id',
    casts: { oldValues: 'jsonb', newValues: 'jsonb' },
    uuid: true,
  },
  loanReplacement: {
    table: 'loan_replacements',
    fields: 'newLoanId:new_loan_id sourceLoanId:source_loan_id settlementAmount:settlement_amount',
  },
  systemSettings: {
    table: 'system_settings',
    fields:
      'cardPinVaultHash:card_pin_vault_hash encryptedGeminiApiKey:encrypted_gemini_api_key id graceDays:grace_days earlyPayoffMinInterestDays:early_payoff_min_interest_days companyName:company_name companyTaxId:company_tax_id companyEmail:company_email companyPhone:company_phone companyAddress:company_address whatsappTemplates:whatsapp_templates holidays updatedAt:updated_at',
    casts: { whatsappTemplates: 'jsonb', holidays: 'jsonb' },
    updatedAt: true,
  },
  user: {
    table: 'users',
    fields: 'id name',
    uuid: true,
  },
  paymentPromise: {
    table: 'payment_promises',
    fields:
      'id interactionId:interaction_id loanId:loan_id clientId:client_id amount fulfilledAmount:fulfilled_amount dueDate:due_date status createdById:created_by createdAt:created_at updatedAt:updated_at',
    casts: { status: 'PaymentPromiseStatus' },
    uuid: true,
    updatedAt: true,
  },
  task: {
    table: 'tasks',
    fields:
      'id title description dueDate:due_date time priority category status createdById:created_by assignedToId:assigned_to clientId:client_id loanId:loan_id collectionInteractionId:collection_interaction_id createdAt:created_at updatedAt:updated_at',
    casts: { priority: 'TaskPriority', status: 'TaskStatus' },
    uuid: true,
    updatedAt: true,
  },
  collectionInteraction: {
    table: 'collection_interactions',
    fields:
      'id loanId:loan_id clientId:client_id channel result notes nextFollowUpDate:next_follow_up_date nextFollowUpTime:next_follow_up_time createdById:created_by createdAt:created_at',
    casts: { channel: 'CollectionChannel', result: 'CollectionResult' },
    uuid: true,
  },
  document: {
    table: 'documents',
    fields:
      'id clientId:client_id investorId:investor_id loanId:loan_id name category fileUrl:file_url fileSize:file_size mimeType:mime_type originalFileUrl:original_file_url processedFileUrl:processed_file_url documentType:document_type detectionConfidence:detection_confidence processingStatus:processing_status processingNotes:processing_notes notes uploadedById:uploaded_by createdAt:created_at updatedAt:updated_at',
    uuid: true,
    updatedAt: true,
  },
} satisfies Record<string, LoanSqlTable>;
type LoanSqlModel = keyof typeof LOAN_SQL_TABLES;
const loanSqlClients = new WeakMap<object, PgTransactionClient>();

function usesLoanPgPool() {
  return typeof hasPgPool === 'function' && hasPgPool();
}

function loanSqlObject(value: unknown): LoanSqlRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid loan SQL arguments');
  }
  return value as LoanSqlRecord;
}

function createLoanSqlDatabase(client?: PgTransactionClient): Prisma.TransactionClient {
  const execute = <T>(operation: (tx: PgTransactionClient) => Promise<T>): Promise<T> =>
    client ? operation(client) : runPgTransaction(operation);
  const tables = LOAN_SQL_TABLES as Record<LoanSqlModel, LoanSqlTable>;
  const fieldsFor = (model: LoanSqlModel) =>
    new Map(
      tables[model].fields.split(' ').map((entry) => {
        const [field, column = field] = entry.split(':');
        return [field, column] as const;
      }),
    );
  const identifier = (name: string) => Prisma.raw(`"${name.replaceAll('"', '""')}"`);
  const column = (model: LoanSqlModel, field: string) => {
    const name = fieldsFor(model).get(field);
    if (!name) throw new Error(`Unsupported loan SQL field: ${model}.${field}`);
    return identifier(name);
  };
  const valueSql = (model: LoanSqlModel, field: string, value: unknown) => {
    const cast = tables[model].casts?.[field];
    if (cast === 'jsonb') {
      return Prisma.sql`${value == null ? null : JSON.stringify(value)}::jsonb`;
    }
    return cast ? Prisma.sql`${value}::${identifier(cast)}` : Prisma.sql`${value}`;
  };
  const predicate = (model: LoanSqlModel, where: LoanSqlRecord = {}): Prisma.Sql => {
    const conditions: Prisma.Sql[] = [];
    for (const [field, value] of Object.entries(where)) {
      if (value === undefined) continue;
      if (field === 'loanId_dueDate') {
        conditions.push(predicate(model, loanSqlObject(value)));
        continue;
      }
      const col = column(model, field);
      if (value === null) {
        conditions.push(Prisma.sql`${col} IS NULL`);
      } else if (
        typeof value === 'object' &&
        !(value instanceof Date) &&
        !Prisma.Decimal.isDecimal(value)
      ) {
        for (const [operator, operand] of Object.entries(loanSqlObject(value))) {
          if (operator === 'in') {
            if (!Array.isArray(operand)) throw new Error('Invalid SQL in filter');
            conditions.push(
              operand.length
                ? Prisma.sql`${col} IN (${Prisma.join(operand.map((v) => valueSql(model, field, v)))})`
                : Prisma.sql`FALSE`,
            );
          } else if (operator === 'not') {
            conditions.push(
              operand === null
                ? Prisma.sql`${col} IS NOT NULL`
                : Prisma.sql`${col} <> ${valueSql(model, field, operand)}`,
            );
          } else if (operator === 'contains' && typeof operand === 'string') {
            const escaped = operand.replace(/[\\%_]/g, (character) => `\\${character}`);
            conditions.push(Prisma.sql`${col} LIKE ${`%${escaped}%`}`);
          } else {
            throw new Error(`Unsupported loan SQL filter: ${operator}`);
          }
        }
      } else {
        conditions.push(Prisma.sql`${col} = ${valueSql(model, field, value)}`);
      }
    }
    return conditions.length ? Prisma.join(conditions, ' AND ') : Prisma.sql`TRUE`;
  };
  const projection = (model: LoanSqlModel) =>
    Prisma.join(
      [...fieldsFor(model)].map(
        ([field, name]) => Prisma.sql`${identifier(name)} AS ${identifier(field)}`,
      ),
    );
  type Relation = { model: LoanSqlModel; foreign: string; local: string; many?: boolean };
  const relations: Partial<Record<LoanSqlModel, Record<string, Relation>>> = {
    loan: {
      client: { model: 'client', foreign: 'id', local: 'clientId' },
      product: { model: 'loanProduct', foreign: 'id', local: 'productId' },
      createdBy: { model: 'user', foreign: 'id', local: 'createdById' },
      portfolio: { model: 'portfolio', foreign: 'id', local: 'portfolioId' },
      schedule: { model: 'paymentSchedule', foreign: 'loanId', local: 'id', many: true },
      payments: { model: 'payment', foreign: 'loanId', local: 'id', many: true },
      lateFees: { model: 'lateFee', foreign: 'loanId', local: 'id', many: true },
      capitalMovements: {
        model: 'loanCapitalMovement',
        foreign: 'loanId',
        local: 'id',
        many: true,
      },
    },
    payment: {
      allocations: { model: 'paymentAllocation', foreign: 'paymentId', local: 'id', many: true },
      receivedBy: { model: 'user', foreign: 'id', local: 'receivedById' },
    },
    paymentSchedule: {
      lateFees: { model: 'lateFee', foreign: 'scheduleId', local: 'id', many: true },
      paymentAllocs: { model: 'paymentAllocation', foreign: 'scheduleId', local: 'id', many: true },
    },
    loanCapitalMovement: { createdBy: { model: 'user', foreign: 'id', local: 'createdById' } },
  };
  const hydrate = async (
    tx: PgTransactionClient,
    model: LoanSqlModel,
    row: LoanSqlRecord,
    args: LoanSqlArgs,
  ): Promise<LoanSqlRecord> => {
    const requested = args.select ?? args.include ?? {};
    const result: LoanSqlRecord = args.select ? {} : { ...row };
    for (const [key, option] of Object.entries(requested)) {
      if (!option) continue;
      if (fieldsFor(model).has(key)) {
        if (args.select) result[key] = row[key];
        continue;
      }
      if (key === '_count') {
        const counts: LoanSqlRecord = {};
        const selected = loanSqlObject(loanSqlObject(option).select);
        for (const name of Object.keys(selected)) {
          const relation = relations[model]?.[name];
          if (!relation) throw new Error(`Unsupported loan SQL count: ${name}`);
          const [count] = await tx.$queryRaw<Array<{ count: number }>>(Prisma.sql`
            SELECT COUNT(*)::int AS count FROM ${identifier(tables[relation.model].table)}
            WHERE ${column(relation.model, relation.foreign)} = ${row[relation.local]}
          `);
          counts[name] = count?.count ?? 0;
        }
        result[key] = counts;
        continue;
      }
      const relation = relations[model]?.[key];
      if (!relation) throw new Error(`Unsupported loan SQL relation: ${model}.${key}`);
      const nested = option === true ? {} : (loanSqlObject(option) as LoanSqlArgs);
      if (row[relation.local] == null) {
        result[key] = relation.many ? [] : null;
        continue;
      }
      const related = await find(tx, relation.model, {
        ...nested,
        where: { ...nested.where, [relation.foreign]: row[relation.local] },
      });
      result[key] = relation.many ? related : (related[0] ?? null);
    }
    return result;
  };
  const find = async (tx: PgTransactionClient, model: LoanSqlModel, args: LoanSqlArgs = {}) => {
    const order = args.orderBy
      ? Prisma.sql`ORDER BY ${Prisma.join(
          Object.entries(args.orderBy).map(
            ([field, direction]) => Prisma.sql`
        ${column(model, field)} ${direction === 'desc' ? Prisma.sql`DESC` : Prisma.sql`ASC`}
      `,
          ),
        )}`
      : Prisma.empty;
    const limit = args.take === undefined ? Prisma.empty : Prisma.sql`LIMIT ${args.take}`;
    const rows = await tx.$queryRaw<LoanSqlRecord[]>(Prisma.sql`
      SELECT ${projection(model)} FROM ${identifier(tables[model].table)}
      WHERE ${predicate(model, args.where)} ${order} ${limit}
    `);
    return Promise.all(rows.map((row) => hydrate(tx, model, row, args)));
  };
  const assignments = (model: LoanSqlModel, data: LoanSqlRecord) =>
    Object.entries(data)
      .filter(([, value]) => value !== undefined)
      .map(([field, value]) => {
        const col = column(model, field);
        if (value && typeof value === 'object' && 'increment' in value) {
          return Prisma.sql`${col} = ${col} + ${value.increment}`;
        }
        return Prisma.sql`${col} = ${valueSql(model, field, value)}`;
      });
  const insert = async (
    tx: PgTransactionClient,
    model: LoanSqlModel,
    args: LoanSqlArgs,
    conflict = Prisma.empty,
  ) => {
    const data = { ...loanSqlObject(args.data) };
    const nested: Array<{ model: LoanSqlModel; foreign: string; rows: LoanSqlRecord[] }> = [];
    for (const [name, child, foreign] of [
      ['schedule', 'paymentSchedule', 'loanId'],
      ['allocations', 'paymentAllocation', 'paymentId'],
    ] as const) {
      if (
        (model === 'loan' && name === 'schedule') ||
        (model === 'payment' && name === 'allocations')
      ) {
        if (data[name]) {
          const create = loanSqlObject(data[name]).create;
          const rows = Array.isArray(create) ? create.map(loanSqlObject) : [loanSqlObject(create)];
          nested.push({ model: child, foreign, rows });
          delete data[name];
        }
      }
    }
    if (tables[model].uuid && data.id === undefined) data.id = randomUUID();
    if (tables[model].updatedAt && data.updatedAt === undefined) data.updatedAt = new Date();
    const entries = Object.entries(data).filter(([, value]) => value !== undefined);
    const [row] = await tx.$queryRaw<LoanSqlRecord[]>(Prisma.sql`
      INSERT INTO ${identifier(tables[model].table)}
        (${Prisma.join(entries.map(([field]) => column(model, field)))})
      VALUES (${Prisma.join(entries.map(([field, value]) => valueSql(model, field, value)))})
      ${
        model === 'loanReceipt'
          ? Prisma.sql`ON CONFLICT (loan_id) DO UPDATE SET loan_id = EXCLUDED.loan_id`
          : conflict
      }
      RETURNING ${projection(model)}
    `);
    if (!row) throw new Error(`Loan SQL insert returned no row: ${model}`);
    for (const child of nested) {
      for (const item of child.rows) {
        await insert(tx, child.model, { data: { ...item, [child.foreign]: row.id } });
      }
    }
    return hydrate(tx, model, row, args);
  };
  const update = async (
    tx: PgTransactionClient,
    model: LoanSqlModel,
    args: LoanSqlArgs,
    many = false,
  ) => {
    const data = { ...loanSqlObject(args.data) };
    if (tables[model].updatedAt) data.updatedAt = new Date();
    const changes = assignments(model, data);
    if (!changes.length) {
      const rows = await find(tx, model, args);
      return many ? { count: rows.length } : rows[0];
    }
    const query = Prisma.sql`UPDATE ${identifier(tables[model].table)}
      SET ${Prisma.join(changes)} WHERE ${predicate(model, args.where)}`;
    if (many) return { count: await tx.$executeRaw(query) };
    const [row] = await tx.$queryRaw<LoanSqlRecord[]>(
      Prisma.sql`${query} RETURNING ${projection(model)}`,
    );
    if (!row) throw new NotFoundException('Loan record not found');
    return hydrate(tx, model, row, args);
  };
  const database: Record<string, unknown> = {};
  for (const model of Object.keys(tables) as LoanSqlModel[]) {
    database[model] = {
      findUnique: (args: LoanSqlArgs) =>
        execute(async (tx) => (await find(tx, model, { ...args, take: 1 }))[0] ?? null),
      findMany: (args: LoanSqlArgs = {}) => execute((tx) => find(tx, model, args)),
      create: (args: LoanSqlArgs) => execute((tx) => insert(tx, model, args)),
      createMany: (args: LoanSqlArgs) =>
        execute(async (tx) => {
          const rows = Array.isArray(args.data) ? args.data : [loanSqlObject(args.data)];
          for (const data of rows) await insert(tx, model, { data });
          return { count: rows.length };
        }),
      update: (args: LoanSqlArgs) => execute((tx) => update(tx, model, args)),
      updateMany: (args: LoanSqlArgs) => execute((tx) => update(tx, model, args, true)),
      upsert: (args: LoanSqlArgs) =>
        execute(async (tx) => {
          if (model !== 'paymentSchedule') throw new Error('Unsupported loan SQL upsert');
          const data = { ...args.update };
          if (Object.keys(data).length && tables[model].updatedAt) data.updatedAt = new Date();
          const changes = assignments(model, data);
          const conflict = Prisma.sql`ON CONFLICT (loan_id, due_date) DO UPDATE SET ${
            changes.length ? Prisma.join(changes) : Prisma.sql`id = payment_schedule.id`
          }`;
          return insert(tx, model, { ...args, data: args.create }, conflict);
        }),
      delete: (args: LoanSqlArgs) =>
        execute(async (tx) => {
          const [row] = await tx.$queryRaw<LoanSqlRecord[]>(Prisma.sql`
          DELETE FROM ${identifier(tables[model].table)} WHERE ${predicate(model, args.where)}
          RETURNING ${projection(model)}
        `);
          if (!row) throw new NotFoundException('Loan record not found');
          return row;
        }),
      deleteMany: (args: LoanSqlArgs) =>
        execute(async (tx) => ({
          count: await tx.$executeRaw(Prisma.sql`
        DELETE FROM ${identifier(tables[model].table)} WHERE ${predicate(model, args.where)}
      `),
        })),
      count: (args: LoanSqlArgs) =>
        execute(async (tx) => {
          const [row] = await tx.$queryRaw<Array<{ count: number }>>(Prisma.sql`
          SELECT COUNT(*)::int AS count FROM ${identifier(tables[model].table)} WHERE ${predicate(model, args.where)}
        `);
          return row?.count ?? 0;
        }),
      aggregate: (args: LoanSqlArgs) =>
        execute(async (tx) => {
          const sums = Object.keys(args._sum ?? {});
          const [row] = await tx.$queryRaw<LoanSqlRecord[]>(Prisma.sql`
          SELECT ${Prisma.join(sums.map((field) => Prisma.sql`SUM(${column(model, field)}) AS ${identifier(field)}`))}
          FROM ${identifier(tables[model].table)} WHERE ${predicate(model, args.where)}
        `);
          return { _sum: row ?? Object.fromEntries(sums.map((field) => [field, null])) };
        }),
    };
  }
  if (client) loanSqlClients.set(database, client);
  return database as unknown as Prisma.TransactionClient;
}

function loanDatabase(): Prisma.TransactionClient {
  return usesLoanPgPool() ? createLoanSqlDatabase() : prisma;
}

function runLoanTransaction<T>(
  operation: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  if (usesLoanPgPool()) {
    return runPgTransaction((tx) => operation(createLoanSqlDatabase(tx)), {
      isolationLevel: 'Serializable',
    });
  }
  return runSerializableTransaction(operation);
}

@Injectable()
export class LoansService {
  constructor(
    private amortization: AmortizationService,
    private payoff: LoanPayoffService,
  ) {}

  private async loadLoanDirect(
    scope: PortfolioScope,
    id: string,
  ): Promise<DirectLoanDetail | null> {
    const [row] = await prisma.$queryRaw<Array<Record<string, unknown> & { visible: boolean }>>`
      SELECT l.id, l.loan_number AS "loanNumber", l.client_id AS "clientId",
        l.product_id AS "productId", l.principal::float8 AS principal,
        l.interest_rate::float8 AS "interestRate", l.interest_type::text AS "interestType",
        l.total_amount::float8 AS "totalAmount", l.payment_frequency::text AS "paymentFreq",
        l.term, l.start_date AS "startDate", l.end_date AS "endDate", l.status::text AS status,
        l.balance::float8 AS balance, l.notes, l.created_by AS "createdById",
        l.created_at AS "createdAt", l.updated_at AS "updatedAt",
        l.operation_type::text AS "operationType", l.disbursed_amount::float8 AS "disbursedAmount",
        l.late_fee_enabled AS "lateFeeEnabled", l.late_fee_mode AS "lateFeeMode",
        l.late_fee_calculation AS "lateFeeCalculation", l.late_fee_value::float8 AS "lateFeeValue",
        l.late_fee_grace_days AS "lateFeeGraceDays", l.closing_fee_amount::float8 AS "closingFeeAmount",
        l.closing_fee_rate::float8 AS "closingFeeRate", l.skip_non_working_days AS "skipNonWorkingDays",
        l.guarantor_name AS "guarantorName", l.guarantor_identification AS "guarantorIdentification",
        l.guarantor_phone AS "guarantorPhone", l.guarantor_relation AS "guarantorRelation",
        l.written_off_at AS "writtenOffAt", l.written_off_reason AS "writtenOffReason",
        l.portfolio_id AS "portfolioId",
        ${scope.isAdmin || scope.unrestricted ? Prisma.sql`TRUE` : loanScopeSql(scope)} AS visible,
        jsonb_build_object(
          'id', c.id, 'firstName', c.first_name, 'lastName', c.last_name, 'phone', c.phone,
          'altPhone', c.alt_phone, 'email', c.email, 'identification', c.identification,
          'address', c.address, 'city', c.city, 'birthDate', c.birth_date, 'gender', c.gender,
          'maritalStatus', c.marital_status, 'nationality', c.nationality, 'dependents', c.dependents,
          'incomeType', c.income_type, 'occupation', c.occupation, 'workplace', c.workplace,
          'monthlyIncome', c.monthly_income::float8, 'workTenure', c.work_tenure,
          'guarantorName', c.guarantor_name, 'guarantorRelation', c.guarantor_relation,
          'guarantorPhone', c.guarantor_phone, 'guarantorIdentification', c.guarantor_identification,
          'referenceName', c.reference_name, 'referencePhone', c.reference_phone, 'tags', c.tags,
          'payrollDay', c.payroll_day, 'photo', c.photo, 'notes', c.notes,
          'creditLimit', c.credit_limit::float8, 'blacklisted', c.blacklisted,
          'blacklistReason', c.blacklist_reason, 'createdById', c.created_by,
          'active', c.active, 'createdAt', c.created_at, 'updatedAt', c.updated_at
        ) AS client,
        jsonb_build_object(
          'id', lp.id, 'name', lp.name, 'interestType', lp.interest_type::text,
          'interestRate', lp.interest_rate::float8, 'interestFrequency', lp.interest_frequency::text,
          'paymentFrequency', lp.payment_frequency::text, 'maxAmount', lp.max_amount::float8,
          'minAmount', lp.min_amount::float8, 'maxTerm', lp.max_term,
          'latePenaltyType', lp.late_penalty_type, 'latePenaltyValue', lp.late_penalty_value::float8,
          'active', lp.active, 'createdAt', lp.created_at, 'updatedAt', lp.updated_at
        ) AS product,
        jsonb_build_object('id', u.id, 'name', u.name) AS "createdBy",
        CASE WHEN pf.id IS NULL THEN NULL ELSE jsonb_build_object(
          'id', pf.id, 'name', pf.name, 'description', pf.description,
          'defaultPaymentMethod', pf.default_payment_method
        ) END AS portfolio,
        COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'id', ps.id, 'loanId', ps.loan_id, 'dueDate', ps.due_date,
          'amount', ps.amount::float8, 'principalPart', ps.principal_part::float8,
          'interestPart', ps.interest_part::float8, 'balanceAfter', ps.balance_after::float8,
          'status', ps.status::text, 'paidDate', ps.paid_date, 'paidAmount', ps."paidAmount"::float8,
          'createdAt', ps.created_at, 'updatedAt', ps.updated_at
        ) ORDER BY ps.due_date ASC) FROM payment_schedule ps WHERE ps.loan_id = l.id), '[]'::jsonb) AS schedule,
        COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'id', lf.id, 'loanId', lf.loan_id, 'scheduleId', lf.schedule_id,
          'amount', lf.amount::float8, 'calculatedDate', lf.calculated_date,
          'paid', lf.paid, 'paidAmount', lf.paid_amount::float8, 'createdAt', lf.created_at
        ) ORDER BY lf.calculated_date DESC) FROM late_fees lf WHERE lf.loan_id = l.id), '[]'::jsonb) AS "lateFees",
        COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'id', p.id, 'loanId', p.loan_id, 'clientId', p.client_id, 'amount', p.amount::float8,
          'discountAmount', p.discount_amount::float8, 'discountReason', p.discount_reason,
          'paymentDate', p.payment_date, 'paymentMethod', p.payment_method, 'reference', p.reference,
          'notes', p.notes, 'affectsBalance', p.affects_balance, 'accountId', p.account_id,
          'latitude', p.latitude, 'longitude', p.longitude, 'receivedById', p.received_by,
          'createdAt', p.created_at, 'receivedBy', jsonb_build_object('id', ru.id, 'name', ru.name),
          'allocations', COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'id', pa.id, 'paymentId', pa.payment_id, 'scheduleId', pa.schedule_id,
            'amount', pa.amount::float8, 'type', pa.type::text
          )) FROM payment_allocations pa WHERE pa.payment_id = p.id), '[]'::jsonb)
        ) ORDER BY p.payment_date DESC) FROM payments p JOIN users ru ON ru.id = p.received_by
          WHERE p.loan_id = l.id), '[]'::jsonb) AS payments,
        COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'id', m.id, 'loanId', m.loan_id, 'amount', m.amount::float8,
          'effectiveDate', m.effective_date, 'notes', m.notes, 'createdById', m.created_by,
          'createdAt', m.created_at, 'createdBy', jsonb_build_object('id', mu.id, 'name', mu.name)
        ) ORDER BY m.effective_date DESC) FROM loan_capital_movements m JOIN users mu ON mu.id = m.created_by
          WHERE m.loan_id = l.id), '[]'::jsonb) AS "capitalMovements",
        COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'id', ci.id, 'loanId', ci.loan_id, 'clientId', ci.client_id,
          'channel', ci.channel::text, 'result', ci.result::text, 'notes', ci.notes,
          'nextFollowUpDate', ci.next_follow_up_date, 'nextFollowUpTime', ci.next_follow_up_time,
          'createdById', ci.created_by, 'createdAt', ci.created_at,
          'createdBy', jsonb_build_object('id', ciu.id, 'name', ciu.name),
          'promise', CASE WHEN pp.id IS NULL THEN NULL ELSE jsonb_build_object(
            'id', pp.id, 'interactionId', pp.interaction_id, 'loanId', pp.loan_id,
            'clientId', pp.client_id, 'amount', pp.amount::float8,
            'fulfilledAmount', pp.fulfilled_amount::float8, 'dueDate', pp.due_date,
            'status', pp.status::text, 'createdById', pp.created_by,
            'createdAt', pp.created_at, 'updatedAt', pp.updated_at) END,
          'followUpTask', CASE WHEN t.id IS NULL THEN NULL ELSE jsonb_build_object(
            'id', t.id, 'title', t.title, 'description', t.description, 'dueDate', t.due_date,
            'time', t.time, 'priority', t.priority::text, 'category', t.category,
            'status', t.status::text, 'createdById', t.created_by, 'assignedToId', t.assigned_to,
            'clientId', t.client_id, 'loanId', t.loan_id,
            'collectionInteractionId', t.collection_interaction_id,
            'createdAt', t.created_at, 'updatedAt', t.updated_at) END
        ) ORDER BY ci.created_at DESC) FROM collection_interactions ci
          JOIN users ciu ON ciu.id = ci.created_by
          LEFT JOIN payment_promises pp ON pp.interaction_id = ci.id
          LEFT JOIN tasks t ON t.collection_interaction_id = ci.id
          WHERE ci.loan_id = l.id), '[]'::jsonb) AS "collectionInteractions",
        COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'id', lc.id, 'loanId', lc.loan_id, 'type', lc.type::text,
          'description', lc.description, 'identifier', lc.identifier,
          'estimatedValue', lc.estimated_value::float8, 'notes', lc.notes, 'createdAt', lc.created_at
        ) ORDER BY lc.created_at DESC) FROM loan_collaterals lc WHERE lc.loan_id = l.id), '[]'::jsonb) AS collaterals,
        (SELECT jsonb_build_object('id', lr.id, 'loanId', lr.loan_id,
          'receiptNumber', lr.receipt_number, 'snapshot', lr.snapshot,
          'generatedById', lr.generated_by, 'createdAt', lr.created_at)
          FROM loan_receipts lr WHERE lr.loan_id = l.id LIMIT 1) AS receipt
      FROM loans l
      JOIN clients c ON c.id = l.client_id
      JOIN loan_products lp ON lp.id = l.product_id
      JOIN users u ON u.id = l.created_by
      LEFT JOIN portfolios pf ON pf.id = l.portfolio_id
      WHERE l.id = ${id}
      LIMIT 1
    `;
    if (!row) return null;
    if (!row.visible) throw new ForbiddenException('You cannot access this loan');
    const dateKeys = new Set([
      'birthDate',
      'createdAt',
      'updatedAt',
      'startDate',
      'endDate',
      'writtenOffAt',
      'dueDate',
      'paidDate',
      'calculatedDate',
      'paymentDate',
      'effectiveDate',
      'nextFollowUpDate',
    ]);
    const hydrateDates = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.map(hydrateDates);
      if (!value || typeof value !== 'object' || value instanceof Date) return value;
      const result: Record<string, unknown> = {};
      for (const [key, nested] of Object.entries(value)) {
        result[key] =
          dateKeys.has(key) && nested != null ? new Date(String(nested)) : hydrateDates(nested);
      }
      return result;
    };
    const { visible: _visible, ...loan } = row;
    void _visible;
    return hydrateDates(loan) as DirectLoanDetail;
  }

  private async enrichReceiptSnapshot<T extends { loanId: string; snapshot: unknown }>(
    db: Pick<Prisma.TransactionClient, 'loan'>,
    receipt: T,
  ): Promise<T> {
    const snapshot =
      receipt.snapshot && typeof receipt.snapshot === 'object' && !Array.isArray(receipt.snapshot)
        ? (receipt.snapshot as Record<string, unknown>)
        : null;
    const loanSnapshot =
      snapshot?.loan && typeof snapshot.loan === 'object' && !Array.isArray(snapshot.loan)
        ? (snapshot.loan as Record<string, unknown>)
        : null;

    if (!snapshot || !loanSnapshot || loanSnapshot.installmentAmount != null) {
      return receipt;
    }

    const loan = await db.loan.findUnique({
      where: { id: receipt.loanId },
      select: {
        interestType: true,
        term: true,
        totalAmount: true,
        schedule: {
          orderBy: { dueDate: 'asc' },
          take: 2,
          select: { amount: true, principalPart: true },
        },
      },
    });
    if (!loan) return receipt;

    const installmentAmount = resolveReceiptInstallmentAmount(loan);
    return {
      ...receipt,
      snapshot: {
        ...snapshot,
        loan: {
          ...loanSnapshot,
          installmentAmount,
          interestType: loanSnapshot.interestType ?? loan.interestType,
        },
      },
    };
  }

  private async createReceipt(tx: Prisma.TransactionClient, loanId: string, userId: string) {
    const existing = await tx.loanReceipt.findUnique({ where: { loanId } });
    if (existing) return this.enrichReceiptSnapshot(tx, existing);

    const [loan, settings] = await Promise.all([
      tx.loan.findUnique({
        where: { id: loanId },
        include: {
          client: true,
          product: true,
          createdBy: { select: { name: true } },
          schedule: { orderBy: { dueDate: 'asc' }, take: 2 },
        },
      }),
      tx.systemSettings.findUnique({ where: { id: 1 } }),
    ]);
    if (!loan) throw new NotFoundException('Loan not found');

    const issuedAt = new Date();
    const snapshot = {
      company: {
        name: settings?.companyName ?? 'Inversiones Willians Marte',
        taxId: settings?.companyTaxId ?? null,
        email: settings?.companyEmail ?? null,
        phone: settings?.companyPhone ?? null,
        address: settings?.companyAddress ?? null,
      },
      client: {
        id: loan.client.id,
        name: `${loan.client.firstName} ${loan.client.lastName}`.trim(),
        identification: loan.client.identification ?? null,
      },
      loan: {
        id: loan.id,
        number: loan.loanNumber,
        product: loan.product.name,
        operationType: loan.operationType,
        principal: Number(loan.principal),
        disbursedAmount: Number(loan.disbursedAmount ?? loan.principal),
        paymentFrequency: loan.paymentFreq,
        term: loan.term,
        firstPaymentDate: loan.schedule[0]?.dueDate.toISOString() ?? null,
        installmentAmount: resolveReceiptInstallmentAmount(loan),
        interestType: loan.interestType,
        purpose: loan.notes ?? null,
        createdAt: loan.createdAt.toISOString(),
      },
      issuance: {
        receiptNumber: loan.loanNumber,
        issuedAt: issuedAt.toISOString(),
        generatedBy: loan.createdBy.name,
      },
    };

    return tx.loanReceipt.create({
      data: {
        loanId,
        receiptNumber: loan.loanNumber,
        snapshot,
        generatedById: userId,
        createdAt: issuedAt,
      },
    });
  }

  private async loadHolidays(db: Prisma.TransactionClient): Promise<string[]> {
    const settingsClient = (
      db as unknown as {
        systemSettings?: {
          findUnique?: (args: unknown) => Promise<{ holidays?: unknown } | null>;
        };
      }
    ).systemSettings;
    if (!settingsClient?.findUnique) return [];
    const settings = await settingsClient.findUnique({
      where: { id: 1 },
      select: { holidays: true },
    });
    const raw = settings?.holidays;
    if (!Array.isArray(raw)) return [];

    const holidays: string[] = [];
    for (const entry of raw) {
      if (typeof entry === 'string') {
        const normalized = entry.trim().slice(0, 10);
        if (normalized) holidays.push(normalized);
      } else if (entry && typeof entry === 'object' && 'date' in entry) {
        const value = (entry as { date?: unknown }).date;
        if (typeof value === 'string') {
          const normalized = value.trim().slice(0, 10);
          if (normalized) holidays.push(normalized);
        }
      }
    }
    return holidays;
  }

  async create(
    dto: CreateLoanDto,
    userId: string,
    options?: { isAdmin?: boolean; canOverrideCreditLimit?: boolean },
  ) {
    return runLoanTransaction(async (tx) => {
      const product = await tx.loanProduct.findUnique({ where: { id: dto.productId } });
      if (!product || !product.active) throw new NotFoundException('Loan product not found');

      const client = await tx.client.findUnique({ where: { id: dto.clientId } });
      if (!client || !client.active) throw new NotFoundException('Client not found');

      if (client.blacklisted === true) {
        throw new BadRequestException(
          client.blacklistReason
            ? 'Cliente bloqueado en lista negra: ' + client.blacklistReason
            : 'Este cliente está bloqueado en lista negra y no puede recibir préstamos',
        );
      }

      if (
        client.creditLimit != null &&
        !(dto.overrideCreditLimit && (options?.isAdmin || options?.canOverrideCreditLimit))
      ) {
        const limit = Number(client.creditLimit);
        if (Number.isFinite(limit)) {
          const aggregate = tx.loan.aggregate
            ? await tx.loan.aggregate({
                where: {
                  clientId: dto.clientId,
                  status: { in: ['ACTIVE', 'OVERDUE'] },
                },
                _sum: { balance: true },
              })
            : { _sum: { balance: 0 } };
          const currentActive = Number(aggregate?._sum?.balance ?? 0);
          const requestedPrincipal = roundMoney(dto.principal);
          if (currentActive + requestedPrincipal > limit) {
            throw new BadRequestException(
              `El límite de crédito del cliente es RD$${limit.toFixed(2)} y el balance activo (RD$${currentActive.toFixed(2)}) más el monto solicitado (RD$${requestedPrincipal.toFixed(2)}) lo excede`,
            );
          }
        }
      }

      const closingFeeAmount =
        dto.closingFeeAmount !== undefined
          ? roundMoney(dto.closingFeeAmount)
          : dto.closingFeeRate
            ? roundMoney(dto.principal * (dto.closingFeeRate / 100))
            : 0;
      if (closingFeeAmount >= dto.principal) {
        throw new BadRequestException(
          'Los gastos de cierre no pueden superar el monto del préstamo',
        );
      }
      const skipNonWorkingDays = dto.skipNonWorkingDays === true;
      const holidays = skipNonWorkingDays ? await this.loadHolidays(tx) : [];

      if (dto.term > (product.maxTerm ?? Infinity)) {
        throw new BadRequestException(`Term exceeds maximum of ${product.maxTerm}`);
      }

      if (product.minAmount != null && dto.principal < Number(product.minAmount)) {
        throw new BadRequestException(`Principal is below minimum of ${Number(product.minAmount)}`);
      }
      if (product.maxAmount != null && dto.principal > Number(product.maxAmount)) {
        throw new BadRequestException(`Principal exceeds maximum of ${Number(product.maxAmount)}`);
      }

      const operationType = dto.operationType ?? 'NORMAL';
      const sourceLoanIds = dto.sourceLoanIds ?? [];
      if ((operationType === 'NORMAL') !== (sourceLoanIds.length === 0)) {
        throw new BadRequestException('Replacement loans require source loans');
      }

      const settlementDate = new Date(
        `${new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' })}T00:00:00.000Z`,
      );
      const sourceLoans = sourceLoanIds.length
        ? await tx.loan.findMany({
            where: { id: { in: sourceLoanIds } },
            include: {
              schedule: { orderBy: { dueDate: 'asc' } },
              lateFees: true,
              payments: { include: { allocations: true } },
              capitalMovements: { orderBy: { effectiveDate: 'asc' } },
            },
          })
        : [];

      if (
        sourceLoans.length !== sourceLoanIds.length ||
        sourceLoans.some(
          (loan) => loan.clientId !== dto.clientId || !['ACTIVE', 'OVERDUE'].includes(loan.status),
        )
      ) {
        throw new BadRequestException('Source loans must be active loans from this client');
      }

      const settlements = sourceLoans.map((loan) => ({
        loan,
        amount: this.payoff.quote(loan, settlementDate).totalToPay,
      }));
      const settlementTotal = settlements.reduce((sum, item) => sum + item.amount, 0);
      const principalCents = moneyToCents(dto.principal);
      const settlementCents = moneyToCents(settlementTotal);
      if (operationType === 'REFINANCE' && principalCents !== settlementCents) {
        throw new BadRequestException('Refinancing amount must equal the settled balance');
      }
      if (operationType === 'REENGAGEMENT' && principalCents <= settlementCents) {
        throw new BadRequestException('Re-engagement amount must exceed the settled balance');
      }

      const interestType = dto.amortizationType ?? product.interestType;
      const paymentFrequency = dto.paymentFrequency ?? product.paymentFrequency;
      // Persist the same annual percentage consumed by every financial calculator.
      const interestRate =
        dto.interestRate == null
          ? Number(product.interestRate)
          : annualizedManualRate(dto.interestRate, paymentFrequency);
      const schedule = this.amortization.calculate({
        principal: dto.principal,
        interestRate,
        interestType,
        paymentFrequency,
        term: dto.term,
        startDate: new Date(dto.startDate),
        firstPaymentDate: dto.firstPaymentDate ? new Date(dto.firstPaymentDate) : undefined,
        prorateFirstPeriodInterest: dto.prorateFirstPeriodInterest,
        customPayment: dto.customPayment,
        ...(skipNonWorkingDays ? { skipNonWorkingDays: true, holidays } : {}),
      });
      if (skipNonWorkingDays && interestType === 'INDEFINITE' && schedule[0]) {
        schedule[0] = {
          ...schedule[0],
          dueDate: adjustToNextWorkingDay(schedule[0].dueDate, holidays),
        };
      }
      const paidInstallments = dto.paidInstallments ?? 0;
      const paidLateFee = dto.paidLateFee ?? 0;
      if (paidInstallments > schedule.length) {
        throw new BadRequestException('Paid installments exceed the loan term');
      }
      if (paidLateFee > 0 && paidInstallments === 0) {
        throw new BadRequestException('A paid late fee requires at least one paid installment');
      }
      const totalAmount = schedule.reduce((sum, row) => sum + row.amount, 0);
      const initiallyPaidAmount = schedule
        .slice(0, paidInstallments)
        .reduce((sum, row) => sum + row.amount, 0);
      const lastRow = schedule[schedule.length - 1];
      const balance =
        interestType === 'INDEFINITE'
          ? dto.principal
          : Math.round((totalAmount - initiallyPaidAmount) * 100) / 100;
      const disbursedAmount =
        operationType === 'NORMAL'
          ? roundMoney(dto.principal - closingFeeAmount)
          : (principalCents - settlementCents) / 100;

      const portfolio = dto.portfolioId
        ? await tx.portfolio.findUnique({
            where: { id: dto.portfolioId },
            select: { name: true, description: true },
          })
        : null;
      const noLateFee = isNoLateFeePortfolio(portfolio);

      const loan = await tx.loan.create({
        data: {
          clientId: dto.clientId,
          productId: dto.productId,
          principal: dto.principal,
          interestRate,
          interestType,
          totalAmount: Math.round(totalAmount * 100) / 100,
          paymentFreq: paymentFrequency,
          term: dto.term,
          startDate: new Date(dto.startDate),
          endDate: interestType === 'INDEFINITE' ? null : (lastRow?.dueDate ?? null),
          balance,
          status:
            interestType !== 'INDEFINITE' && paidInstallments === schedule.length
              ? 'PAID'
              : 'ACTIVE',
          notes: dto.notes,
          portfolioId: dto.portfolioId ?? null,
          createdById: userId,
          operationType,
          disbursedAmount,
          closingFeeAmount,
          closingFeeRate: dto.closingFeeRate ?? null,
          skipNonWorkingDays,
          guarantorName: dto.guarantorName ?? null,
          guarantorIdentification: dto.guarantorIdentification ?? null,
          guarantorPhone: dto.guarantorPhone ?? null,
          guarantorRelation: dto.guarantorRelation ?? null,
          lateFeeEnabled: noLateFee ? false : (dto.lateFeeEnabled ?? false),
          lateFeeMode: dto.lateFeeMode ?? 'PER_INSTALLMENT',
          lateFeeCalculation: dto.lateFeeCalculation ?? 'PERCENTAGE',
          lateFeeValue: dto.lateFeeValue ?? 5,
          lateFeeGraceDays: dto.lateFeeGraceDays ?? 5,
          schedule: {
            create: schedule.map((row, index) => ({
              dueDate: row.dueDate,
              amount: row.amount,
              principalPart: row.principalPart,
              interestPart: row.interestPart,
              balanceAfter: row.balanceAfter,
              status: index < paidInstallments ? 'PAID' : 'PENDING',
              paidDate: index < paidInstallments ? row.dueDate : null,
              paidAmount: index < paidInstallments ? row.amount : null,
            })),
          },
        },
        include: {
          client: true,
          product: true,
          schedule: { orderBy: { dueDate: 'asc' } },
        },
      });

      if (dto.collaterals?.length) {
        await tx.loanCollateral.createMany({
          data: dto.collaterals.map((collateral) => ({
            loanId: loan.id,
            type: collateral.type,
            description: collateral.description,
            identifier: collateral.identifier ?? null,
            estimatedValue: collateral.estimatedValue ?? null,
            notes: collateral.notes ?? null,
          })),
        });
      }

      for (const [index, paidSchedule] of (paidInstallments
        ? loan.schedule.slice(0, paidInstallments)
        : []
      ).entries()) {
        const lateFee = index === paidInstallments - 1 ? paidLateFee : 0;
        await tx.payment.create({
          data: {
            loanId: loan.id,
            clientId: dto.clientId,
            amount: Number(paidSchedule.amount) + lateFee,
            paymentDate: paidSchedule.dueDate,
            receivedById: userId,
            notes: 'Pago histórico registrado con el préstamo',
            allocations: {
              create: [
                {
                  scheduleId: paidSchedule.id,
                  amount: paidSchedule.interestPart,
                  type: 'INTEREST' as const,
                },
                {
                  scheduleId: paidSchedule.id,
                  amount: paidSchedule.principalPart,
                  type: 'PRINCIPAL' as const,
                },
                ...(lateFee
                  ? [
                      {
                        scheduleId: paidSchedule.id,
                        amount: lateFee,
                        type: 'PENALTY' as const,
                      },
                    ]
                  : []),
              ].filter((allocation) => Number(allocation.amount) > 0),
            },
          },
        });
        if (lateFee) {
          await tx.lateFee.create({
            data: {
              loanId: loan.id,
              scheduleId: paidSchedule.id,
              amount: lateFee,
              calculatedDate: paidSchedule.dueDate,
              paid: true,
              paidAmount: lateFee,
            },
          });
        }
      }

      if (settlements.length) {
        await tx.loanReplacement.createMany({
          data: settlements.map(({ loan: source, amount }) => ({
            newLoanId: loan.id,
            sourceLoanId: source.id,
            settlementAmount: amount,
          })),
        });
        await tx.loan.updateMany({
          where: { id: { in: sourceLoanIds } },
          data: { status: 'RESTRUCTURED', balance: 0 },
        });
        await tx.paymentSchedule.updateMany({
          where: { loanId: { in: sourceLoanIds }, status: { not: 'PAID' } },
          data: { status: 'CANCELLED' },
        });
        await tx.paymentPromise.updateMany({
          where: {
            loanId: { in: sourceLoanIds },
            status: { in: ['PENDING', 'PARTIAL', 'BROKEN'] },
          },
          data: { status: 'CANCELLED' },
        });
        await tx.lateFee.updateMany({
          where: { loanId: { in: sourceLoanIds }, paid: false },
          data: { paid: true },
        });
      }

      await tx.auditLog.create({
        data: {
          userId,
          action: 'LOAN_CREATED',
          entityType: 'Loan',
          entityId: loan.id,
          clientId: dto.clientId,
          newValues: {
            loanNumber: loan.loanNumber,
            principal: dto.principal,
            totalAmount: Number(loan.totalAmount),
            productId: dto.productId,
            portfolioId: dto.portfolioId ?? null,
            operationType,
            sourceLoanIds,
            settlementTotal,
            disbursedAmount,
            closingFeeAmount,
            closingFeeRate: dto.closingFeeRate ?? null,
            skipNonWorkingDays,
            guarantorName: dto.guarantorName ?? null,
            guarantorIdentification: dto.guarantorIdentification ?? null,
            guarantorPhone: dto.guarantorPhone ?? null,
            guarantorRelation: dto.guarantorRelation ?? null,
            paidInstallments,
            paidLateFee,
          },
        },
      });

      const receipt = dto.generateReceipt ? await this.createReceipt(tx, loan.id, userId) : null;
      return { ...loan, receipt };
    });
  }

  async findAll(
    scope: PortfolioScope,
    status?: string,
    search?: string,
    take = 50,
    skip = 0,
    sort?: string,
    paymentDay?: string | number,
    portfolioId?: string,
    hasCard?: string | boolean,
  ) {
    const { take: pageSize, skip: offset } = normalizePagination(take, skip);
    const filters: Prisma.Sql[] = [];

    if (!scope.isAdmin && !scope.unrestricted) {
      filters.push(loanScopeSql(scope));
    }

    const graceDays = await getCachedGraceDays();
    const oldestUnpaidDue = Prisma.sql`(
      SELECT MIN(ps.due_date)::date
      FROM payment_schedule ps
      WHERE ps.loan_id = l.id
        AND ps.status NOT IN ('PAID'::"ScheduleStatus", 'CANCELLED'::"ScheduleStatus")
    )`;
    const collectibleLoan = Prisma.sql`l.status NOT IN ('PAID'::"LoanStatus", 'RESTRUCTURED'::"LoanStatus", 'WRITTEN_OFF'::"LoanStatus")`;
    const expiredLoan = Prisma.sql`(
      l.interest_type <> 'INDEFINITE'::"InterestType"
      AND l.balance > 0
      AND l.end_date::date < CURRENT_DATE
    )`;

    if (status === 'PAID') {
      filters.push(Prisma.sql`l.status = 'PAID'::"LoanStatus"`);
    } else if (status === 'EXPIRED') {
      filters.push(Prisma.sql`${collectibleLoan} AND ${expiredLoan}`);
    } else if (status === 'CURRENT') {
      filters.push(
        Prisma.sql`${collectibleLoan}
          AND NOT ${expiredLoan}
          AND (${oldestUnpaidDue} IS NULL OR ${oldestUnpaidDue} > CURRENT_DATE + (${DEFAULT_UPCOMING_WINDOW_DAYS} * INTERVAL '1 day'))`,
      );
    } else if (status === 'UPCOMING') {
      filters.push(
        Prisma.sql`${collectibleLoan}
          AND NOT ${expiredLoan}
          AND ${oldestUnpaidDue} > CURRENT_DATE
          AND ${oldestUnpaidDue} <= CURRENT_DATE + (${DEFAULT_UPCOMING_WINDOW_DAYS} * INTERVAL '1 day')`,
      );
    } else if (status === 'PENDING') {
      filters.push(
        Prisma.sql`${collectibleLoan}
          AND NOT ${expiredLoan}
          AND ${oldestUnpaidDue} <= CURRENT_DATE
          AND ${oldestUnpaidDue} >= CURRENT_DATE - (${graceDays} * INTERVAL '1 day')`,
      );
    } else if (status === 'LATE') {
      filters.push(
        Prisma.sql`${collectibleLoan}
          AND NOT ${expiredLoan}
          AND ${oldestUnpaidDue} < CURRENT_DATE - (${graceDays} * INTERVAL '1 day')`,
      );
    } else if (status === 'AT_RISK') {
      filters.push(
        Prisma.sql`${collectibleLoan}
          AND (${expiredLoan} OR ${oldestUnpaidDue} < CURRENT_DATE - (${graceDays} * INTERVAL '1 day'))`,
      );
    } else if (status) {
      filters.push(
        LOAN_STATUS_VALUES.has(status)
          ? Prisma.sql`l.status = ${status}::"LoanStatus"`
          : Prisma.sql`FALSE`,
      );
    }
    if (search) {
      const tokenSql = buildClientTokenSearchSql(search, {
        includeId: false,
        extraTokenPredicates: (token, pattern) => {
          const predicates = [
            Prisma.sql`l.id ILIKE ${pattern}`,
            Prisma.sql`l.loan_number::text ILIKE ${pattern}`,
            Prisma.sql`lower(COALESCE(l.notes, '')) LIKE ${pattern}`,
            Prisma.sql`lower(COALESCE(pf.name, '')) LIKE ${pattern}`,
            Prisma.sql`EXISTS (SELECT 1 FROM client_cards cc WHERE cc.client_id = c.id AND cc.active = TRUE AND cc.last4 ILIKE ${pattern})`,
          ];
          if (/^#\d+$/.test(token)) {
            predicates.push(Prisma.sql`l.loan_number::text ILIKE ${`%${token.slice(1)}%`}`);
          }
          return predicates;
        },
      });
      if (tokenSql) {
        filters.push(tokenSql);
      }
    }

    const trimmedPortfolioId = portfolioId?.trim();
    if (trimmedPortfolioId) {
      filters.push(
        trimmedPortfolioId === 'NONE'
          ? Prisma.sql`l.portfolio_id IS NULL`
          : Prisma.sql`l.portfolio_id = ${trimmedPortfolioId}`,
      );
    }

    if (hasCard === true || hasCard === 'true' || hasCard === '1') {
      filters.push(
        Prisma.sql`EXISTS (SELECT 1 FROM client_cards cc WHERE cc.client_id = c.id AND cc.active = TRUE)`,
      );
    }

    const raw = typeof paymentDay === 'number' ? String(paymentDay) : paymentDay?.trim();
    if (raw) {
      const day = Number(raw);
      if (!/^\d{1,2}$/.test(raw) || day < 1 || day > 31) {
        filters.push(Prisma.sql`FALSE`);
      } else {
        const firstScheduledDue = Prisma.sql`(
          SELECT MIN(ps.due_date)::date
          FROM payment_schedule ps
          WHERE ps.loan_id = l.id
            AND ps.status <> 'CANCELLED'::"ScheduleStatus"
        )`;
        const refPaymentDate = Prisma.sql`COALESCE(${oldestUnpaidDue}, ${firstScheduledDue}, l.start_date::date)`;
        filters.push(Prisma.sql`(
          EXTRACT(DAY FROM ${refPaymentDate})::int = ${day}
          OR (l.payment_frequency = 'BIWEEKLY'::"PaymentFrequency" AND EXISTS (
            SELECT 1 FROM (
              SELECT ps.due_date FROM payment_schedule ps
              WHERE ps.loan_id = l.id
                AND ps.status <> 'CANCELLED'::"ScheduleStatus"
                AND (
                  ${oldestUnpaidDue} IS NULL
                  OR ps.status <> 'PAID'::"ScheduleStatus"
                )
              ORDER BY ps.due_date ASC
              LIMIT 2
            ) biweekly_due
            WHERE EXTRACT(DAY FROM biweekly_due.due_date)::int = ${day}
          ))
          OR ${
            day >= 29
              ? Prisma.sql`(
                  l.payment_frequency = 'MONTHLY'::"PaymentFrequency"
                  AND EXTRACT(MONTH FROM ${refPaymentDate})::int = 2
                  AND EXTRACT(DAY FROM COALESCE(${firstScheduledDue}, l.start_date::date))::int = ${day}
                )`
              : Prisma.sql`FALSE`
          }
        )`);
      }
    }

    const whereSql =
      filters.length > 0 ? Prisma.sql`WHERE ${Prisma.join(filters, ' AND ')}` : Prisma.empty;
    const orderSql =
      sort === 'urgent'
        ? Prisma.sql`CASE
            WHEN ${collectibleLoan} AND ${expiredLoan} THEN 0
            WHEN ${collectibleLoan} AND ${oldestUnpaidDue} < CURRENT_DATE - (${graceDays} * INTERVAL '1 day') THEN 1
            WHEN ${collectibleLoan} AND ${oldestUnpaidDue} <= CURRENT_DATE THEN 2
            WHEN ${collectibleLoan} AND ${oldestUnpaidDue} <= CURRENT_DATE + (${DEFAULT_UPCOMING_WINDOW_DAYS} * INTERVAL '1 day') THEN 3
            WHEN ${collectibleLoan} THEN 4
            ELSE 5
          END ASC,
          ${oldestUnpaidDue} ASC NULLS LAST,
          l.balance DESC,
          l.created_at DESC`
        : sort === 'oldest'
          ? Prisma.sql`l.created_at ASC`
          : sort === 'amount_desc'
            ? Prisma.sql`l.principal DESC, l.created_at DESC`
            : sort === 'amount_asc'
              ? Prisma.sql`l.principal ASC, l.created_at DESC`
              : Prisma.sql`l.created_at DESC`;
    const [rows, aggregation] = await Promise.all([
      prisma.$queryRaw<LoanListRow[]>`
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
        l.created_at AS "createdAt",
        c.first_name AS "clientFirstName",
        c.last_name AS "clientLastName",
        c.identification AS "clientIdentification",
        EXISTS (SELECT 1 FROM client_cards cc WHERE cc.client_id = c.id AND cc.active = TRUE) AS "clientHasCard",
        c.payroll_day AS "clientPayrollDay",
        p.name AS "productName",
        pf.id AS "portfolioId",
        pf.name AS "portfolioName",
        pf.description AS "portfolioDescription",
        pf.color AS "portfolioColor",
        pf.default_payment_method AS "portfolioDefaultPaymentMethod"
      FROM loans l
      JOIN clients c ON c.id = l.client_id
      JOIN loan_products p ON p.id = l.product_id
      LEFT JOIN portfolios pf ON pf.id = l.portfolio_id
      ${whereSql}
      ORDER BY ${orderSql}
      LIMIT ${pageSize + 1}
      OFFSET ${offset}
    `,
      prisma.$queryRaw<Array<{ count: number; totalPrincipal: number }>>`
        SELECT COUNT(*)::int AS count, COALESCE(SUM(l.principal)::float8, 0) AS "totalPrincipal"
        FROM loans l
        JOIN clients c ON c.id = l.client_id
        LEFT JOIN portfolios pf ON pf.id = l.portfolio_id
        ${whereSql}
      `,
    ]);
    const hasMore = rows.length > pageSize;
    const pageRows = rows.slice(0, pageSize);
    const scheduleSummaries =
      pageRows.length === 0
        ? []
        : await prisma.$queryRaw<LoanScheduleSummaryRow[]>`
            SELECT
              ps.loan_id AS "loanId",
              COUNT(*) FILTER (WHERE ps.status = 'PAID'::"ScheduleStatus")::int AS "paidInstallments",
              COUNT(*)::int AS "totalInstallments",
              COALESCE(SUM(ps.amount)::float8, 0) AS "totalScheduled",
              COALESCE(SUM(COALESCE(ps."paidAmount", 0))::float8, 0) AS "totalPaid",
              MIN(ps.due_date) FILTER (WHERE ps.status <> 'PAID'::"ScheduleStatus") AS "nextPaymentDate"
            FROM payment_schedule ps
            WHERE ps.loan_id IN (${Prisma.join(pageRows.map((row) => row.id))})
              AND ps.status <> 'CANCELLED'::"ScheduleStatus"
            GROUP BY ps.loan_id
          `;
    const schedulesByLoan = new Map(
      scheduleSummaries.map((summary) => [summary.loanId, summary] as const),
    );
    const total = hasMore ? Number(aggregation[0]?.count ?? 0) : offset + pageRows.length;
    const totalPrincipal = Number(aggregation[0]?.totalPrincipal ?? 0);

    return {
      data: pageRows.map((row) => {
        const schedule = schedulesByLoan.get(row.id);
        const paidInstallments = Number(schedule?.paidInstallments ?? 0);
        const totalInstallments = Number(schedule?.totalInstallments ?? 0);
        const totalScheduled = Number(schedule?.totalScheduled ?? 0);
        const totalPaid = Number(schedule?.totalPaid ?? 0);
        const nextPaymentDate = schedule?.nextPaymentDate ?? null;

        return {
          id: row.id,
          paidInstallments,
          totalInstallments,
          paymentProgress:
            totalScheduled > 0
              ? Math.min(100, Math.max(0, Math.round((totalPaid / totalScheduled) * 100)))
              : 0,
          nextPaymentDate,
          loanNumber: row.loanNumber,
          clientId: row.clientId,
          productId: row.productId,
          principal: row.principal,
          interestRate: row.interestRate,
          interestType: row.interestType,
          totalAmount: row.totalAmount,
          paymentFreq: row.paymentFreq,
          term: row.term,
          startDate: row.startDate,
          endDate: row.endDate,
          status: row.status,
          collectionStatus: getLoanCollectionStatus(
            {
              ...row,
              schedule: nextPaymentDate ? [{ dueDate: nextPaymentDate, status: 'PENDING' }] : [],
            },
            graceDays,
          ),
          balance: row.balance,
          notes: row.notes,
          createdAt: row.createdAt,
          client: {
            id: row.clientId,
            firstName: row.clientFirstName,
            lastName: row.clientLastName,
            identification: row.clientIdentification,
            hasCard: Boolean(row.clientHasCard),
            payrollDay: row.clientPayrollDay ?? null,
          },
          product: {
            id: row.productId,
            name: row.productName,
          },
          portfolio: row.portfolioId
            ? {
                id: row.portfolioId,
                name: row.portfolioName ?? '',
                color: row.portfolioColor ?? null,
                defaultPaymentMethod: inferDefaultPaymentMethodForPortfolio({
                  name: row.portfolioName,
                  description: row.portfolioDescription,
                  defaultPaymentMethod: row.portfolioDefaultPaymentMethod,
                }),
              }
            : null,
        };
      }),
      total,
      totalPrincipal,
    };
  }

  async getPortfolioSummary(scope: PortfolioScope) {
    return cachedRead(
      `loans:summary:${scopeCacheKey(scope)}:all=${!!scope.unrestricted}`,
      20_000,
      async () => {
        const graceDays = await getCachedGraceDays();
        const visibilitySql =
          scope.isAdmin || scope.unrestricted
            ? Prisma.empty
            : Prisma.sql`WHERE ${loanScopeSql(scope)}`;
        const rows = await prisma.$queryRaw<LoanPortfolioSummaryRow[]>`
        WITH classified AS (
          SELECT
            l.status::text AS status,
            l.principal,
            l.balance,
            CASE
              WHEN l.status = 'PAID'::"LoanStatus" THEN 'PAID'
              WHEN l.interest_type <> 'INDEFINITE'::"InterestType"
                AND l.balance > 0
                AND l.end_date::date < CURRENT_DATE THEN 'EXPIRED'
              WHEN schedule.oldest_unpaid_due IS NULL
                OR schedule.oldest_unpaid_due > CURRENT_DATE + (${DEFAULT_UPCOMING_WINDOW_DAYS} * INTERVAL '1 day') THEN 'CURRENT'
              WHEN schedule.oldest_unpaid_due > CURRENT_DATE THEN 'UPCOMING'
              WHEN schedule.oldest_unpaid_due < CURRENT_DATE - (${graceDays} * INTERVAL '1 day')
                THEN 'LATE'
              ELSE 'PENDING'
            END AS collection_status
          FROM loans l
          LEFT JOIN LATERAL (
            SELECT MIN(ps.due_date)::date AS oldest_unpaid_due
            FROM payment_schedule ps
            WHERE ps.loan_id = l.id
              AND ps.status NOT IN ('PAID'::"ScheduleStatus", 'CANCELLED'::"ScheduleStatus")
          ) schedule ON TRUE
          ${visibilitySql}
        )
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE collection_status = 'CURRENT')::int AS current,
          COUNT(*) FILTER (WHERE collection_status = 'UPCOMING')::int AS upcoming,
          COUNT(*) FILTER (WHERE collection_status = 'PENDING')::int AS pending,
          COUNT(*) FILTER (WHERE collection_status = 'LATE')::int AS late,
          COUNT(*) FILTER (WHERE collection_status = 'EXPIRED')::int AS expired,
          COUNT(*) FILTER (WHERE collection_status = 'PAID')::int AS paid,
          COUNT(*) FILTER (WHERE status <> 'PAID')::int AS active,
          COALESCE(SUM(principal) FILTER (WHERE status <> 'PAID')::float8, 0) AS principal,
          COALESCE(SUM(balance) FILTER (WHERE status <> 'PAID')::float8, 0) AS balance
        FROM classified
      `;
        const summary = rows[0];
        const counts = {
          'Al día': Number(summary?.current ?? 0),
          Próximos: Number(summary?.upcoming ?? 0),
          Pendientes: Number(summary?.pending ?? 0),
          Atrasados: Number(summary?.late ?? 0),
          Vencidos: Number(summary?.expired ?? 0),
          Pagados: Number(summary?.paid ?? 0),
        };
        const active = Number(summary?.active ?? 0);
        const risk = counts.Atrasados + counts.Vencidos;
        return {
          total: Number(summary?.total ?? 0),
          counts,
          active,
          principal: Number(summary?.principal ?? 0),
          balance: Number(summary?.balance ?? 0),
          risk,
          riskShare: active > 0 ? (risk / active) * 100 : 0,
        };
      },
    );
  }

  private loadVoidedPayments(loanId: string): Promise<VoidedPayment[]> {
    return prisma.$queryRaw<VoidedPayment[]>`
      SELECT a.id, a.entity_id AS "paymentId",
        COALESCE((a.old_values->>'amount')::float8, 0) AS amount,
        a.old_values->>'paymentDate' AS "paymentDate",
        a.old_values->>'paymentMethod' AS "paymentMethod",
        a.old_values->>'reference' AS reference,
        COALESCE(NULLIF(BTRIM(a.new_values->>'reason'), ''), 'Recibo eliminado') AS reason,
        a.created_at AS "voidedAt",
        CASE WHEN u.id IS NULL THEN NULL
          ELSE jsonb_build_object('id', u.id, 'name', u.name) END AS "voidedBy"
      FROM audit_logs a
      LEFT JOIN users u ON u.id = a.user_id
      WHERE a.action = 'PAYMENT_VOIDED' AND a.old_values->>'loanId' = ${loanId}
      ORDER BY a.created_at DESC
      LIMIT 25
    `;
  }

  async findOne(scope: PortfolioScope, id: string) {
    const direct = typeof hasPgPool === 'function' && hasPgPool();
    if (!direct) {
      await assertLoanAccess(scope, id);
    }
    await syncLoanLateFeesMemoized(id);
    const [loan, graceDays, voidedPayments] = await Promise.all([
      direct
        ? this.loadLoanDirect(scope, id)
        : prisma.loan.findUnique({
            where: { id },
            include: {
              client: true,
              product: true,
              portfolio: {
                select: { id: true, name: true, description: true, defaultPaymentMethod: true },
              },
              createdBy: { select: { id: true, name: true } },
              schedule: { orderBy: { dueDate: 'asc' } },
              lateFees: { orderBy: { calculatedDate: 'desc' } },
              payments: {
                include: {
                  allocations: true,
                  receivedBy: { select: { id: true, name: true } },
                },
                orderBy: { paymentDate: 'desc' },
              },
              capitalMovements: {
                include: { createdBy: { select: { id: true, name: true } } },
                orderBy: { effectiveDate: 'desc' },
              },
              collectionInteractions: {
                include: {
                  createdBy: { select: { id: true, name: true } },
                  promise: true,
                  followUpTask: true,
                },
                orderBy: { createdAt: 'desc' },
              },
              collaterals: { orderBy: { createdAt: 'desc' } },
              receipt: true,
            },
          }),
      getCachedGraceDays(),
      this.loadVoidedPayments(id),
    ]);
    if (!loan) throw new NotFoundException('Loan not found');
    const normalizedLoan = {
      ...loan,
      voidedPayments,
      portfolio: loan.portfolio
        ? {
            id: loan.portfolio.id,
            name: loan.portfolio.name,
            defaultPaymentMethod: inferDefaultPaymentMethodForPortfolio(loan.portfolio),
          }
        : null,
      closingFeeAmount: Number(loan.closingFeeAmount ?? 0),
      closingFeeRate: loan.closingFeeRate == null ? null : Number(loan.closingFeeRate),
    };
    if (
      loan.status === 'ACTIVE' &&
      loan.interestType === 'INDEFINITE' &&
      !loan.schedule.some(
        (schedule) =>
          schedule.status === 'PENDING' ||
          schedule.status === 'PARTIAL' ||
          schedule.status === 'OVERDUE',
      )
    ) {
      const lastDueDate = loan.schedule.at(-1)?.dueDate ?? loan.startDate;
      const dueDate = addPaymentInterval(lastDueDate, loan.paymentFreq);
      const amount = calculateIndefiniteInterest(
        loan.principal,
        loan.interestRate,
        loan.paymentFreq,
      );
      const repair = async (db: Prisma.TransactionClient) => {
        const nextSchedule = await db.paymentSchedule.upsert({
          where: { loanId_dueDate: { loanId: loan.id, dueDate } },
          update: {},
          create: {
            loanId: loan.id,
            dueDate,
            amount,
            principalPart: 0,
            interestPart: amount,
            balanceAfter: loan.principal,
          },
        });
        await db.loan.update({
          where: { id: loan.id },
          data: { totalAmount: amount },
        });
        return nextSchedule;
      };
      const nextSchedule = await (direct ? runLoanTransaction(repair) : repair(prisma));
      const schedule = [...loan.schedule, nextSchedule].sort(
        (left, right) => left.dueDate.getTime() - right.dueDate.getTime(),
      );
      return {
        ...normalizedLoan,
        totalAmount: amount,
        schedule,
        graceDays,
        collectionStatus: getLoanCollectionStatus({ ...loan, schedule }, graceDays),
      };
    }
    return {
      ...normalizedLoan,
      graceDays,
      collectionStatus: getLoanCollectionStatus(loan, graceDays),
    };
  }

  async getReceipt(scope: PortfolioScope, id: string) {
    await assertLoanAccess(scope, id);
    const receipt =
      typeof hasPgPool === 'function' && hasPgPool()
        ? ((
            await prisma.$queryRaw<
              Array<{
                id: string;
                loanId: string;
                receiptNumber: number;
                snapshot: Prisma.JsonValue;
                generatedById: string;
                createdAt: Date;
              }>
            >`
              SELECT id,
                     loan_id AS "loanId",
                     receipt_number AS "receiptNumber",
                     snapshot,
                     generated_by AS "generatedById",
                     created_at AS "createdAt"
              FROM loan_receipts
              WHERE loan_id = ${id}
              LIMIT 1
            `
          )[0] ?? null)
        : await prisma.loanReceipt.findUnique({ where: { loanId: id } });
    if (!receipt) throw new NotFoundException('Loan receipt not found');
    return this.enrichReceiptSnapshot(loanDatabase(), receipt);
  }

  async ensureReceipt(scope: PortfolioScope, id: string, userId: string) {
    await assertLoanAccess(scope, id);
    return runLoanTransaction((tx) => this.createReceipt(tx, id, userId));
  }

  async addCapital(scope: PortfolioScope, id: string, dto: AddLoanCapitalDto, userId: string) {
    await assertLoanAccess(scope, id);
    const movement = await runLoanTransaction(async (tx) => {
      const loan = await tx.loan.findUnique({
        where: { id },
        include: {
          schedule: { orderBy: { dueDate: 'asc' } },
          capitalMovements: { orderBy: { effectiveDate: 'asc' } },
        },
      });
      if (!loan) throw new NotFoundException('Loan not found');
      if (!['ACTIVE', 'OVERDUE'].includes(loan.status)) {
        throw new BadRequestException('Loan is not active');
      }
      if (loan.interestType !== 'INDEFINITE') {
        throw new BadRequestException('Capital additions are only enabled for indefinite loans');
      }

      const effectiveDate = new Date(dto.effectiveDate);
      if (utcDay(effectiveDate) < utcDay(loan.startDate)) {
        throw new BadRequestException(
          'La fecha de adición de capital no puede ser anterior a la fecha de inicio del préstamo',
        );
      }
      const previousPrincipal = Number(loan.principal);
      const previousInstallment = calculateIndefiniteInterest(
        previousPrincipal,
        loan.interestRate,
        loan.paymentFreq,
      );
      const movement = await tx.loanCapitalMovement.create({
        include: { createdBy: { select: { id: true, name: true } } },
        data: {
          loanId: id,
          amount: dto.amount,
          effectiveDate,
          notes: dto.notes,
          createdById: userId,
        },
      });
      const updatedLoan = await tx.loan.update({
        where: { id },
        data: {
          principal: { increment: dto.amount },
          balance: { increment: dto.amount },
        },
        select: { principal: true, balance: true },
      });
      const principal = Number(updatedLoan.principal);
      const balance = Number(updatedLoan.balance);
      const capitalMovements = [...loan.capitalMovements, { amount: dto.amount, effectiveDate }];
      const unpaidSchedules = loan.schedule.filter((schedule) =>
        ['PENDING', 'PARTIAL', 'OVERDUE'].includes(schedule.status),
      );
      const affectedUnpaid = unpaidSchedules.filter(
        (schedule) => utcDay(schedule.dueDate) > utcDay(effectiveDate),
      );
      const preservedUnpaidCount = unpaidSchedules.length - affectedUnpaid.length;
      let firstAffectedDueDate: Date;
      for (const schedule of affectedUnpaid) {
        const scheduleIndex = loan.schedule.indexOf(schedule);
        const periodStart = loan.schedule[scheduleIndex - 1]?.dueDate ?? loan.startDate;
        const amount = calculateProratedIndefiniteInterest({
          currentPrincipal: principal,
          annualRate: loan.interestRate,
          frequency: loan.paymentFreq,
          periodStart,
          periodEnd: schedule.dueDate,
          capitalMovements,
        });
        await tx.paymentSchedule.update({
          where: { id: schedule.id },
          data: { amount, interestPart: amount, balanceAfter: principal },
        });
      }
      if (affectedUnpaid.length > 0) {
        firstAffectedDueDate = affectedUnpaid[0].dueDate;
      } else {
        let periodStart = loan.schedule.at(-1)?.dueDate ?? loan.startDate;
        let nextDueDate = addPaymentInterval(periodStart, loan.paymentFreq);
        while (utcDay(nextDueDate) <= utcDay(effectiveDate)) {
          periodStart = nextDueDate;
          nextDueDate = addPaymentInterval(periodStart, loan.paymentFreq);
        }
        const nextAmount = calculateProratedIndefiniteInterest({
          currentPrincipal: principal,
          annualRate: loan.interestRate,
          frequency: loan.paymentFreq,
          periodStart,
          periodEnd: nextDueDate,
          capitalMovements,
        });
        const scheduleData = {
          amount: nextAmount,
          principalPart: 0,
          interestPart: nextAmount,
          balanceAfter: principal,
        };
        await tx.paymentSchedule.upsert({
          where: { loanId_dueDate: { loanId: id, dueDate: nextDueDate } },
          update: scheduleData,
          create: { loanId: id, dueDate: nextDueDate, ...scheduleData },
        });
        firstAffectedDueDate = nextDueDate;
      }
      const newInstallment = calculateIndefiniteInterest(
        principal,
        loan.interestRate,
        loan.paymentFreq,
      );
      await tx.loan.update({
        where: { id },
        data: { totalAmount: newInstallment },
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'LOAN_CAPITAL_ADDED',
          entityType: 'Loan',
          entityId: id,
          clientId: loan.clientId,
          oldValues: { principal: principal - dto.amount, balance: balance - dto.amount },
          newValues: {
            amount: dto.amount,
            effectiveDate: dto.effectiveDate,
            principal,
            balance,
            notes: dto.notes ?? null,
          },
        },
      });
      return {
        ...movement,
        createdBy: movement?.createdBy ?? null,
        movementNumber: loan.capitalMovements.length + 1,
        previousPrincipal,
        newPrincipal: principal,
        previousInstallment,
        newInstallment,
        preservedUnpaidCount,
        nextAffectedDueDate: firstAffectedDueDate.toISOString(),
      };
    });
    invalidateLoanLateFeeSyncMemo(id);
    invalidateReadCaches();
    return movement;
  }

  async addCollateral(
    scope: PortfolioScope,
    loanId: string,
    dto: CreateLoanCollateralDto,
    userId: string,
  ) {
    await assertLoanAccess(scope, loanId);
    const collateral = await runLoanTransaction(async (tx) => {
      const loan = await tx.loan.findUnique({
        where: { id: loanId },
        select: { id: true, clientId: true },
      });
      if (!loan) throw new NotFoundException('Loan not found');

      const created = await tx.loanCollateral.create({
        data: {
          loanId,
          type: dto.type,
          description: dto.description,
          identifier: dto.identifier ?? null,
          estimatedValue: dto.estimatedValue ?? null,
          notes: dto.notes ?? null,
        },
      });
      await tx.auditLog?.create({
        data: {
          userId,
          action: 'LOAN_COLLATERAL_ADDED',
          entityType: 'Loan',
          entityId: loanId,
          clientId: loan.clientId,
          newValues: {
            collateralId: created.id,
            type: dto.type,
            description: dto.description,
            identifier: dto.identifier ?? null,
            estimatedValue: dto.estimatedValue ?? null,
          },
        },
      });
      return created;
    });
    invalidateLoanLateFeeSyncMemo(loanId);
    invalidateReadCaches();
    return collateral;
  }

  async removeCollateral(
    scope: PortfolioScope,
    loanId: string,
    collateralId: string,
    userId: string,
  ) {
    await assertLoanAccess(scope, loanId);
    const result = await runLoanTransaction(async (tx) => {
      const loan = await tx.loan.findUnique({
        where: { id: loanId },
        select: { id: true, clientId: true },
      });
      if (!loan) throw new NotFoundException('Loan not found');
      const collateral = await tx.loanCollateral.findUnique({ where: { id: collateralId } });
      if (!collateral || collateral.loanId !== loanId) {
        throw new NotFoundException('Collateral not found');
      }
      await tx.loanCollateral.delete({ where: { id: collateralId } });
      await tx.auditLog?.create({
        data: {
          userId,
          action: 'LOAN_COLLATERAL_REMOVED',
          entityType: 'Loan',
          entityId: loanId,
          clientId: loan.clientId,
          oldValues: {
            collateralId: collateral.id,
            type: collateral.type,
            description: collateral.description,
            identifier: collateral.identifier ?? null,
            estimatedValue:
              collateral.estimatedValue != null ? Number(collateral.estimatedValue) : null,
          },
        },
      });
      return { deleted: true };
    });
    invalidateLoanLateFeeSyncMemo(loanId);
    invalidateReadCaches();
    return result;
  }

  async writeOff(scope: PortfolioScope, loanId: string, reason: string, userId: string) {
    await assertLoanAccess(scope, loanId);
    const trimmedReason = (reason ?? '').trim();
    if (!trimmedReason) {
      throw new BadRequestException('El motivo de castigo es requerido');
    }
    const updated = await runLoanTransaction(async (tx) => {
      const loan = await tx.loan.findUnique({
        where: { id: loanId },
        select: { id: true, clientId: true, status: true },
      });
      if (!loan) throw new NotFoundException('Loan not found');
      if (loan.status === 'PAID') {
        throw new BadRequestException('No se puede castigar un préstamo ya pagado');
      }
      if (loan.status === 'WRITTEN_OFF') {
        throw new BadRequestException('Este préstamo ya está castigado');
      }

      const writtenOffAt = new Date();
      const result = await tx.loan.update({
        where: { id: loanId },
        data: {
          status: 'WRITTEN_OFF',
          writtenOffAt,
          writtenOffReason: trimmedReason,
        },
      });
      await tx.auditLog.create({
        data: {
          userId,
          action: 'LOAN_WRITTEN_OFF',
          entityType: 'Loan',
          entityId: loanId,
          clientId: loan.clientId,
          oldValues: { status: loan.status },
          newValues: {
            status: 'WRITTEN_OFF',
            writtenOffAt: writtenOffAt.toISOString(),
            writtenOffReason: trimmedReason,
          },
        },
      });
      return result;
    });
    invalidateLoanLateFeeSyncMemo(loanId);
    invalidateReadCaches();
    return updated;
  }

  async restoreWriteOff(scope: PortfolioScope, loanId: string, userId: string) {
    await assertLoanAccess(scope, loanId);
    const updated = await runLoanTransaction(async (tx) => {
      const loan = await tx.loan.findUnique({
        where: { id: loanId },
        select: { id: true, clientId: true, status: true },
      });
      if (!loan) throw new NotFoundException('Loan not found');
      if (loan.status !== 'WRITTEN_OFF') {
        throw new BadRequestException('Solo se pueden restaurar préstamos castigados');
      }

      const result = await tx.loan.update({
        where: { id: loanId },
        data: {
          status: 'ACTIVE',
          writtenOffAt: null,
          writtenOffReason: null,
        },
      });
      await tx.auditLog.create({
        data: {
          userId,
          action: 'LOAN_WRITE_OFF_RESTORED',
          entityType: 'Loan',
          entityId: loanId,
          clientId: loan.clientId,
          oldValues: { status: loan.status },
          newValues: { status: 'ACTIVE', writtenOffAt: null, writtenOffReason: null },
        },
      });
      return result;
    });
    invalidateLoanLateFeeSyncMemo(loanId);
    invalidateReadCaches();
    return updated;
  }

  async update(scope: PortfolioScope, id: string, dto: UpdateLoanDto, userId?: string) {
    await assertLoanAccess(scope, id);
    if (dto.status !== undefined) {
      throw new BadRequestException(
        'Use payment or restructuring operations to change loan status',
      );
    }
    if (dto.portfolioId !== undefined && !scope.isAdmin) {
      if (!(scope as PortfolioScope & { canEditLoans?: boolean }).canEditLoans) {
        throw new ForbiddenException('No tienes permiso para reasignar carteras');
      }
      const targetId = dto.portfolioId?.trim();
      if (targetId && !scope.unrestricted && !scope.portfolioIds.includes(targetId)) {
        throw new ForbiddenException('No tienes acceso a la cartera seleccionada');
      }
    }
    const hasScheduleUpdates = Array.isArray(dto.scheduleUpdates) && dto.scheduleUpdates.length > 0;
    const financialFields = [
      'scheduleUpdates',
      'interestRate',
      'principal',
      'term',
      'customPayment',
      'paymentFrequency',
      'startDate',
      'firstPaymentDate',
      'lateFeeEnabled',
      'lateFeeMode',
      'lateFeeCalculation',
      'lateFeeValue',
      'lateFeeGraceDays',
      'skipNonWorkingDays',
    ] as const;
    const canEditConditions =
      scope.isAdmin ||
      (scope as PortfolioScope & { canEditLoanConditions?: boolean }).canEditLoanConditions ===
        true;
    if (!canEditConditions && financialFields.some((field) => dto[field] !== undefined)) {
      throw new ForbiddenException('Only administrators can change loan financial settings');
    }
    const hasConditionFields =
      dto.interestRate !== undefined ||
      dto.principal !== undefined ||
      dto.term !== undefined ||
      dto.customPayment !== undefined ||
      dto.paymentFrequency !== undefined ||
      dto.startDate !== undefined ||
      dto.firstPaymentDate !== undefined;

    const updated = await runLoanTransaction(async (tx) => {
      const loan = await tx.loan.findUnique({ where: { id } });
      if (!loan) throw new NotFoundException('Loan not found');
      const hasConditionEdit =
        hasConditionFields ||
        (dto.skipNonWorkingDays !== undefined &&
          Boolean(dto.skipNonWorkingDays) !== Boolean(loan.skipNonWorkingDays));

      if (hasConditionEdit && hasScheduleUpdates) {
        throw new BadRequestException(
          'Guarda las condiciones generales y los cambios manuales de cuotas por separado',
        );
      }

      const hasPortfolioUpdate = dto.portfolioId !== undefined;
      const normalizedPortfolioId =
        dto.portfolioId === undefined
          ? undefined
          : dto.portfolioId === null
            ? null
            : dto.portfolioId.trim() || null;
      const targetPortfolioId = hasPortfolioUpdate ? normalizedPortfolioId : loan.portfolioId;
      const targetPortfolio = targetPortfolioId
        ? await tx.portfolio.findUnique({
            where: { id: targetPortfolioId },
            select: { name: true, description: true },
          })
        : null;
      if (hasPortfolioUpdate && normalizedPortfolioId !== null && !targetPortfolio) {
        throw new NotFoundException('La cartera seleccionada no existe');
      }
      const noLateFee = isNoLateFeePortfolio(targetPortfolio);

      const data: Record<string, unknown> = {};
      if (dto.notes !== undefined) data.notes = dto.notes;
      if (hasPortfolioUpdate) data.portfolioId = normalizedPortfolioId;
      if (noLateFee) data.lateFeeEnabled = false;
      else if (dto.lateFeeEnabled !== undefined) data.lateFeeEnabled = dto.lateFeeEnabled;
      if (dto.lateFeeMode !== undefined) data.lateFeeMode = dto.lateFeeMode;
      if (dto.lateFeeCalculation !== undefined) data.lateFeeCalculation = dto.lateFeeCalculation;
      if (dto.lateFeeValue !== undefined) data.lateFeeValue = dto.lateFeeValue;
      if (dto.lateFeeGraceDays !== undefined) data.lateFeeGraceDays = dto.lateFeeGraceDays;
      if (dto.guarantorName !== undefined) data.guarantorName = dto.guarantorName;
      if (dto.guarantorIdentification !== undefined) {
        data.guarantorIdentification = dto.guarantorIdentification;
      }
      if (dto.guarantorPhone !== undefined) data.guarantorPhone = dto.guarantorPhone;
      if (dto.guarantorRelation !== undefined) data.guarantorRelation = dto.guarantorRelation;
      if (dto.skipNonWorkingDays !== undefined) {
        data.skipNonWorkingDays = Boolean(dto.skipNonWorkingDays);
      }

      let scheduleOldValues: Prisma.InputJsonObject[] = [];
      let scheduleNewValues: Prisma.InputJsonObject[] = [];
      let hasPayments = false;
      let nextReceiptFirstPaymentDate: Date | null = null;
      let nextReceiptInstallmentAmount: number | null = null;

      if (hasConditionEdit) {
        if (loan.status === 'PAID') {
          throw new BadRequestException(
            'No se pueden editar las condiciones de un préstamo ya saldado',
          );
        }
        const targetSkipNonWorkingDays =
          dto.skipNonWorkingDays !== undefined
            ? Boolean(dto.skipNonWorkingDays)
            : Boolean(loan.skipNonWorkingDays);
        const holidays = targetSkipNonWorkingDays ? await this.loadHolidays(tx) : [];

        const existingSchedule = await tx.paymentSchedule.findMany({
          where: { loanId: id },
          orderBy: { dueDate: 'asc' },
          include: { lateFees: true, _count: { select: { paymentAllocs: true } } },
        });
        const paymentsCount = await tx.payment.count({ where: { loanId: id } });

        const lockedRows = existingSchedule.filter(
          (row) =>
            row.status === 'PAID' ||
            row.status === 'PARTIAL' ||
            row._count.paymentAllocs > 0 ||
            row.lateFees.some((fee) => fee.paid || Number(fee.paidAmount) > 0),
        );
        const lockedIds = new Set(lockedRows.map((row) => row.id));
        const replaceableRows = existingSchedule.filter((row) => !lockedIds.has(row.id));
        hasPayments = paymentsCount > 0 || lockedRows.length > 0;

        if (
          dto.principal !== undefined &&
          roundMoney(dto.principal) !== roundMoney(Number(loan.principal)) &&
          hasPayments
        ) {
          throw new BadRequestException(
            'No se puede modificar el capital original cuando el préstamo ya tiene pagos registrados',
          );
        }

        const targetPrincipal = dto.principal ?? Number(loan.principal);
        const targetFreq = dto.paymentFrequency ?? loan.paymentFreq;
        const targetAnnualRate =
          dto.interestRate !== undefined
            ? annualizedManualRate(dto.interestRate, targetFreq)
            : dto.paymentFrequency !== undefined && dto.paymentFrequency !== loan.paymentFreq
              ? annualizedManualRate(
                  monthlyRateFromAnnual(Number(loan.interestRate), loan.paymentFreq),
                  targetFreq,
                )
              : Number(loan.interestRate);
        const targetStartDate = dto.startDate ? new Date(dto.startDate) : loan.startDate;
        if (Number.isNaN(targetStartDate.getTime())) {
          throw new BadRequestException('Fecha de inicio inválida');
        }
        const parsedFirstPaymentDate = dto.firstPaymentDate
          ? new Date(dto.firstPaymentDate)
          : undefined;
        if (parsedFirstPaymentDate && Number.isNaN(parsedFirstPaymentDate.getTime())) {
          throw new BadRequestException('Fecha del primer pago inválida');
        }
        const targetTerm = loan.interestType === 'INDEFINITE' ? 1 : (dto.term ?? loan.term);
        const targetCustomPayment =
          dto.customPayment !== undefined && dto.customPayment !== null
            ? dto.customPayment
            : undefined;
        const lockedDateKeys = new Set(
          lockedRows.map((row) => row.dueDate.toISOString().slice(0, 10)),
        );
        const replaceableIds = replaceableRows.map((row) => row.id);

        if (loan.interestType === 'INDEFINITE') {
          const rawNextDueDate =
            parsedFirstPaymentDate ??
            replaceableRows[0]?.dueDate ??
            addPaymentInterval(targetStartDate, targetFreq);
          const nextDueDate = targetSkipNonWorkingDays
            ? adjustToNextWorkingDay(rawNextDueDate, holidays)
            : rawNextDueDate;
          if (lockedDateKeys.has(nextDueDate.toISOString().slice(0, 10))) {
            throw new BadRequestException('La fecha elegida coincide con una cuota ya pagada');
          }
          const nextInterest =
            targetCustomPayment && targetCustomPayment > 0
              ? roundMoney(targetCustomPayment)
              : calculateIndefiniteInterest(targetPrincipal, targetAnnualRate, targetFreq);

          if (replaceableIds.length > 0) {
            await tx.lateFee.deleteMany({
              where: { scheduleId: { in: replaceableIds }, paid: false },
            });
            await tx.paymentSchedule.deleteMany({
              where: { id: { in: replaceableIds } },
            });
            await tx.paymentSchedule.create({
              data: {
                loanId: id,
                dueDate: nextDueDate,
                amount: nextInterest,
                principalPart: 0,
                interestPart: nextInterest,
                balanceAfter: roundMoney(targetPrincipal),
                status: 'PENDING',
              },
            });
          }

          data.principal = targetPrincipal;
          data.interestRate = targetAnnualRate;
          data.paymentFreq = targetFreq;
          data.startDate = targetStartDate;
          data.totalAmount = nextInterest;
          data.balance = roundMoney(targetPrincipal);
          if (!hasPayments && loan.operationType === 'NORMAL') {
            data.disbursedAmount = targetPrincipal;
          }
          nextReceiptFirstPaymentDate = nextDueDate;
          nextReceiptInstallmentAmount = nextInterest;
        } else {
          if (targetTerm <= lockedRows.length) {
            throw new BadRequestException(
              'La cantidad de cuotas debe ser mayor a las cuotas ya pagadas',
            );
          }
          const remainingTerm = targetTerm - lockedRows.length;
          const lockedNonPaidIds = lockedRows
            .filter((row) => row.status !== 'PAID')
            .map((row) => row.id);
          let partialPrincipalPaid = 0;
          if (lockedNonPaidIds.length > 0) {
            const agg = await tx.paymentAllocation.aggregate({
              where: { scheduleId: { in: lockedNonPaidIds }, type: 'PRINCIPAL' },
              _sum: { amount: true },
            });
            partialPrincipalPaid = Number(agg._sum.amount ?? 0);
          }
          const fullPaidPrincipal = lockedRows
            .filter((row) => row.status === 'PAID')
            .reduce((sum, row) => sum + Number(row.principalPart), 0);
          const lockedPrincipalPaid = fullPaidPrincipal + partialPrincipalPaid;
          const remainingPrincipal = roundMoney(Math.max(0, targetPrincipal - lockedPrincipalPaid));
          if (remainingPrincipal <= 0) {
            throw new BadRequestException('No queda capital pendiente por reprogramar');
          }
          if (
            targetCustomPayment !== undefined &&
            targetCustomPayment * remainingTerm < remainingPrincipal
          ) {
            throw new BadRequestException(
              'El monto de cuota multiplicado por las cuotas pendientes no cubre el capital pendiente',
            );
          }

          const targetFirstDate =
            parsedFirstPaymentDate ?? replaceableRows[0]?.dueDate ?? undefined;
          const newPendingRows = this.amortization.calculate({
            principal: remainingPrincipal,
            interestRate: targetAnnualRate,
            interestType: loan.interestType,
            paymentFrequency: targetFreq,
            term: remainingTerm,
            startDate: targetStartDate,
            firstPaymentDate: targetFirstDate,
            customPayment: targetCustomPayment,
            ...(targetSkipNonWorkingDays ? { skipNonWorkingDays: true, holidays } : {}),
          });

          if (
            newPendingRows.some((row) => lockedDateKeys.has(row.dueDate.toISOString().slice(0, 10)))
          ) {
            throw new BadRequestException('La fecha elegida coincide con una cuota ya pagada');
          }

          if (replaceableIds.length > 0) {
            await tx.lateFee.deleteMany({
              where: { scheduleId: { in: replaceableIds }, paid: false },
            });
            await tx.paymentSchedule.deleteMany({
              where: { id: { in: replaceableIds } },
            });
          }
          await tx.paymentSchedule.createMany({
            data: newPendingRows.map((row) => ({
              loanId: id,
              dueDate: row.dueDate,
              amount: row.amount,
              principalPart: row.principalPart,
              interestPart: row.interestPart,
              balanceAfter: row.balanceAfter,
              status: 'PENDING' as const,
            })),
          });

          const lockedTotalAmount = lockedRows.reduce((sum, row) => sum + Number(row.amount), 0);
          const newPendingTotalAmount = newPendingRows.reduce((sum, row) => sum + row.amount, 0);
          const totalAmount = roundMoney(lockedTotalAmount + newPendingTotalAmount);

          const lockedRemainingBalance = lockedRows
            .filter((row) => row.status !== 'PAID')
            .reduce(
              (sum, row) => sum + Math.max(0, Number(row.amount) - Number(row.paidAmount ?? 0)),
              0,
            );
          const balance = roundMoney(lockedRemainingBalance + newPendingTotalAmount);

          const allDueDates = [
            ...lockedRows.map((row) => row.dueDate),
            ...newPendingRows.map((row) => row.dueDate),
          ];
          const endDate = allDueDates.reduce(
            (latest, d) => (d.getTime() > latest.getTime() ? d : latest),
            allDueDates[0],
          );

          data.principal = targetPrincipal;
          data.interestRate = targetAnnualRate;
          data.paymentFreq = targetFreq;
          data.term = targetTerm;
          data.startDate = targetStartDate;
          data.endDate = endDate;
          data.totalAmount = totalAmount;
          data.balance = balance;
          if (!hasPayments && loan.operationType === 'NORMAL') {
            data.disbursedAmount = targetPrincipal;
          }
          nextReceiptFirstPaymentDate = newPendingRows[0]?.dueDate ?? null;
          nextReceiptInstallmentAmount = newPendingRows[0]?.amount ?? null;
        }
      }

      if (hasScheduleUpdates) {
        if (loan.status === 'PAID') {
          throw new BadRequestException('No se pueden editar las cuotas de un préstamo ya saldado');
        }
        const existingSchedule = await tx.paymentSchedule.findMany({
          where: { loanId: id },
          orderBy: { dueDate: 'asc' },
          include: { lateFees: true, _count: { select: { paymentAllocs: true } } },
        });
        const paymentsCount = await tx.payment.count({ where: { loanId: id } });
        const lockedRows = existingSchedule.filter(
          (row) =>
            row.status === 'PAID' ||
            row.status === 'PARTIAL' ||
            row._count.paymentAllocs > 0 ||
            row.lateFees.some((fee) => fee.paid || Number(fee.paidAmount) > 0),
        );
        const lockedIds = new Set(lockedRows.map((row) => row.id));
        hasPayments = paymentsCount > 0 || lockedRows.length > 0;
        const updates = dto.scheduleUpdates!;
        const editedIds = new Set(updates.map((item) => item.id));
        if (editedIds.size !== updates.length) {
          throw new BadRequestException('Hay cuotas duplicadas en la solicitud');
        }
        const mergedRows = existingSchedule.map((row) => ({
          ...row,
          amount: Number(row.amount),
          principalPart: Number(row.principalPart),
          interestPart: Number(row.interestPart),
          balanceAfter: Number(row.balanceAfter),
        }));
        for (const item of updates) {
          const row = mergedRows.find((candidate) => candidate.id === item.id);
          if (!row) {
            throw new BadRequestException('Una o más cuotas no pertenecen a este préstamo');
          }
          if (lockedIds.has(item.id)) {
            throw new BadRequestException(
              'No se puede editar una cuota que ya tiene pagos o mora registrada',
            );
          }
          const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(item.dueDate);
          const dueDate = new Date(dateOnly ? `${item.dueDate}T12:00:00.000Z` : item.dueDate);
          if (
            Number.isNaN(dueDate.getTime()) ||
            (dateOnly && dueDate.toISOString().slice(0, 10) !== item.dueDate)
          ) {
            throw new BadRequestException('Fecha de cuota inválida');
          }
          if (
            !Number.isFinite(item.principalPart) ||
            item.principalPart < 0 ||
            !Number.isFinite(item.interestPart) ||
            item.interestPart < 0
          ) {
            throw new BadRequestException(
              'El capital y el interés deben ser mayores o iguales a cero',
            );
          }
          const computedAmount = roundMoney(item.principalPart + item.interestPart);
          if (!Number.isFinite(computedAmount) || computedAmount <= 0) {
            throw new BadRequestException('El total de cada cuota debe ser mayor que cero');
          }
          if (
            item.amount !== undefined &&
            (!Number.isFinite(item.amount) ||
              Math.abs(Math.round(item.amount * 100) - Math.round(computedAmount * 100)) > 1)
          ) {
            throw new BadRequestException(
              'El total de la cuota debe coincidir con la suma de capital e interés',
            );
          }
          Object.assign(row, {
            dueDate,
            principalPart: roundMoney(item.principalPart),
            interestPart: roundMoney(item.interestPart),
            amount: computedAmount,
          });
        }
        const dateKeys = mergedRows.map((row) => row.dueDate.toISOString().slice(0, 10));
        if (new Set(dateKeys).size !== dateKeys.length) {
          throw new BadRequestException(
            'No puede haber dos cuotas con la misma fecha de vencimiento',
          );
        }
        mergedRows.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
        let runningPrincipal = roundMoney(Number(loan.principal));
        for (const row of mergedRows) {
          if (loan.interestType !== 'INDEFINITE') {
            runningPrincipal = Math.max(0, roundMoney(runningPrincipal - row.principalPart));
          }
          if (!lockedIds.has(row.id)) row.balanceAfter = runningPrincipal;
        }
        const originals = new Map(existingSchedule.map((row) => [row.id, row]));
        const changedRows = mergedRows.filter(
          (row) =>
            !lockedIds.has(row.id) &&
            (editedIds.has(row.id) ||
              row.balanceAfter !== Number(originals.get(row.id)!.balanceAfter)),
        );
        const snapshot = (row: (typeof mergedRows)[number]): Prisma.InputJsonObject => ({
          id: row.id,
          dueDate: row.dueDate.toISOString(),
          amount: row.amount,
          principalPart: row.principalPart,
          interestPart: row.interestPart,
          balanceAfter: row.balanceAfter,
          status: row.status,
        });
        scheduleOldValues = changedRows.map((row) => {
          const old = originals.get(row.id)!;
          return snapshot({
            ...row,
            ...old,
            amount: Number(old.amount),
            principalPart: Number(old.principalPart),
            interestPart: Number(old.interestPart),
            balanceAfter: Number(old.balanceAfter),
          });
        });
        // Reserve both existing and target timestamps, including far-future schedules.
        const reservedDates = new Set([
          ...existingSchedule.map((row) => row.dueDate.getTime()),
          ...mergedRows.map((row) => row.dueDate.getTime()),
        ]);
        let temporaryIndex = 0;
        for (const row of changedRows) {
          if (row.dueDate.getTime() === originals.get(row.id)!.dueDate.getTime()) continue;
          let temporaryDate: Date;
          do {
            temporaryDate = new Date(Date.UTC(2999, 0, 1 + temporaryIndex++, 12, 0, 0));
          } while (reservedDates.has(temporaryDate.getTime()));
          reservedDates.add(temporaryDate.getTime());
          await tx.paymentSchedule.update({
            where: { id: row.id },
            data: { dueDate: temporaryDate },
          });
        }
        const today = utcDay(new Date());
        for (const row of changedRows) {
          if (row.status === 'OVERDUE' && utcDay(row.dueDate) >= today) row.status = 'PENDING';
          await tx.paymentSchedule.update({
            where: { id: row.id },
            data: {
              dueDate: row.dueDate,
              amount: row.amount,
              principalPart: row.principalPart,
              interestPart: row.interestPart,
              balanceAfter: row.balanceAfter,
              status: row.status,
            },
          });
        }
        scheduleNewValues = changedRows.map(snapshot);
        if (loan.interestType === 'INDEFINITE') {
          data.totalAmount =
            (
              mergedRows.find((row) => row.status !== 'PAID' && row.status !== 'CANCELLED') ??
              mergedRows[0]
            )?.amount ?? Number(loan.totalAmount);
          data.balance = roundMoney(Number(loan.principal));
        } else {
          data.totalAmount = roundMoney(mergedRows.reduce((sum, row) => sum + row.amount, 0));
          data.balance = roundMoney(
            mergedRows
              .filter((row) => row.status !== 'PAID' && row.status !== 'CANCELLED')
              .reduce((sum, row) => sum + Math.max(0, row.amount - Number(row.paidAmount ?? 0)), 0),
          );
          data.endDate = mergedRows[mergedRows.length - 1].dueDate;
        }
        nextReceiptFirstPaymentDate = mergedRows[0]?.dueDate ?? null;
        nextReceiptInstallmentAmount = mergedRows[0]?.amount ?? null;
      }

      const updated = await tx.loan.update({
        where: { id },
        data,
        include: {
          portfolio: {
            select: { id: true, name: true, description: true, defaultPaymentMethod: true },
          },
        },
      });
      if (noLateFee || dto.lateFeeEnabled === false) {
        await tx.lateFee.deleteMany({ where: { loanId: id, paid: false } });
      } else if (
        hasConditionEdit ||
        hasScheduleUpdates ||
        dto.lateFeeEnabled ||
        dto.lateFeeMode ||
        dto.lateFeeCalculation ||
        dto.lateFeeValue !== undefined ||
        dto.lateFeeGraceDays !== undefined
      ) {
        await syncLoanLateFees(id, new Date(), loanSqlClients.get(tx) ?? tx);
      }

      if ((hasConditionEdit || hasScheduleUpdates) && !hasPayments) {
        const existingReceipt = await tx.loanReceipt.findUnique({ where: { loanId: id } });
        const existingSnapshot =
          existingReceipt &&
          typeof existingReceipt.snapshot === 'object' &&
          existingReceipt.snapshot !== null &&
          !Array.isArray(existingReceipt.snapshot)
            ? (existingReceipt.snapshot as Record<string, unknown>)
            : null;
        const existingLoanSnapshot =
          existingSnapshot &&
          typeof existingSnapshot.loan === 'object' &&
          existingSnapshot.loan !== null &&
          !Array.isArray(existingSnapshot.loan)
            ? (existingSnapshot.loan as Record<string, unknown>)
            : null;

        if (existingReceipt && existingSnapshot && existingLoanSnapshot) {
          const nextPrincipal = Number(updated.principal);
          const nextDisbursedAmount =
            updated.disbursedAmount != null
              ? Number(updated.disbursedAmount)
              : (existingLoanSnapshot.disbursedAmount ?? nextPrincipal);
          await tx.loanReceipt.update({
            where: { loanId: id },
            data: {
              snapshot: {
                ...existingSnapshot,
                loan: {
                  ...existingLoanSnapshot,
                  principal: nextPrincipal,
                  disbursedAmount: nextDisbursedAmount,
                  paymentFrequency: updated.paymentFreq,
                  term: updated.term,
                  firstPaymentDate: nextReceiptFirstPaymentDate
                    ? nextReceiptFirstPaymentDate.toISOString()
                    : existingLoanSnapshot.firstPaymentDate,
                  installmentAmount:
                    nextReceiptInstallmentAmount ?? existingLoanSnapshot.installmentAmount ?? null,
                  purpose: updated.notes ?? null,
                },
              } as Prisma.InputJsonValue,
            },
          });
        }
      }

      {
        const conditionOldValues =
          hasConditionEdit || hasScheduleUpdates
            ? {
                principal: Number(loan.principal),
                paymentFreq: loan.paymentFreq,
                term: loan.term,
                startDate:
                  loan.startDate instanceof Date ? loan.startDate.toISOString() : loan.startDate,
                endDate: loan.endDate instanceof Date ? loan.endDate.toISOString() : loan.endDate,
                totalAmount: Number(loan.totalAmount),
                balance: Number(loan.balance),
                disbursedAmount:
                  loan.disbursedAmount != null ? Number(loan.disbursedAmount) : undefined,
              }
            : {};
        const conditionNewValues =
          hasConditionEdit || hasScheduleUpdates
            ? {
                principal: Number(data.principal ?? loan.principal),
                interestRate: Number(data.interestRate ?? loan.interestRate),
                paymentFreq: data.paymentFreq ?? loan.paymentFreq,
                term: data.term ?? loan.term,
                startDate:
                  data.startDate instanceof Date
                    ? data.startDate.toISOString()
                    : loan.startDate instanceof Date
                      ? loan.startDate.toISOString()
                      : loan.startDate,
                endDate:
                  data.endDate instanceof Date
                    ? data.endDate.toISOString()
                    : loan.endDate instanceof Date
                      ? loan.endDate.toISOString()
                      : loan.endDate,
                totalAmount: Number(data.totalAmount ?? loan.totalAmount),
                balance: Number(data.balance ?? loan.balance),
                disbursedAmount:
                  data.disbursedAmount != null
                    ? Number(data.disbursedAmount)
                    : loan.disbursedAmount != null
                      ? Number(loan.disbursedAmount)
                      : undefined,
              }
            : {};

        await tx.auditLog.create({
          data: {
            userId: userId ?? scope.userId,
            action: 'LOAN_UPDATED',
            entityType: 'Loan',
            entityId: id,
            clientId: loan.clientId,
            oldValues: {
              notes: loan.notes,
              status: loan.status,
              portfolioId: loan.portfolioId,
              interestRate: Number(loan.interestRate),
              lateFeeEnabled: loan.lateFeeEnabled,
              lateFeeMode: loan.lateFeeMode,
              lateFeeCalculation: loan.lateFeeCalculation,
              lateFeeValue: Number(loan.lateFeeValue),
              lateFeeGraceDays: loan.lateFeeGraceDays,
              ...conditionOldValues,
              ...(hasScheduleUpdates ? { scheduleUpdates: scheduleOldValues } : {}),
            },
            newValues: {
              ...dto,
              ...(hasPortfolioUpdate ? { portfolioId: normalizedPortfolioId } : {}),
              ...conditionNewValues,
              scheduleUpdates: hasScheduleUpdates ? scheduleNewValues : undefined,
            },
          },
        });
      }

      return {
        ...updated,
        portfolio: updated.portfolio
          ? {
              id: updated.portfolio.id,
              name: updated.portfolio.name,
              defaultPaymentMethod: inferDefaultPaymentMethodForPortfolio(updated.portfolio),
            }
          : null,
      };
    });
    invalidateLoanLateFeeSyncMemo(id);
    invalidateReadCaches();
    return updated;
  }

  async getPayoffQuote(scope: PortfolioScope, id: string, payoffDate: string) {
    await assertLoanAccess(scope, id);
    const normalizedDate = new Date(`${payoffDate}T00:00:00.000Z`);
    if (Number.isNaN(normalizedDate.getTime()))
      throw new BadRequestException('Invalid payoff date');
    await syncLoanLateFeesMemoized(id);
    const loan = await loanDatabase().loan.findUnique({
      where: { id },
      include: {
        schedule: { orderBy: { dueDate: 'asc' } },
        lateFees: true,
        payments: {
          include: {
            allocations: true,
            receivedBy: { select: { id: true, name: true } },
          },
          orderBy: { paymentDate: 'desc' },
        },
        capitalMovements: {
          orderBy: { effectiveDate: 'asc' },
        },
      },
    });
    if (!loan) throw new NotFoundException('Loan not found');

    const minInterestDays = await getCachedEarlyPayoffMinInterestDays();
    return this.payoff.quote(loan, normalizedDate, { minInterestDays });
  }

  async remove(scope: PortfolioScope, id: string) {
    await assertLoanAccess(scope, id);
    const loan = await loanDatabase().loan.findUnique({ where: { id } });
    if (!loan) throw new NotFoundException('Loan not found');

    await (
      usesLoanPgPool()
        ? (operation: (tx: Prisma.TransactionClient) => Promise<void>) =>
            runLoanTransaction(operation)
        : (operation: (tx: Prisma.TransactionClient) => Promise<void>) =>
            prisma.$transaction(operation)
    )(async (tx) => {
      const paymentIds = (
        await tx.payment.findMany({ where: { loanId: id }, select: { id: true } })
      ).map((p) => p.id);
      if (paymentIds.length > 0) {
        await tx.paymentAllocation.deleteMany({ where: { paymentId: { in: paymentIds } } });
      }
      await tx.payment.deleteMany({ where: { loanId: id } });
      await tx.paymentPromise.deleteMany({ where: { loanId: id } });
      await tx.task.deleteMany({ where: { loanId: id } });
      await tx.collectionInteraction.deleteMany({ where: { loanId: id } });
      await tx.lateFee.deleteMany({ where: { loanId: id } });
      await tx.loanCapitalMovement.deleteMany({ where: { loanId: id } });
      await tx.paymentSchedule.deleteMany({ where: { loanId: id } });
      await tx.loan.delete({ where: { id } });
    });
    invalidateLoanLateFeeSyncMemo(id);

    return { deleted: true };
  }

  async getSummary(scope: PortfolioScope, id: string) {
    const loan = await this.findOne(scope, id);

    const totalPaid = loan.payments.reduce((sum, p) => sum + Number(p.amount), 0);
    const paidInstallments = loan.schedule.filter((s) => s.status === 'PAID').length;
    const overdueInstallments = loan.schedule.filter(
      (s) => s.status === 'OVERDUE' || (s.status === 'PENDING' && s.dueDate < new Date()),
    ).length;

    return {
      loanId: loan.id,
      totalAmount: Number(loan.totalAmount),
      balance: Number(loan.balance),
      totalPaid,
      remaining: Number(loan.balance),
      paidInstallments,
      totalInstallments: loan.schedule.length,
      overdueInstallments,
      progress:
        Number(loan.totalAmount) > 0 ? Math.round((totalPaid / Number(loan.totalAmount)) * 100) : 0,
    };
  }

  async importLoans(
    dto: ImportLoansDto,
    userId: string,
    scope: PortfolioScope,
  ): Promise<ImportLoansResult> {
    const db = loanDatabase();
    const rows = dto.loans ?? [];

    let products =
      (await db.loanProduct.findMany({
        where: { active: true },
        orderBy: { createdAt: 'asc' },
      })) ?? [];

    if (products.length === 0) {
      const createdDefault = await db.loanProduct.create({
        data: {
          name: 'Préstamo Personal',
          interestType: 'FIXED',
          interestRate: 60,
          paymentFrequency: 'MONTHLY',
          active: true,
        },
      });
      products = [createdDefault];
    }

    const indefiniteProduct = products.find((p) => p.interestType === 'INDEFINITE') ?? products[0];
    const fixedProduct =
      products.find((p) => p.interestType === 'FIXED') ??
      products.find((p) => p.interestType === 'FLAT') ??
      products[0];

    const existingClients =
      (await db.client.findMany({
        where: { active: true },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          identification: true,
          phone: true,
          altPhone: true,
        },
      })) ?? [];

    const byCedula = new Map<string, ImportClientLookup>();
    const byFullName = new Map<string, ImportClientLookup[]>();
    const allClients: ImportClientLookup[] = [];

    const registerClient = (rawClient: {
      id: number;
      firstName: string;
      lastName: string;
      identification: string | null;
      phone: string | null;
      altPhone: string | null;
    }): ImportClientLookup => {
      const fullNameKey = normalizePersonLookupKey(`${rawClient.firstName} ${rawClient.lastName}`);
      const tokens = new Set(fullNameKey.split(' ').filter(Boolean));
      const item: ImportClientLookup = {
        ...rawClient,
        fullNameKey,
        tokens,
      };
      allClients.push(item);

      const cedulaDigits = stripCedulaDigits(rawClient.identification);
      if (cedulaDigits && !/^0+$/.test(cedulaDigits)) {
        byCedula.set(cedulaDigits, item);
      }

      if (fullNameKey) {
        const list = byFullName.get(fullNameKey);
        if (list) list.push(item);
        else byFullName.set(fullNameKey, [item]);
      }

      return item;
    };

    for (const c of existingClients) {
      registerClient(c);
    }

    const existingPortfolios =
      (await db.portfolio.findMany({
        select: { id: true, name: true, description: true },
      })) ?? [];

    const byPortfolioKey = new Map<
      string,
      { id: string; name: string; description: string | null }
    >();
    for (const portfolio of existingPortfolios) {
      const key = normalizePersonLookupKey(portfolio.name);
      if (key) {
        byPortfolioKey.set(key, portfolio);
      }
    }

    const importedLoansWithNotes =
      (await db.loan.findMany({
        where: { notes: { contains: '[Importado #' } },
        select: { notes: true },
      })) ?? [];

    const existingLegacyNumbers = new Set<string>();
    for (const record of importedLoansWithNotes) {
      if (!record.notes) continue;
      for (const match of record.notes.matchAll(/\[Importado #([^\]]+)\]/g)) {
        const legacyId = match[1]?.trim();
        if (legacyId) existingLegacyNumbers.add(legacyId);
      }
    }

    const now = new Date();
    const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

    let imported = 0;
    let createdClients = 0;
    let createdPortfolios = 0;
    let skipped = 0;
    const errors: ImportLoansResult['errors'] = [];

    for (const [index, row] of rows.entries()) {
      const rowNumber = index + 1;
      const legacyNo = row.legacyLoanNumber?.trim() || null;
      const rawClientName = row.clientFullName?.trim() ?? '';

      const effectivePrincipal =
        row.interestType === 'INDEFINITE'
          ? row.remainingPrincipal != null && row.remainingPrincipal > 0
            ? roundMoney(row.remainingPrincipal)
            : roundMoney(row.principal)
          : roundMoney(Math.max(row.principal ?? 0, row.remainingPrincipal ?? 0));

      if (!rawClientName) {
        errors.push({
          row: rowNumber,
          legacyLoanNumber: legacyNo,
          clientFullName: null,
          message: 'El nombre del cliente es obligatorio',
        });
        continue;
      }

      if (!Number.isFinite(effectivePrincipal) || effectivePrincipal <= 0) {
        errors.push({
          row: rowNumber,
          legacyLoanNumber: legacyNo,
          clientFullName: rawClientName,
          message: 'El capital del préstamo debe ser mayor a cero',
        });
        continue;
      }

      if (dto.skipDuplicates !== false && legacyNo && existingLegacyNumbers.has(legacyNo)) {
        skipped += 1;
        continue;
      }

      const parsedStartDate = parseImportUtcDate(row.startDate);
      if (!parsedStartDate) {
        errors.push({
          row: rowNumber,
          legacyLoanNumber: legacyNo,
          clientFullName: rawClientName,
          message: 'La fecha de inicio del préstamo es inválida',
        });
        continue;
      }
      const historicalCreatedAt = parseImportUtcDateTime(row.createdAt) ?? parsedStartDate;
      const createdDay = new Date(
        Date.UTC(
          historicalCreatedAt.getUTCFullYear(),
          historicalCreatedAt.getUTCMonth(),
          historicalCreatedAt.getUTCDate(),
        ),
      );
      const startDate =
        createdDay.getTime() < parsedStartDate.getTime() ? createdDay : parsedStartDate;

      try {
        // 1. Resolve Client
        const rawCedula = row.clientIdentification?.trim() ?? '';
        const strippedCedula = stripCedulaDigits(rawCedula);
        const validCedulaDigits =
          strippedCedula && !/^0+$/.test(strippedCedula) ? strippedCedula : '';
        const formattedCedula =
          validCedulaDigits.length === 11
            ? formatDominicanCedula(validCedulaDigits)
            : validCedulaDigits
              ? rawCedula
              : null;

        let normalizedPhone = normalizeDominicanPhone(row.clientPhone);
        let normalizedAltPhone = normalizeDominicanPhone(row.clientAltPhone);
        if (!normalizedPhone && normalizedAltPhone) {
          normalizedPhone = normalizedAltPhone;
          normalizedAltPhone = null;
        } else if (
          normalizedPhone &&
          normalizedAltPhone &&
          normalizedPhone.replace(/\D/g, '') === normalizedAltPhone.replace(/\D/g, '')
        ) {
          normalizedAltPhone = null;
        }

        const incomingPhoneDigits = new Set(
          [normalizedPhone, normalizedAltPhone]
            .filter((val): val is string => Boolean(val))
            .map((val) => val.replace(/\D/g, '')),
        );

        let matchedClient: ImportClientLookup | null =
          validCedulaDigits && byCedula.has(validCedulaDigits)
            ? (byCedula.get(validCedulaDigits) ?? null)
            : null;

        const nameKey = normalizePersonLookupKey(rawClientName);
        if (!matchedClient && nameKey) {
          const nameCandidates = byFullName.get(nameKey);
          if (nameCandidates && nameCandidates.length === 1) {
            matchedClient = nameCandidates[0];
          } else if (nameCandidates && nameCandidates.length > 1) {
            matchedClient =
              pickClientByPhoneTiebreak(nameCandidates, incomingPhoneDigits) ?? nameCandidates[0];
          }
        }

        if (!matchedClient && nameKey) {
          const queryTokens = Array.from(new Set(nameKey.split(' ').filter(Boolean)));
          if (queryTokens.length >= 2) {
            const exactTokenSetMatches = allClients.filter(
              (c) =>
                c.tokens.size === queryTokens.length && queryTokens.every((t) => c.tokens.has(t)),
            );
            if (exactTokenSetMatches.length === 1) {
              matchedClient = exactTokenSetMatches[0];
            } else if (exactTokenSetMatches.length > 1 && incomingPhoneDigits.size > 0) {
              matchedClient = pickClientByPhoneTiebreak(exactTokenSetMatches, incomingPhoneDigits);
            }

            if (!matchedClient) {
              const subsetMatches = allClients.filter(
                (c) =>
                  queryTokens.every((t) => c.tokens.has(t)) ||
                  (c.tokens.size >= 2 &&
                    Array.from(c.tokens).every((t) => queryTokens.includes(t))),
              );
              if (subsetMatches.length === 1) {
                matchedClient = subsetMatches[0];
              }
            }
          }
        }

        if (!matchedClient && dto.autoCreateClients !== false) {
          const { firstName, lastName } = splitImportFullName(rawClientName);
          const created = await db.client.create({
            data: {
              firstName,
              lastName,
              identification: formattedCedula,
              phone: normalizedPhone,
              altPhone: normalizedAltPhone,
              email: row.clientEmail?.trim() || null,
              address: row.clientAddress?.trim() || null,
              createdById: userId,
            },
            select: {
              id: true,
              firstName: true,
              lastName: true,
              identification: true,
              phone: true,
              altPhone: true,
            },
          });
          matchedClient = registerClient(created);
          createdClients += 1;
        }

        if (!matchedClient) {
          errors.push({
            row: rowNumber,
            legacyLoanNumber: legacyNo,
            clientFullName: rawClientName,
            message:
              'Cliente no encontrado (activa crear clientes faltantes o importa los clientes primero)',
          });
          continue;
        }

        // 2. Resolve Portfolio
        let resolvedPortfolio: { id: string; name: string; description: string | null } | null =
          null;
        const rawPortfolioName = row.portfolioName?.trim() ?? '';
        if (rawPortfolioName) {
          const portfolioKey = normalizePersonLookupKey(rawPortfolioName);
          let foundPortfolio = portfolioKey ? (byPortfolioKey.get(portfolioKey) ?? null) : null;
          if (
            !foundPortfolio &&
            dto.autoCreatePortfolios !== false &&
            scope.isAdmin &&
            portfolioKey
          ) {
            foundPortfolio = await db.portfolio.create({
              data: {
                name: rawPortfolioName,
                defaultPaymentMethod: inferDefaultPaymentMethodForPortfolio({
                  name: rawPortfolioName,
                }),
                createdById: userId,
              },
              select: { id: true, name: true, description: true },
            });
            byPortfolioKey.set(portfolioKey, foundPortfolio);
            createdPortfolios += 1;
          }

          if (
            foundPortfolio &&
            (scope.isAdmin || scope.unrestricted || scope.portfolioIds.includes(foundPortfolio.id))
          ) {
            resolvedPortfolio = foundPortfolio;
          }
        }

        // 3. Dates & Exact Peso Financial Figures
        const nextDueDate =
          parseImportUtcDate(row.nextPaymentDate) ??
          addPaymentInterval(parsedStartDate, row.paymentFrequency);
        const parsedEndDate = parseImportUtcDate(row.endDate);
        const annualInterestRate = roundMoney(
          annualizedManualRate(Number(row.monthlyInterestRate) || 0, row.paymentFrequency),
        );
        const rawInstallment = roundMoney(Math.max(0, Number(row.installmentAmount) || 0));
        // Adapt imported installments to multiples of RD$100 (e.g. 14,906 -> 14,900, 140 -> 100, 1,650 -> 1,700).
        const exactInstallment =
          rawInstallment > 0 ? Math.max(100, Math.round(rawInstallment / 100) * 100) : 0;

        const scheduleRows: ImportScheduleDraft[] = [];
        let loanBalance = 0;
        let loanTotalAmount = 0;
        let loanTerm = 1;
        let loanEndDate: Date | null = null;
        let loanStatus: 'ACTIVE' | 'PAID' = 'ACTIVE';

        const pendingCount = Math.min(60, Math.max(0, Math.round(row.pendingInstallments ?? 0)));
        const overdueBackShift =
          pendingCount > 0 && nextDueDate.getTime() > todayUtc.getTime()
            ? pendingCount
            : pendingCount > 1 && nextDueDate.getTime() === todayUtc.getTime()
              ? pendingCount - 1
              : 0;
        const firstUnpaidDueDate =
          overdueBackShift > 0
            ? subtractPaymentIntervals(nextDueDate, row.paymentFrequency, overdueBackShift)
            : new Date(nextDueDate);

        if (row.interestType === 'INDEFINITE') {
          const rowCount = Math.max(1, pendingCount);
          let cursorDate = new Date(firstUnpaidDueDate);

          for (let i = 0; i < rowCount; i += 1) {
            const rowDueDate =
              i === 0 ? new Date(cursorDate) : addPaymentInterval(cursorDate, row.paymentFrequency);
            cursorDate = rowDueDate;
            const status: ScheduleStatus =
              pendingCount > 0 && rowDueDate.getTime() <= todayUtc.getTime()
                ? 'OVERDUE'
                : 'PENDING';

            scheduleRows.push({
              dueDate: rowDueDate,
              amount: exactInstallment,
              principalPart: 0,
              interestPart: exactInstallment,
              balanceAfter: roundMoney(effectivePrincipal),
              status,
              paidDate: null,
              paidAmount: null,
            });
          }

          if (
            row.remainingInterest != null &&
            row.remainingInterest > 0 &&
            rawInstallment > 0 &&
            exactInstallment > 0 &&
            scheduleRows.length > 0
          ) {
            const rawExpectedTotal = roundMoney(rawInstallment * rowCount);
            const driftTolerance = Math.max(1, rowCount);
            if (row.remainingInterest < rawExpectedTotal - driftTolerance) {
              const alreadyPaidOnFirst = roundMoney(
                Math.min(
                  exactInstallment - 1,
                  Math.max(0, rawExpectedTotal - row.remainingInterest),
                ),
              );
              if (alreadyPaidOnFirst > 0 && alreadyPaidOnFirst < exactInstallment) {
                scheduleRows[0].paidAmount = alreadyPaidOnFirst;
                scheduleRows[0].status = 'PARTIAL';
              }
            }
          }

          loanBalance = roundMoney(effectivePrincipal);
          loanTotalAmount = exactInstallment;
          loanTerm = 1;
          loanEndDate = null;
          loanStatus = 'ACTIVE';
        } else {
          const term = Math.max(1, Math.min(240, Math.round(row.term || 1)));
          const paidCount = Math.min(term, Math.max(0, Math.round(row.paidInstallments || 0)));
          const unpaidCount = term - paidCount;
          const fixedUnpaidAnchor =
            overdueBackShift > 0 && unpaidCount > 0
              ? subtractPaymentIntervals(
                  nextDueDate,
                  row.paymentFrequency,
                  Math.min(unpaidCount, overdueBackShift),
                )
              : new Date(nextDueDate);

          let runningPrincipalBalance = roundMoney(effectivePrincipal);
          const historicalPrincipalPart = roundMoney(effectivePrincipal / term);

          for (let i = 0; i < paidCount; i += 1) {
            const rowDate = subtractPaymentIntervals(
              fixedUnpaidAnchor,
              row.paymentFrequency,
              paidCount - i,
            );
            const pPart =
              exactInstallment > 0
                ? roundMoney(Math.min(exactInstallment, historicalPrincipalPart))
                : historicalPrincipalPart;
            const iPart = roundMoney(Math.max(0, exactInstallment - pPart));
            const rowAmount = roundMoney(pPart + iPart);
            runningPrincipalBalance = roundMoney(Math.max(0, runningPrincipalBalance - pPart));

            scheduleRows.push({
              dueDate: rowDate,
              amount: rowAmount,
              principalPart: pPart,
              interestPart: iPart,
              balanceAfter: runningPrincipalBalance,
              status: 'PAID',
              paidDate: rowDate,
              paidAmount: rowAmount,
            });
          }

          if (unpaidCount > 0) {
            const remPrincipal =
              row.remainingPrincipal != null && row.remainingPrincipal >= 0
                ? roundMoney(row.remainingPrincipal)
                : roundMoney(effectivePrincipal * (unpaidCount / term));
            const remInterest =
              row.remainingInterest != null && row.remainingInterest >= 0
                ? roundMoney(row.remainingInterest)
                : roundMoney(Math.max(0, exactInstallment * unpaidCount - remPrincipal));

            const rawExpectedUnpaid = roundMoney(unpaidCount * rawInstallment);
            const driftTolerance = Math.max(5, unpaidCount);
            const hasPartialFirstUnpaid =
              exactInstallment > 0 &&
              rawInstallment > 0 &&
              row.remainingBalance != null &&
              row.remainingBalance > 0 &&
              row.remainingBalance < rawExpectedUnpaid - driftTolerance &&
              row.remainingBalance > (unpaidCount - 1) * rawInstallment;

            let cursorDate = new Date(fixedUnpaidAnchor);

            if (hasPartialFirstUnpaid && row.remainingBalance != null) {
              const paidOnFirst = roundMoney(
                Math.min(
                  exactInstallment - 1,
                  Math.max(0, rawExpectedUnpaid - row.remainingBalance),
                ),
              );
              const totalScheduledPrincipal = roundMoney(
                Math.min(
                  unpaidCount * exactInstallment,
                  Math.max(remPrincipal, effectivePrincipal * (unpaidCount / term)),
                ),
              );
              let usedP = 0;
              let unpaidPrincipalLeft = totalScheduledPrincipal;

              for (let j = 0; j < unpaidCount; j += 1) {
                const rowDueDate =
                  j === 0
                    ? new Date(cursorDate)
                    : addPaymentInterval(cursorDate, row.paymentFrequency);
                cursorDate = rowDueDate;

                const isLast = j === unpaidCount - 1;
                const pPart = isLast
                  ? roundMoney(
                      Math.min(exactInstallment, Math.max(0, totalScheduledPrincipal - usedP)),
                    )
                  : roundMoney(Math.min(exactInstallment, totalScheduledPrincipal / unpaidCount));
                usedP = roundMoney(usedP + pPart);
                const iPart = roundMoney(Math.max(0, exactInstallment - pPart));
                unpaidPrincipalLeft = roundMoney(Math.max(0, unpaidPrincipalLeft - pPart));

                const isFirstPartial = j === 0 && paidOnFirst > 0 && paidOnFirst < exactInstallment;
                const status: ScheduleStatus = isFirstPartial
                  ? 'PARTIAL'
                  : rowDueDate.getTime() <= todayUtc.getTime() && (row.pendingInstallments ?? 0) > j
                    ? 'OVERDUE'
                    : 'PENDING';

                scheduleRows.push({
                  dueDate: rowDueDate,
                  amount: exactInstallment,
                  principalPart: pPart,
                  interestPart: iPart,
                  balanceAfter: isLast ? 0 : unpaidPrincipalLeft,
                  status,
                  paidDate: null,
                  paidAmount: isFirstPartial ? paidOnFirst : null,
                });
              }
            } else if (exactInstallment > 0) {
              let usedP = 0;
              let unpaidPrincipalLeft = remPrincipal;

              for (let j = 0; j < unpaidCount; j += 1) {
                const rowDueDate =
                  j === 0
                    ? new Date(cursorDate)
                    : addPaymentInterval(cursorDate, row.paymentFrequency);
                cursorDate = rowDueDate;

                const isLast = j === unpaidCount - 1;
                const pPart = isLast
                  ? roundMoney(Math.min(exactInstallment, Math.max(0, remPrincipal - usedP)))
                  : roundMoney(Math.min(exactInstallment, remPrincipal / unpaidCount));
                usedP = roundMoney(usedP + pPart);
                const iPart = roundMoney(Math.max(0, exactInstallment - pPart));
                unpaidPrincipalLeft = roundMoney(Math.max(0, unpaidPrincipalLeft - pPart));

                const status: ScheduleStatus =
                  rowDueDate.getTime() <= todayUtc.getTime() && (row.pendingInstallments ?? 0) > j
                    ? 'OVERDUE'
                    : 'PENDING';

                scheduleRows.push({
                  dueDate: rowDueDate,
                  amount: exactInstallment,
                  principalPart: pPart,
                  interestPart: iPart,
                  balanceAfter: isLast ? 0 : unpaidPrincipalLeft,
                  status,
                  paidDate: null,
                  paidAmount: null,
                });
              }
            } else {
              const targetUnpaidTotal = roundMoney(remPrincipal + remInterest);
              const baseRowAmount = roundMoney(targetUnpaidTotal / unpaidCount);

              let usedP = 0;
              let usedI = 0;
              let unpaidPrincipalLeft = remPrincipal;

              for (let j = 0; j < unpaidCount; j += 1) {
                const rowDueDate =
                  j === 0
                    ? new Date(cursorDate)
                    : addPaymentInterval(cursorDate, row.paymentFrequency);
                cursorDate = rowDueDate;

                const isLast = j === unpaidCount - 1;
                const pPart = isLast
                  ? roundMoney(Math.max(0, remPrincipal - usedP))
                  : roundMoney(Math.min(baseRowAmount, remPrincipal / unpaidCount));
                const iPart = isLast
                  ? roundMoney(Math.max(0, remInterest - usedI))
                  : roundMoney(Math.max(0, baseRowAmount - pPart));
                usedP = roundMoney(usedP + pPart);
                usedI = roundMoney(usedI + iPart);
                const rowAmount = roundMoney(pPart + iPart);
                unpaidPrincipalLeft = roundMoney(Math.max(0, unpaidPrincipalLeft - pPart));

                const status: ScheduleStatus =
                  rowDueDate.getTime() <= todayUtc.getTime() && (row.pendingInstallments ?? 0) > j
                    ? 'OVERDUE'
                    : 'PENDING';

                scheduleRows.push({
                  dueDate: rowDueDate,
                  amount: rowAmount,
                  principalPart: pPart,
                  interestPart: iPart,
                  balanceAfter: isLast ? 0 : unpaidPrincipalLeft,
                  status,
                  paidDate: null,
                  paidAmount: null,
                });
              }
            }
          }

          const totalScheduledAmount = roundMoney(
            scheduleRows.reduce((sum, s) => sum + s.amount, 0),
          );
          const totalAlreadyPaid = roundMoney(
            scheduleRows.reduce((sum, s) => sum + (s.paidAmount ?? 0), 0),
          );
          loanBalance = roundMoney(Math.max(0, totalScheduledAmount - totalAlreadyPaid));
          loanTotalAmount = totalScheduledAmount;
          loanTerm = term;
          loanStatus = unpaidCount === 0 || loanBalance <= 0 ? 'PAID' : 'ACTIVE';
        }

        ensureUniqueScheduleDueDates(scheduleRows);

        if (row.interestType === 'FIXED') {
          loanEndDate = parsedEndDate ?? scheduleRows.at(-1)?.dueDate ?? null;
        }

        const noteParts: string[] = [];
        if (legacyNo && !(row.notes && row.notes.includes(`[Importado #${legacyNo}]`))) {
          noteParts.push(`[Importado #${legacyNo}]`);
        }
        if (row.interestType === 'INDEFINITE' && (row.paidInstallments ?? 0) > 0) {
          noteParts.push(`${Math.round(row.paidInstallments)}/∞ pagadas previamente`);
        }
        if (row.loanCategory?.trim()) {
          noteParts.push(`Categoría: ${row.loanCategory.trim()}`);
        }
        if (row.notes?.trim()) {
          noteParts.push(row.notes.trim());
        }
        const finalNotes = noteParts.length > 0 ? noteParts.join(' · ') : null;

        const noLateFee = isNoLateFeePortfolio(
          resolvedPortfolio ?? (rawPortfolioName ? { name: rawPortfolioName } : null),
        );
        const product = row.interestType === 'INDEFINITE' ? indefiniteProduct : fixedProduct;

        const createdLoan = await db.loan.create({
          data: {
            clientId: matchedClient.id,
            productId: product.id,
            portfolioId: resolvedPortfolio?.id ?? null,
            principal: roundMoney(effectivePrincipal),
            interestRate: annualInterestRate,
            interestType: row.interestType,
            totalAmount: loanTotalAmount,
            paymentFreq: row.paymentFrequency,
            term: loanTerm,
            startDate,
            endDate: loanEndDate,
            status: loanStatus,
            balance: loanBalance,
            disbursedAmount: 0,
            createdAt: historicalCreatedAt,
            notes: finalNotes,
            createdById: userId,
            operationType: 'NORMAL',
            lateFeeEnabled: !noLateFee,
            lateFeeGraceDays: 7,
            lateFeeValue: 5,
            lateFeeCalculation: 'PERCENTAGE',
            lateFeeMode: 'PER_INSTALLMENT',
            guarantorName: row.guarantorName?.trim() || null,
            schedule: {
              create: scheduleRows,
            },
          },
          include: {
            schedule: {
              orderBy: { dueDate: 'asc' },
              select: { id: true, status: true, dueDate: true },
            },
          },
        });

        if (row.pendingLateFee && row.pendingLateFee > 0 && createdLoan.schedule?.length) {
          const targetSchedule =
            createdLoan.schedule.find((s) => s.status !== 'PAID') ?? createdLoan.schedule[0];
          if (targetSchedule) {
            const roundedLateFee = Math.max(50, Math.round(row.pendingLateFee / 50) * 50);
            await db.lateFee.create({
              data: {
                loanId: createdLoan.id,
                scheduleId: targetSchedule.id,
                amount: roundedLateFee,
                calculatedDate: new Date(),
                paid: false,
                paidAmount: 0,
              },
            });
          }
        }

        if (legacyNo) {
          existingLegacyNumbers.add(legacyNo);
        }
        imported += 1;
      } catch (error) {
        errors.push({
          row: rowNumber,
          legacyLoanNumber: legacyNo,
          clientFullName: rawClientName,
          message: error instanceof Error ? error.message : 'No se pudo importar el préstamo',
        });
      }
    }

    if (imported > 0 || createdClients > 0 || createdPortfolios > 0) {
      invalidateReadCaches();
    }

    await db.auditLog.create({
      data: {
        userId,
        action: 'LOANS_IMPORTED',
        entityType: 'Loan',
        entityId: 'import',
        newValues: {
          total: rows.length,
          imported,
          createdClients,
          createdPortfolios,
          skipped,
          errors: errors.length,
        },
      },
    });

    return {
      total: rows.length,
      imported,
      createdClients,
      createdPortfolios,
      skipped,
      errors,
    };
  }
}

type ImportClientLookup = {
  id: number;
  firstName: string;
  lastName: string;
  identification: string | null;
  phone: string | null;
  altPhone: string | null;
  fullNameKey: string;
  tokens: Set<string>;
};

type ImportScheduleDraft = {
  dueDate: Date;
  amount: number;
  principalPart: number;
  interestPart: number;
  balanceAfter: number;
  status: ScheduleStatus;
  paidDate: Date | null;
  paidAmount: number | null;
};

export function splitImportFullName(fullName: string): { firstName: string; lastName: string } {
  const words = fullName.trim().replace(/\s+/g, ' ').split(' ').filter(Boolean);
  if (words.length === 0) {
    return { firstName: 'Cliente', lastName: '.' };
  }
  if (words.length === 1) {
    return { firstName: formatPersonName(words[0]), lastName: '.' };
  }
  if (words.length === 2) {
    return {
      firstName: formatPersonName(words[0]),
      lastName: formatPersonName(words[1]),
    };
  }
  if (words.length === 3) {
    return {
      firstName: formatPersonName(words[0]),
      lastName: formatPersonName(words.slice(1).join(' ')),
    };
  }
  return {
    firstName: formatPersonName(words.slice(0, 2).join(' ')),
    lastName: formatPersonName(words.slice(2).join(' ')),
  };
}

function pickClientByPhoneTiebreak(
  candidates: ImportClientLookup[],
  incomingPhoneDigits: Set<string>,
): ImportClientLookup | null {
  if (incomingPhoneDigits.size === 0) return null;
  for (const candidate of candidates) {
    for (const raw of [candidate.phone, candidate.altPhone]) {
      const normalized = normalizeDominicanPhone(raw);
      if (normalized && incomingPhoneDigits.has(normalized.replace(/\D/g, ''))) {
        return candidate;
      }
    }
  }
  return null;
}

function parseImportUtcDate(value?: string | null): Date | null {
  const trimmed = (value ?? '').trim();
  if (!trimmed || /^0+[-/]0+[-/]0+/.test(trimmed)) return null;
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
      return null;
    }
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return null;
    }
    return date;
  }

  const dmyMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
      return null;
    }
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return null;
    }
    return date;
  }

  const fallback = new Date(trimmed);
  if (Number.isNaN(fallback.getTime())) return null;
  const year = fallback.getUTCFullYear();
  if (year < 1970 || year > 2100) return null;
  return new Date(Date.UTC(year, fallback.getUTCMonth(), fallback.getUTCDate()));
}

function parseImportUtcDateTime(value?: string | null): Date | null {
  const trimmed = (value ?? '').trim();
  if (!trimmed || /^0+[-/]0+[-/]0+/.test(trimmed)) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed) || /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(trimmed)) {
    return parseImportUtcDate(trimmed);
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  const year = parsed.getUTCFullYear();
  if (year < 1970 || year > 2100) return null;
  return parsed;
}

function subtractPaymentIntervals(
  anchor: Date,
  frequency: PaymentFrequency,
  stepsBack: number,
): Date {
  const prev = new Date(anchor);
  if (frequency === 'DAILY') {
    prev.setUTCDate(prev.getUTCDate() - stepsBack);
  } else if (frequency === 'WEEKLY') {
    prev.setUTCDate(prev.getUTCDate() - stepsBack * 7);
  } else if (frequency === 'BIWEEKLY') {
    prev.setUTCDate(prev.getUTCDate() - stepsBack * 14);
  } else {
    const monthDelta = stepsBack * (frequency === 'QUARTERLY' ? 3 : 1);
    const day = anchor.getUTCDate();
    const target = new Date(
      Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() - monthDelta, 1),
    );
    const lastDay = new Date(
      Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
    ).getUTCDate();
    target.setUTCDate(Math.min(day, lastDay));
    return target;
  }
  return prev;
}

function ensureUniqueScheduleDueDates(rows: ImportScheduleDraft[]): void {
  rows.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
  const usedDayKeys = new Set<string>();
  for (const row of rows) {
    let candidate = new Date(row.dueDate);
    let key = candidate.toISOString().slice(0, 10);
    while (usedDayKeys.has(key)) {
      candidate = new Date(candidate);
      candidate.setUTCDate(candidate.getUTCDate() + 1);
      key = candidate.toISOString().slice(0, 10);
    }
    row.dueDate = candidate;
    if (row.status === 'PAID' && row.paidDate) {
      row.paidDate = candidate;
    }
    usedDayKeys.add(key);
  }
}
