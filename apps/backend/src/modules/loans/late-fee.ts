import { randomUUID } from 'node:crypto';
import { hasPgPool, prisma, type PgTransactionClient, type Prisma } from '@inversiones/database';
import { isNoLateFeePortfolio } from '@inversiones/shared';

const DAY_MS = 86_400_000;
export const LATE_FEE_STEP = 50;

function utcDay(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export function roundLateFee(rawAmount: number): number {
  if (!Number.isFinite(rawAmount) || rawAmount <= 0) return 0;
  return Math.max(LATE_FEE_STEP, Math.round(rawAmount / LATE_FEE_STEP) * LATE_FEE_STEP);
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
  db: Pick<Prisma.TransactionClient, 'loan' | 'lateFee'> | PgTransactionClient = prisma,
): Promise<void> {
  const useDirectSql =
    typeof hasPgPool === 'function' && hasPgPool() && (db === prisma || !('loan' in db));

  if (useDirectSql) {
    const rawDb = db === prisma ? prisma : (db as PgTransactionClient);
    const loanRows = await rawDb.$queryRaw<
      Array<{
        id: string;
        lateFeeEnabled: boolean;
        lateFeeGraceDays: number;
        lateFeeMode: string;
        lateFeeCalculation: string;
        lateFeeValue: number;
        portfolioName: string | null;
        portfolioDescription: string | null;
      }>
    >`
      SELECT l.id,
             l.late_fee_enabled AS "lateFeeEnabled",
             l.late_fee_grace_days AS "lateFeeGraceDays",
             l.late_fee_mode AS "lateFeeMode",
             l.late_fee_calculation AS "lateFeeCalculation",
             l.late_fee_value::float8 AS "lateFeeValue",
             p.name AS "portfolioName",
             p.description AS "portfolioDescription"
      FROM loans l
      LEFT JOIN portfolios p ON p.id = l.portfolio_id
      WHERE l.id = ${loanId}
      LIMIT 1
    `;
    const loan = loanRows[0];
    if (!loan) return;

    const portfolio =
      loan.portfolioName !== null || loan.portfolioDescription !== null
        ? { name: loan.portfolioName, description: loan.portfolioDescription }
        : null;

    if (isNoLateFeePortfolio(portfolio)) {
      await rawDb.$executeRaw`
        DELETE FROM late_fees
        WHERE loan_id = ${loanId} AND paid = FALSE
      `;
      return;
    }

    if (!loan.lateFeeEnabled) return;

    const schedules = await rawDb.$queryRaw<
      Array<{
        id: string;
        status: string;
        amount: number;
        dueDate: Date;
        feeId: string | null;
        feeAmount: number | null;
        feePaid: boolean | null;
        feePaidAmount: number | null;
        feeCalculatedDate: Date | null;
      }>
    >`
      SELECT ps.id,
             ps.status::text AS status,
             ps.amount::float8 AS amount,
             ps.due_date AS "dueDate",
             lf.id AS "feeId",
             lf.amount::float8 AS "feeAmount",
             lf.paid AS "feePaid",
             lf.paid_amount::float8 AS "feePaidAmount",
             lf.calculated_date AS "feeCalculatedDate"
      FROM payment_schedule ps
      LEFT JOIN late_fees lf ON lf.schedule_id = ps.id
      WHERE ps.loan_id = ${loanId}
    `;

    for (const schedule of schedules) {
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
      if (amount === 0) {
        if (schedule.feeId && !schedule.feePaid) {
          await rawDb.$executeRaw`
            DELETE FROM late_fees
            WHERE schedule_id = ${schedule.id} AND paid = FALSE
          `;
        }
        continue;
      }
      if (schedule.feePaid) continue;
      const paid = Number(schedule.feePaidAmount ?? 0) >= amount;
      if (
        schedule.feeId &&
        Math.round(Number(schedule.feeAmount ?? 0) * 100) === Math.round(amount * 100) &&
        Boolean(schedule.feePaid) === paid &&
        (loan.lateFeeMode !== 'DAILY' ||
          (schedule.feeCalculatedDate !== null &&
            utcDay(schedule.feeCalculatedDate) === utcDay(asOfDate)))
      ) {
        continue;
      }
      await rawDb.$executeRaw`
        INSERT INTO late_fees (id, loan_id, schedule_id, amount, calculated_date, paid, paid_amount)
        VALUES (${randomUUID()}, ${loanId}, ${schedule.id}, ${amount}, ${asOfDate}, ${paid}, 0)
        ON CONFLICT (schedule_id) DO UPDATE
        SET amount = EXCLUDED.amount,
            calculated_date = EXCLUDED.calculated_date,
            paid = EXCLUDED.paid
      `;
    }
    return;
  }

  const ormDb = db as Pick<Prisma.TransactionClient, 'loan' | 'lateFee'>;
  const loan = await ormDb.loan.findUnique({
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
      await ormDb.lateFee.deleteMany({ where: { loanId, paid: false } });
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
        await ormDb.lateFee.deleteMany({ where: { scheduleId: schedule.id, paid: false } });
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
    await ormDb.lateFee.upsert({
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
