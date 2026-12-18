import { BadRequestException, Injectable } from '@nestjs/common';
import type {
  AllocationType,
  InterestType,
  LoanPayoffQuote,
  PaymentFrequency,
} from '@inversiones/shared';
import { addPaymentInterval, roundToNearestHundred } from './indefinite-loan';

type Money = number | { toString(): string };

type ScheduleLike = {
  id: string;
  dueDate: Date;
  amount: Money;
  principalPart: Money;
  interestPart: Money;
  paidAmount?: Money | null;
};

type AllocationLike = {
  amount: Money;
  type: AllocationType;
  scheduleId: string;
};

type PaymentLike = {
  amount?: Money;
  paymentDate?: Date;
  allocations?: AllocationLike[];
};

type CapitalMovementLike = {
  amount: Money;
  effectiveDate: Date;
};

export type PayoffLoanLike = {
  id: string;
  principal: Money;
  interestRate: Money;
  interestType: InterestType;
  paymentFreq: PaymentFrequency;
  startDate: Date;
  schedule: ScheduleLike[];
  payments?: PaymentLike[];
  lateFees?: Array<{ amount: Money; paidAmount?: Money | null; paid: boolean }>;
  capitalMovements?: CapitalMovementLike[];
};

export type PayoffQuote = LoanPayoffQuote;

type AccruedQuote = Pick<
  PayoffQuote,
  | 'payoffDate'
  | 'capitalOutstanding'
  | 'earnedInterest'
  | 'unearnedInterestDiscount'
  | 'fees'
  | 'totalToPay'
  | 'dailyInterest'
  | 'daysGenerated'
>;

@Injectable()
export class LoanPayoffService {
  quote(
    loan: PayoffLoanLike,
    payoffDate: Date,
    options?: { minInterestDays?: number },
  ): PayoffQuote {
    const accrued =
      loan.interestType === 'INDEFINITE'
        ? this.quoteIndefinite(loan, payoffDate)
        : this.quoteScheduled(loan, payoffDate);
    const { capitalOutstanding, earnedInterest, unearnedInterestDiscount, dailyInterest, fees } =
      accrued;
    const minInterestDays = Math.max(0, Math.round(options?.minInterestDays ?? 15));
    const elapsedLoanDays = Math.max(0, this.daysBetween(loan.startDate, payoffDate));
    const payments = (loan.payments ?? []).filter(
      (payment) => !payment.paymentDate || payment.paymentDate <= payoffDate,
    );
    const allocations = payments.flatMap((payment) => payment.allocations ?? []);
    const totalPaidSoFar = this.round(
      payments.reduce(
        (sum, payment) =>
          sum +
          (payment.amount !== undefined
            ? this.money(payment.amount)
            : (payment.allocations ?? []).reduce(
                (total, allocation) => total + this.money(allocation.amount),
                0,
              )),
        0,
      ),
    );
    const totalInterestPaidSoFar = this.round(
      allocations
        .filter((allocation) => allocation.type === 'INTEREST')
        .reduce((sum, allocation) => sum + this.money(allocation.amount), 0),
    );
    const paidPrincipalBeforePayoffDate = allocations
      .filter((allocation) => allocation.type === 'PRINCIPAL')
      .reduce((sum, allocation) => sum + this.money(allocation.amount), 0);
    const originalPrincipal = this.round(
      loan.interestType === 'INDEFINITE'
        ? capitalOutstanding + paidPrincipalBeforePayoffDate
        : this.money(loan.principal),
    );
    const fairTotalToPay = this.round(capitalOutstanding + earnedInterest + fees);
    const minimumSafeTotal = this.round(capitalOutstanding + fees);
    let protectedInterest = earnedInterest;
    if (minInterestDays > 0 && elapsedLoanDays < minInterestDays && dailyInterest > 0) {
      const minTargetTotalInterest = dailyInterest * minInterestDays;
      const needed = Math.max(0, minTargetTotalInterest - totalInterestPaidSoFar);
      protectedInterest = this.round(
        loan.interestType === 'INDEFINITE'
          ? Math.max(earnedInterest, roundToNearestHundred(needed))
          : Math.min(
              earnedInterest + unearnedInterestDiscount,
              Math.max(earnedInterest, this.roundToNearestFifty(needed)),
            ),
      );
    }
    const protectedTotalToPay = this.round(capitalOutstanding + protectedInterest + fees);
    let remainingContractBalance = this.round(
      capitalOutstanding + earnedInterest + unearnedInterestDiscount + fees,
    );
    if (loan.interestType === 'INDEFINITE') {
      const remainingScheduledInterest = loan.schedule.reduce((sum, row) => {
        const paid = allocations
          .filter(
            (allocation) => allocation.type === 'INTEREST' && allocation.scheduleId === row.id,
          )
          .reduce((total, allocation) => total + this.money(allocation.amount), 0);
        const fullPeriodInterest = this.money(row.interestPart);
        return sum + Math.max(0, Math.min(fullPeriodInterest, fullPeriodInterest - paid));
      }, 0);
      remainingContractBalance = this.round(
        Math.max(
          fairTotalToPay,
          protectedTotalToPay,
          capitalOutstanding + remainingScheduledInterest + fees,
        ),
      );
    }
    return {
      ...accrued,
      elapsedLoanDays,
      totalPaidSoFar,
      originalPrincipal,
      minInterestDays,
      fairTotalToPay,
      totalToPay: fairTotalToPay,
      minimumSafeTotal,
      protectedInterest,
      protectedTotalToPay,
      remainingContractBalance,
      recommendedStrategy:
        elapsedLoanDays < minInterestDays && protectedTotalToPay > fairTotalToPay
          ? 'PROTECTED_MINIMUM'
          : 'FAIR_DAILY',
    };
  }

  private quoteIndefinite(loan: PayoffLoanLike, payoffDate: Date): AccruedQuote {
    const periodStart = this.periodStart(loan.startDate, payoffDate, loan.paymentFreq);
    const allMovements = loan.capitalMovements ?? [];
    const originalPrincipal =
      this.money(loan.principal) -
      allMovements.reduce((sum, movement) => sum + this.money(movement.amount), 0);
    const movements = allMovements.filter((movement) => movement.effectiveDate <= payoffDate);
    const capitalOutstanding = this.round(
      originalPrincipal + movements.reduce((sum, movement) => sum + this.money(movement.amount), 0),
    );

    const segments = [
      {
        amount:
          originalPrincipal +
          movements
            .filter((movement) => movement.effectiveDate <= periodStart)
            .reduce((sum, movement) => sum + this.money(movement.amount), 0),
        from: periodStart,
      },
      ...movements
        .filter((movement) => movement.effectiveDate > periodStart)
        .map((movement) => ({ amount: this.money(movement.amount), from: movement.effectiveDate })),
    ];

    const dailyRate =
      this.periodicRate(this.money(loan.interestRate), loan.paymentFreq) /
      this.periodDays(loan.paymentFreq);
    const rawEarnedInterest = segments.reduce((sum, segment) => {
      const days = Math.min(
        this.periodDays(loan.paymentFreq),
        this.daysBetween(segment.from, payoffDate),
      );
      return sum + segment.amount * dailyRate * days;
    }, 0);
    const periodEnd = this.addPeriod(periodStart, loan.paymentFreq);
    const scheduleById = new Map(loan.schedule.map((schedule) => [schedule.id, schedule]));
    const interestAllocations = (loan.payments ?? [])
      .filter((payment) => !payment.paymentDate || payment.paymentDate <= payoffDate)
      .flatMap((payment) => payment.allocations ?? [])
      .filter((allocation) => allocation.type === 'INTEREST');
    const priorPeriodInterest = loan.schedule
      .filter((schedule) => schedule.dueDate <= periodStart)
      .reduce((sum, schedule) => {
        const paid = interestAllocations
          .filter((allocation) => allocation.scheduleId === schedule.id)
          .reduce((total, allocation) => total + this.money(allocation.amount), 0);
        return sum + Math.max(0, this.money(schedule.interestPart) - paid);
      }, 0);
    const interestPaidForPeriod = interestAllocations
      .filter((allocation) => {
        if (allocation.type !== 'INTEREST') return false;
        const schedule = scheduleById.get(allocation.scheduleId);
        return schedule != null && schedule.dueDate > periodStart && schedule.dueDate <= periodEnd;
      })
      .reduce((sum, allocation) => sum + this.money(allocation.amount), 0);
    const earnedInterest = this.round(
      priorPeriodInterest +
        roundToNearestHundred(Math.max(0, rawEarnedInterest - interestPaidForPeriod)),
    );
    const daysGenerated = Math.min(
      this.periodDays(loan.paymentFreq),
      this.daysBetween(periodStart, payoffDate),
    );
    const dailyInterest = this.round(capitalOutstanding * dailyRate);
    const fees = this.unpaidFees(loan);

    return this.makeQuote(
      payoffDate,
      capitalOutstanding,
      earnedInterest,
      0,
      fees,
      dailyInterest,
      daysGenerated,
    );
  }

  private quoteScheduled(loan: PayoffLoanLike, payoffDate: Date): AccruedQuote {
    const allocations = (loan.payments ?? [])
      .filter((payment) => !payment.paymentDate || payment.paymentDate <= payoffDate)
      .flatMap((payment) => payment.allocations ?? []);
    const paidPrincipal = allocations
      .filter((allocation) => allocation.type === 'PRINCIPAL')
      .reduce((sum, allocation) => sum + this.money(allocation.amount), 0);
    const paidInterestBySchedule = new Map<string, number>();
    for (const allocation of allocations.filter((item) => item.type === 'INTEREST')) {
      paidInterestBySchedule.set(
        allocation.scheduleId,
        (paidInterestBySchedule.get(allocation.scheduleId) ?? 0) + this.money(allocation.amount),
      );
    }

    const schedule = [...loan.schedule].sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
    const capitalOutstanding = this.round(Math.max(0, this.money(loan.principal) - paidPrincipal));
    const maturedInterest = schedule
      .filter((row) => row.dueDate <= payoffDate)
      .reduce((sum, row) => {
        const paid = paidInterestBySchedule.get(row.id) ?? 0;
        return sum + Math.max(0, this.money(row.interestPart) - paid);
      }, 0);

    const next = schedule.find((row) => row.dueDate > payoffDate);
    const previousDueDate =
      [...schedule].reverse().find((row) => row.dueDate <= payoffDate)?.dueDate ?? loan.startDate;
    const periodDays = next
      ? Math.max(1, this.daysBetween(previousDueDate, next.dueDate))
      : this.periodDays(loan.paymentFreq);
    const daysGenerated = next ? Math.max(0, this.daysBetween(previousDueDate, payoffDate)) : 0;
    const currentInterest = next
      ? this.money(next.interestPart) * Math.min(1, daysGenerated / periodDays)
      : 0;
    const roundedCurrentInterest = Math.max(
      0,
      this.roundToNearestFifty(currentInterest) -
        (next ? (paidInterestBySchedule.get(next.id) ?? 0) : 0),
    );
    const earnedInterest = this.round(maturedInterest + roundedCurrentInterest);
    const futureInterest = schedule
      .filter((row) => row.dueDate > payoffDate)
      .reduce(
        (sum, row) =>
          sum +
          Math.max(0, this.money(row.interestPart) - (paidInterestBySchedule.get(row.id) ?? 0)),
        0,
      );
    const unearnedInterestDiscount = this.round(
      Math.max(0, futureInterest - roundedCurrentInterest),
    );
    const fees = this.unpaidFees(loan);
    const dailyInterest = this.round(next ? this.money(next.interestPart) / periodDays : 0);

    return this.makeQuote(
      payoffDate,
      capitalOutstanding,
      earnedInterest,
      unearnedInterestDiscount,
      fees,
      dailyInterest,
      daysGenerated,
    );
  }

  private makeQuote(
    payoffDate: Date,
    capitalOutstanding: number,
    earnedInterest: number,
    unearnedInterestDiscount: number,
    fees: number,
    dailyInterest: number,
    daysGenerated: number,
  ): AccruedQuote {
    return {
      payoffDate: payoffDate.toISOString().slice(0, 10),
      capitalOutstanding,
      earnedInterest,
      unearnedInterestDiscount,
      fees,
      totalToPay: this.round(capitalOutstanding + earnedInterest + fees),
      dailyInterest,
      daysGenerated,
    };
  }

  private unpaidFees(loan: PayoffLoanLike): number {
    return this.round(
      (loan.lateFees ?? [])
        .filter((fee) => !fee.paid)
        .reduce(
          (sum, fee) => sum + Math.max(0, this.money(fee.amount) - this.money(fee.paidAmount ?? 0)),
          0,
        ),
    );
  }

  private periodStart(startDate: Date, target: Date, frequency: PaymentFrequency): Date {
    let current = new Date(startDate);
    if (
      !Number.isFinite(target.getTime()) ||
      !Number.isFinite(current.getTime()) ||
      target.getTime() - current.getTime() > 50 * 366 * 86_400_000
    ) {
      throw new BadRequestException('Payoff date exceeds the supported 50-year range');
    }
    let iterations = 0;
    while (this.addPeriod(current, frequency) < target) {
      if (++iterations > 20_000) throw new BadRequestException('Payoff period limit exceeded');
      current = this.addPeriod(current, frequency);
    }
    return current;
  }

  private addPeriod(date: Date, frequency: PaymentFrequency): Date {
    return addPaymentInterval(date, frequency);
  }

  private periodDays(frequency: PaymentFrequency): number {
    if (frequency === 'DAILY') return 1;
    if (frequency === 'WEEKLY') return 7;
    if (frequency === 'BIWEEKLY') return 15;
    if (frequency === 'QUARTERLY') return 90;
    return 30;
  }

  private periodicRate(annualRate: number, frequency: PaymentFrequency): number {
    const rate = annualRate / 100;
    if (frequency === 'DAILY') return rate / 360;
    if (frequency === 'WEEKLY') return rate / 52;
    if (frequency === 'BIWEEKLY') return rate / 26;
    if (frequency === 'QUARTERLY') return rate / 4;
    return rate / 12;
  }

  private daysBetween(from: Date, to: Date): number {
    return Math.max(0, Math.floor((this.utcDay(to) - this.utcDay(from)) / 86_400_000));
  }

  private utcDay(date: Date): number {
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  }

  private money(value: Money): number {
    return Number(value);
  }

  private round(value: number): number {
    return Math.round(value * 100) / 100;
  }

  private roundToNearestFifty(value: number): number {
    return Math.round(value / 50) * 50;
  }
}
