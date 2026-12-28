import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { hasPgPool, Prisma, prisma } from '@inversiones/database';
import {
  assertClientAccess,
  clientScopeSql,
  type PortfolioScope,
} from '../../common/portfolio-scope';
import { cachedRead, scopeCacheKey } from '../../common/read-cache';
import { getCachedGraceDays } from '../../common/settings-cache';

export interface ClientRiskAlert {
  code:
    | 'SHARED_PHONE'
    | 'SHARED_ADDRESS'
    | 'GUARANTOR_RISK'
    | 'WRITTEN_OFF_HISTORY'
    | 'ACTIVE_OVERDUE'
    | 'BROKEN_PROMISES'
    | 'HIGH_EXPOSURE';
  severity: 'MEDIUM' | 'HIGH';
  message: string;
}

export interface ClientPaymentBehavior {
  sampleSize: number;
  avgDaysOffset: number | null;
  typicalPayDay: number | null;
  earlyCount: number;
  onTimeCount: number;
  lateCount: number;
  summary: string;
}

export interface ClientCreditMetrics {
  totalLoans: number;
  activeLoans: number;
  paidLoans: number;
  writtenOffLoans: number;
  overdueLoans: number;
  currentExposure: number;
  creditLimit: number | null;
  availableCredit: number | null;
  paidInstallments: number;
  onTimeInstallments: number;
  onTimeRatePct: number | null;
  brokenPromisesCount: number;
  suggestedMaxAmount: number | null;
  suggestedMaxInstallment: number | null;
}

export interface ClientIntelligenceReport {
  clientId: number;
  score: number;
  grade: 'A' | 'B' | 'C' | 'D';
  trafficLight: 'GREEN' | 'YELLOW' | 'RED';
  headline: string;
  metrics: ClientCreditMetrics;
  paymentBehavior: ClientPaymentBehavior;
  riskAlerts: ClientRiskAlert[];
}

const DAY_MS = 86_400_000;
const startOfUtcDay = (date: Date): number =>
  Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
const daysBetween = (from: Date, to: number): number =>
  Math.round((to - startOfUtcDay(from)) / DAY_MS);
const normalizePhone = (phone: string | null): string =>
  (phone ?? '').replace(/\D/g, '').slice(-10);

type IntelligenceLoan = {
  status: string;
  principal: unknown;
  balance: unknown;
  guarantorIdentification: string | null;
  guarantorPhone: string | null;
  schedule: Array<{ status: string; dueDate: Date; paidDate: Date | null }>;
  paymentPromises: Array<{ status: string; dueDate: Date }>;
};

@Injectable()
export class ClientIntelligenceService {
  async getClientIntelligence(
    scope: PortfolioScope,
    clientId: number,
  ): Promise<ClientIntelligenceReport> {
    return cachedRead(
      `clients:intelligence:${scopeCacheKey(scope)}:${clientId}`,
      30_000,
      async () => {
        const direct = typeof hasPgPool === 'function' && hasPgPool();
        if (!direct) await assertClientAccess(scope, clientId);
        const client = direct
          ? await prisma.$queryRaw<
              Array<{
                id: number;
                firstName: string;
                lastName: string;
                identification: string | null;
                phone: string | null;
                altPhone: string | null;
                address: string | null;
                monthlyIncome: number | null;
                creditLimit: number | null;
                visible: boolean;
                loans: Array<{
                  id: string;
                  loanNumber: number;
                  status: string;
                  principal: number;
                  balance: number;
                  totalAmount: number;
                  paymentFreq: string;
                  startDate: string | Date;
                  endDate: string | Date | null;
                  guarantorName: string | null;
                  guarantorIdentification: string | null;
                  guarantorPhone: string | null;
                  schedule: Array<{
                    dueDate: string | Date;
                    paidDate: string | Date | null;
                    status: string;
                    amount: number;
                    paidAmount: number | null;
                  }>;
                  paymentPromises: Array<{ status: string; dueDate: string | Date }>;
                }>;
              }>
            >`
              SELECT c.id, c.first_name AS "firstName", c.last_name AS "lastName",
                c.identification, c.phone, c.alt_phone AS "altPhone", c.address,
                c.monthly_income::float8 AS "monthlyIncome", c.credit_limit::float8 AS "creditLimit",
                ${scope.isAdmin ? Prisma.sql`TRUE` : clientScopeSql(scope)} AS visible,
                COALESCE((SELECT jsonb_agg(jsonb_build_object(
                  'id', l.id, 'loanNumber', l.loan_number, 'status', l.status::text,
                  'principal', l.principal::float8, 'balance', l.balance::float8,
                  'totalAmount', l.total_amount::float8, 'paymentFreq', l.payment_frequency::text,
                  'startDate', l.start_date, 'endDate', l.end_date,
                  'guarantorName', l.guarantor_name,
                  'guarantorIdentification', l.guarantor_identification,
                  'guarantorPhone', l.guarantor_phone,
                  'schedule', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                    'dueDate', ps.due_date, 'paidDate', ps.paid_date, 'status', ps.status::text,
                    'amount', ps.amount::float8, 'paidAmount', ps."paidAmount"::float8
                  )) FROM payment_schedule ps WHERE ps.loan_id = l.id
                    AND ps.status <> 'CANCELLED'::"ScheduleStatus"), '[]'::jsonb),
                  'paymentPromises', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                    'status', pp.status::text, 'dueDate', pp.due_date
                  )) FROM payment_promises pp WHERE pp.loan_id = l.id), '[]'::jsonb)
                )) FROM loans l WHERE l.client_id = c.id), '[]'::jsonb) AS loans
              FROM clients c WHERE c.id = ${clientId} LIMIT 1
            `.then((rows) => {
              const row = rows[0];
              if (!row) return null;
              return {
                ...row,
                loans: row.loans.map((loan) => ({
                  ...loan,
                  startDate: new Date(loan.startDate),
                  endDate: loan.endDate ? new Date(loan.endDate) : null,
                  schedule: loan.schedule.map((schedule) => ({
                    ...schedule,
                    dueDate: new Date(schedule.dueDate),
                    paidDate: schedule.paidDate ? new Date(schedule.paidDate) : null,
                  })),
                  paymentPromises: loan.paymentPromises.map((promise) => ({
                    ...promise,
                    dueDate: new Date(promise.dueDate),
                  })),
                })),
              };
            })
          : await prisma.client.findUnique({
              where: { id: clientId },
              select: {
                id: true,
                firstName: true,
                lastName: true,
                identification: true,
                phone: true,
                altPhone: true,
                address: true,
                monthlyIncome: true,
                creditLimit: true,
                loans: {
                  select: {
                    id: true,
                    loanNumber: true,
                    status: true,
                    principal: true,
                    balance: true,
                    totalAmount: true,
                    paymentFreq: true,
                    startDate: true,
                    endDate: true,
                    guarantorName: true,
                    guarantorIdentification: true,
                    guarantorPhone: true,
                    schedule: {
                      where: { status: { not: 'CANCELLED' } },
                      select: {
                        dueDate: true,
                        paidDate: true,
                        status: true,
                        amount: true,
                        paidAmount: true,
                      },
                    },
                    paymentPromises: { select: { status: true, dueDate: true } },
                  },
                },
              },
            });
        if (!client) throw new NotFoundException('Client not found');
        if (direct && 'visible' in client && !client.visible) {
          throw new ForbiddenException('You cannot access this client');
        }
        const clientLoans = client.loans as IntelligenceLoan[];
        const graceDays = await getCachedGraceDays();
        const todayUtc = startOfUtcDay(new Date());
        const paidSchedules = clientLoans
          .flatMap((loan) => loan.schedule)
          .filter((schedule) => schedule.status === 'PAID' && schedule.paidDate !== null);
        const offsets = paidSchedules.map((schedule) =>
          Math.round(
            (startOfUtcDay(schedule.paidDate!) - startOfUtcDay(schedule.dueDate)) / DAY_MS,
          ),
        );
        const sampleSize = offsets.length;
        const earlyCount = offsets.filter((offset) => offset < 0).length;
        const onTimeCount = offsets.filter((offset) => offset >= 0 && offset <= graceDays).length;
        const lateCount = offsets.filter((offset) => offset > graceDays).length;
        const avgDaysOffset = sampleSize
          ? Math.round((offsets.reduce((sum, offset) => sum + offset, 0) / sampleSize) * 10) / 10
          : null;
        const payDays = new Map<number, number>();
        for (const schedule of paidSchedules) {
          const day = schedule.paidDate!.getUTCDate();
          payDays.set(day, (payDays.get(day) ?? 0) + 1);
        }
        // Resolve equally frequent days deterministically to the earliest day of month.
        const typicalPayDay =
          sampleSize < 2 ? null : [...payDays].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
        const summary =
          avgDaysOffset === null
            ? 'Sin cuotas pagadas aún (historial en formación)'
            : avgDaysOffset < -0.5
              ? `Suele pagar ${Math.abs(Math.round(avgDaysOffset))} día(s) antes del vencimiento (${sampleSize} cuotas)`
              : avgDaysOffset <= 1
                ? `Suele pagar puntual en su fecha (${sampleSize} cuotas)`
                : `Suele pagar ${Math.round(avgDaysOffset)} día(s) después del vencimiento (${sampleSize} cuotas)`;
        const active = clientLoans.filter(
          (loan) => loan.status === 'ACTIVE' || loan.status === 'OVERDUE',
        );
        const repaid = clientLoans.filter((loan) => loan.status === 'PAID');
        const totalLoans = clientLoans.length;
        const activeLoans = active.length;
        const paidLoans = repaid.length;
        const writtenOffLoans = clientLoans.filter((loan) => loan.status === 'WRITTEN_OFF').length;
        const overdueLoans = active.filter((loan) =>
          loan.schedule.some(
            (schedule) =>
              schedule.status !== 'PAID' && daysBetween(schedule.dueDate, todayUtc) > graceDays,
          ),
        ).length;
        const currentExposure = active.reduce((sum, loan) => sum + Number(loan.balance), 0);
        const brokenPromisesCount = clientLoans
          .flatMap((loan) => loan.paymentPromises)
          .filter(
            (promise) =>
              promise.status === 'BROKEN' ||
              (['PENDING', 'PARTIAL'].includes(promise.status) &&
                startOfUtcDay(promise.dueDate) < todayUtc),
          ).length;
        const onTimeRatePct = sampleSize
          ? Math.round(((earlyCount + onTimeCount) / sampleSize) * 100)
          : null;
        let score = onTimeRatePct === null ? 72 : Math.round(45 + onTimeRatePct * 0.55);
        score +=
          Math.min(12, paidLoans * 4) + (avgDaysOffset !== null && avgDaysOffset <= 0 ? 4 : 0);
        score -=
          (writtenOffLoans > 0 ? 35 : 0) +
          Math.min(45, overdueLoans * 18) +
          Math.min(24, brokenPromisesCount * 8) +
          (avgDaysOffset !== null && avgDaysOffset > graceDays ? 8 : 0);
        score = Math.max(5, Math.min(100, score));
        const grade = score >= 82 ? 'A' : score >= 65 ? 'B' : score >= 45 ? 'C' : 'D';
        const trafficLight =
          writtenOffLoans > 0 || overdueLoans >= 2 || score < 48
            ? 'RED'
            : overdueLoans === 1 || brokenPromisesCount >= 2 || score < 72
              ? 'YELLOW'
              : 'GREEN';
        const creditLimit = client.creditLimit === null ? null : Number(client.creditLimit);
        const monthlyIncome = client.monthlyIncome === null ? null : Number(client.monthlyIncome);
        const availableCredit =
          creditLimit === null ? null : Math.max(0, creditLimit - currentExposure);
        // Each available source caps the recommendation; the credit limit is always a hard ceiling.
        const caps: number[] = [];
        if (availableCredit !== null) caps.push(availableCredit);
        if (monthlyIncome !== null)
          caps.push(
            Math.max(
              0,
              monthlyIncome * (grade === 'A' ? 3 : grade === 'B' ? 2 : 1) - currentExposure,
            ),
          );
        if (paidLoans > 0)
          caps.push(
            Math.max(...repaid.map((loan) => Number(loan.principal))) *
              (grade === 'A' ? 1.5 : 1.15),
          );
        const suggestedMaxAmount =
          trafficLight === 'RED'
            ? 0
            : caps.length
              ? Math.max(0, Math.floor(Math.min(...caps) / 1_000) * 1_000)
              : totalLoans === 0
                ? null
                : 0;
        const suggestedMaxInstallment =
          monthlyIncome !== null && monthlyIncome > 0
            ? Math.floor(
                (monthlyIncome * (grade === 'A' ? 0.35 : grade === 'B' ? 0.28 : 0.2)) / 100,
              ) * 100
            : null;

        const phones = [
          ...new Set(
            [client.phone, client.altPhone]
              .map(normalizePhone)
              .filter((phone) => phone.length === 10),
          ),
        ];
        const address = (client.address ?? '').trim().toLowerCase();
        const checkAddress = address.length >= 12 && !['ninguno', 'n/a', 's/n'].includes(address);
        const guarantorIds = [
          ...new Set(
            clientLoans
              .map((loan) => loan.guarantorIdentification?.trim())
              .filter((id): id is string => !!id),
          ),
        ];
        const guarantorPhones = [
          ...new Set(
            clientLoans
              .map((loan) => loan.guarantorPhone?.trim())
              .filter((phone): phone is string => !!phone),
          ),
        ];
        const overdueBefore = new Date(todayUtc - graceDays * DAY_MS);
        const [sharedPhones, sharedAddresses, riskyGuarantors] = await Promise.all([
          phones.length
            ? prisma.$queryRaw<{ id: number }[]>(Prisma.sql`
          SELECT id FROM clients WHERE id <> ${clientId} AND (
            RIGHT(regexp_replace(COALESCE(phone, ''), '\\D', '', 'g'), 10) IN (${Prisma.join(phones)}) OR
            RIGHT(regexp_replace(COALESCE(alt_phone, ''), '\\D', '', 'g'), 10) IN (${Prisma.join(phones)})
          ) LIMIT 10
        `)
            : Promise.resolve([]),
          checkAddress
            ? prisma.$queryRaw<{ id: number }[]>(Prisma.sql`
          SELECT id FROM clients WHERE id <> ${clientId} AND lower(trim(address)) = ${address} LIMIT 10
        `)
            : Promise.resolve([]),
          guarantorIds.length || guarantorPhones.length
            ? direct
              ? prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
                  SELECT l.id FROM loans l
                  WHERE l.client_id <> ${clientId}
                    AND (
                      ${guarantorIds.length ? Prisma.sql`l.guarantor_identification IN (${Prisma.join(guarantorIds)})` : Prisma.sql`FALSE`}
                      OR ${guarantorPhones.length ? Prisma.sql`l.guarantor_phone IN (${Prisma.join(guarantorPhones)})` : Prisma.sql`FALSE`}
                    )
                    AND (
                      l.status = 'WRITTEN_OFF'::"LoanStatus"
                      OR EXISTS (SELECT 1 FROM payment_schedule ps WHERE ps.loan_id = l.id
                        AND ps.status NOT IN ('PAID'::"ScheduleStatus", 'CANCELLED'::"ScheduleStatus")
                        AND ps.due_date < ${overdueBefore})
                    )
                  LIMIT 10
                `)
              : prisma.loan.findMany({
                  where: {
                    clientId: { not: clientId },
                    AND: [
                      {
                        OR: [
                          { guarantorIdentification: { in: guarantorIds } },
                          { guarantorPhone: { in: guarantorPhones } },
                        ],
                      },
                      {
                        OR: [
                          { status: 'WRITTEN_OFF' },
                          {
                            schedule: {
                              some: {
                                status: { notIn: ['PAID', 'CANCELLED'] },
                                dueDate: { lt: overdueBefore },
                              },
                            },
                          },
                        ],
                      },
                    ],
                  },
                  select: { id: true },
                  take: 10,
                })
            : Promise.resolve([]),
        ]);
        const riskAlerts: ClientRiskAlert[] = [];
        if (sharedPhones.length)
          riskAlerts.push({
            code: 'SHARED_PHONE',
            severity: 'MEDIUM',
            message: 'Teléfono compartido con otro cliente; verificar identidad y relación.',
          });
        if (sharedAddresses.length)
          riskAlerts.push({
            code: 'SHARED_ADDRESS',
            severity: 'MEDIUM',
            message: 'Dirección compartida con otro cliente; verificar exposición del hogar.',
          });
        if (riskyGuarantors.length)
          riskAlerts.push({
            code: 'GUARANTOR_RISK',
            severity: 'HIGH',
            message: 'Garante asociado a otros préstamos con mora o castigos.',
          });
        if (writtenOffLoans > 0)
          riskAlerts.push({
            code: 'WRITTEN_OFF_HISTORY',
            severity: 'HIGH',
            message: 'Historial de préstamos castigados.',
          });
        if (overdueLoans > 0)
          riskAlerts.push({
            code: 'ACTIVE_OVERDUE',
            severity: overdueLoans >= 2 ? 'HIGH' : 'MEDIUM',
            message: `${overdueLoans} préstamo(s) activo(s) con cuotas vencidas fuera de gracia.`,
          });
        if (brokenPromisesCount >= 2)
          riskAlerts.push({
            code: 'BROKEN_PROMISES',
            severity: 'MEDIUM',
            message: `${brokenPromisesCount} promesas de pago incumplidas.`,
          });
        if (creditLimit !== null && creditLimit > 0 && currentExposure >= creditLimit * 0.85)
          riskAlerts.push({
            code: 'HIGH_EXPOSURE',
            severity: 'MEDIUM',
            message: 'Exposición igual o superior al 85 % del límite de crédito.',
          });
        return {
          clientId,
          score,
          grade,
          trafficLight,
          headline:
            trafficLight === 'RED'
              ? 'Riesgo alto: revisar antes de otorgar crédito'
              : trafficLight === 'YELLOW'
                ? 'Crédito sujeto a revisión de riesgos'
                : sampleSize === 0
                  ? 'Historial en formación: evaluar capacidad de pago'
                  : 'Buen comportamiento de pago y capacidad para evaluación crediticia',
          metrics: {
            totalLoans,
            activeLoans,
            paidLoans,
            writtenOffLoans,
            overdueLoans,
            currentExposure,
            creditLimit,
            availableCredit,
            paidInstallments: sampleSize,
            onTimeInstallments: earlyCount + onTimeCount,
            onTimeRatePct,
            brokenPromisesCount,
            suggestedMaxAmount,
            suggestedMaxInstallment,
          },
          paymentBehavior: {
            sampleSize,
            avgDaysOffset,
            typicalPayDay,
            earlyCount,
            onTimeCount,
            lateCount,
            summary,
          },
          riskAlerts,
        };
      },
    );
  }
}
