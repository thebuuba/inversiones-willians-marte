import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { hasPgPool, Prisma, prisma, runPgTransaction } from '@inversiones/database';
import { randomUUID } from 'node:crypto';
import { paymentReference } from './payment-reference';
import { cachedRead, invalidateReadCaches } from '../../common/read-cache';
import { CreateInvestorPaymentDto } from './dto/create-investor-payment.dto';
import { InvestmentsService } from '../investments/investments.service';
import {
  getInvestmentPeriodStatus,
  investmentBusinessDate,
  type InterestAllocation,
} from '../investments/investment-period-status';

type InvestorPaymentWithReceiver = Prisma.InvestorPaymentGetPayload<{
  include: { receivedBy: { select: { id: true; name: true } } };
}>;
type PaymentResult = InvestorPaymentWithReceiver & { allocations: InterestAllocation[] };

@Injectable()
export class InvestorPaymentsService {
  constructor(private investments: InvestmentsService) {}

  async create(dto: CreateInvestorPaymentDto, userId: string): Promise<PaymentResult> {
    const resolved = await this.resolveInvestment(dto.investmentId, dto.investorId);
    if (dto.investorId && dto.investorId !== resolved.investorId)
      throw new BadRequestException('La inversión no pertenece al inversionista indicado');
    const affectsBalance = dto.affectsBalance ?? true;
    const useDirectSql = typeof hasPgPool === 'function' && hasPgPool();
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const result = useDirectSql
          ? await runPgTransaction(
              async (tx) => {
                const investmentRows = await tx.$queryRaw<
                  Array<Prisma.InvestorInvestmentGetPayload<Record<string, never>>>
                >`
                  SELECT
                    ii.id, ii.investor_id AS "investorId", ii.code, ii.capital,
                    ii.monthly_payment AS "monthlyPayment", ii.rate,
                    ii.start_date AS "startDate", ii.term, ii.status::text AS status, ii.notes,
                    ii.scheduled_withdrawal_date AS "scheduledWithdrawalDate",
                    ii.scheduled_withdrawal_amount AS "scheduledWithdrawalAmount",
                    ii.scheduled_withdrawal_notes AS "scheduledWithdrawalNotes",
                    ii.scheduled_withdrawal_created_at AS "scheduledWithdrawalCreatedAt",
                    ii.scheduled_withdrawal_created_by AS "scheduledWithdrawalCreatedById",
                    ii.created_by AS "createdById", ii.created_at AS "createdAt",
                    ii.updated_at AS "updatedAt"
                  FROM investor_investments ii
                  WHERE ii.id = ${resolved.id}
                  LIMIT 1
                `;
                const investment = investmentRows[0];
                if (!investment) throw new NotFoundException('Inversión no encontrada');

                const [existingPayments, existingMovements] = await Promise.all([
                  tx.$queryRaw<Array<Prisma.InvestorPaymentGetPayload<Record<string, never>>>>`
                    SELECT
                      p.id, p.receipt_number AS "receiptNumber",
                      p.investor_id AS "investorId", p.investment_id AS "investmentId",
                      p.amount, p.period_month AS "periodMonth", p.period_year AS "periodYear",
                      p.payment_date AS "paymentDate", p.payment_method AS "paymentMethod",
                      p.reference, p.notes, p.affects_balance AS "affectsBalance",
                      p.account_id AS "accountId", p.received_by AS "receivedById",
                      p.created_at AS "createdAt"
                    FROM investor_payments p
                    WHERE p.investment_id = ${investment.id}
                  `,
                  tx.$queryRaw<
                    Array<Prisma.InvestorInvestmentMovementGetPayload<Record<string, never>>>
                  >`
                    SELECT
                      m.id, m.investment_id AS "investmentId", m.type::text AS type,
                      m.amount, m.movement_date AS "movementDate", m.notes,
                      m.affects_balance AS "affectsBalance",
                      m.created_by AS "createdById", m.created_at AS "createdAt"
                    FROM investor_investment_movements m
                    WHERE m.investment_id = ${investment.id}
                  `,
                ]);

                const ledger = (payments = existingPayments) =>
                  getInvestmentPeriodStatus(
                    investment.startDate ??
                      (investment.createdAt ? investmentBusinessDate(investment.createdAt) : null),
                    payments,
                    new Date(),
                    investment.monthlyPayment,
                    {
                      rate: investment.rate,
                      capital: investment.capital,
                      movements: existingMovements,
                    },
                  );
                const reference = dto.requestId
                  ? `request:${dto.requestId}|${dto.reference ?? ''}`
                  : (dto.reference ?? null);
                if (dto.requestId) {
                  const prefix = `request:${dto.requestId}|%`;
                  const existingRows = await tx.$queryRaw<
                    Array<
                      Prisma.InvestorPaymentGetPayload<Record<string, never>> & {
                        receiverId: string;
                        receiverName: string;
                      }
                    >
                  >`
                    SELECT
                      p.id, p.receipt_number AS "receiptNumber",
                      p.investor_id AS "investorId", p.investment_id AS "investmentId",
                      p.amount, p.period_month AS "periodMonth", p.period_year AS "periodYear",
                      p.payment_date AS "paymentDate", p.payment_method AS "paymentMethod",
                      p.reference, p.notes, p.affects_balance AS "affectsBalance",
                      p.account_id AS "accountId", p.received_by AS "receivedById",
                      p.created_at AS "createdAt",
                      u.id AS "receiverId", u.name AS "receiverName"
                    FROM investor_payments p
                    JOIN users u ON u.id = p.received_by
                    WHERE p.investment_id = ${investment.id} AND p.reference LIKE ${prefix}
                    LIMIT 1
                  `;
                  const existingRow = existingRows[0];
                  if (existingRow) {
                    const { receiverId, receiverName, ...existing } = existingRow;
                    if (
                      Number(existing.amount) !== dto.amount ||
                      existing.periodMonth !== dto.periodMonth ||
                      existing.periodYear !== dto.periodYear ||
                      existing.paymentDate.getTime() !== new Date(dto.paymentDate).getTime() ||
                      (existing.affectsBalance ?? true) !== affectsBalance
                    ) {
                      throw new ConflictException(
                        'Esta solicitud ya fue registrada con otros datos',
                      );
                    }
                    return {
                      ...existing,
                      receivedBy: { id: receiverId, name: receiverName },
                      reference: paymentReference(existing.reference),
                      allocations: ledger().paymentAllocations[existing.id] ?? [],
                    };
                  }
                }
                if (investment.status !== 'ACTIVE')
                  throw new BadRequestException(
                    'Solo las inversiones activas pueden recibir pagos',
                  );
                const before = ledger();
                if (
                  !dto.allowCustomAmount &&
                  (dto.periodMonth !== before.currentPeriodMonth ||
                    dto.periodYear !== before.currentPeriodYear)
                )
                  throw new BadRequestException(
                    'El período cambió. Actualiza la inversión antes de pagar',
                  );
                if (
                  !Number.isFinite(dto.amount) ||
                  dto.amount <= 0 ||
                  (!dto.allowCustomAmount &&
                    Math.round(dto.amount * 100) > Math.round(before.pendingAmount * 100))
                ) {
                  throw new BadRequestException(
                    dto.allowCustomAmount
                      ? 'El monto del interés acordado debe ser mayor que cero'
                      : 'El monto debe ser mayor que cero y no superar el interés pendiente',
                  );
                }
                const lastReceiptRows = await tx.$queryRaw<Array<{ receiptNumber: number }>>`
                  SELECT receipt_number AS "receiptNumber"
                  FROM investor_payments
                  ORDER BY receipt_number DESC
                  LIMIT 1
                `;
                const receiptNumber = (lastReceiptRows[0]?.receiptNumber ?? 0) + 1;
                const paymentId = randomUUID();
                const paymentDate = new Date(dto.paymentDate);

                const insertedRows = await tx.$queryRaw<
                  Array<Prisma.InvestorPaymentGetPayload<Record<string, never>>>
                >`
                  INSERT INTO investor_payments (
                    id, investor_id, investment_id, receipt_number, amount,
                    period_month, period_year, payment_date, payment_method,
                    reference, notes, affects_balance, received_by, created_at
                  )
                  VALUES (
                    ${paymentId}, ${investment.investorId}, ${investment.id},
                    ${receiptNumber}, ${dto.amount},
                    ${before.currentPeriodMonth}, ${before.currentPeriodYear},
                    ${paymentDate}, ${dto.paymentMethod ?? null},
                    ${reference}, ${dto.notes ?? null}, ${affectsBalance}, ${userId}, NOW()
                  )
                  RETURNING
                    id, receipt_number AS "receiptNumber",
                    investor_id AS "investorId", investment_id AS "investmentId",
                    amount, period_month AS "periodMonth", period_year AS "periodYear",
                    payment_date AS "paymentDate", payment_method AS "paymentMethod",
                    reference, notes, affects_balance AS "affectsBalance",
                    account_id AS "accountId", received_by AS "receivedById",
                    created_at AS "createdAt"
                `;
                const userRows = await tx.$queryRaw<Array<{ id: string; name: string }>>`
                  SELECT id, name FROM users WHERE id = ${userId} LIMIT 1
                `;
                const payment = {
                  ...insertedRows[0],
                  receivedBy: userRows[0] ?? { id: userId, name: '' },
                };

                const auditNewValues = JSON.stringify({
                  investorId: investment.investorId,
                  investmentId: investment.id,
                  amount: dto.amount,
                  periodMonth: before.currentPeriodMonth,
                  periodYear: before.currentPeriodYear,
                  receiptNumber,
                  affectsBalance,
                });
                await tx.$executeRaw`
                  INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, new_values, created_at)
                  VALUES (${randomUUID()}, ${userId}, 'INVESTOR_PAYMENT_CREATED', 'InvestorPayment', ${payment.id}, ${auditNewValues}::jsonb, NOW())
                `;
                return {
                  ...payment,
                  reference: paymentReference(payment.reference),
                  allocations:
                    ledger([...existingPayments, insertedRows[0]]).paymentAllocations[payment.id] ??
                    [],
                };
              },
              { isolationLevel: 'Serializable' },
            )
          : await prisma.$transaction(
              async (tx) => {
                const investment = await tx.investorInvestment.findUnique({
                  where: { id: resolved.id },
                  include: { payments: true, movements: true },
                });
                if (!investment) throw new NotFoundException('Inversión no encontrada');
                const ledger = (payments = investment.payments) =>
                  getInvestmentPeriodStatus(
                    investment.startDate ??
                      (investment.createdAt ? investmentBusinessDate(investment.createdAt) : null),
                    payments,
                    new Date(),
                    investment.monthlyPayment,
                    {
                      rate: investment.rate,
                      capital: investment.capital,
                      movements: investment.movements,
                    },
                  );
                const reference = dto.requestId
                  ? `request:${dto.requestId}|${dto.reference ?? ''}`
                  : dto.reference;
                if (dto.requestId) {
                  const existing = await tx.investorPayment.findFirst({
                    where: {
                      investmentId: investment.id,
                      reference: { startsWith: `request:${dto.requestId}|` },
                    },
                    include: { receivedBy: { select: { id: true, name: true } } },
                  });
                  if (existing) {
                    if (
                      Number(existing.amount) !== dto.amount ||
                      existing.periodMonth !== dto.periodMonth ||
                      existing.periodYear !== dto.periodYear ||
                      existing.paymentDate.getTime() !== new Date(dto.paymentDate).getTime() ||
                      (existing.affectsBalance ?? true) !== affectsBalance
                    ) {
                      throw new ConflictException(
                        'Esta solicitud ya fue registrada con otros datos',
                      );
                    }
                    return {
                      ...existing,
                      reference: paymentReference(existing.reference),
                      allocations: ledger().paymentAllocations[existing.id] ?? [],
                    };
                  }
                }
                if (investment.status !== 'ACTIVE')
                  throw new BadRequestException(
                    'Solo las inversiones activas pueden recibir pagos',
                  );
                const before = ledger();
                if (
                  !dto.allowCustomAmount &&
                  (dto.periodMonth !== before.currentPeriodMonth ||
                    dto.periodYear !== before.currentPeriodYear)
                )
                  throw new BadRequestException(
                    'El período cambió. Actualiza la inversión antes de pagar',
                  );
                if (
                  !Number.isFinite(dto.amount) ||
                  dto.amount <= 0 ||
                  (!dto.allowCustomAmount &&
                    Math.round(dto.amount * 100) > Math.round(before.pendingAmount * 100))
                ) {
                  throw new BadRequestException(
                    dto.allowCustomAmount
                      ? 'El monto del interés acordado debe ser mayor que cero'
                      : 'El monto debe ser mayor que cero y no superar el interés pendiente',
                  );
                }
                const lastReceipt = await tx.investorPayment.findFirst({
                  orderBy: { receiptNumber: 'desc' },
                  select: { receiptNumber: true },
                });
                const receiptNumber = (lastReceipt?.receiptNumber ?? 0) + 1;
                const payment = await tx.investorPayment.create({
                  data: {
                    investorId: investment.investorId,
                    investmentId: investment.id,
                    receiptNumber,
                    amount: dto.amount,
                    periodMonth: before.currentPeriodMonth,
                    periodYear: before.currentPeriodYear,
                    paymentDate: new Date(dto.paymentDate),
                    paymentMethod: dto.paymentMethod,
                    reference,
                    notes: dto.notes,
                    affectsBalance,
                    receivedById: userId,
                  },
                  include: { receivedBy: { select: { id: true, name: true } } },
                });
                await tx.auditLog.create({
                  data: {
                    userId,
                    action: 'INVESTOR_PAYMENT_CREATED',
                    entityType: 'InvestorPayment',
                    entityId: payment.id,
                    newValues: {
                      investorId: investment.investorId,
                      investmentId: investment.id,
                      amount: dto.amount,
                      periodMonth: before.currentPeriodMonth,
                      periodYear: before.currentPeriodYear,
                      receiptNumber,
                      affectsBalance,
                    },
                  },
                });
                return {
                  ...payment,
                  reference: paymentReference(payment.reference),
                  allocations:
                    ledger([...investment.payments, payment]).paymentAllocations[payment.id] ?? [],
                };
              },
              { isolationLevel: 'Serializable' },
            );
        invalidateReadCaches();
        return result;
      } catch (error: unknown) {
        if (
          error instanceof BadRequestException ||
          error instanceof NotFoundException ||
          error instanceof ConflictException
        )
          throw error;
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
          if ((error.code === 'P2002' || error.code === 'P2034') && attempt < 3) continue;
          if (error.code === 'P2002' || error.code === 'P2034')
            throw new ConflictException(
              'No se pudo registrar el pago concurrente. Actualiza e intenta de nuevo',
            );
        }
        const pgCode =
          typeof error === 'object' && error !== null && 'code' in error
            ? (error as { code?: unknown }).code
            : undefined;
        if ((pgCode === '23505' || pgCode === '40001' || pgCode === '40P01') && attempt < 3)
          continue;
        if (pgCode === '23505' || pgCode === '40001' || pgCode === '40P01')
          throw new ConflictException(
            'No se pudo registrar el pago concurrente. Actualiza e intenta de nuevo',
          );
        throw error;
      }
    }
    throw new ConflictException('No se pudo registrar el pago');
  }

  async findByInvestor(investorId: string) {
    return cachedRead(`investor-payments:investor:${investorId}`, 30_000, async () => {
      const useDirectSql = typeof hasPgPool === 'function' && hasPgPool();
      let payments: InvestorPaymentWithReceiver[];
      if (useDirectSql) {
        const rawPayments = await prisma.$queryRaw<
          Array<
            Prisma.InvestorPaymentGetPayload<Record<string, never>> & {
              receiverId: string;
              receiverName: string;
            }
          >
        >(
          Prisma.sql`
            SELECT
              p.id, p.receipt_number AS "receiptNumber",
              p.investor_id AS "investorId", p.investment_id AS "investmentId",
              p.amount, p.period_month AS "periodMonth", p.period_year AS "periodYear",
              p.payment_date AS "paymentDate", p.payment_method AS "paymentMethod",
              p.reference, p.notes, p.affects_balance AS "affectsBalance",
              p.account_id AS "accountId", p.received_by AS "receivedById",
              p.created_at AS "createdAt",
              u.id AS "receiverId", u.name AS "receiverName"
            FROM investor_payments p
            JOIN users u ON u.id = p.received_by
            WHERE p.investor_id = ${investorId}
            ORDER BY p.period_year DESC, p.period_month DESC, p.receipt_number DESC
          `,
        );
        payments = rawPayments.map(({ receiverId, receiverName, ...payment }) => ({
          ...payment,
          receivedBy: { id: receiverId, name: receiverName },
        }));
      } else {
        payments = await prisma.investorPayment.findMany({
          where: { investorId },
          include: { receivedBy: { select: { id: true, name: true } } },
          orderBy: [{ periodYear: 'desc' }, { periodMonth: 'desc' }, { receiptNumber: 'desc' }],
        });
      }
      const paymentsByInvestment = new Map<string, typeof payments>();
      for (const payment of payments) {
        if (!payment.investmentId) continue;
        const list = paymentsByInvestment.get(payment.investmentId);
        if (list) list.push(payment);
        else paymentsByInvestment.set(payment.investmentId, [payment]);
      }
      const ids = [...paymentsByInvestment.keys()];
      let details: Array<
        Prisma.InvestorInvestmentGetPayload<Record<string, never>> & {
          movements: Array<Prisma.InvestorInvestmentMovementGetPayload<Record<string, never>>>;
        }
      >;
      if (useDirectSql) {
        if (!ids.length) {
          details = [];
        } else {
          const investmentRows = await prisma.$queryRaw<
            Array<Prisma.InvestorInvestmentGetPayload<Record<string, never>>>
          >(
            Prisma.sql`
              SELECT
                ii.id, ii.investor_id AS "investorId", ii.code, ii.capital,
                ii.monthly_payment AS "monthlyPayment", ii.rate,
                ii.start_date AS "startDate", ii.term, ii.status::text AS status, ii.notes,
                ii.scheduled_withdrawal_date AS "scheduledWithdrawalDate",
                ii.scheduled_withdrawal_amount AS "scheduledWithdrawalAmount",
                ii.scheduled_withdrawal_notes AS "scheduledWithdrawalNotes",
                ii.scheduled_withdrawal_created_at AS "scheduledWithdrawalCreatedAt",
                ii.scheduled_withdrawal_created_by AS "scheduledWithdrawalCreatedById",
                ii.created_by AS "createdById", ii.created_at AS "createdAt",
                ii.updated_at AS "updatedAt"
              FROM investor_investments ii
              WHERE ii.id IN (${Prisma.join(ids)})
            `,
          );
          const movementRows = await prisma.$queryRaw<
            Array<Prisma.InvestorInvestmentMovementGetPayload<Record<string, never>>>
          >(
            Prisma.sql`
              SELECT
                m.id, m.investment_id AS "investmentId", m.type::text AS type,
                m.amount, m.movement_date AS "movementDate", m.notes,
                m.affects_balance AS "affectsBalance",
                m.created_by AS "createdById", m.created_at AS "createdAt"
              FROM investor_investment_movements m
              WHERE m.investment_id IN (${Prisma.join(ids)})
            `,
          );
          const movementsByInvestment = new Map<
            string,
            Array<Prisma.InvestorInvestmentMovementGetPayload<Record<string, never>>>
          >();
          for (const movement of movementRows) {
            const list = movementsByInvestment.get(movement.investmentId);
            if (list) list.push(movement);
            else movementsByInvestment.set(movement.investmentId, [movement]);
          }
          details = investmentRows.map((investment) => ({
            ...investment,
            movements: movementsByInvestment.get(investment.id) ?? [],
          }));
        }
      } else {
        details = ids.length
          ? await prisma.investorInvestment.findMany({
              where: { id: { in: ids } },
              include: { movements: true },
            })
          : [];
      }
      const allocations = new Map(
        details.flatMap((detail) => {
          const investmentPayments = paymentsByInvestment.get(detail.id) ?? [];
          const status = this.investments.periodStatus({
            ...detail,
            payments: investmentPayments,
          });
          return investmentPayments.map(
            (payment) => [payment.id, status.paymentAllocations[payment.id] ?? []] as const,
          );
        }),
      );
      return payments.map((payment) => ({
        ...payment,
        reference: paymentReference(payment.reference),
        allocations: allocations.get(payment.id) ?? [],
      }));
    });
  }
  async findByInvestment(investmentId: string) {
    const detail = await this.investments.findOne(investmentId);
    return detail.payments;
  }

  async checkPeriod(
    periodMonth: number,
    periodYear: number,
    investmentId?: string,
    investorId?: string,
  ) {
    return cachedRead(
      `investor-payments:check:${periodMonth}:${periodYear}:${investmentId ?? ''}:${investorId ?? ''}`,
      30_000,
      async () => {
        const investment = await this.resolveInvestment(investmentId, investorId);
        const detail = await this.investments.findOne(investment.id);
        if (
          detail.pendingPeriods.some(
            (period) =>
              period.periodMonth === periodMonth &&
              period.periodYear === periodYear &&
              period.balance > 0,
          )
        )
          return null;
        // A receipt for a partial payment does not mean the month is fully settled.
        if (detail.currentPeriodMonth === periodMonth && detail.currentPeriodYear === periodYear)
          return null;
        return (
          detail.payments.find((payment) =>
            payment.allocations.some(
              (allocation) =>
                allocation.periodMonth === periodMonth && allocation.periodYear === periodYear,
            ),
          ) ?? null
        );
      },
    );
  }

  private async resolveInvestment(investmentId?: string, investorId?: string) {
    if (investmentId) {
      const investment =
        typeof hasPgPool === 'function' && hasPgPool()
          ? (
              await prisma.$queryRaw<
                Array<Prisma.InvestorInvestmentGetPayload<Record<string, never>>>
              >(
                Prisma.sql`
                  SELECT
                    ii.id, ii.investor_id AS "investorId", ii.code, ii.capital,
                    ii.monthly_payment AS "monthlyPayment", ii.rate,
                    ii.start_date AS "startDate", ii.term, ii.status::text AS status, ii.notes,
                    ii.scheduled_withdrawal_date AS "scheduledWithdrawalDate",
                    ii.scheduled_withdrawal_amount AS "scheduledWithdrawalAmount",
                    ii.scheduled_withdrawal_notes AS "scheduledWithdrawalNotes",
                    ii.scheduled_withdrawal_created_at AS "scheduledWithdrawalCreatedAt",
                    ii.scheduled_withdrawal_created_by AS "scheduledWithdrawalCreatedById",
                    ii.created_by AS "createdById", ii.created_at AS "createdAt",
                    ii.updated_at AS "updatedAt"
                  FROM investor_investments ii
                  WHERE ii.id = ${investmentId}
                `,
              )
            )[0]
          : await prisma.investorInvestment.findUnique({
              where: { id: investmentId },
            });
      if (!investment) throw new NotFoundException('Inversión no encontrada');
      return investment;
    }
    if (investorId) return this.investments.resolveSingleActiveInvestment(investorId);
    throw new BadRequestException('Selecciona una inversión');
  }
}
