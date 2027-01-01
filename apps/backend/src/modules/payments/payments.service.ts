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
import { CreatePaymentDto } from './dto/create-payment.dto';
import { UpdatePaymentDto } from './dto/update-payment.dto';
import { centsToDecimal, moneyToCents } from '../../common/money';
import { addPaymentInterval, calculateIndefiniteInterest } from '../loans/indefinite-loan';
import type { PaymentFrequency } from '@inversiones/shared';
import { syncLoanLateFees } from '../loans/late-fee';
import { invalidateLoanLateFeeSyncMemo } from '../loans/loans.service';
import { assertLoanAccess, type PortfolioScope } from '../../common/portfolio-scope';
import { runSerializableTransaction } from './serializable-transaction';
import { LoanPayoffService, type PayoffQuote } from '../loans/loan-payoff.service';
import { getCachedEarlyPayoffMinInterestDays } from '../../common/settings-cache';
import { cachedRead, invalidateReadCaches, scopeCacheKey } from '../../common/read-cache';

// Closed schema mappings: SQL identifiers never come from a request or DTO.
const paymentSqlColumns = {
  loans: {
    id: 'id',
    loanNumber: 'loan_number',
    clientId: 'client_id',
    productId: 'product_id',
    principal: 'principal',
    interestRate: 'interest_rate',
    interestType: 'interest_type',
    totalAmount: 'total_amount',
    paymentFreq: 'payment_frequency',
    term: 'term',
    startDate: 'start_date',
    endDate: 'end_date',
    status: 'status',
    balance: 'balance',
    notes: 'notes',
    createdById: 'created_by',
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    operationType: 'operation_type',
    disbursedAmount: 'disbursed_amount',
    lateFeeEnabled: 'late_fee_enabled',
    lateFeeMode: 'late_fee_mode',
    lateFeeCalculation: 'late_fee_calculation',
    lateFeeValue: 'late_fee_value',
    lateFeeGraceDays: 'late_fee_grace_days',
    closingFeeAmount: 'closing_fee_amount',
    closingFeeRate: 'closing_fee_rate',
    skipNonWorkingDays: 'skip_non_working_days',
    guarantorName: 'guarantor_name',
    guarantorIdentification: 'guarantor_identification',
    guarantorPhone: 'guarantor_phone',
    guarantorRelation: 'guarantor_relation',
    writtenOffAt: 'written_off_at',
    writtenOffReason: 'written_off_reason',
    portfolioId: 'portfolio_id',
  },
  payment_schedule: {
    id: 'id',
    loanId: 'loan_id',
    dueDate: 'due_date',
    amount: 'amount',
    principalPart: 'principal_part',
    interestPart: 'interest_part',
    balanceAfter: 'balance_after',
    status: 'status',
    paidDate: 'paid_date',
    paidAmount: 'paidAmount',
    createdAt: 'created_at',
    updatedAt: 'updated_at',
  },
  payments: {
    id: 'id',
    loanId: 'loan_id',
    clientId: 'client_id',
    amount: 'amount',
    discountAmount: 'discount_amount',
    discountReason: 'discount_reason',
    paymentDate: 'payment_date',
    paymentMethod: 'payment_method',
    reference: 'reference',
    notes: 'notes',
    affectsBalance: 'affects_balance',
    accountId: 'account_id',
    latitude: 'latitude',
    longitude: 'longitude',
    receivedById: 'received_by',
    createdAt: 'created_at',
  },
  payment_allocations: {
    id: 'id',
    paymentId: 'payment_id',
    scheduleId: 'schedule_id',
    amount: 'amount',
    type: 'type',
  },
  late_fees: {
    id: 'id',
    loanId: 'loan_id',
    scheduleId: 'schedule_id',
    amount: 'amount',
    calculatedDate: 'calculated_date',
    paid: 'paid',
    paidAmount: 'paid_amount',
    createdAt: 'created_at',
  },
  loan_capital_movements: {
    id: 'id',
    loanId: 'loan_id',
    amount: 'amount',
    effectiveDate: 'effective_date',
    notes: 'notes',
    createdById: 'created_by',
    createdAt: 'created_at',
  },
  payment_promises: {
    id: 'id',
    interactionId: 'interaction_id',
    loanId: 'loan_id',
    clientId: 'client_id',
    amount: 'amount',
    fulfilledAmount: 'fulfilled_amount',
    dueDate: 'due_date',
    status: 'status',
    createdById: 'created_by',
    createdAt: 'created_at',
    updatedAt: 'updated_at',
  },
  audit_logs: {
    id: 'id',
    userId: 'user_id',
    action: 'action',
    entityType: 'entity_type',
    entityId: 'entity_id',
    oldValues: 'old_values',
    newValues: 'new_values',
    createdAt: 'created_at',
    clientId: 'client_id',
  },
} as const;
type PaymentSqlTable = keyof typeof paymentSqlColumns;
type SqlData = Record<string, unknown>;

@Injectable()
export class PaymentsService {
  constructor(private readonly payoff: LoanPayoffService) {}

  // This small SQL-backed persistence facade lets both transports execute exactly
  // the same financial algorithm. It never constructs or calls a Prisma delegate.
  private readonly pgTransactions = new WeakMap<Prisma.TransactionClient, PgTransactionClient>();

  private runPaymentTransaction<T>(operation: (tx: Prisma.TransactionClient) => Promise<T>) {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      return runPgTransaction(
        async (rawTx) => {
          const tx = this.createPgPaymentClient(rawTx);
          this.pgTransactions.set(tx, rawTx);
          try {
            return await operation(tx);
          } finally {
            this.pgTransactions.delete(tx);
          }
        },
        { isolationLevel: 'Serializable' },
      );
    }
    return runSerializableTransaction(operation);
  }

  private syncLateFeesTx(tx: Prisma.TransactionClient, loanId: string, date: Date) {
    return syncLoanLateFees(loanId, date, this.pgTransactions.get(tx) ?? tx);
  }

  private createPgPaymentClient(db: PgTransactionClient): Prisma.TransactionClient {
    const columns = (table: PaymentSqlTable): Record<string, string> => paymentSqlColumns[table];
    const identifier = (name: string) => Prisma.raw(`"${name}"`);
    const projection = (table: PaymentSqlTable) =>
      Prisma.join(
        Object.entries(columns(table)).map(
          ([key, column]) => Prisma.sql`${identifier(column)} AS ${identifier(key)}`,
        ),
      );
    const select = <T>(table: PaymentSqlTable, where: Prisma.Sql, order = Prisma.empty) =>
      db.$queryRaw<T[]>(Prisma.sql`
        SELECT ${projection(table)} FROM ${identifier(table)} WHERE ${where} ${order}
      `);
    const valueSql = (table: PaymentSqlTable, key: string, value: unknown) => {
      if (!Object.hasOwn(columns(table), key))
        throw new Error(`Unsupported payment SQL field: ${key}`);
      if (table === 'audit_logs' && (key === 'oldValues' || key === 'newValues')) {
        return Prisma.sql`${JSON.stringify(value)}::jsonb`;
      }
      if (key === 'status') {
        if (table === 'loans') return Prisma.sql`${value}::"LoanStatus"`;
        if (table === 'payment_schedule') return Prisma.sql`${value}::"ScheduleStatus"`;
        if (table === 'payment_promises') return Prisma.sql`${value}::"PaymentPromiseStatus"`;
      }
      if (table === 'payment_allocations' && key === 'type') {
        return Prisma.sql`${value}::"AllocationType"`;
      }
      return Prisma.sql`${value}`;
    };
    const insert = async <T>(table: PaymentSqlTable, data: SqlData, conflict = Prisma.empty) => {
      const values: SqlData = { id: randomUUID(), ...data };
      if ('updatedAt' in columns(table)) values.updatedAt = new Date();
      const entries = Object.entries(values).filter(([, value]) => value !== undefined);
      // Validate fields before interpolating their mapped identifiers.
      const parameters = entries.map(([key, value]) => valueSql(table, key, value));
      const rows = await db.$queryRaw<T[]>(Prisma.sql`
        INSERT INTO ${identifier(table)}
          (${Prisma.join(entries.map(([key]) => identifier(columns(table)[key])))})
        VALUES (${Prisma.join(parameters)}) ${conflict}
        RETURNING ${projection(table)}
      `);
      return rows[0];
    };
    const update = async (table: PaymentSqlTable, where: Prisma.Sql, data: SqlData) => {
      const values = { ...data };
      if ('updatedAt' in columns(table)) values.updatedAt = new Date();
      const assignments = Object.entries(values)
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => {
          const parameter = valueSql(table, key, value);
          return Prisma.sql`${identifier(columns(table)[key])} = ${parameter}`;
        });
      if (!assignments.length) return;
      await db.$executeRaw(Prisma.sql`
        UPDATE ${identifier(table)} SET ${Prisma.join(assignments)} WHERE ${where}
      `);
    };
    type LoanRow = Prisma.LoanGetPayload<Record<string, never>>;
    type ScheduleRow = Prisma.PaymentScheduleGetPayload<Record<string, never>>;
    type PaymentRow = Prisma.PaymentGetPayload<Record<string, never>>;
    type AllocationRow = Prisma.PaymentAllocationGetPayload<Record<string, never>>;
    type FeeRow = Prisma.LateFeeGetPayload<Record<string, never>>;
    const paymentAllocations = (paymentId: string) =>
      select<AllocationRow>('payment_allocations', Prisma.sql`payment_id = ${paymentId}`);
    const loadPayment = async (id: string, receivedBy = false) => {
      const payment = (await select<PaymentRow>('payments', Prisma.sql`id = ${id}`))[0];
      if (!payment) return null;
      const allocations = await paymentAllocations(id);
      if (!receivedBy) return { ...payment, allocations };
      const users = await db.$queryRaw<Array<{ id: string; name: string }>>(
        Prisma.sql`SELECT id, name FROM users WHERE id = ${payment.receivedById}`,
      );
      return { ...payment, allocations, receivedBy: users[0] };
    };
    const createSchedule = (data: SqlData, conflict = Prisma.empty) =>
      insert<ScheduleRow>('payment_schedule', data, conflict);
    const createAllocations = async (data: SqlData[]) => {
      if (!data.length) return;
      await db.$executeRaw(Prisma.sql`
        INSERT INTO payment_allocations (id, payment_id, schedule_id, amount, type)
        VALUES ${Prisma.join(
          data.map(
            (allocation) => Prisma.sql`(
          ${randomUUID()}, ${allocation.paymentId}, ${allocation.scheduleId},
          ${allocation.amount}, ${allocation.type}::"AllocationType"
        )`,
          ),
        )}
      `);
    };

    // Only the delegate methods used below are implemented. The cast is confined
    // to this persistence boundary; no Prisma client is reachable through it.
    return {
      $queryRaw: db.$queryRaw.bind(db),
      $executeRaw: db.$executeRaw.bind(db),
      loan: {
        findUnique: async ({ where }: { where: { id: string } }) => {
          const loan = (await select<LoanRow>('loans', Prisma.sql`id = ${where.id}`))[0];
          if (!loan) return null;
          const schedules = await select<ScheduleRow>(
            'payment_schedule',
            Prisma.sql`loan_id = ${loan.id}`,
            Prisma.sql`ORDER BY due_date ASC`,
          );
          const fees = await select<FeeRow>('late_fees', Prisma.sql`loan_id = ${loan.id}`);
          const allocationRows = await db.$queryRaw<AllocationRow[]>(Prisma.sql`
            SELECT a.id, a.payment_id AS "paymentId", a.schedule_id AS "scheduleId", a.amount, a.type
            FROM payment_allocations a JOIN payments p ON p.id = a.payment_id
            WHERE p.loan_id = ${loan.id}
          `);
          const payments = await select<PaymentRow>(
            'payments',
            Prisma.sql`loan_id = ${loan.id}`,
            Prisma.sql`ORDER BY payment_date ASC, created_at ASC`,
          );
          const capitalMovements = await select<
            Prisma.LoanCapitalMovementGetPayload<Record<string, never>>
          >('loan_capital_movements', Prisma.sql`loan_id = ${loan.id}`);
          return {
            ...loan,
            capitalMovements,
            payments: payments.map((payment) => ({
              ...payment,
              allocations: allocationRows.filter((a) => a.paymentId === payment.id),
            })),
            schedule: schedules.map((schedule) => ({
              ...schedule,
              lateFees: fees.filter((fee) => fee.scheduleId === schedule.id),
              paymentAllocs: allocationRows.filter((a) => a.scheduleId === schedule.id),
            })),
          };
        },
        update: ({ where, data }: { where: { id: string }; data: SqlData }) =>
          update('loans', Prisma.sql`id = ${where.id}`, data),
      },
      paymentSchedule: {
        create: ({ data }: { data: SqlData }) => createSchedule(data),
        update: ({ where, data }: { where: { id: string }; data: SqlData }) =>
          update('payment_schedule', Prisma.sql`id = ${where.id}`, data),
        upsert: async ({ create }: { create: SqlData }) => {
          await createSchedule(create, Prisma.sql`ON CONFLICT (loan_id, due_date) DO NOTHING`);
          return (
            await select<ScheduleRow>(
              'payment_schedule',
              Prisma.sql`loan_id = ${create.loanId} AND due_date = ${create.dueDate}`,
            )
          )[0];
        },
      },
      lateFee: {
        update: ({ where, data }: { where: { id?: string; scheduleId?: string }; data: SqlData }) =>
          update(
            'late_fees',
            where.id !== undefined
              ? Prisma.sql`id = ${where.id}`
              : Prisma.sql`schedule_id = ${where.scheduleId}`,
            data,
          ),
        upsert: async ({
          where,
          create,
          update: changes,
        }: {
          where: { scheduleId: string };
          create: SqlData;
          update: SqlData;
        }) => {
          const assignments = Object.entries(changes).map(([key, value]) => {
            const parameter = valueSql('late_fees', key, value);
            return Prisma.sql`${identifier(columns('late_fees')[key])} = ${parameter}`;
          });
          return insert<FeeRow>(
            'late_fees',
            { ...create, scheduleId: where.scheduleId },
            Prisma.sql`ON CONFLICT (schedule_id) DO UPDATE SET ${Prisma.join(assignments)}`,
          );
        },
      },
      payment: {
        findUnique: ({
          where,
          include,
        }: {
          where: { id: string };
          include?: { receivedBy?: unknown };
        }) => loadPayment(where.id, Boolean(include?.receivedBy)),
        create: async ({ data }: { data: SqlData & { allocations: { create: SqlData[] } } }) => {
          const { allocations, ...fields } = data;
          const payment = await insert<PaymentRow>('payments', fields);
          await createAllocations(allocations.create.map((a) => ({ ...a, paymentId: payment.id })));
          return { ...payment, allocations: await paymentAllocations(payment.id) };
        },
        update: ({ where, data }: { where: { id: string }; data: SqlData }) =>
          update('payments', Prisma.sql`id = ${where.id}`, data),
        delete: ({ where }: { where: { id: string } }) =>
          db.$executeRaw(Prisma.sql`DELETE FROM payments WHERE id = ${where.id}`),
      },
      paymentAllocation: {
        createMany: ({ data }: { data: SqlData[] }) => createAllocations(data),
        deleteMany: ({ where }: { where: { paymentId?: string; payment?: { loanId: string } } }) =>
          db.$executeRaw(
            Prisma.sql`DELETE FROM payment_allocations WHERE ${
              where.paymentId !== undefined
                ? Prisma.sql`payment_id = ${where.paymentId}`
                : Prisma.sql`payment_id IN (SELECT id FROM payments WHERE loan_id = ${where.payment?.loanId})`
            }`,
          ),
      },
      auditLog: { create: ({ data }: { data: SqlData }) => insert('audit_logs', data) },
      paymentPromise: {
        findMany: ({ where }: { where: { loanId: string } }) =>
          select(
            'payment_promises',
            Prisma.sql`loan_id = ${where.loanId}
            AND status IN ('PENDING'::"PaymentPromiseStatus", 'PARTIAL'::"PaymentPromiseStatus", 'BROKEN'::"PaymentPromiseStatus")`,
            Prisma.sql`ORDER BY due_date ASC, created_at ASC`,
          ),
        update: ({ where, data }: { where: { id: string }; data: SqlData }) =>
          update('payment_promises', Prisma.sql`id = ${where.id}`, data),
      },
      task: {
        updateMany: ({ where }: { where: { collectionInteractionId: string } }) =>
          db.$executeRaw(Prisma.sql`UPDATE tasks SET status = 'COMPLETED'::"TaskStatus", updated_at = NOW()
            WHERE collection_interaction_id = ${where.collectionInteractionId} AND status <> 'COMPLETED'::"TaskStatus"`),
      },
    } as unknown as Prisma.TransactionClient;
  }

  async create(scope: PortfolioScope, dto: CreatePaymentDto, userId: string) {
    await assertLoanAccess(scope, dto.loanId);
    const affectsBalance = dto.affectsBalance ?? true;
    const discountAmount = dto.discountAmount ?? 0;
    const discountReason = dto.discountReason?.trim() || null;
    const accountId = dto.accountId?.trim() || null;
    const latitude = dto.latitude ?? null;
    const longitude = dto.longitude ?? null;
    const minInterestDays =
      dto.applicationMode === 'PAYOFF' ? await getCachedEarlyPayoffMinInterestDays() : undefined;
    const payment = await this.runPaymentTransaction(async (tx) => {
      await this.syncLateFeesTx(tx, dto.loanId, new Date(dto.paymentDate));
      const loan = await tx.loan.findUnique({
        where: { id: dto.loanId },
        include: {
          payments: { include: { allocations: true } },
          capitalMovements: true,
          schedule: {
            orderBy: { dueDate: 'asc' },
            include: {
              paymentAllocs: { select: { amount: true, type: true } },
              lateFees: true,
            },
          },
        },
      });
      if (!loan) throw new NotFoundException('Loan not found');
      if (!['ACTIVE', 'OVERDUE'].includes(loan.status)) {
        throw new BadRequestException('Loan is not open for payments');
      }
      if (loan.clientId !== dto.clientId) {
        throw new BadRequestException('Payment client does not match the loan client');
      }
      if (dto.applicationMode === 'INTEREST_ONLY_SHIFT' && loan.interestType === 'INDEFINITE') {
        throw new BadRequestException(
          'Los préstamos a plazo indefinido no requieren correr cuotas',
        );
      }

      let currentPrincipalCents =
        loan.interestType === 'INDEFINITE' ? moneyToCents(loan.principal) : 0;
      let loanClosedByPrincipalReduction = false;
      const schedules = [...loan.schedule];
      if (
        dto.applicationMode !== 'PAYOFF' &&
        loan.interestType === 'INDEFINITE' &&
        !schedules.some((schedule) => this.isCollectibleSchedule(schedule))
      ) {
        const nextSchedule = await this.createNextIndefiniteScheduleTx(tx, {
          loanId: loan.id,
          principal: centsToDecimal(currentPrincipalCents),
          interestRate: Number(loan.interestRate),
          paymentFrequency: loan.paymentFreq,
          startDate: loan.startDate,
          schedules,
        });
        schedules.push({ ...nextSchedule, paymentAllocs: [], lateFees: [] });
      }

      const paymentAmountCents = moneyToCents(dto.amount);
      let allocatedCents = 0;
      const allocations: {
        scheduleId: string;
        amountCents: number;
        type: 'PRINCIPAL' | 'INTEREST' | 'PENALTY';
      }[] = [];

      const pendingSchedules = schedules.filter((schedule) => this.isCollectibleSchedule(schedule));

      if (dto.lateFeeOverride !== undefined && dto.lateFeeOverride !== null) {
        const unpaidFees = schedules.flatMap((s) =>
          (s.lateFees ?? []).filter((f) => !f.paid).map((f) => ({ schedule: s, fee: f })),
        );
        const currentUnpaidFeeCents = unpaidFees.reduce(
          (sum, item) =>
            sum + Math.max(0, moneyToCents(item.fee.amount) - moneyToCents(item.fee.paidAmount)),
          0,
        );
        const targetUnpaidCents = Math.max(0, moneyToCents(dto.lateFeeOverride));
        if (targetUnpaidCents !== currentUnpaidFeeCents) {
          if (targetUnpaidCents < currentUnpaidFeeCents) {
            let remainingUnpaidCents = targetUnpaidCents;
            for (const item of unpaidFees) {
              const unpaidCents = Math.max(
                0,
                moneyToCents(item.fee.amount) - moneyToCents(item.fee.paidAmount),
              );
              const keptUnpaidCents = Math.min(unpaidCents, remainingUnpaidCents);
              remainingUnpaidCents -= keptUnpaidCents;
              const newAmountCents = moneyToCents(item.fee.paidAmount) + keptUnpaidCents;
              const paid = keptUnpaidCents === 0;
              await tx.lateFee.update({
                where: { id: item.fee.id },
                data: { amount: centsToDecimal(newAmountCents), paid },
              });
              Object.assign(item.fee, { amount: centsToDecimal(newAmountCents), paid });
            }
          } else {
            const delta = targetUnpaidCents - currentUnpaidFeeCents;
            if (unpaidFees.length > 0) {
              const fee = unpaidFees[0].fee;
              const newAmountCents = moneyToCents(fee.amount) + delta;
              await tx.lateFee.update({
                where: { id: fee.id },
                data: { amount: centsToDecimal(newAmountCents), paid: false },
              });
              Object.assign(fee, { amount: centsToDecimal(newAmountCents), paid: false });
            } else if (pendingSchedules.length > 0) {
              const targetSchedule = pendingSchedules[0];
              const fee = await tx.lateFee.upsert({
                where: { scheduleId: targetSchedule.id },
                update: {
                  amount: centsToDecimal(targetUnpaidCents),
                  paid: false,
                  paidAmount: 0,
                  calculatedDate: new Date(dto.paymentDate),
                },
                create: {
                  loanId: loan.id,
                  scheduleId: targetSchedule.id,
                  amount: centsToDecimal(targetUnpaidCents),
                  paid: false,
                  paidAmount: 0,
                  calculatedDate: new Date(dto.paymentDate),
                },
              });
              targetSchedule.lateFees = [...(targetSchedule.lateFees ?? []), fee];
            }
          }
        }
      }

      const allocateFifo = (startAllocatedCents: number): number => {
        let allocated = startAllocatedCents;
        const interestAllocatedBySchedule = new Map<string, number>();
        const principalAllocatedBySchedule = new Map<string, number>();
        const penaltyAllocatedBySchedule = new Map<string, number>();
        for (const allocation of allocations) {
          const target =
            allocation.type === 'INTEREST'
              ? interestAllocatedBySchedule
              : allocation.type === 'PRINCIPAL'
                ? principalAllocatedBySchedule
                : penaltyAllocatedBySchedule;
          target.set(
            allocation.scheduleId,
            (target.get(allocation.scheduleId) ?? 0) + allocation.amountCents,
          );
        }

        for (const schedule of pendingSchedules) {
          if (allocated >= paymentAmountCents) break;

          const owedCents = moneyToCents(schedule.amount) - moneyToCents(schedule.paidAmount ?? 0);
          const alreadyAllocatedCents =
            (interestAllocatedBySchedule.get(schedule.id) ?? 0) +
            (principalAllocatedBySchedule.get(schedule.id) ?? 0);
          const remainingOwedCents = Math.max(0, owedCents - alreadyAllocatedCents);
          if (remainingOwedCents > 0) {
            const toAllocateCents = Math.min(remainingOwedCents, paymentAmountCents - allocated);
            const interestPaidCents = schedule.paymentAllocs
              .filter((allocation) => allocation.type === 'INTEREST')
              .reduce((sum, allocation) => sum + moneyToCents(allocation.amount), 0);
            const remainingInterestCents = Math.max(
              0,
              moneyToCents(schedule.interestPart) -
                interestPaidCents -
                (interestAllocatedBySchedule.get(schedule.id) ?? 0),
            );
            const interestAllocationCents = Math.min(toAllocateCents, remainingInterestCents);

            if (interestAllocationCents > 0) {
              allocations.push({
                scheduleId: schedule.id,
                amountCents: interestAllocationCents,
                type: 'INTEREST',
              });
              allocated += interestAllocationCents;
            }

            const principalAllocationCents = toAllocateCents - interestAllocationCents;
            if (principalAllocationCents > 0) {
              allocations.push({
                scheduleId: schedule.id,
                amountCents: principalAllocationCents,
                type: 'PRINCIPAL',
              });
              allocated += principalAllocationCents;
            }
          }

          const lateFee = schedule.lateFees?.find((fee) => !fee.paid);
          if (lateFee && allocated < paymentAmountCents) {
            const remainingFeeCents = Math.max(
              0,
              moneyToCents(lateFee.amount) -
                moneyToCents(lateFee.paidAmount) -
                (penaltyAllocatedBySchedule.get(schedule.id) ?? 0),
            );
            const penaltyCents = Math.min(remainingFeeCents, paymentAmountCents - allocated);
            if (penaltyCents > 0) {
              allocations.push({
                scheduleId: schedule.id,
                amountCents: penaltyCents,
                type: 'PENALTY',
              });
              allocated += penaltyCents;
            }
          }
        }

        return allocated;
      };

      let payoffQuote: PayoffQuote | undefined;
      let payoffAgreedInterestCents = 0;
      let adjustmentScheduleId: string | undefined;
      if (dto.applicationMode === 'INTEREST_ONLY_SHIFT') {
        const firstPending = pendingSchedules[0];
        if (!firstPending) {
          throw new BadRequestException('No hay cuotas pendientes para correr');
        }
        if (moneyToCents(firstPending.paidAmount ?? 0) > 0) {
          throw new BadRequestException(
            'No se puede correr el calendario cuando la cuota actual ya tiene abonos parciales',
          );
        }
        const feesCents = schedules.reduce(
          (sum, schedule) => sum + this.unpaidFeeCents(schedule),
          0,
        );
        const interestCents =
          dto.interestAmount !== undefined && dto.interestAmount !== null
            ? moneyToCents(dto.interestAmount)
            : moneyToCents(
                this.payoff.quote(
                  {
                    ...loan,
                    schedule: schedules,
                    lateFees: schedules.flatMap((s) => s.lateFees ?? []),
                  },
                  new Date(dto.paymentDate),
                ).earnedInterest,
              );
        if (interestCents <= 0) {
          throw new BadRequestException('El interés a cobrar debe ser mayor a cero');
        }
        if (paymentAmountCents !== interestCents + feesCents) {
          throw new BadRequestException(
            'El monto debe coincidir con el interés generado más la mora pendiente',
          );
        }

        const lastShiftedDueDate = addPaymentInterval(
          pendingSchedules[pendingSchedules.length - 1].dueDate,
          loan.paymentFreq,
        );
        // Free each occupied due date before moving the preceding installment into it.
        for (const schedule of [...pendingSchedules].reverse()) {
          await tx.paymentSchedule.update({
            where: { id: schedule.id },
            data: {
              dueDate: addPaymentInterval(schedule.dueDate, loan.paymentFreq),
            },
          });
        }
        const adjustment = await tx.paymentSchedule.create({
          data: {
            loanId: loan.id,
            dueDate: firstPending.dueDate,
            balanceAfter: centsToDecimal(
              Math.max(
                0,
                moneyToCents(firstPending.principalPart) + moneyToCents(firstPending.balanceAfter),
              ),
            ),
            amount: centsToDecimal(interestCents),
            principalPart: 0,
            interestPart: centsToDecimal(interestCents),
            paidAmount: centsToDecimal(interestCents),
            paidDate: new Date(dto.paymentDate),
            status: 'PAID',
          },
        });
        adjustmentScheduleId = adjustment.id;
        for (const schedule of schedules) {
          const penaltyCents = this.unpaidFeeCents(schedule);
          if (penaltyCents > 0) {
            allocations.push({
              scheduleId: schedule.id,
              amountCents: penaltyCents,
              type: 'PENALTY',
            });
          }
        }
        allocations.push({
          scheduleId: adjustment.id,
          amountCents: interestCents,
          type: 'INTEREST',
        });
        allocatedCents = interestCents + feesCents;
        await tx.loan.update({
          where: { id: loan.id },
          data: {
            totalAmount: centsToDecimal(moneyToCents(loan.totalAmount) + interestCents),
            endDate: lastShiftedDueDate,
          },
        });
      } else if (dto.applicationMode === 'PAYOFF') {
        const targetSchedule = pendingSchedules[0];
        if (!targetSchedule) {
          throw new BadRequestException('No hay cuotas pendientes para saldar');
        }
        payoffQuote = this.payoff.quote(
          { ...loan, schedule: schedules, lateFees: schedules.flatMap((s) => s.lateFees ?? []) },
          new Date(dto.paymentDate),
          { minInterestDays },
        );
        const minPayoffCents = moneyToCents(payoffQuote.minimumSafeTotal);
        const maxPayoffCents = Math.max(
          moneyToCents(payoffQuote.remainingContractBalance),
          moneyToCents(payoffQuote.protectedTotalToPay),
          moneyToCents(payoffQuote.fairTotalToPay),
        );
        if (paymentAmountCents < minPayoffCents) {
          throw new BadRequestException(
            'El monto de saldo no puede ser menor al capital pendiente más la mora',
          );
        }
        if (paymentAmountCents > maxPayoffCents) {
          throw new BadRequestException(
            'El monto de saldo supera el balance total pendiente del contrato',
          );
        }
        for (const schedule of schedules) {
          const penaltyCents = this.unpaidFeeCents(schedule);
          if (penaltyCents > 0) {
            allocations.push({
              scheduleId: schedule.id,
              amountCents: penaltyCents,
              type: 'PENALTY',
            });
            allocatedCents += penaltyCents;
          }
        }
        const feesCents = allocatedCents;
        const capitalCents = moneyToCents(payoffQuote.capitalOutstanding);
        payoffAgreedInterestCents = paymentAmountCents - feesCents - capitalCents;
        for (const [type, amountCents] of [
          ['INTEREST', payoffAgreedInterestCents],
          ['PRINCIPAL', capitalCents],
        ] as const) {
          if (amountCents > 0) {
            allocations.push({ scheduleId: targetSchedule.id, amountCents, type });
            allocatedCents += amountCents;
          }
        }
        if (allocatedCents !== paymentAmountCents) {
          throw new BadRequestException('Payment allocations do not match the payoff amount');
        }
      } else if (dto.applicationMode === 'REDUCE_INSTALLMENT') {
        const unpaidFees = schedules.flatMap((s) =>
          (s.lateFees ?? []).filter((f) => !f.paid).map((f) => ({ schedule: s, fee: f })),
        );
        for (const item of unpaidFees) {
          if (allocatedCents >= paymentAmountCents) break;
          const remainingFeeCents = Math.max(
            0,
            moneyToCents(item.fee.amount) - moneyToCents(item.fee.paidAmount),
          );
          const penaltyCents = Math.min(remainingFeeCents, paymentAmountCents - allocatedCents);
          if (penaltyCents > 0) {
            allocations.push({
              scheduleId: item.schedule.id,
              amountCents: penaltyCents,
              type: 'PENALTY',
            });
            allocatedCents += penaltyCents;
          }
        }

        if (dto.interestAmount && dto.interestAmount > 0) {
          let interestBudgetCents = Math.min(
            moneyToCents(dto.interestAmount),
            paymentAmountCents - allocatedCents,
          );
          for (const schedule of pendingSchedules) {
            if (interestBudgetCents <= 0) break;
            const interestPaidCents = schedule.paymentAllocs
              .filter((allocation) => allocation.type === 'INTEREST')
              .reduce((sum, allocation) => sum + moneyToCents(allocation.amount), 0);
            const remainingInterestCents = Math.max(
              0,
              moneyToCents(schedule.interestPart) - interestPaidCents,
            );
            const interestAllocationCents = Math.min(remainingInterestCents, interestBudgetCents);
            if (interestAllocationCents > 0) {
              allocations.push({
                scheduleId: schedule.id,
                amountCents: interestAllocationCents,
                type: 'INTEREST',
              });
              allocatedCents += interestAllocationCents;
              interestBudgetCents -= interestAllocationCents;
            }
          }
        }

        const principalBudgetCents =
          dto.principalAmount !== undefined
            ? Math.min(moneyToCents(dto.principalAmount), paymentAmountCents - allocatedCents)
            : paymentAmountCents - allocatedCents;

        if (principalBudgetCents > 0) {
          if (loan.interestType === 'INDEFINITE') {
            const targetSchedule = pendingSchedules[0];
            if (targetSchedule) {
              allocations.push({
                scheduleId: targetSchedule.id,
                amountCents: principalBudgetCents,
                type: 'PRINCIPAL',
              });
              allocatedCents += principalBudgetCents;
              const newPrincipalCents = Math.max(0, currentPrincipalCents - principalBudgetCents);
              currentPrincipalCents = newPrincipalCents;
              loanClosedByPrincipalReduction = newPrincipalCents === 0;
              await tx.loan.update({
                where: { id: loan.id },
                data: {
                  principal: centsToDecimal(newPrincipalCents),
                  status: newPrincipalCents === 0 ? 'PAID' : loan.status,
                },
              });
            }
          } else {
            let remainingBudgetCents = principalBudgetCents;
            const interestAllocatedBySchedule = new Map<string, number>();
            for (const allocation of allocations) {
              if (allocation.type === 'INTEREST') {
                interestAllocatedBySchedule.set(
                  allocation.scheduleId,
                  (interestAllocatedBySchedule.get(allocation.scheduleId) ?? 0) +
                    allocation.amountCents,
                );
              }
            }

            while (remainingBudgetCents > 0) {
              const capacities = pendingSchedules
                .map((schedule) => {
                  const owedCents =
                    moneyToCents(schedule.amount) - moneyToCents(schedule.paidAmount ?? 0);
                  const interestAllocatedHere = interestAllocatedBySchedule.get(schedule.id) ?? 0;
                  const principalAllocatedHere = allocations
                    .filter(
                      (allocation) =>
                        allocation.scheduleId === schedule.id && allocation.type === 'PRINCIPAL',
                    )
                    .reduce((sum, allocation) => sum + allocation.amountCents, 0);
                  return {
                    schedule,
                    capacityCents: Math.max(
                      0,
                      owedCents - interestAllocatedHere - principalAllocatedHere,
                    ),
                  };
                })
                .filter((entry) => entry.capacityCents > 0);
              if (capacities.length === 0) break;

              const shareCents = Math.ceil(remainingBudgetCents / capacities.length);
              let progressed = false;
              for (const entry of capacities) {
                if (remainingBudgetCents <= 0) break;
                const amountCents = Math.min(entry.capacityCents, shareCents, remainingBudgetCents);
                if (amountCents <= 0) continue;
                allocations.push({
                  scheduleId: entry.schedule.id,
                  amountCents,
                  type: 'PRINCIPAL',
                });
                allocatedCents += amountCents;
                remainingBudgetCents -= amountCents;
                progressed = true;
              }
              if (!progressed) break;
            }
          }
        }

        if (allocatedCents < paymentAmountCents) {
          allocatedCents = allocateFifo(allocatedCents);
        }

        if (allocatedCents !== paymentAmountCents) {
          throw new BadRequestException('Payment exceeds the outstanding scheduled balance');
        }
      } else {
        allocatedCents = allocateFifo(allocatedCents);

        if (allocatedCents !== paymentAmountCents) {
          throw new BadRequestException('Payment exceeds the outstanding scheduled balance');
        }
      }

      const p = await tx.payment.create({
        data: {
          loanId: dto.loanId,
          clientId: dto.clientId,
          amount: dto.amount,
          paymentDate: new Date(dto.paymentDate),
          paymentMethod: dto.paymentMethod,
          reference: dto.reference,
          notes: dto.notes,
          affectsBalance,
          discountAmount,
          discountReason,
          accountId,
          latitude,
          longitude,
          receivedById: userId,
          allocations: {
            create: allocations.map(({ scheduleId, amountCents, type }) => ({
              scheduleId,
              amount: centsToDecimal(amountCents),
              type,
            })),
          },
        },
        include: { allocations: true },
      });

      const paidBySchedule = new Map<string, number>();
      for (const alloc of allocations.filter((item) => item.type !== 'PENALTY')) {
        paidBySchedule.set(
          alloc.scheduleId,
          (paidBySchedule.get(alloc.scheduleId) ?? 0) + alloc.amountCents,
        );
      }

      const penaltiesBySchedule = new Map<string, number>();
      for (const allocation of allocations.filter((item) => item.type === 'PENALTY')) {
        penaltiesBySchedule.set(
          allocation.scheduleId,
          (penaltiesBySchedule.get(allocation.scheduleId) ?? 0) + allocation.amountCents,
        );
      }
      for (const [scheduleId, amountCents] of penaltiesBySchedule) {
        const fee = schedules
          .find((schedule) => schedule.id === scheduleId)
          ?.lateFees?.find((item) => !item.paid);
        if (!fee) continue;
        const totalPaidCents = moneyToCents(fee.paidAmount) + amountCents;
        await tx.lateFee.update({
          where: { scheduleId },
          data: {
            paidAmount: centsToDecimal(totalPaidCents),
            paid: totalPaidCents >= moneyToCents(fee.amount),
          },
        });
      }

      if (payoffQuote) {
        const targetSchedule = pendingSchedules[0];
        const paidBeforeCents = moneyToCents(targetSchedule.paidAmount ?? 0);
        const interestPaidBeforeCents = targetSchedule.paymentAllocs
          .filter((allocation) => allocation.type === 'INTEREST')
          .reduce((sum, allocation) => sum + moneyToCents(allocation.amount), 0);
        const principalPaidBeforeCents = targetSchedule.paymentAllocs
          .filter((allocation) => allocation.type === 'PRINCIPAL')
          .reduce((sum, allocation) => sum + moneyToCents(allocation.amount), 0);
        const earnedInterestCents = payoffAgreedInterestCents;
        const capitalCents = moneyToCents(payoffQuote.capitalOutstanding);
        const isIndefinite = loan.interestType === 'INDEFINITE';
        // Indefinite schedules track interest only; principal closes on the loan itself.
        const settledAmountCents =
          paidBeforeCents + earnedInterestCents + (isIndefinite ? 0 : capitalCents);
        await tx.paymentSchedule.update({
          where: { id: targetSchedule.id },
          data: {
            amount: centsToDecimal(settledAmountCents),
            interestPart: centsToDecimal(interestPaidBeforeCents + earnedInterestCents),
            ...(!isIndefinite
              ? { principalPart: centsToDecimal(principalPaidBeforeCents + capitalCents) }
              : {}),
            balanceAfter: 0,
            paidAmount: centsToDecimal(settledAmountCents),
            paidDate: new Date(dto.paymentDate),
            status: 'PAID',
          },
        });
        for (const schedule of pendingSchedules.slice(1)) {
          await tx.paymentSchedule.update({
            where: { id: schedule.id },
            data: { status: 'CANCELLED' },
          });
        }
        const cancelledIds = new Set(pendingSchedules.slice(1).map((schedule) => schedule.id));
        const totalPaidCents = schedules.reduce(
          (sum, schedule) =>
            sum +
            (schedule.id === targetSchedule.id
              ? settledAmountCents
              : schedule.status === 'PAID' && !cancelledIds.has(schedule.id)
                ? moneyToCents(schedule.paidAmount ?? 0)
                : 0),
          0,
        );
        if (isIndefinite) {
          await tx.loan.update({
            where: { id: loan.id },
            data: {
              principal: 0,
              balance: 0,
              status: 'PAID',
              totalAmount: centsToDecimal(totalPaidCents),
            },
          });
          currentPrincipalCents = 0;
          loanClosedByPrincipalReduction = true;
        } else {
          await tx.loan.update({
            where: { id: loan.id },
            data: { totalAmount: centsToDecimal(totalPaidCents) },
          });
        }
      } else {
        const touchedScheduleIds = new Set([
          ...paidBySchedule.keys(),
          ...penaltiesBySchedule.keys(),
        ]);
        for (const scheduleId of touchedScheduleIds) {
          if (scheduleId === adjustmentScheduleId) continue;
          const schedule = schedules.find((s) => s.id === scheduleId);
          if (!schedule) continue;
          const amountCents = paidBySchedule.get(scheduleId) ?? 0;
          const totalPaidCents = moneyToCents(schedule.paidAmount ?? 0) + amountCents;
          const unpaidFeeCents = this.unpaidFeeCents(schedule);
          const isFull =
            totalPaidCents >= moneyToCents(schedule.amount) &&
            unpaidFeeCents <= (penaltiesBySchedule.get(scheduleId) ?? 0);

          await tx.paymentSchedule.update({
            where: { id: scheduleId },
            data: {
              status: isFull ? 'PAID' : 'PARTIAL',
              paidDate: isFull ? new Date(dto.paymentDate) : null,
              paidAmount: centsToDecimal(totalPaidCents),
            },
          });
        }
      }

      if (loan.interestType === 'INDEFINITE') {
        const hasOutstandingSchedule = pendingSchedules.some((schedule) => {
          const paidInThisPayment = paidBySchedule.get(schedule.id) ?? 0;
          const projectedPaid = moneyToCents(schedule.paidAmount ?? 0) + paidInThisPayment;
          return (
            projectedPaid < moneyToCents(schedule.amount) ||
            this.unpaidFeeCents(schedule) > (penaltiesBySchedule.get(schedule.id) ?? 0)
          );
        });

        if (
          !hasOutstandingSchedule &&
          !loanClosedByPrincipalReduction &&
          currentPrincipalCents > 0
        ) {
          await this.createNextIndefiniteScheduleTx(tx, {
            loanId: loan.id,
            principal: centsToDecimal(currentPrincipalCents),
            interestRate: Number(loan.interestRate),
            paymentFrequency: loan.paymentFreq,
            startDate: loan.startDate,
            schedules,
          });
        }
      }

      await this.updateLoanBalanceTx(tx, loan.id, userId, dto.clientId);
      await this.reconcilePaymentPromisesTx(tx, loan.id, dto.amount, userId, dto.clientId);

      await tx.auditLog.create({
        data: {
          userId,
          action: 'PAYMENT_CREATED',
          entityType: 'Payment',
          entityId: p.id,
          clientId: dto.clientId,
          newValues: {
            loanId: dto.loanId,
            amount: dto.amount,
            paymentDate: dto.paymentDate,
            paymentMethod: dto.paymentMethod ?? null,
            reference: dto.reference ?? null,
            discountAmount,
            discountReason,
            accountId,
            affectsBalance,
            applicationMode: dto.applicationMode ?? 'AUTOMATIC',
            lateFeeOverride: dto.lateFeeOverride ?? null,
            ...(adjustmentScheduleId ? { shiftedInstallments: pendingSchedules.length } : {}),
            ...(payoffQuote
              ? {
                  payoffStrategy:
                    paymentAmountCents === moneyToCents(payoffQuote.fairTotalToPay)
                      ? 'FAIR_DAILY'
                      : paymentAmountCents === moneyToCents(payoffQuote.protectedTotalToPay)
                        ? 'PROTECTED_MINIMUM'
                        : 'CUSTOM_AGREED',
                  agreedInterest: centsToDecimal(payoffAgreedInterestCents),
                  unearnedInterestDiscount: centsToDecimal(
                    Math.max(
                      0,
                      moneyToCents(payoffQuote.remainingContractBalance) - paymentAmountCents,
                    ),
                  ),
                }
              : {}),
          },
        },
      });

      return p;
    });
    invalidateLoanLateFeeSyncMemo(dto.loanId);
    invalidateReadCaches();
    // Auto-check off today's pending visit route stop for this collector & client if present.
    const todayOffice = new Date(Date.now() - 4 * 3_600_000).toISOString().slice(0, 10);
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      await prisma.$executeRaw`
          UPDATE visit_route_items
          SET status = 'COLLECTED',
              visited_at = COALESCE(visited_at, NOW()),
              updated_at = NOW()
          WHERE collector_id = ${userId}
            AND client_id = ${dto.clientId}
            AND route_date = ${todayOffice}
            AND status = 'PENDING'
        `.catch(() => undefined);
    }
    return payment;
  }

  async update(scope: PortfolioScope, id: string, dto: UpdatePaymentDto, userId: string) {
    const header =
      typeof hasPgPool === 'function' && hasPgPool()
        ? (
            await prisma.$queryRaw<Array<{ id: string; loanId: string; clientId: number }>>(
              Prisma.sql`SELECT id, loan_id AS "loanId", client_id AS "clientId"
                       FROM payments WHERE id = ${id}`,
            )
          )[0]
        : await prisma.payment.findUnique({
            where: { id },
            select: { id: true, loanId: true, clientId: true },
          });
    if (!header) throw new NotFoundException('Payment not found');

    await assertLoanAccess(scope, header.loanId);

    const updated = await this.runPaymentTransaction(async (tx) => {
      const existing = await tx.payment.findUnique({
        where: { id },
        include: { allocations: true },
      });
      if (!existing) throw new NotFoundException('Payment not found');

      const oldValues = {
        loanId: existing.loanId,
        amount: Number(existing.amount),
        paymentDate: existing.paymentDate.toISOString(),
        paymentMethod: existing.paymentMethod ?? null,
        reference: existing.reference ?? null,
        notes: existing.notes ?? null,
        affectsBalance: existing.affectsBalance ?? true,
      };

      const nextAmount = dto.amount !== undefined ? dto.amount : Number(existing.amount);
      const nextDate =
        dto.paymentDate !== undefined ? new Date(dto.paymentDate) : existing.paymentDate;
      const nextMethod =
        dto.paymentMethod !== undefined ? dto.paymentMethod : existing.paymentMethod;
      const nextReference = dto.reference !== undefined ? dto.reference : existing.reference;
      const nextNotes = dto.notes !== undefined ? dto.notes : existing.notes;
      const nextAffectsBalance =
        dto.affectsBalance !== undefined ? dto.affectsBalance : (existing.affectsBalance ?? true);

      const needsRecalculation =
        moneyToCents(nextAmount) !== moneyToCents(existing.amount) ||
        nextDate.getTime() !== existing.paymentDate.getTime();

      await tx.payment.update({
        where: { id },
        data: {
          amount: nextAmount,
          paymentDate: nextDate,
          paymentMethod: nextMethod,
          reference: nextReference,
          notes: nextNotes,
          affectsBalance: nextAffectsBalance,
        },
      });

      if (needsRecalculation) {
        await this.replayLoanPaymentsTx(tx, existing.loanId);
      }

      await tx.auditLog.create({
        data: {
          userId,
          action: 'PAYMENT_UPDATED',
          entityType: 'Payment',
          entityId: id,
          clientId: existing.clientId,
          oldValues,
          newValues: {
            loanId: existing.loanId,
            amount: nextAmount,
            paymentDate: nextDate.toISOString(),
            paymentMethod: nextMethod ?? null,
            reference: nextReference ?? null,
            notes: nextNotes ?? null,
            affectsBalance: nextAffectsBalance,
          },
        },
      });

      return tx.payment.findUnique({
        where: { id },
        include: {
          allocations: true,
          receivedBy: { select: { id: true, name: true } },
        },
      });
    });
    invalidateLoanLateFeeSyncMemo(header.loanId);
    invalidateReadCaches();
    return updated;
  }

  async voidPayment(scope: PortfolioScope, id: string, reason: string | undefined, userId: string) {
    const header =
      typeof hasPgPool === 'function' && hasPgPool()
        ? (
            await prisma.$queryRaw<Array<{ id: string; loanId: string; clientId: number }>>(
              Prisma.sql`SELECT id, loan_id AS "loanId", client_id AS "clientId"
                       FROM payments WHERE id = ${id}`,
            )
          )[0]
        : await prisma.payment.findUnique({
            where: { id },
            select: { id: true, loanId: true, clientId: true },
          });
    if (!header) throw new NotFoundException('Payment not found');

    await assertLoanAccess(scope, header.loanId);

    const result = await this.runPaymentTransaction(async (tx) => {
      const existing = await tx.payment.findUnique({
        where: { id },
        include: { allocations: true },
      });
      if (!existing) throw new NotFoundException('Payment not found');

      const existingPaymentDate = existing.paymentDate as Date | string;
      const oldValues = {
        loanId: existing.loanId,
        amount: Number(existing.amount),
        paymentDate: (existingPaymentDate instanceof Date
          ? existingPaymentDate
          : new Date(existingPaymentDate)
        ).toISOString(),
        paymentMethod: existing.paymentMethod ?? null,
        reference: existing.reference ?? null,
        notes: existing.notes ?? null,
        affectsBalance: existing.affectsBalance ?? true,
      };

      const loan = await tx.loan.findUnique({
        where: { id: header.loanId },
        include: {
          schedule: {
            orderBy: { dueDate: 'asc' },
            include: { lateFees: true, paymentAllocs: true },
          },
        },
      });
      if (!loan) throw new NotFoundException('Loan not found');
      // Capture the baseline while the deleted receipt's allocations still exist.
      const protectedPaid = this.historicalPaidState(loan.schedule);
      const requiresReplay =
        loan.schedule.some((schedule) => schedule.status === 'CANCELLED') ||
        existing.allocations.length === 0;

      await tx.paymentAllocation.deleteMany({ where: { paymentId: id } });
      await tx.payment.delete({ where: { id } });

      if (requiresReplay) {
        await this.replayLoanPaymentsTx(tx, header.loanId, {
          restoreCancelledSchedules: true,
          protectedPaid,
        });
      } else {
        const reversed = new Map<string, { installment: number; penalty: number }>();
        for (const allocation of existing.allocations) {
          const amounts = reversed.get(allocation.scheduleId) ?? { installment: 0, penalty: 0 };
          if (allocation.type === 'PENALTY') amounts.penalty += moneyToCents(allocation.amount);
          else amounts.installment += moneyToCents(allocation.amount);
          reversed.set(allocation.scheduleId, amounts);
        }
        for (const schedule of loan.schedule) {
          const amounts = reversed.get(schedule.id);
          if (!amounts) continue;
          if (amounts.installment > 0) {
            const paidCents = Math.max(
              0,
              moneyToCents(schedule.paidAmount ?? 0) - amounts.installment,
            );
            const status =
              paidCents >= moneyToCents(schedule.amount)
                ? 'PAID'
                : paidCents > 0
                  ? 'PARTIAL'
                  : 'PENDING';
            await tx.paymentSchedule.update({
              where: { id: schedule.id },
              data: {
                paidAmount: centsToDecimal(paidCents),
                status,
                paidDate: status === 'PAID' ? schedule.paidDate : null,
              },
            });
          }
          let penaltyCents = amounts.penalty;
          for (const fee of schedule.lateFees) {
            if (penaltyCents <= 0) break;
            const previousPaidCents = moneyToCents(fee.paidAmount ?? 0);
            const reversedCents = Math.min(previousPaidCents, penaltyCents);
            const paidCents = previousPaidCents - reversedCents;
            penaltyCents -= reversedCents;
            await tx.lateFee.update({
              where: { id: fee.id },
              data: {
                paidAmount: centsToDecimal(paidCents),
                paid: paidCents >= moneyToCents(fee.amount),
              },
            });
          }
        }
      }
      await this.updateLoanBalanceTx(tx, header.loanId, userId, existing.clientId);
      if (requiresReplay) await this.syncLateFeesTx(tx, header.loanId, new Date());

      await tx.auditLog.create({
        data: {
          userId,
          action: 'PAYMENT_VOIDED',
          entityType: 'Payment',
          entityId: id,
          clientId: existing.clientId,
          oldValues,
          newValues: { reason: reason?.trim() || 'Recibo eliminado' },
        },
      });

      return { id, loanId: header.loanId, voided: true };
    });

    invalidateLoanLateFeeSyncMemo(header.loanId);
    invalidateReadCaches();
    return result;
  }

  private historicalPaidState(
    schedules: Array<{
      id: string;
      paidAmount: Prisma.Decimal | number | null;
      paymentAllocs?: Array<{ type: string; amount: Prisma.Decimal | number }>;
      lateFees: Array<{ id: string; paidAmount: Prisma.Decimal | number }>;
    }>,
  ) {
    return new Map(
      schedules.map((schedule) => {
        let allocatedInstallment = 0;
        let allocatedPenalty = 0;
        for (const allocation of schedule.paymentAllocs ?? []) {
          if (allocation.type === 'PENALTY') allocatedPenalty += moneyToCents(allocation.amount);
          else allocatedInstallment += moneyToCents(allocation.amount);
        }
        const fees = new Map<string, number>();
        for (const fee of schedule.lateFees ?? []) {
          const paidCents = moneyToCents(fee.paidAmount ?? 0);
          const allocated = Math.min(paidCents, allocatedPenalty);
          fees.set(fee.id, Math.max(0, paidCents - allocated));
          allocatedPenalty -= allocated;
        }
        return [
          schedule.id,
          {
            installment: Math.max(0, moneyToCents(schedule.paidAmount ?? 0) - allocatedInstallment),
            fees,
          },
        ];
      }),
    );
  }

  private async replayLoanPaymentsTx(
    tx: Prisma.TransactionClient,
    loanId: string,
    options: {
      restoreCancelledSchedules?: boolean;
      protectedPaid?: ReturnType<PaymentsService['historicalPaidState']>;
    } = {},
  ) {
    const loan = await tx.loan.findUnique({
      where: { id: loanId },
      include: {
        schedule: {
          orderBy: { dueDate: 'asc' },
          include: { lateFees: true, paymentAllocs: true },
        },
        payments: {
          orderBy: [{ paymentDate: 'asc' }, { createdAt: 'asc' }],
        },
      },
    });
    if (!loan) throw new NotFoundException('Loan not found');

    const playableSchedules = options.restoreCancelledSchedules
      ? loan.schedule
      : loan.schedule.filter((schedule) => schedule.status !== 'CANCELLED');

    const protectedPaid = options.protectedPaid ?? this.historicalPaidState(loan.schedule);

    await tx.paymentAllocation.deleteMany({
      where: { payment: { loanId: loan.id } },
    });

    type ScheduleState = {
      schedule: (typeof loan.schedule)[number];
      paidAmountCents: number;
      interestPaidCents: number;
      paidDate: Date | null;
      status: 'PENDING' | 'PARTIAL' | 'PAID';
      lateFees: Array<{
        fee: (typeof loan.schedule)[number]['lateFees'][number];
        amountCents: number;
        paidAmountCents: number;
        paid: boolean;
      }>;
    };

    const scheduleStates: ScheduleState[] = playableSchedules.map((schedule) => {
      const historical = protectedPaid.get(schedule.id);
      const paidAmountCents = historical?.installment ?? 0;
      const isPaid = paidAmountCents >= moneyToCents(schedule.amount);
      return {
        schedule,
        paidAmountCents,
        interestPaidCents: Math.min(moneyToCents(schedule.interestPart), paidAmountCents),
        paidDate: isPaid ? schedule.paidDate : null,
        status: isPaid ? 'PAID' : paidAmountCents > 0 ? 'PARTIAL' : 'PENDING',
        lateFees: (schedule.lateFees ?? []).map((fee) => {
          const amountCents = moneyToCents(fee.amount);
          const paidAmountCents = historical?.fees.get(fee.id) ?? 0;
          return { fee, amountCents, paidAmountCents, paid: paidAmountCents >= amountCents };
        }),
      };
    });

    const allocationsToCreate: Array<{
      paymentId: string;
      scheduleId: string;
      amount: number;
      type: 'PRINCIPAL' | 'INTEREST' | 'PENALTY';
    }> = [];

    for (const payment of loan.payments) {
      const paymentAmountCents = moneyToCents(payment.amount);
      let allocatedCents = 0;

      for (const state of scheduleStates) {
        if (allocatedCents >= paymentAmountCents) break;

        let received = false;

        const remainingInterestCents = Math.max(
          0,
          moneyToCents(state.schedule.interestPart) - state.interestPaidCents,
        );
        if (remainingInterestCents > 0 && allocatedCents < paymentAmountCents) {
          const interestCents = Math.min(
            remainingInterestCents,
            paymentAmountCents - allocatedCents,
          );
          if (interestCents > 0) {
            allocationsToCreate.push({
              paymentId: payment.id,
              scheduleId: state.schedule.id,
              amount: centsToDecimal(interestCents),
              type: 'INTEREST',
            });
            allocatedCents += interestCents;
            state.interestPaidCents += interestCents;
            state.paidAmountCents += interestCents;
            received = true;
          }
        }

        const remainingScheduleCents = Math.max(
          0,
          moneyToCents(state.schedule.amount) - state.paidAmountCents,
        );
        if (remainingScheduleCents > 0 && allocatedCents < paymentAmountCents) {
          const principalCents = Math.min(
            remainingScheduleCents,
            paymentAmountCents - allocatedCents,
          );
          if (principalCents > 0) {
            allocationsToCreate.push({
              paymentId: payment.id,
              scheduleId: state.schedule.id,
              amount: centsToDecimal(principalCents),
              type: 'PRINCIPAL',
            });
            allocatedCents += principalCents;
            state.paidAmountCents += principalCents;
            received = true;
          }
        }

        for (const feeState of state.lateFees) {
          if (allocatedCents >= paymentAmountCents) break;
          if (feeState.paid) continue;

          const remainingFeeCents = Math.max(0, feeState.amountCents - feeState.paidAmountCents);
          if (remainingFeeCents <= 0) continue;

          const penaltyCents = Math.min(remainingFeeCents, paymentAmountCents - allocatedCents);
          if (penaltyCents > 0) {
            allocationsToCreate.push({
              paymentId: payment.id,
              scheduleId: state.schedule.id,
              amount: centsToDecimal(penaltyCents),
              type: 'PENALTY',
            });
            allocatedCents += penaltyCents;
            feeState.paidAmountCents += penaltyCents;
            feeState.paid = feeState.paidAmountCents >= feeState.amountCents;
            received = true;
          }
        }

        if (received) {
          const isFull =
            state.paidAmountCents >= moneyToCents(state.schedule.amount) &&
            state.lateFees.every((feeState) => feeState.paidAmountCents >= feeState.amountCents);
          state.status = isFull ? 'PAID' : 'PARTIAL';
          state.paidDate = isFull ? payment.paymentDate : null;
        }
      }

      if (allocatedCents !== paymentAmountCents) {
        throw new BadRequestException('El monto editado excede el saldo pendiente del préstamo.');
      }
    }

    if (allocationsToCreate.length > 0) {
      await tx.paymentAllocation.createMany({ data: allocationsToCreate });
    }

    for (const state of scheduleStates) {
      await tx.paymentSchedule.update({
        where: { id: state.schedule.id },
        data: {
          paidAmount: centsToDecimal(state.paidAmountCents),
          paidDate: state.paidDate,
          status: state.status,
        },
      });
      for (const feeState of state.lateFees) {
        await tx.lateFee.update({
          where: { id: feeState.fee.id },
          data: {
            paidAmount: centsToDecimal(feeState.paidAmountCents),
            paid: feeState.paid,
          },
        });
      }
    }

    const totalPaidCents = scheduleStates.reduce((sum, state) => sum + state.paidAmountCents, 0);
    const allPaid = scheduleStates.every(
      (state) =>
        state.status === 'PAID' &&
        state.lateFees.every((feeState) => feeState.amountCents - feeState.paidAmountCents <= 0),
    );
    const isIndefinite = loan.interestType === 'INDEFINITE';
    const newBalanceCents = isIndefinite
      ? moneyToCents(loan.principal)
      : Math.max(0, moneyToCents(loan.totalAmount) - totalPaidCents);
    const nextStatus =
      !isIndefinite && allPaid
        ? ('PAID' as const)
        : loan.status === 'PAID'
          ? ('ACTIVE' as const)
          : loan.status;

    await tx.loan.update({
      where: { id: loan.id },
      data: {
        balance: centsToDecimal(newBalanceCents),
        status: nextStatus,
      },
    });
  }

  async findByLoan(scope: PortfolioScope, loanId: string) {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      if (!scope.isAdmin && !scope.unrestricted) {
        const rows = await prisma.$queryRaw<
          Array<{ portfolioId: string | null; createdById: string }>
        >(
          Prisma.sql`
            SELECT l.portfolio_id AS "portfolioId", l.created_by AS "createdById"
            FROM loans l
            WHERE l.id = ${loanId}
          `,
        );
        const loan = rows[0];
        if (!loan) throw new NotFoundException('Loan not found');
        const visible =
          loan.createdById === scope.userId ||
          (loan.portfolioId !== null && scope.portfolioIds.includes(loan.portfolioId));
        if (!visible) throw new ForbiddenException('You cannot access this loan');
      }
    } else {
      await assertLoanAccess(scope, loanId);
    }
    return cachedRead(
      `payments:loan:${scopeCacheKey(scope)}:all=${!!scope.unrestricted}:${loanId}`,
      30_000,
      async () => {
        if (typeof hasPgPool === 'function' && hasPgPool()) {
          const paymentRows = await prisma.$queryRaw<
            Array<
              Prisma.PaymentGetPayload<Record<string, never>> & {
                receiverId: string;
                receiverName: string;
              }
            >
          >(
            Prisma.sql`
            SELECT
              p.id, p.loan_id AS "loanId", p.client_id AS "clientId", p.amount,
              p.discount_amount AS "discountAmount",
              p.discount_reason AS "discountReason",
              p.payment_date AS "paymentDate", p.payment_method AS "paymentMethod",
              p.reference, p.notes, p.affects_balance AS "affectsBalance",
              p.account_id AS "accountId", p.latitude, p.longitude,
              p.received_by AS "receivedById", p.created_at AS "createdAt",
              u.id AS "receiverId", u.name AS "receiverName"
            FROM payments p
            JOIN users u ON u.id = p.received_by
            WHERE p.loan_id = ${loanId}
            ORDER BY p.payment_date DESC
          `,
          );
          if (!paymentRows.length) return [];

          const ids = paymentRows.map((row) => row.id);
          const allocationRows = await prisma.$queryRaw<
            Array<Prisma.PaymentAllocationGetPayload<Record<string, never>>>
          >(
            Prisma.sql`
            SELECT
              a.id, a.payment_id AS "paymentId", a.schedule_id AS "scheduleId",
              a.amount, a.type::text AS type
            FROM payment_allocations a
            WHERE a.payment_id IN (${Prisma.join(ids)})
          `,
          );
          const allocationsByPayment = new Map<
            string,
            Array<Prisma.PaymentAllocationGetPayload<Record<string, never>>>
          >();
          for (const allocation of allocationRows) {
            const list = allocationsByPayment.get(allocation.paymentId);
            if (list) list.push(allocation);
            else allocationsByPayment.set(allocation.paymentId, [allocation]);
          }
          return paymentRows.map(({ receiverId, receiverName, ...payment }) => ({
            ...payment,
            receivedBy: { id: receiverId, name: receiverName },
            allocations: allocationsByPayment.get(payment.id) ?? [],
          }));
        }

        return prisma.payment.findMany({
          where: { loanId },
          include: {
            receivedBy: { select: { id: true, name: true } },
            allocations: true,
          },
          orderBy: { paymentDate: 'desc' },
        });
      },
    );
  }

  private isCollectible(status: string): boolean {
    return status === 'PENDING' || status === 'PARTIAL' || status === 'OVERDUE';
  }

  private unpaidFeeCents(schedule: {
    lateFees?: Array<{
      amount: Prisma.Decimal | number;
      paidAmount: Prisma.Decimal | number;
      paid: boolean;
    }>;
  }): number {
    return (schedule.lateFees ?? []).reduce(
      (sum, fee) =>
        sum + (fee.paid ? 0 : Math.max(0, moneyToCents(fee.amount) - moneyToCents(fee.paidAmount))),
      0,
    );
  }

  private isCollectibleSchedule(schedule: {
    status: string;
    lateFees?: Array<{
      amount: Prisma.Decimal | number;
      paidAmount: Prisma.Decimal | number;
      paid: boolean;
    }>;
  }): boolean {
    return (
      this.isCollectible(schedule.status) ||
      (schedule.status === 'PAID' && this.unpaidFeeCents(schedule) > 0)
    );
  }

  private async createNextIndefiniteScheduleTx(
    tx: Prisma.TransactionClient,
    params: {
      loanId: string;
      principal: number;
      interestRate: number;
      paymentFrequency: PaymentFrequency;
      startDate: Date;
      schedules: Array<{ dueDate: Date }>;
    },
  ) {
    const lastDueDate = params.schedules.reduce<Date | null>(
      (latest, schedule) =>
        latest == null || schedule.dueDate > latest ? schedule.dueDate : latest,
      null,
    );
    const dueDate = addPaymentInterval(lastDueDate ?? params.startDate, params.paymentFrequency);
    const amount = calculateIndefiniteInterest(
      params.principal,
      params.interestRate,
      params.paymentFrequency,
    );

    const schedule = await tx.paymentSchedule.upsert({
      where: { loanId_dueDate: { loanId: params.loanId, dueDate } },
      update: {},
      create: {
        loanId: params.loanId,
        dueDate,
        amount,
        principalPart: 0,
        interestPart: amount,
        balanceAfter: params.principal,
      },
    });
    await tx.loan.update({
      where: { id: params.loanId },
      data: { totalAmount: amount },
    });
    return schedule;
  }

  private async updateLoanBalanceTx(
    tx: Prisma.TransactionClient,
    loanId: string,
    userId: string,
    clientId: number,
  ) {
    const loan = await tx.loan.findUnique({
      where: { id: loanId },
      include: { schedule: { include: { lateFees: true } } },
    });
    if (!loan) return;

    const totalPaidCents = loan.schedule.reduce(
      (sum, schedule) => sum + moneyToCents(schedule.paidAmount ?? 0),
      0,
    );
    const allPaid = loan.schedule.every(
      (schedule) =>
        (schedule.status === 'PAID' || schedule.status === 'CANCELLED') &&
        this.unpaidFeeCents(schedule) === 0,
    );
    const isIndefinite = loan.interestType === 'INDEFINITE';
    const newBalanceCents = isIndefinite
      ? moneyToCents(loan.principal)
      : Math.max(0, moneyToCents(loan.totalAmount) - totalPaidCents);

    const nextStatus =
      !isIndefinite && allPaid
        ? 'PAID'
        : loan.status === 'PAID' && newBalanceCents > 0
          ? 'ACTIVE'
          : loan.status;
    await tx.loan.update({
      where: { id: loanId },
      data: {
        balance: centsToDecimal(newBalanceCents),
        status: nextStatus,
      },
    });

    if (loan.status !== nextStatus) {
      await tx.auditLog.create({
        data: {
          userId,
          action: 'LOAN_STATUS_CHANGED',
          entityType: 'Loan',
          entityId: loanId,
          clientId,
          oldValues: { status: loan.status },
          newValues: { status: nextStatus, balance: newBalanceCents / 100 },
        },
      });
    }
  }

  private async reconcilePaymentPromisesTx(
    tx: Prisma.TransactionClient,
    loanId: string,
    paymentAmount: number,
    userId: string,
    clientId: number,
  ) {
    const promises = await tx.paymentPromise.findMany({
      where: { loanId, status: { in: ['PENDING', 'PARTIAL', 'BROKEN'] } },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
    });

    let remainingPaymentCents = moneyToCents(paymentAmount);
    for (const promise of promises) {
      if (remainingPaymentCents <= 0) break;
      const promisedAmountCents = moneyToCents(promise.amount);
      const currentFulfilledCents = moneyToCents(promise.fulfilledAmount);
      const outstandingCents = Math.max(0, promisedAmountCents - currentFulfilledCents);
      if (outstandingCents === 0) continue;

      const appliedCents = Math.min(outstandingCents, remainingPaymentCents);
      const fulfilledAmountCents = currentFulfilledCents + appliedCents;
      const fulfilled = fulfilledAmountCents >= promisedAmountCents;
      const status = fulfilled ? 'FULFILLED' : promise.status === 'BROKEN' ? 'BROKEN' : 'PARTIAL';

      await tx.paymentPromise.update({
        where: { id: promise.id },
        data: { fulfilledAmount: centsToDecimal(fulfilledAmountCents), status },
      });
      if (fulfilled) {
        await tx.task.updateMany({
          where: { collectionInteractionId: promise.interactionId, status: { not: 'COMPLETED' } },
          data: { status: 'COMPLETED' },
        });
      }
      await tx.auditLog.create({
        data: {
          userId,
          action: 'PAYMENT_PROMISE_UPDATED',
          entityType: 'PaymentPromise',
          entityId: promise.id,
          clientId,
          oldValues: {
            fulfilledAmount: currentFulfilledCents / 100,
            status: promise.status,
          },
          newValues: {
            fulfilledAmount: fulfilledAmountCents / 100,
            status,
            paymentApplied: appliedCents / 100,
          },
        },
      });
      remainingPaymentCents -= appliedCents;
    }
  }
}
