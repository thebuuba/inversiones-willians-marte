import { prisma, type Prisma } from '@inversiones/database';
import { isNoLateFeePortfolio } from '@inversiones/shared';

const DAY_MS = 86_400_000;
export const LATE_FEE_STEP = 1;

function utcDay(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export function roundLateFee(rawAmount: number): number {
  if (!Number.isFinite(rawAmount) || rawAmount <= 0) return 0;
  if (rawAmount < 1) return Math.round(rawAmount * 100) / 100;
  return Math.round(rawAmount);
}

export function calculateLateFee(params: {
  installmentAmount: number;
  dueDate: Date;
  asOfDate: Date;
  graceDays: number;
  mode: string;
  calculation: string;
  value: number;
}): number {
  const elapsedDays = Math.floor((utcDay(params.asOfDate) - utcDay(params.dueDate)) / DAY_MS);
  const lateDays = Math.max(0, elapsedDays - params.graceDays);
  if (lateDays === 0) return 0;

  const base =
    params.calculation === 'AMOUNT'
      ? params.value
      : params.installmentAmount * (params.value / 100);
  return roundLateFee(base * (params.mode === 'DAILY' ? lateDays : 1));
}

export async function syncLoanLateFees(
  loanId: string,
  asOfDate = new Date(),
  db: Pick<Prisma.TransactionClient, 'loan' | 'lateFee'> = prisma,
): Promise<void> {
  const loan = await db.loan.findUnique({
    where: { id: loanId },
    include: {
      portfolio: { select: { name: true, description: true } },
      schedule: {
        include: { lateFees: true },
      },
    },
  });
  if (!loan) return;

  if (isNoLateFeePortfolio(loan.portfolio)) {
    if (loan.schedule.some((schedule) => schedule.lateFees.some((fee) => !fee.paid))) {
      await db.lateFee.deleteMany({ where: { loanId, paid: false } });
    }
    return;
  }

  if (!loan.lateFeeEnabled) return;

  for (const schedule of loan.schedule) {
    if (schedule.status === 'PAID' || schedule.status === 'CANCELLED') continue;
    const amount = calculateLateFee({
      installmentAmount: Number(schedule.amount),
      dueDate: schedule.dueDate,
      asOfDate,
      graceDays: loan.lateFeeGraceDays,
      mode: loan.lateFeeMode,
      calculation: loan.lateFeeCalculation,
      value: Number(loan.lateFeeValue),
    });
    const existing = schedule.lateFees[0];
    if (amount === 0) {
      if (existing && !existing.paid) {
        await db.lateFee.deleteMany({ where: { scheduleId: schedule.id, paid: false } });
      }
      continue;
    }
    if (existing?.paid) continue;
    const paid = Number(existing?.paidAmount ?? 0) >= amount;
    if (
      existing &&
      Math.round(Number(existing.amount) * 100) === Math.round(amount * 100) &&
      existing.paid === paid &&
      (loan.lateFeeMode !== 'DAILY' || utcDay(existing.calculatedDate) === utcDay(asOfDate))
    )
      continue;
    await db.lateFee.upsert({
      where: { scheduleId: schedule.id },
      update: {
        amount,
        calculatedDate: asOfDate,
        paid,
      },
      create: {
        loanId,
        scheduleId: schedule.id,
        amount,
        calculatedDate: asOfDate,
      },
    });
  }
}
