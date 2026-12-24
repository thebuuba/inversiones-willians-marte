import { Injectable } from '@nestjs/common';
import { InterestTypeEnum, adjustToNextWorkingDay } from '@inversiones/shared';
import type { InterestType, PaymentFrequency } from '@inversiones/shared';
import { AmortizationRow } from './dto/create-loan.dto';
import {
  addPaymentInterval,
  calculateIndefiniteInterest,
  getPeriodicRate,
  roundToNearestPeso,
} from './indefinite-loan';

@Injectable()
export class AmortizationService {
  private roundMoney(value: number): number {
    return Math.round(value * 100) / 100;
  }

  private roundAllocation(value: number, payment: number): number {
    return Number.isInteger(payment) ? Math.round(value) : this.roundMoney(value);
  }

  private createRoundedFinalRow(params: {
    installment: number;
    dueDate: Date;
    principalPart: number;
    interestPart: number;
  }): AmortizationRow {
    const principalPart = this.roundMoney(Math.max(0, params.principalPart));
    const exactInterest = this.roundMoney(Math.max(0, params.interestPart));
    const exactAmount = this.roundMoney(principalPart + exactInterest);

    if (exactInterest <= 0) {
      return {
        installment: params.installment,
        dueDate: new Date(params.dueDate),
        amount: principalPart,
        principalPart,
        interestPart: 0,
        balanceAfter: 0,
      };
    }

    if (exactAmount < 1) {
      return {
        installment: params.installment,
        dueDate: new Date(params.dueDate),
        amount: exactAmount,
        principalPart,
        interestPart: this.roundMoney(exactAmount - principalPart),
        balanceAfter: 0,
      };
    }

    const amount = Math.max(roundToNearestPeso(exactAmount), Math.ceil(principalPart));

    return {
      installment: params.installment,
      dueDate: new Date(params.dueDate),
      amount,
      principalPart,
      interestPart: this.roundMoney(amount - principalPart),
      balanceAfter: 0,
    };
  }

  private createRow(params: {
    installment: number;
    dueDate: Date;
    amount: number;
    principalPart: number;
    interestPart: number;
    balanceAfter: number;
  }): AmortizationRow {
    return {
      installment: params.installment,
      dueDate: new Date(params.dueDate),
      amount: this.roundMoney(params.amount),
      principalPart: this.roundMoney(params.principalPart),
      interestPart: this.roundMoney(params.interestPart),
      balanceAfter: this.roundMoney(Math.max(0, params.balanceAfter)),
    };
  }

  private calculateBalanceBasedSchedule(params: {
    principal: number;
    periodicRate: number;
    term: number;
    startDate: Date;
    paymentFrequency: PaymentFrequency;
    rawInstallment: number;
  }): AmortizationRow[] {
    const { principal, periodicRate, term, startDate, paymentFrequency, rawInstallment } = params;
    const schedule: AmortizationRow[] = [];
    const roundedInstallment =
      rawInstallment < 1 ? this.roundMoney(rawInstallment) : roundToNearestPeso(rawInstallment);
    let balance = principal;
    let dueDate = new Date(startDate);

    for (let i = 1; i < term; i++) {
      dueDate = addPaymentInterval(dueDate, paymentFrequency);
      const interestPart = balance * periodicRate;
      const principalPart = roundedInstallment - interestPart;

      if (principalPart < 0) {
        const safePrincipal = Math.max(balance * 0.01, 0);
        balance -= safePrincipal;
        schedule.push(
          this.createRow({
            installment: i,
            dueDate,
            amount: safePrincipal + interestPart,
            principalPart: safePrincipal,
            interestPart,
            balanceAfter: balance,
          }),
        );
      } else {
        balance -= principalPart;
        schedule.push(
          this.createRow({
            installment: i,
            dueDate,
            amount: roundedInstallment,
            principalPart,
            interestPart,
            balanceAfter: balance,
          }),
        );
      }
    }

    const lastInterestPart = balance * periodicRate;
    dueDate = addPaymentInterval(dueDate, paymentFrequency);
    schedule.push(
      this.createRoundedFinalRow({
        installment: term,
        dueDate,
        principalPart: this.roundMoney(balance),
        interestPart: this.roundMoney(lastInterestPart),
      }),
    );

    return schedule;
  }

  private calculateCustomPaymentSchedule(params: {
    principal: number;
    periodicRate: number;
    term: number;
    startDate: Date;
    paymentFrequency: PaymentFrequency;
    customPayment: number;
  }): AmortizationRow[] {
    const { principal, periodicRate, term, startDate, paymentFrequency, customPayment } = params;
    const schedule: AmortizationRow[] = [];
    let balance = principal;
    let dueDate = new Date(startDate);

    for (let i = 1; i < term; i++) {
      dueDate = addPaymentInterval(dueDate, paymentFrequency);
      const interestPart = Math.min(
        customPayment,
        this.roundAllocation(balance * periodicRate, customPayment),
      );
      const principalPart = Math.min(Math.max(customPayment - interestPart, 0), balance);
      balance -= principalPart;

      schedule.push(
        this.createRow({
          installment: i,
          dueDate,
          amount: interestPart + principalPart,
          principalPart,
          interestPart,
          balanceAfter: balance,
        }),
      );
    }

    const finalInterestPart = this.roundAllocation(balance * periodicRate, customPayment);
    dueDate = addPaymentInterval(dueDate, paymentFrequency);
    schedule.push(
      this.createRoundedFinalRow({
        installment: term,
        dueDate,
        principalPart: this.roundMoney(balance),
        interestPart: this.roundMoney(finalInterestPart),
      }),
    );

    return schedule;
  }

  private calculateZeroRateSchedule(params: {
    principal: number;
    term: number;
    startDate: Date;
    paymentFrequency: PaymentFrequency;
  }): AmortizationRow[] {
    const rawInstallment = params.principal / params.term;
    const roundedInstallment =
      rawInstallment < 1 ? this.roundMoney(rawInstallment) : roundToNearestPeso(rawInstallment);
    let remainingPrincipal = params.principal;
    let dueDate = new Date(params.startDate);

    return Array.from({ length: params.term }, (_, index) => {
      dueDate = addPaymentInterval(dueDate, params.paymentFrequency);
      const principalPart =
        index === params.term - 1
          ? this.roundMoney(remainingPrincipal)
          : this.roundMoney(Math.min(roundedInstallment, remainingPrincipal));
      remainingPrincipal = this.roundMoney(Math.max(0, remainingPrincipal - principalPart));

      return {
        installment: index + 1,
        dueDate: new Date(dueDate),
        amount: principalPart,
        principalPart,
        interestPart: 0,
        balanceAfter: remainingPrincipal,
      };
    });
  }

  calculate(params: {
    principal: number;
    interestRate: number;
    interestType: InterestType;
    paymentFrequency: PaymentFrequency;
    term: number;
    startDate: Date;
    firstPaymentDate?: Date;
    prorateFirstPeriodInterest?: boolean;
    customPayment?: number;
    skipNonWorkingDays?: boolean;
    holidays?: string[];
  }): AmortizationRow[] {
    const {
      principal,
      interestRate,
      interestType,
      paymentFrequency,
      term,
      startDate,
      firstPaymentDate,
      prorateFirstPeriodInterest,
      customPayment,
      skipNonWorkingDays,
      holidays,
    } = params;
    const schedule: AmortizationRow[] = [];
    const periodicRate = getPeriodicRate(interestRate, paymentFrequency);

    let dueDate = new Date(startDate);

    if (customPayment && customPayment > 0 && interestType !== InterestTypeEnum.INDEFINITE) {
      schedule.push(
        ...this.calculateCustomPaymentSchedule({
          principal,
          periodicRate,
          term,
          startDate,
          paymentFrequency,
          customPayment,
        }),
      );
    } else if (interestType === InterestTypeEnum.FLAT) {
      const totalInterest = principal * (periodicRate * term);
      const totalAmount = principal + totalInterest;
      const rawInstallment = totalAmount / term;
      // Small installments cannot absorb rounding to hundreds without losing principal
      // amortization or charging a disproportionate final interest adjustment.
      const useCents = rawInstallment < 100;
      const roundedInstallment = useCents
        ? this.roundMoney(rawInstallment)
        : roundToNearestPeso(rawInstallment);
      const interestPerInstallment = this.roundMoney(totalInterest / term);
      let allocatedInterest = 0;
      let balance = principal;

      for (let i = 1; i < term; i++) {
        dueDate = addPaymentInterval(dueDate, paymentFrequency);
        const interestPart = useCents
          ? Math.min(interestPerInstallment, this.roundMoney(totalInterest - allocatedInterest))
          : interestPerInstallment;
        const principalPerInstallment = this.roundMoney(
          Math.min(balance, Math.max(0, roundedInstallment - interestPart)),
        );
        balance = this.roundMoney(balance - principalPerInstallment);
        allocatedInterest = this.roundMoney(allocatedInterest + interestPart);

        schedule.push({
          installment: i,
          dueDate: new Date(dueDate),
          amount: this.roundMoney(principalPerInstallment + interestPart),
          principalPart: this.roundMoney(principalPerInstallment),
          interestPart: this.roundMoney(interestPart),
          balanceAfter: this.roundMoney(Math.max(0, balance)),
        });
      }

      const lastPrincipalPart = balance;
      const lastInterestPart = useCents
        ? this.roundMoney(totalInterest - allocatedInterest)
        : interestPerInstallment;
      dueDate = addPaymentInterval(dueDate, paymentFrequency);
      schedule.push(
        useCents
          ? this.createRow({
              installment: term,
              dueDate,
              amount: this.roundMoney(lastPrincipalPart + lastInterestPart),
              principalPart: this.roundMoney(lastPrincipalPart),
              interestPart: lastInterestPart,
              balanceAfter: 0,
            })
          : this.createRoundedFinalRow({
              installment: term,
              dueDate,
              principalPart: this.roundMoney(lastPrincipalPart),
              interestPart: this.roundMoney(lastInterestPart),
            }),
      );
    } else if (interestType === InterestTypeEnum.REDUCING) {
      if (periodicRate === 0) {
        schedule.push(
          ...this.calculateZeroRateSchedule({
            principal,
            term,
            startDate,
            paymentFrequency,
          }),
        );
      } else {
        const rawInstallment =
          (principal * (periodicRate * Math.pow(1 + periodicRate, term))) /
          (Math.pow(1 + periodicRate, term) - 1);
        schedule.push(
          ...this.calculateBalanceBasedSchedule({
            principal,
            periodicRate,
            term,
            startDate,
            paymentFrequency,
            rawInstallment,
          }),
        );
      }
    } else if (interestType === InterestTypeEnum.COMPOUND) {
      const totalAmount = principal * Math.pow(1 + periodicRate, term);
      const rawInstallment = totalAmount / term;
      schedule.push(
        ...this.calculateBalanceBasedSchedule({
          principal,
          periodicRate,
          term,
          startDate,
          paymentFrequency,
          rawInstallment,
        }),
      );
    } else if (interestType === InterestTypeEnum.FIXED) {
      const fixedInterest = principal * periodicRate;
      const principalPartPerInstallment = principal / term;
      const rawInstallment = principalPartPerInstallment + fixedInterest;
      const roundedInstallment =
        rawInstallment < 1
          ? this.roundMoney(rawInstallment)
          : Math.max(roundToNearestPeso(rawInstallment), Math.ceil(principalPartPerInstallment));
      const regularPrincipalPart = this.roundMoney(principalPartPerInstallment);
      let balance = principal;

      for (let i = 1; i < term; i++) {
        dueDate = addPaymentInterval(dueDate, paymentFrequency);
        balance -= regularPrincipalPart;

        schedule.push({
          installment: i,
          dueDate: new Date(dueDate),
          amount: this.roundMoney(roundedInstallment),
          principalPart: regularPrincipalPart,
          interestPart: this.roundMoney(roundedInstallment - regularPrincipalPart),
          balanceAfter: this.roundMoney(Math.max(0, balance)),
        });
      }

      dueDate = addPaymentInterval(dueDate, paymentFrequency);
      const lastPrincipalPart = this.roundMoney(balance);
      schedule.push({
        installment: term,
        dueDate: new Date(dueDate),
        amount: this.roundMoney(roundedInstallment),
        principalPart: lastPrincipalPart,
        interestPart: this.roundMoney(roundedInstallment - lastPrincipalPart),
        balanceAfter: 0,
      });
    } else if (interestType === InterestTypeEnum.INDEFINITE) {
      const interestAmount =
        customPayment && customPayment > 0
          ? this.roundMoney(customPayment)
          : calculateIndefiniteInterest(principal, interestRate, paymentFrequency);
      dueDate = addPaymentInterval(dueDate, paymentFrequency);
      schedule.push({
        installment: 1,
        dueDate: new Date(dueDate),
        amount: this.roundMoney(interestAmount),
        principalPart: 0,
        interestPart: this.roundMoney(interestAmount),
        balanceAfter: this.roundMoney(principal),
      });
    }

    if (prorateFirstPeriodInterest === true && firstPaymentDate) {
      const elapsedDays = this.daysBetweenUtc(startDate, firstPaymentDate);
      const periodDays = this.periodDaysForFrequency(paymentFrequency);
      if (elapsedDays > 0 && elapsedDays < periodDays && periodicRate > 0) {
        const rawProrated = principal * periodicRate * (elapsedDays / periodDays);
        const proratedInterest = roundToNearestPeso(rawProrated);
        if (proratedInterest > 0) {
          const adjustment: AmortizationRow = {
            installment: 1,
            dueDate: new Date(firstPaymentDate),
            amount: proratedInterest,
            principalPart: 0,
            interestPart: proratedInterest,
            balanceAfter: this.roundMoney(principal),
          };
          if (interestType === InterestTypeEnum.INDEFINITE) {
            return this.adjustNonWorkingDays([adjustment], skipNonWorkingDays, holidays);
          }

          let regularDueDate = new Date(firstPaymentDate);
          return this.adjustNonWorkingDays(
            [
              adjustment,
              ...schedule.map((row, index) => {
                regularDueDate = addPaymentInterval(regularDueDate, paymentFrequency);
                return { ...row, installment: index + 2, dueDate: new Date(regularDueDate) };
              }),
            ],
            skipNonWorkingDays,
            holidays,
          );
        }
      }
    }

    if (firstPaymentDate) {
      let dueDate = new Date(firstPaymentDate);
      return this.adjustNonWorkingDays(
        schedule.map((row, index) => {
          if (index > 0) dueDate = addPaymentInterval(dueDate, paymentFrequency);
          return { ...row, dueDate: new Date(dueDate) };
        }),
        skipNonWorkingDays,
        holidays,
      );
    }

    return this.adjustNonWorkingDays(schedule, skipNonWorkingDays, holidays);
  }

  private adjustNonWorkingDays(
    schedule: AmortizationRow[],
    skipNonWorkingDays?: boolean,
    holidays?: string[],
  ): AmortizationRow[] {
    if (!skipNonWorkingDays) return schedule;

    const adjusted: AmortizationRow[] = [];
    for (const row of schedule) {
      let dueDate = adjustToNextWorkingDay(row.dueDate, holidays);
      const previousDueDate = adjusted.at(-1)?.dueDate;
      if (previousDueDate && dueDate.getTime() <= previousDueDate.getTime()) {
        const nextDay = new Date(previousDueDate.getTime());
        nextDay.setUTCDate(nextDay.getUTCDate() + 1);
        dueDate = adjustToNextWorkingDay(nextDay, holidays);
      }
      adjusted.push({ ...row, dueDate });
    }
    return adjusted;
  }

  private periodDaysForFrequency(frequency: PaymentFrequency): number {
    switch (frequency) {
      case 'DAILY':
        return 1;
      case 'WEEKLY':
        return 7;
      case 'BIWEEKLY':
        return 15;
      case 'QUARTERLY':
        return 90;
      default:
        return 30;
    }
  }

  private daysBetweenUtc(from: Date, to: Date): number {
    const utcDay = (date: Date) =>
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    return Math.max(0, Math.floor((utcDay(to) - utcDay(from)) / 86_400_000));
  }
}
