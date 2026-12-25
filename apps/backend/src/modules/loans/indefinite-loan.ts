import type { PaymentFrequency } from '@inversiones/shared';

type Money = number | { toString(): string };

export interface IndefiniteCapitalMovement {
  amount: Money;
  effectiveDate: Date;
}

export function addPaymentInterval(date: Date, frequency: PaymentFrequency): Date {
  const next = new Date(date);
  if (frequency === 'DAILY') next.setUTCDate(next.getUTCDate() + 1);
  else if (frequency === 'WEEKLY') next.setUTCDate(next.getUTCDate() + 7);
  else if (frequency === 'BIWEEKLY') next.setUTCDate(next.getUTCDate() + 14);
  else {
    const day = next.getUTCDate();
    next.setUTCDate(1);
    next.setUTCMonth(next.getUTCMonth() + (frequency === 'QUARTERLY' ? 3 : 1));
    const lastDay = new Date(
      Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0),
    ).getUTCDate();
    next.setUTCDate(Math.min(day, lastDay));
  }
  return next;
}

export function getPeriodicRate(annualRate: Money, frequency: PaymentFrequency): number {
  const rate = Number(annualRate) / 100;
  if (frequency === 'DAILY') return rate / 360;
  if (frequency === 'WEEKLY') return rate / 52;
  if (frequency === 'BIWEEKLY') return rate / 26;
  if (frequency === 'QUARTERLY') return rate / 4;
  return rate / 12;
}

export function roundToNearestPeso(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value < 1) return Math.round(value * 100) / 100;
  return Math.round(value);
}

export function roundToNearestHundred(value: number): number {
  return Math.round(value / 100) * 100;
}

export function roundInstallmentToHundred(value: number): number {
  return !Number.isFinite(value) || value <= 0 ? 0 : Math.max(100, roundToNearestHundred(value));
}

export function calculateIndefiniteInterest(
  principal: Money,
  annualRate: Money,
  frequency: PaymentFrequency,
): number {
  const rawInterest = Number(principal) * getPeriodicRate(annualRate, frequency);
  return rawInterest > 0 ? Math.max(100, roundToNearestHundred(rawInterest)) : 0;
}

export function calculateProratedIndefiniteInterest(params: {
  currentPrincipal: Money;
  annualRate: Money;
  frequency: PaymentFrequency;
  periodStart: Date;
  periodEnd: Date;
  capitalMovements: IndefiniteCapitalMovement[];
}): number {
  const { currentPrincipal, annualRate, frequency, periodStart, periodEnd, capitalMovements } =
    params;
  const originalPrincipal =
    Number(currentPrincipal) -
    capitalMovements.reduce((sum, movement) => sum + Number(movement.amount), 0);
  const capitalAtStart =
    originalPrincipal +
    capitalMovements
      .filter((movement) => utcDay(movement.effectiveDate) <= utcDay(periodStart))
      .reduce((sum, movement) => sum + Number(movement.amount), 0);
  const rate = getPeriodicRate(annualRate, frequency);
  const periodDays = Math.max(1, daysBetween(periodStart, periodEnd));
  const proratedAdditions = capitalMovements
    .filter(
      (movement) =>
        utcDay(movement.effectiveDate) > utcDay(periodStart) &&
        utcDay(movement.effectiveDate) < utcDay(periodEnd),
    )
    .reduce(
      (sum, movement) =>
        sum +
        Number(movement.amount) *
          rate *
          (daysBetween(movement.effectiveDate, periodEnd) / periodDays),
      0,
    );

  const rawInterest = capitalAtStart * rate + proratedAdditions;
  return rawInterest > 0 ? Math.max(100, roundToNearestHundred(rawInterest)) : 0;
}

function daysBetween(from: Date, to: Date): number {
  return Math.max(0, Math.floor((utcDay(to) - utcDay(from)) / 86_400_000));
}

export function utcDay(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}
