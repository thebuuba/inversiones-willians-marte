import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { prisma, Prisma } from '@inversiones/database';
import { paymentReference } from '../investor-payments/payment-reference';
import { runSerializableTransaction } from '../payments/serializable-transaction';
import { AddCapitalDto } from './dto/add-capital.dto';
import { CreateInvestmentDto } from './dto/create-investment.dto';
import { ScheduleWithdrawalDto } from './dto/schedule-withdrawal.dto';
import { UpdateInvestmentDto } from './dto/update-investment.dto';
import { WithdrawCapitalDto } from './dto/withdraw-capital.dto';
import { getInvestmentPeriodStatus, investmentBusinessDate } from './investment-period-status';
import { invalidateReadCaches } from '../../common/read-cache';

@Injectable()
export class InvestmentsService {
  async create(investorId: string, dto: CreateInvestmentDto, userId: string) {
    const investor = await prisma.investor.findUnique({
      where: { id: investorId },
      select: { id: true, code: true },
    });
    if (!investor) throw new NotFoundException('Investor not found');

    const monthlyPayment = this.calculateMonthlyPayment(dto.capital, dto.rate);

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const investment = await prisma.$transaction(
          async (tx) => {
            const count = await tx.investorInvestment.count({ where: { investorId } });
            const code = `${investor.code}-${String(count + 1).padStart(2, '0')}`;
            const created = await tx.investorInvestment.create({
              data: {
                investorId,
                code,
                capital: dto.capital,
                monthlyPayment,
                rate: dto.rate,
                startDate: dto.startDate
                  ? new Date(dto.startDate)
                  : investmentBusinessDate(new Date()),
                term: dto.term,
                notes: dto.notes,
                createdById: userId,
              },
              include: this.detailInclude(),
            });
            await tx.auditLog.create({
              data: {
                userId,
                action: 'INVESTMENT_CREATED',
                entityType: 'InvestorInvestment',
                entityId: created.id,
                newValues: {
                  investorId,
                  code: created.code,
                  capital: dto.capital,
                  monthlyPayment,
                  rate: dto.rate,
                },
              },
            });
            return created;
          },
          { isolationLevel: 'Serializable' },
        );
        return this.toInvestmentDetail(investment);
      } catch (error: unknown) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
          if ((error.code === 'P2002' || error.code === 'P2034') && attempt < 3) continue;
          if (error.code === 'P2002') {
            throw new ConflictException('No se pudo reservar un código de inversión único');
          }
        }
        throw error;
      }
    }

    throw new ConflictException('No se pudo crear la inversión después de varios intentos');
  }

  async listByInvestor(investorId: string) {
    const investor = await prisma.investor.findUnique({
      where: { id: investorId },
      select: { id: true },
    });
    if (!investor) throw new NotFoundException('Investor not found');

    const investments = await prisma.investorInvestment.findMany({
      where: { investorId },
      include: {
        movements: true,
        payments: {
          orderBy: [{ periodYear: 'desc' }, { periodMonth: 'desc' }],
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    return investments.map((investment) => this.toInvestmentSummary(investment));
  }

  async findOne(id: string) {
    const investment = await prisma.investorInvestment.findUnique({
      where: { id },
      include: this.detailInclude(),
    });
    if (!investment) throw new NotFoundException('Investment not found');
    return this.toInvestmentDetail(investment);
  }

  async update(id: string, dto: UpdateInvestmentDto, userId: string) {
    await runSerializableTransaction(async (tx) => {
      const investment = await tx.investorInvestment.findUnique({
        where: { id },
        include: {
          payments: { take: 1, select: { id: true } },
          movements: { take: 1, select: { id: true } },
        },
      });
      if (!investment) throw new NotFoundException('Investment not found');

      const capital = dto.capital ?? Number(investment.capital);
      const rate = dto.rate ?? Number(investment.rate);
      const startDate = dto.startDate === undefined ? undefined : new Date(dto.startDate);
      const financialChange =
        capital !== Number(investment.capital) ||
        rate !== Number(investment.rate) ||
        (startDate !== undefined && startDate.getTime() !== investment.startDate?.getTime());
      if (financialChange && (investment.payments.length || investment.movements.length)) {
        throw new BadRequestException(
          'Esta inversión ya tiene pagos o movimientos. Usa Sumar capital o Retirar capital para conservar su historial.',
        );
      }

      const data = {
        term: dto.term,
        notes: dto.notes,
        status: dto.status,
        ...(financialChange && {
          capital: dto.capital,
          rate: dto.rate,
          startDate,
          monthlyPayment: this.calculateMonthlyPayment(capital, rate),
        }),
      };
      await tx.investorInvestment.update({ where: { id }, data });
      await tx.auditLog.create({
        data: {
          userId,
          action: 'INVESTMENT_UPDATED',
          entityType: 'InvestorInvestment',
          entityId: id,
          newValues: { ...data, startDate: data.startDate?.toISOString() },
        },
      });
    });
    return this.findOne(id);
  }

  private assertConsistentPayment(investment: {
    capital: Prisma.Decimal;
    rate: Prisma.Decimal;
    monthlyPayment: Prisma.Decimal;
  }) {
    const expected = this.calculateMonthlyPayment(
      Number(investment.capital),
      Number(investment.rate),
    );
    if (Math.round(Number(investment.monthlyPayment) * 100) !== Math.round(expected * 100)) {
      throw new BadRequestException(
        'Esta inversión tiene una mensualidad pactada distinta a la tasa. Usa una nueva inversión para conservar su historial.',
      );
    }
  }

  async scheduleWithdrawal(id: string, dto: ScheduleWithdrawalDto, userId: string) {
    await runSerializableTransaction(async (tx) => {
      const investment = await tx.investorInvestment.findUnique({ where: { id } });
      if (!investment) throw new NotFoundException('Investment not found');
      if (investment.status !== 'ACTIVE') {
        throw new BadRequestException('Solo se puede programar retiro en una inversión activa.');
      }
      if (!Number.isFinite(dto.amount) || dto.amount <= 0) {
        throw new BadRequestException('El monto programado debe ser mayor que cero.');
      }
      const currentCapital = Number(investment.capital);
      if (Math.round(dto.amount * 100) > Math.round(currentCapital * 100)) {
        throw new BadRequestException(
          'El monto programado supera el capital actual de la inversión.',
        );
      }

      const dateOnly = dto.scheduledDate.slice(0, 10);
      const scheduledWithdrawalDate = new Date(`${dateOnly}T12:00:00.000Z`);
      if (Number.isNaN(scheduledWithdrawalDate.getTime())) {
        throw new BadRequestException('La fecha programada de retiro no es válida.');
      }

      const trimmedNotes = dto.notes?.trim() || null;
      await tx.investorInvestment.update({
        where: { id },
        data: {
          scheduledWithdrawalDate,
          scheduledWithdrawalAmount: dto.amount,
          scheduledWithdrawalNotes: trimmedNotes,
          scheduledWithdrawalCreatedAt: new Date(),
          scheduledWithdrawalCreatedById: userId,
        },
      });
      await tx.auditLog.create({
        data: {
          userId,
          action: 'INVESTMENT_WITHDRAWAL_SCHEDULED',
          entityType: 'InvestorInvestment',
          entityId: id,
          newValues: {
            investmentId: id,
            investorId: investment.investorId,
            scheduledDate: dateOnly,
            amount: dto.amount,
            notes: trimmedNotes,
          },
        },
      });
    });

    return this.findOne(id);
  }

  async cancelScheduledWithdrawal(id: string, userId: string) {
    await runSerializableTransaction(async (tx) => {
      const investment = await tx.investorInvestment.findUnique({ where: { id } });
      if (!investment) throw new NotFoundException('Investment not found');

      await tx.investorInvestment.update({
        where: { id },
        data: {
          scheduledWithdrawalDate: null,
          scheduledWithdrawalAmount: null,
          scheduledWithdrawalNotes: null,
          scheduledWithdrawalCreatedAt: null,
          scheduledWithdrawalCreatedById: null,
        },
      });
      await tx.auditLog.create({
        data: {
          userId,
          action: 'INVESTMENT_WITHDRAWAL_SCHEDULE_CANCELLED',
          entityType: 'InvestorInvestment',
          entityId: id,
          oldValues: {
            scheduledWithdrawalDate: investment.scheduledWithdrawalDate?.toISOString() ?? null,
            scheduledWithdrawalAmount:
              investment.scheduledWithdrawalAmount != null
                ? Number(investment.scheduledWithdrawalAmount)
                : null,
            scheduledWithdrawalNotes: investment.scheduledWithdrawalNotes ?? null,
          },
        },
      });
    });

    return this.findOne(id);
  }

  async withdrawCapital(id: string, dto: WithdrawCapitalDto, userId: string) {
    const affectsBalance = dto.affectsBalance ?? true;
    const interestAmount = dto.interestAmount ?? 0;
    if (!Number.isFinite(interestAmount) || interestAmount < 0) {
      throw new BadRequestException('El monto de interés acordado debe ser cero o mayor.');
    }
    const hasInterest = Math.round(interestAmount * 100) > 0;

    await runSerializableTransaction(async (tx) => {
      const investment = hasInterest
        ? await tx.investorInvestment.findUnique({
            where: { id },
            include: { payments: true, movements: true },
          })
        : await tx.investorInvestment.findUnique({ where: { id } });
      if (!investment) throw new NotFoundException('Investment not found');

      if (dto.requestId && hasInterest) {
        const existing = await tx.investorPayment.findFirst({
          where: {
            investmentId: id,
            reference: { startsWith: `request:${dto.requestId}|` },
          },
          select: { id: true },
        });
        if (existing) {
          return;
        }
      }

      if (investment.status !== 'ACTIVE') {
        throw new BadRequestException('Solo se puede retirar capital de una inversión activa.');
      }
      if (!Number.isFinite(dto.amount) || dto.amount <= 0) {
        throw new BadRequestException('El monto del retiro debe ser mayor que cero.');
      }
      const previousCapital = Number(investment.capital);
      if (Math.round(dto.amount * 100) > Math.round(previousCapital * 100)) {
        throw new BadRequestException(
          'El monto del retiro supera el capital actual de la inversión.',
        );
      }
      this.assertConsistentPayment(investment);

      let createdPaymentId: string | undefined;
      let createdReceiptNumber: number | undefined;
      if (hasInterest) {
        const before = this.periodStatus(investment);
        const lastReceipt = await tx.investorPayment.findFirst({
          orderBy: { receiptNumber: 'desc' },
          select: { receiptNumber: true },
        });
        const receiptNumber = (lastReceipt?.receiptNumber ?? 0) + 1;
        const reference = dto.requestId
          ? `request:${dto.requestId}|${dto.reference ?? ''}`
          : dto.reference;
        const payment = await tx.investorPayment.create({
          data: {
            investorId: investment.investorId,
            investmentId: investment.id,
            receiptNumber,
            amount: interestAmount,
            periodMonth: before.currentPeriodMonth,
            periodYear: before.currentPeriodYear,
            paymentDate: new Date(dto.movementDate),
            paymentMethod: dto.paymentMethod,
            reference,
            notes: dto.notes?.trim() || 'Interés acordado al retirar capital',
            affectsBalance,
            receivedById: userId,
          },
        });
        createdPaymentId = payment.id;
        createdReceiptNumber = receiptNumber;
        await tx.auditLog.create({
          data: {
            userId,
            action: 'INVESTOR_PAYMENT_CREATED',
            entityType: 'InvestorPayment',
            entityId: payment.id,
            newValues: {
              investorId: investment.investorId,
              investmentId: investment.id,
              amount: interestAmount,
              periodMonth: before.currentPeriodMonth,
              periodYear: before.currentPeriodYear,
              receiptNumber,
              withCapitalWithdrawal: true,
              affectsBalance,
            },
          },
        });
      }

      const nextCapital = Math.round((previousCapital - dto.amount) * 100) / 100;
      const closed = nextCapital === 0;
      const hasScheduledWithdrawal = investment.scheduledWithdrawalDate != null;
      const scheduledAmountCents = Math.round(
        Number(investment.scheduledWithdrawalAmount ?? 0) * 100,
      );
      const shouldClearSchedule =
        hasScheduledWithdrawal &&
        (closed ||
          dto.clearScheduledWithdrawal === true ||
          (dto.clearScheduledWithdrawal !== false &&
            Math.round(dto.amount * 100) >= scheduledAmountCents));
      const shouldCapSchedule =
        hasScheduledWithdrawal &&
        !shouldClearSchedule &&
        scheduledAmountCents > Math.round(nextCapital * 100);

      await tx.investorInvestment.update({
        where: { id },
        data: {
          capital: nextCapital,
          monthlyPayment: closed
            ? 0
            : this.calculateMonthlyPayment(nextCapital, Number(investment.rate)),
          ...(closed && { status: 'CLOSED' as const }),
          ...(shouldClearSchedule && {
            scheduledWithdrawalDate: null,
            scheduledWithdrawalAmount: null,
            scheduledWithdrawalNotes: null,
            scheduledWithdrawalCreatedAt: null,
            scheduledWithdrawalCreatedById: null,
          }),
          ...(shouldCapSchedule && {
            scheduledWithdrawalAmount: nextCapital,
          }),
        },
      });
      const movement = await tx.investorInvestmentMovement.create({
        data: {
          investmentId: id,
          type: 'CAPITAL_WITHDRAWAL',
          amount: dto.amount,
          movementDate: new Date(dto.movementDate),
          notes: dto.notes,
          affectsBalance,
          createdById: userId,
        },
      });
      await tx.auditLog.create({
        data: {
          userId,
          action: 'INVESTMENT_CAPITAL_WITHDRAWN',
          entityType: 'InvestorInvestmentMovement',
          entityId: movement.id,
          newValues: {
            investmentId: id,
            amount: dto.amount,
            previousCapital,
            nextCapital,
            movementDate: dto.movementDate,
            closed,
            affectsBalance,
            ...(hasInterest && {
              interestAmount,
              paymentId: createdPaymentId,
              receiptNumber: createdReceiptNumber,
            }),
          },
        },
      });
    });
    invalidateReadCaches();
    return this.findOne(id);
  }

  async addCapital(id: string, dto: AddCapitalDto, userId: string) {
    const affectsBalance = dto.affectsBalance ?? true;
    await runSerializableTransaction(async (tx) => {
      const investment = await tx.investorInvestment.findUnique({ where: { id } });
      if (!investment) throw new NotFoundException('Investment not found');
      if (investment.status !== 'ACTIVE') {
        throw new BadRequestException('Only active investments can receive capital additions');
      }
      this.assertConsistentPayment(investment);
      const updatedInvestment = await tx.investorInvestment.update({
        where: { id },
        data: { capital: { increment: dto.amount } },
        select: { capital: true, rate: true },
      });
      const nextCapital = Number(updatedInvestment.capital);
      await tx.investorInvestment.update({
        where: { id },
        data: {
          monthlyPayment: this.calculateMonthlyPayment(nextCapital, Number(updatedInvestment.rate)),
        },
      });
      const movement = await tx.investorInvestmentMovement.create({
        data: {
          investmentId: id,
          type: 'CAPITAL_ADDITION',
          amount: dto.amount,
          movementDate: new Date(dto.movementDate),
          notes: dto.notes,
          affectsBalance,
          createdById: userId,
        },
      });
      await tx.auditLog.create({
        data: {
          userId,
          action: 'INVESTMENT_CAPITAL_ADDED',
          entityType: 'InvestorInvestmentMovement',
          entityId: movement.id,
          newValues: {
            investmentId: id,
            amount: dto.amount,
            previousCapital: nextCapital - dto.amount,
            nextCapital,
            movementDate: dto.movementDate,
            affectsBalance,
          },
        },
      });
    });
    invalidateReadCaches();

    return this.findOne(id);
  }

  async resolveSingleActiveInvestment(investorId: string) {
    const investments = await prisma.investorInvestment.findMany({
      where: { investorId, status: 'ACTIVE' },
      orderBy: { createdAt: 'asc' },
    });
    if (investments.length === 0) throw new NotFoundException('Investment not found');
    if (investments.length > 1) {
      throw new BadRequestException(
        'Investment id is required for investors with multiple active investments',
      );
    }
    return investments[0];
  }

  calculateMonthlyPayment(capital: number, rate: number) {
    if (!Number.isFinite(capital) || !Number.isFinite(rate) || capital <= 0 || rate <= 0) return 0;
    return Math.round(capital * rate) / 100;
  }

  getCurrentPeriodStatus(
    startDate: Date | string | null | undefined,
    payments: Array<{
      periodMonth: number;
      periodYear: number;
      amount?: number | string | { toString(): string };
    }>,
    today = new Date(),
    monthlyPayment?: number | string | { toString(): string },
  ) {
    return getInvestmentPeriodStatus(startDate, payments, today, monthlyPayment);
  }

  periodStatus(investment: {
    startDate: Date | null;
    createdAt: Date;
    monthlyPayment: Prisma.Decimal;
    rate: Prisma.Decimal;
    capital: Prisma.Decimal;
    payments?: Array<{
      id: string;
      receiptNumber: number;
      periodMonth: number;
      periodYear: number;
      amount: Prisma.Decimal;
    }>;
    movements?: Array<{ type: string; amount: Prisma.Decimal; movementDate: Date }>;
  }) {
    return getInvestmentPeriodStatus(
      investment.startDate ??
        (investment.createdAt ? investmentBusinessDate(investment.createdAt) : null),
      investment.payments ?? [],
      new Date(),
      investment.monthlyPayment,
      { rate: investment.rate, capital: investment.capital, movements: investment.movements ?? [] },
    );
  }
  private detailInclude() {
    return {
      investor: true,
      payments: {
        include: { receivedBy: { select: { id: true, name: true } } },
        orderBy: [{ periodYear: 'desc' as const }, { periodMonth: 'desc' as const }],
      },
      movements: {
        include: { createdBy: { select: { id: true, name: true } } },
        orderBy: { movementDate: 'desc' as const },
      },
    };
  }

  private toInvestmentDetail(
    investment: Prisma.InvestorInvestmentGetPayload<{
      include: ReturnType<InvestmentsService['detailInclude']>;
    }>,
  ) {
    const periodStatus = this.periodStatus(investment);
    return {
      ...this.toInvestmentSummary(investment, periodStatus),
      investor: investment.investor,
      payments: investment.payments.map((payment) => ({
        ...payment,
        reference: paymentReference(payment.reference),
        allocations: periodStatus.paymentAllocations[payment.id] ?? [],
      })),
      movements: investment.movements,
    };
  }

  private toInvestmentSummary(
    investment:
      | Prisma.InvestorInvestmentGetPayload<{ include: { payments: true } }>
      | Prisma.InvestorInvestmentGetPayload<Record<string, never>>,
    status = this.periodStatus(investment),
  ) {
    return {
      ...investment,
      ...('payments' in investment
        ? {
            payments: investment.payments.map((payment) => ({
              ...payment,
              reference: paymentReference(payment.reference),
            })),
          }
        : {}),
      capital: Number(investment.capital),
      monthlyPayment: Number(investment.monthlyPayment),
      rate: Number(investment.rate),
      scheduledWithdrawalDate: investment.scheduledWithdrawalDate
        ? investment.scheduledWithdrawalDate.toISOString()
        : null,
      scheduledWithdrawalAmount:
        investment.scheduledWithdrawalAmount != null
          ? Number(investment.scheduledWithdrawalAmount)
          : null,
      scheduledWithdrawalNotes: investment.scheduledWithdrawalNotes ?? null,
      scheduledWithdrawalCreatedAt: investment.scheduledWithdrawalCreatedAt
        ? investment.scheduledWithdrawalCreatedAt.toISOString()
        : null,
      nextDueDate: status.nextDueDate,
      currentPeriodMonth: status.currentPeriodMonth,
      currentPeriodYear: status.currentPeriodYear,
      paymentStatus: status.paymentStatus,
      currentPeriodBalance: status.currentPeriodBalance,
      pendingAmount: status.pendingAmount,
      pendingMonths: status.pendingMonths,
      pendingPeriods: status.pendingPeriods,
      totalPaid: status.totalPaid,
    };
  }
}
