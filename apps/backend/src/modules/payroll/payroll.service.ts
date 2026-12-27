import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { prisma, Prisma } from '@inversiones/database';
import { serializeClientCard } from '../../common/serialize-client-card';
import type {
  PayrollEntryItem,
  PayrollQueueClient,
  PayrollRunDetail,
  PayrollRunStatus,
  PayrollRunSummary,
} from '@inversiones/shared';
import {
  assertClientAccess,
  clientWhereVisible,
  loanWhereVisible,
  type PortfolioScope,
} from '../../common/portfolio-scope';
import { centsToDecimal, moneyToCents } from '../../common/money';
import { invalidateReadCaches } from '../../common/read-cache';
import { PaymentsService } from '../payments/payments.service';
import { CreatePayrollEntryDto } from './dto/create-payroll-entry.dto';
import { CreatePayrollRunDto } from './dto/create-payroll-run.dto';
import { SkipPayrollClientDto } from './dto/skip-payroll-client.dto';

const entryInclude = {
  client: true,
  run: true,
  createdBy: { select: { name: true } },
  deliveredBy: { select: { name: true } },
} as const;
type Entry = Prisma.PayrollEntryGetPayload<{ include: typeof entryInclude }>;
const runInclude = {
  portfolio: true,
  createdBy: { select: { name: true } },
  entries: true,
} as const;
type Run = Prisma.PayrollRunGetPayload<{ include: typeof runInclude }>;

function isCutDayPortfolioName(name: string | null | undefined, cutDay: number): boolean {
  return new RegExp(`(?:^|\\D)${cutDay}(?:\\D|$)`).test(name ?? '');
}

async function resolveMatchedPortfolioIds(
  scope: PortfolioScope,
  run: { portfolioId: string | null; cutDay: number | null },
): Promise<string[]> {
  if (run.portfolioId) return [run.portfolioId];
  if (!run.cutDay) return [];
  const portfolios = await prisma.portfolio.findMany({
    where: scope.isAdmin ? {} : { id: { in: scope.portfolioIds } },
    select: { id: true, name: true },
  });
  return (portfolios ?? [])
    .filter((portfolio) => isCutDayPortfolioName(portfolio.name, run.cutDay!))
    .map((portfolio) => portfolio.id);
}

function matchedPortfolioIdsForRun(
  portfolios: Array<{ id: string; name: string | null }>,
  run: { portfolioId: string | null; cutDay: number | null },
): string[] {
  if (run.portfolioId) return [run.portfolioId];
  if (!run.cutDay) return [];
  return portfolios
    .filter((portfolio) => isCutDayPortfolioName(portfolio.name, run.cutDay!))
    .map((portfolio) => portfolio.id);
}

function buildRunPaymentWindowFilter(run: {
  createdAt: Date;
  status: PayrollRunStatus;
  closedAt: Date | null;
}): Prisma.PaymentWhereInput {
  const start = new Date(
    Date.UTC(
      run.createdAt.getUTCFullYear(),
      run.createdAt.getUTCMonth(),
      run.createdAt.getUTCDate(),
      0,
      0,
      0,
      0,
    ),
  );
  const end = run.status === 'CLOSED' && run.closedAt ? run.closedAt : undefined;
  return {
    OR: [
      { paymentDate: { gte: start, ...(end ? { lte: end } : {}) } },
      { createdAt: { gte: run.createdAt, ...(end ? { lte: end } : {}) } },
    ],
  };
}

function runWhereVisible(scope: PortfolioScope): Prisma.PayrollRunWhereInput {
  return scope.isAdmin
    ? {}
    : {
        OR: [
          { portfolioId: { in: scope.portfolioIds } },
          { portfolioId: null, createdById: scope.userId },
        ],
      };
}

function entryWhereVisible(scope: PortfolioScope): Prisma.PayrollEntryWhereInput {
  return scope.isAdmin
    ? {}
    : { AND: [{ client: clientWhereVisible(scope) }, { run: runWhereVisible(scope) }] };
}

function total(
  entries: Array<{
    withdrawnAmount: unknown;
    appliedTotal: unknown;
    changeAmount: unknown;
    changeStatus: string;
  }>,
  key: 'withdrawnAmount' | 'appliedTotal' | 'changeAmount',
  status?: string,
) {
  return centsToDecimal(
    entries
      .filter((entry) => !status || entry.changeStatus === status)
      .reduce((sum, entry) => sum + moneyToCents(String(entry[key])), 0),
  );
}

function entryItem(entry: Entry): PayrollEntryItem {
  return {
    entryStatus: entry.entryStatus ?? 'COLLECTED',
    id: entry.id,
    runId: entry.runId,
    runTitle: entry.run.title,
    clientId: entry.clientId,
    clientName: `${entry.client.firstName} ${entry.client.lastName}`,
    cardId: entry.cardId,
    bankSnapshot: entry.bankSnapshot,
    cardLast4Snapshot: entry.cardLast4Snapshot,
    withdrawnAmount: Number(entry.withdrawnAmount),
    appliedTotal: Number(entry.appliedTotal),
    changeAmount: Number(entry.changeAmount),
    changeStatus: entry.changeStatus,
    withdrawnDate: entry.withdrawnDate.toISOString(),
    deliveredAt: entry.deliveredAt?.toISOString() ?? null,
    deliveredByName: entry.deliveredBy?.name,
    createdByName: entry.createdBy.name,
    paymentIds: entry.paymentIds,
    notes: entry.notes,
    createdAt: entry.createdAt.toISOString(),
  };
}

function runSummary(run: Run): PayrollRunSummary {
  const collectedEntries = run.entries.filter((entry) => entry.entryStatus !== 'SKIPPED');
  return {
    id: run.id,
    title: run.title,
    cutDay: run.cutDay,
    portfolioId: run.portfolioId,
    portfolioName: run.portfolio?.name,
    portfolioColor: run.portfolio?.color,
    status: run.status,
    notes: run.notes,
    createdAt: run.createdAt.toISOString(),
    closedAt: run.closedAt?.toISOString() ?? null,
    createdByName: run.createdBy.name,
    totalWithdrawn: total(collectedEntries, 'withdrawnAmount'),
    totalApplied: total(collectedEntries, 'appliedTotal'),
    pendingChangeTotal: total(collectedEntries, 'changeAmount', 'PENDING'),
    deliveredChangeTotal: total(collectedEntries, 'changeAmount', 'DELIVERED'),
    entriesCount: collectedEntries.length,
    processedClientsCount: new Set(collectedEntries.map((entry) => entry.clientId)).size,
    pendingChangeCount: collectedEntries.filter((entry) => entry.changeStatus === 'PENDING').length,
  };
}

function validatedCents(value: number, positive = false): number {
  if (!Number.isFinite(value) || value < (positive ? 0.01 : 0) || value > 999999999999.99) {
    throw new BadRequestException('Invalid monetary amount');
  }
  const cents = moneyToCents(value);
  if (centsToDecimal(cents) !== value)
    throw new BadRequestException('Amounts must have at most two decimal places');
  return cents;
}

@Injectable()
export class PayrollService {
  constructor(private readonly payments: PaymentsService) {}

  private async loadRun(scope: PortfolioScope, id: string) {
    const run = await prisma.payrollRun.findFirst({
      where: { AND: [{ id }, runWhereVisible(scope)] },
      include: { ...runInclude, entries: { where: entryWhereVisible(scope) } },
    });
    if (!run) throw new NotFoundException('Payroll run not found');
    return run;
  }

  async findRuns(scope: PortfolioScope): Promise<PayrollRunSummary[]> {
    const runs = await prisma.payrollRun.findMany({
      where: runWhereVisible(scope),
      include: { ...runInclude, entries: { where: entryWhereVisible(scope) } },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    });
    if (runs.length === 0) return [];

    const needsAutomaticPortfolioMatch = runs.some((run) => !run.portfolioId && run.cutDay);
    const portfolios = needsAutomaticPortfolioMatch
      ? await prisma.portfolio.findMany({
          where: scope.isAdmin ? {} : { id: { in: scope.portfolioIds } },
          select: { id: true, name: true },
        })
      : [];
    const earliestPaymentDate = new Date(
      Math.min(
        ...runs.map((run) =>
          Date.UTC(
            run.createdAt.getUTCFullYear(),
            run.createdAt.getUTCMonth(),
            run.createdAt.getUTCDate(),
          ),
        ),
      ),
    );
    const earliestCreatedAt = new Date(Math.min(...runs.map((run) => run.createdAt.getTime())));
    const closedEnds = runs
      .filter((run) => run.status === 'CLOSED' && run.closedAt)
      .map((run) => run.closedAt!.getTime());
    const latestClosedAt = closedEnds.length > 0 ? new Date(Math.max(...closedEnds)) : undefined;
    const allRunsClosed = runs.every((run) => run.status === 'CLOSED' && run.closedAt);
    const payments =
      (await prisma.payment?.findMany({
        where: {
          AND: [
            {
              OR: [
                {
                  paymentDate: {
                    gte: earliestPaymentDate,
                    ...(allRunsClosed && latestClosedAt ? { lte: latestClosedAt } : {}),
                  },
                },
                {
                  createdAt: {
                    gte: earliestCreatedAt,
                    ...(allRunsClosed && latestClosedAt ? { lte: latestClosedAt } : {}),
                  },
                },
              ],
            },
            { client: { active: true, ...clientWhereVisible(scope) } },
            { loan: { AND: [loanWhereVisible(scope) ?? {}] } },
          ],
        },
        select: {
          id: true,
          clientId: true,
          amount: true,
          paymentDate: true,
          createdAt: true,
          loan: {
            select: {
              portfolioId: true,
              client: {
                select: {
                  payrollDay: true,
                  payrollEntries: {
                    where: { runId: { in: runs.map((run) => run.id) } },
                    select: { runId: true, changeStatus: true },
                  },
                },
              },
            },
          },
        },
      })) ?? [];

    return runs.map((run) => {
      const summary = runSummary(run);
      const collectedEntries = run.entries.filter((entry) => entry.entryStatus !== 'SKIPPED');
      const externalClientIds = new Set<number>();
      const matchedPortfolioIds = matchedPortfolioIdsForRun(portfolios, run);
      const paymentIds = new Set(run.entries.flatMap((entry) => entry.paymentIds ?? []));
      const windowStart = new Date(
        Date.UTC(
          run.createdAt.getUTCFullYear(),
          run.createdAt.getUTCMonth(),
          run.createdAt.getUTCDate(),
        ),
      );
      const windowEnd = run.status === 'CLOSED' && run.closedAt ? run.closedAt : undefined;
      const eligiblePayrollDays = run.cutDay
        ? [String(run.cutDay), ...([15, 30].includes(run.cutDay) ? ['15_30'] : [])]
        : [];
      const externalCents = payments.reduce((sum, payment) => {
        if (paymentIds.has(payment.id)) return sum;
        const inPaymentDateWindow =
          payment.paymentDate >= windowStart && (!windowEnd || payment.paymentDate <= windowEnd);
        const inCreatedAtWindow =
          payment.createdAt >= run.createdAt && (!windowEnd || payment.createdAt <= windowEnd);
        if (!inPaymentDateWindow && !inCreatedAtWindow) return sum;

        const loan = payment.loan;
        if (run.portfolioId && loan.portfolioId !== run.portfolioId) return sum;
        if (run.cutDay && !run.portfolioId) {
          const matchesPayrollDay =
            loan.client.payrollDay !== null && eligiblePayrollDays.includes(loan.client.payrollDay);
          const matchesPortfolio = matchedPortfolioIds.includes(loan.portfolioId ?? '');
          const matchesExistingEntry = loan.client.payrollEntries.some(
            (entry) =>
              entry.runId === run.id && (run.status !== 'OPEN' || entry.changeStatus === 'PENDING'),
          );
          if (
            !matchesPayrollDay &&
            !matchesPortfolio &&
            !(matchedPortfolioIds.length === 0 && matchesExistingEntry)
          ) {
            return sum;
          }
        }
        externalClientIds.add(payment.clientId);
        return sum + moneyToCents(String(payment.amount));
      }, 0);
      return {
        ...summary,
        totalWithdrawn: summary.totalWithdrawn,
        totalApplied: centsToDecimal(moneyToCents(summary.totalApplied) + externalCents),
        processedClientsCount: new Set([
          ...collectedEntries.map((entry) => entry.clientId),
          ...externalClientIds,
        ]).size,
      };
    });
  }

  async createRun(
    scope: PortfolioScope,
    dto: CreatePayrollRunDto,
    userId: string,
  ): Promise<PayrollRunSummary> {
    if (dto.portfolioId) {
      if (!scope.isAdmin && !scope.portfolioIds.includes(dto.portfolioId))
        throw new ForbiddenException('You cannot access this portfolio');
      if (!(await prisma.portfolio.findUnique({ where: { id: dto.portfolioId } })))
        throw new NotFoundException('Portfolio not found');
    }
    const run = await prisma.payrollRun.create({
      data: {
        title: dto.title,
        cutDay: dto.cutDay,
        portfolioId: dto.portfolioId,
        notes: dto.notes,
        createdById: userId,
      },
      include: runInclude,
    });
    return runSummary(run);
  }

  async findRun(scope: PortfolioScope, id: string): Promise<PayrollRunDetail> {
    const run = await this.loadRun(scope, id);
    const matchedPortfolioIds = await resolveMatchedPortfolioIds(scope, run);
    const paymentWindowFilter = buildRunPaymentWindowFilter(run);
    const activeOrPaidInRunLoanWhere = (
      portfolioFilter?: Prisma.LoanWhereInput,
    ): Prisma.LoanWhereInput => ({
      AND: [
        loanWhereVisible(scope) ?? {},
        ...(portfolioFilter ? [portfolioFilter] : []),
        {
          OR: [
            { status: { in: ['ACTIVE', 'OVERDUE'] }, balance: { gt: 0 } },
            { payments: { some: paymentWindowFilter } },
          ],
        },
      ],
    });
    const hasOpenLoan: Prisma.ClientWhereInput = {
      loans: { some: activeOrPaidInRunLoanWhere() },
    };
    const eligibility: Prisma.ClientWhereInput[] = [
      run.status === 'OPEN'
        ? { payrollEntries: { some: { runId: id, changeStatus: 'PENDING' } } }
        : { payrollEntries: { some: { runId: id } } },
    ];
    if (run.portfolioId)
      eligibility.push({
        loans: { some: activeOrPaidInRunLoanWhere({ portfolioId: run.portfolioId }) },
      });
    else if (run.cutDay) {
      eligibility.push({
        AND: [
          {
            payrollDay: {
              in: [String(run.cutDay), ...([15, 30].includes(run.cutDay) ? ['15_30'] : [])],
            },
          },
          hasOpenLoan,
        ],
      });
      if (matchedPortfolioIds.length > 0)
        eligibility.push({
          loans: {
            some: activeOrPaidInRunLoanWhere({ portfolioId: { in: matchedPortfolioIds } }),
          },
        });
    } else eligibility.push(hasOpenLoan);
    const clients = await prisma.client.findMany({
      where: { active: true, AND: [clientWhereVisible(scope) ?? {}, { OR: eligibility }] },
      include: {
        cards: { where: { active: true }, orderBy: { createdAt: 'asc' } },
        loans: {
          where: activeOrPaidInRunLoanWhere(
            run.portfolioId ? { portfolioId: run.portfolioId } : undefined,
          ),
          include: {
            portfolio: true,
            schedule: { orderBy: { dueDate: 'asc' } },
            payments: {
              where: paymentWindowFilter,
              select: { id: true, amount: true, paymentDate: true, createdAt: true },
            },
          },
        },
        payrollEntries: {
          where: { runId: id },
          include: entryInclude,
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const runEntryPaymentIds = new Set([
      ...run.entries.flatMap((entry) => entry.paymentIds ?? []),
      ...clients.flatMap((client) =>
        client.payrollEntries.flatMap((entry) => entry.paymentIds ?? []),
      ),
    ]);
    const drafts = (await prisma.payrollVoucherDraft?.findMany({ where: { runId: run.id } })) ?? [];
    const draftsByClient = new Map(drafts.map((draft) => [draft.clientId, draft]));
    const queue: PayrollQueueClient[] = clients.map((client) => {
      const draft = draftsByClient.get(client.id);
      let clientLoans = client.loans;
      if (!run.portfolioId && run.cutDay && matchedPortfolioIds.length > 0) {
        const clientMatchesPayrollDay = [
          String(run.cutDay),
          ...([15, 30].includes(run.cutDay) ? ['15_30'] : []),
        ].includes(client.payrollDay ?? '');
        if (!clientMatchesPayrollDay)
          clientLoans = clientLoans.filter(
            (loan) => loan.portfolioId !== null && matchedPortfolioIds.includes(loan.portfolioId),
          );
      }
      let externalAppliedCents = 0;
      const activeLoans = clientLoans.map((loan) => {
        const loanPayments = loan.payments ?? [];
        const paidInRunCents = loanPayments.reduce(
          (sum, payment) => sum + moneyToCents(String(payment.amount)),
          0,
        );
        externalAppliedCents += loanPayments
          .filter((payment) => !runEntryPaymentIds.has(payment.id))
          .reduce((sum, payment) => sum + moneyToCents(String(payment.amount)), 0);
        const unpaid = loan.schedule
          .filter((schedule) => !['PAID', 'CANCELLED'].includes(schedule.status))
          .map((schedule) => ({
            ...schedule,
            due: Math.max(
              0,
              moneyToCents(schedule.amount) - moneyToCents(schedule.paidAmount ?? 0),
            ),
          }))
          .filter((schedule) => schedule.due > 0);
        return {
          id: loan.id,
          loanNumber: loan.loanNumber,
          status: loan.status,
          paidInRun: centsToDecimal(paidInRunCents),
          coveredInRun:
            paidInRunCents > 0 || loan.status === 'PAID' || moneyToCents(String(loan.balance)) <= 0,
          balance: Number(loan.balance),
          nextInstallmentAmount: centsToDecimal(unpaid[0]?.due ?? 0),
          overdueAmount: centsToDecimal(
            unpaid
              .filter((schedule) => schedule.dueDate < today)
              .reduce((sum, schedule) => sum + schedule.due, 0),
          ),
          interestType: loan.interestType,
          paymentFreq: loan.paymentFreq,
          portfolioId: loan.portfolioId,
          portfolioName: loan.portfolio?.name,
          portfolioColor: loan.portfolio?.color,
        };
      });
      const entries = client.payrollEntries;
      const collectedEntries = entries.filter((entry) => entry.entryStatus !== 'SKIPPED');
      const skippedEntry = entries.find((entry) => entry.entryStatus === 'SKIPPED');
      const pendingChangeInRun = total(collectedEntries, 'changeAmount', 'PENDING');
      const entriesAppliedCents = collectedEntries.reduce(
        (sum, entry) => sum + moneyToCents(String(entry.appliedTotal)),
        0,
      );
      const entriesWithdrawnCents = collectedEntries.reduce(
        (sum, entry) => sum + moneyToCents(String(entry.withdrawnAmount)),
        0,
      );
      const hasCollectedActivity = collectedEntries.length > 0 || externalAppliedCents > 0;
      const allLoansCovered =
        activeLoans.length > 0
          ? activeLoans.every((loan) => loan.coveredInRun)
          : hasCollectedActivity;
      return {
        clientId: client.id,
        firstName: client.firstName,
        lastName: client.lastName,
        phone: client.phone,
        identification: client.identification,
        payrollDay: client.payrollDay,
        cards: client.cards.map(serializeClientCard),
        activeLoans,
        entries: entries.map(entryItem),
        expectedTotal: centsToDecimal(
          activeLoans.reduce((sum, loan) => sum + moneyToCents(loan.nextInstallmentAmount), 0),
        ),
        remainingToCollect: centsToDecimal(
          activeLoans
            .filter((loan) => !loan.coveredInRun)
            .reduce((sum, loan) => sum + moneyToCents(loan.nextInstallmentAmount), 0),
        ),
        withdrawnInRun: centsToDecimal(entriesWithdrawnCents),
        appliedInRun: centsToDecimal(entriesAppliedCents + externalAppliedCents),
        externalAppliedInRun: centsToDecimal(externalAppliedCents),
        pendingChangeInRun,
        deliveredChangeInRun: total(collectedEntries, 'changeAmount', 'DELIVERED'),
        rowStatus:
          pendingChangeInRun > 0
            ? 'PENDING_CHANGE'
            : hasCollectedActivity && allLoansCovered
              ? 'COMPLETED'
              : !hasCollectedActivity && skippedEntry
                ? 'SKIPPED'
                : 'PENDING_COLLECTION',
        skipReason: skippedEntry?.notes ?? null,
        voucherDraft: draft
          ? {
              id: draft.id,
              runId: draft.runId,
              clientId: draft.clientId,
              cardId: draft.cardId,
              bankSnapshot: draft.bankSnapshot,
              last4Snapshot: draft.last4Snapshot,
              amount: Number(draft.amount),
              scanCount: draft.scanCount,
              updatedAt: draft.updatedAt.toISOString(),
            }
          : null,
      };
    });
    queue.sort((left, right) =>
      `${left.firstName} ${left.lastName}`
        .trim()
        .localeCompare(`${right.firstName} ${right.lastName}`.trim(), 'es', {
          sensitivity: 'base',
        }),
    );
    const summary = runSummary(run);
    const processedClients = queue.filter(
      (client) => client.rowStatus === 'COMPLETED' || client.rowStatus === 'PENDING_CHANGE',
    ).length;
    const totalExternalAppliedCents = queue.reduce(
      (sum, client) => sum + moneyToCents(client.externalAppliedInRun),
      0,
    );
    summary.totalApplied = centsToDecimal(
      moneyToCents(summary.totalApplied) + totalExternalAppliedCents,
    );
    summary.processedClientsCount = Math.max(summary.processedClientsCount, processedClients);
    const sumQueue = (
      field: 'withdrawnInRun' | 'appliedInRun' | 'pendingChangeInRun' | 'deliveredChangeInRun',
    ) => centsToDecimal(queue.reduce((sum, client) => sum + moneyToCents(client[field]), 0));
    return {
      run: summary,
      queue,
      summary: {
        totalClients: queue.length,
        processedClients,
        skippedClients: queue.filter((client) => client.rowStatus === 'SKIPPED').length,
        pendingClients: queue.filter((client) => client.rowStatus === 'PENDING_COLLECTION').length,
        totalWithdrawn: sumQueue('withdrawnInRun'),
        totalApplied: sumQueue('appliedInRun'),
        pendingChangeCount: queue.reduce(
          (sum, client) =>
            sum + client.entries.filter((entry) => entry.changeStatus === 'PENDING').length,
          0,
        ),
        pendingChangeTotal: sumQueue('pendingChangeInRun'),
        deliveredChangeTotal: sumQueue('deliveredChangeInRun'),
      },
    };
  }

  async createEntry(
    scope: PortfolioScope,
    runId: string,
    dto: CreatePayrollEntryDto,
    userId: string,
  ): Promise<PayrollEntryItem> {
    const run = await this.loadRun(scope, runId);
    if (run.status !== 'OPEN') throw new BadRequestException('Payroll run is closed');
    await assertClientAccess(scope, dto.clientId);
    const client = await prisma.client.findUnique({ where: { id: dto.clientId } });
    if (!client || !client.active) throw new NotFoundException('Active client not found');
    if (run.portfolioId && !run.entries.some((entry) => entry.clientId === dto.clientId)) {
      const eligibleLoan = await prisma.loan.findFirst({
        where: {
          AND: [
            {
              clientId: dto.clientId,
              portfolioId: run.portfolioId,
              status: { in: ['ACTIVE', 'OVERDUE'] },
              balance: { gt: 0 },
            },
            loanWhereVisible(scope) ?? {},
          ],
        },
      });
      if (!eligibleLoan)
        throw new BadRequestException('Client does not belong to this payroll portfolio');
    }
    const withdrawnCents = validatedCents(dto.withdrawnAmount, true);
    const allocations = dto.loans.map((item) => ({ ...item, cents: validatedCents(item.amount) }));
    if (new Set(allocations.map((item) => item.loanId)).size !== allocations.length)
      throw new BadRequestException('Duplicate loan allocation');
    const appliedCents = allocations.reduce((sum, item) => sum + item.cents, 0);
    if (!Number.isSafeInteger(appliedCents) || appliedCents > withdrawnCents)
      throw new BadRequestException('Applied total exceeds withdrawal');
    if (Number.isNaN(new Date(dto.withdrawnDate).getTime()))
      throw new BadRequestException('Invalid withdrawal date');
    const card = dto.cardId
      ? await prisma.clientCard.findFirst({
          where: { id: dto.cardId, clientId: dto.clientId, active: true },
        })
      : null;
    if (dto.cardId && !card)
      throw new BadRequestException('Active card does not belong to this client');
    if (card && (card.last4.length !== 4 || !/^\d{4}$/.test(card.last4)))
      throw new BadRequestException('Invalid card last four digits');
    if (allocations.length > 0) {
      const loans = await prisma.loan.findMany({
        where: {
          AND: [
            {
              id: { in: allocations.map((item) => item.loanId) },
              clientId: dto.clientId,
              status: { in: ['ACTIVE', 'OVERDUE'] },
              balance: { gt: 0 },
            },
            loanWhereVisible(scope) ?? {},
            ...(run.portfolioId ? [{ portfolioId: run.portfolioId }] : []),
          ],
        },
      });
      const loansById = new Map(loans.map((loan) => [loan.id, loan]));
      for (const item of allocations) {
        const loan = loansById.get(item.loanId);
        if (!loan)
          throw new BadRequestException('Loan is not open or accessible for this client and run');
        if (item.cents > moneyToCents(loan.balance))
          throw new BadRequestException('Allocation exceeds loan balance');
      }
    }
    const paymentIds: string[] = [];
    for (const item of allocations.filter((item) => item.cents > 0)) {
      const payment = await this.payments.create(
        scope,
        {
          loanId: item.loanId,
          clientId: dto.clientId,
          amount: item.amount,
          paymentDate: dto.withdrawnDate,
          paymentMethod: 'Efectivo',
          applicationMode: item.applicationMode ?? 'AUTOMATIC',
          notes: `Nómina ${run.title}${dto.notes ? ` · ${dto.notes}` : ''}`,
        },
        userId,
      );
      paymentIds.push(payment.id);
    }
    const changeCents = withdrawnCents - appliedCents;
    const changeAmount = centsToDecimal(changeCents);
    // Payment application owns its transactions. Custody movement, entry and audit are committed together here.
    const entry = await prisma.$transaction(async (tx) => {
      await tx.payrollEntry.deleteMany({
        where: { runId, clientId: dto.clientId, entryStatus: 'SKIPPED' },
      });
      await tx.payrollVoucherDraft?.deleteMany({ where: { runId: run.id, clientId: client.id } });
      const movement =
        changeCents > 0
          ? await tx.cashMovement.create({
              data: {
                type: 'IN',
                category: 'Sobrante en custodia',
                amount: changeAmount,
                movementDate: new Date(dto.withdrawnDate),
                paymentMethod: 'Efectivo',
                affectsBalance: true,
                person: `${client.firstName} ${client.lastName}`,
                description: `Sobrante de nómina ${run.title}`,
                createdById: userId,
              },
            })
          : null;
      const created = await tx.payrollEntry.create({
        data: {
          runId,
          clientId: dto.clientId,
          cardId: card?.id,
          bankSnapshot: card?.bank,
          cardLast4Snapshot: card?.last4,
          withdrawnAmount: centsToDecimal(withdrawnCents),
          appliedTotal: centsToDecimal(appliedCents),
          changeAmount,
          changeStatus: changeCents > 0 ? 'PENDING' : 'NONE',
          withdrawnDate: new Date(dto.withdrawnDate),
          cashInMovementId: movement?.id,
          paymentIds,
          notes: dto.notes,
          createdById: userId,
        },
        include: entryInclude,
      });
      await tx.auditLog.create({
        data: {
          userId,
          clientId: dto.clientId,
          action: 'PAYROLL_ENTRY_CREATED',
          entityType: 'PayrollEntry',
          entityId: created.id,
          newValues: {
            runId,
            withdrawnAmount: dto.withdrawnAmount,
            appliedTotal: centsToDecimal(appliedCents),
            changeAmount,
            paymentIds,
          },
        },
      });
      return created;
    });
    return entryItem(entry);
  }

  async skipClient(
    scope: PortfolioScope,
    runId: string,
    dto: SkipPayrollClientDto,
    userId: string,
  ): Promise<PayrollEntryItem> {
    const run = await this.loadRun(scope, runId);
    if (run.status !== 'OPEN') throw new BadRequestException('Payroll run is closed');
    await assertClientAccess(scope, dto.clientId);
    const client = await prisma.client.findUnique({ where: { id: dto.clientId } });
    if (!client || !client.active) throw new NotFoundException('Active client not found');
    const entry = await prisma.$transaction(async (tx) => {
      const collected = await tx.payrollEntry.findFirst({
        where: { runId, clientId: dto.clientId, entryStatus: 'COLLECTED' },
      });
      if (collected) throw new BadRequestException('Client already has a collected payroll entry');
      await tx.payrollEntry.deleteMany({
        where: { runId, clientId: dto.clientId, entryStatus: 'SKIPPED' },
      });
      const created = await tx.payrollEntry.create({
        data: {
          runId,
          clientId: dto.clientId,
          entryStatus: 'SKIPPED',
          withdrawnAmount: 0,
          appliedTotal: 0,
          changeAmount: 0,
          changeStatus: 'NONE',
          withdrawnDate: dto.date ? new Date(dto.date) : new Date(),
          notes: dto.reason?.trim() || 'No pagó en esta jornada',
          createdById: userId,
        },
        include: entryInclude,
      });
      await tx.auditLog.create({
        data: {
          userId,
          clientId: dto.clientId,
          action: 'PAYROLL_CLIENT_SKIPPED',
          entityType: 'PayrollEntry',
          entityId: created.id,
          newValues: { runId, entryStatus: 'SKIPPED', notes: created.notes },
        },
      });
      return created;
    });
    return entryItem(entry);
  }

  async unskipClient(
    scope: PortfolioScope,
    runId: string,
    clientId: number,
    userId: string,
  ): Promise<{ removed: number }> {
    const run = await this.loadRun(scope, runId);
    if (run.status !== 'OPEN') throw new BadRequestException('Payroll run is closed');
    await assertClientAccess(scope, clientId);
    return prisma.$transaction(async (tx) => {
      const result = await tx.payrollEntry.deleteMany({
        where: { runId, clientId, entryStatus: 'SKIPPED' },
      });
      await tx.auditLog.create({
        data: {
          userId,
          clientId,
          action: 'PAYROLL_CLIENT_UNSKIPPED',
          entityType: 'PayrollRun',
          entityId: runId,
          newValues: { runId, clientId, removed: result.count },
        },
      });
      return { removed: result.count };
    });
  }

  async voidEntry(scope: PortfolioScope, entryId: string, userId: string, reason?: string) {
    const entry = await prisma.payrollEntry.findUnique({
      where: { id: entryId },
      include: { run: true },
    });
    if (!entry) throw new NotFoundException('Payroll entry not found');
    await this.loadRun(scope, entry.runId);
    await assertClientAccess(scope, entry.clientId);
    if (entry.run.status !== 'OPEN') throw new BadRequestException('Payroll run is closed');
    if (entry.entryStatus === 'SKIPPED') {
      throw new BadRequestException('Cannot void a skipped payroll entry');
    }
    if (entry.changeStatus === 'DELIVERED') {
      throw new BadRequestException('No se puede anular un cobro cuyo sobrante ya fue entregado');
    }

    const cleanReason = reason?.trim() || 'Anulación de cobro de nómina';
    for (const paymentId of entry.paymentIds ?? []) {
      try {
        await this.payments.voidPayment(scope, paymentId, cleanReason, userId);
      } catch (error) {
        if (!(error instanceof NotFoundException)) throw error;
      }
    }

    await prisma.$transaction(async (tx) => {
      const movementIds = [entry.cashInMovementId, entry.cashOutMovementId].filter(
        (id): id is string => id != null,
      );
      if (movementIds.length > 0) {
        await tx.cashMovement.deleteMany({ where: { id: { in: movementIds } } });
      }
      await tx.payrollEntry.delete({ where: { id: entry.id } });
      await tx.auditLog.create({
        data: {
          userId,
          action: 'PAYROLL_ENTRY_VOIDED',
          entityType: 'PayrollEntry',
          entityId: entry.id,
          clientId: entry.clientId,
          oldValues: {
            runId: entry.runId,
            withdrawnAmount: Number(entry.withdrawnAmount),
            appliedTotal: Number(entry.appliedTotal),
            paymentIds: entry.paymentIds,
            reason: cleanReason,
          },
        },
      });
    });
    invalidateReadCaches();
    return {
      voidedEntryId: entry.id,
      voidedPaymentsCount: (entry.paymentIds ?? []).length,
    };
  }

  async deliverChange(
    scope: PortfolioScope,
    entryId: string,
    userId: string,
  ): Promise<PayrollEntryItem> {
    const entry = await prisma.payrollEntry.findFirst({
      where: { AND: [{ id: entryId }, entryWhereVisible(scope)] },
      include: entryInclude,
    });
    if (!entry) throw new NotFoundException('Payroll entry not found');
    if (entry.changeStatus !== 'PENDING') throw new BadRequestException('Change is not pending');
    return prisma.$transaction(async (tx) => {
      const deliveredAt = new Date();
      const claimed = await tx.payrollEntry.updateMany({
        where: { id: entryId, changeStatus: 'PENDING' },
        data: { changeStatus: 'DELIVERED', deliveredAt, deliveredById: userId },
      });
      if (claimed.count !== 1) throw new BadRequestException('Change has already been delivered');
      const movement = await tx.cashMovement.create({
        data: {
          type: 'OUT',
          category: 'Entrega de sobrante',
          amount: entry.changeAmount,
          movementDate: deliveredAt,
          paymentMethod: 'Efectivo',
          affectsBalance: true,
          person: `${entry.client.firstName} ${entry.client.lastName}`,
          description: `Entrega de sobrante de nómina ${entry.run.title}`,
          createdById: userId,
        },
      });
      const updated = await tx.payrollEntry.update({
        where: { id: entryId },
        data: { cashOutMovementId: movement.id },
        include: entryInclude,
      });
      await tx.auditLog.create({
        data: {
          userId,
          clientId: entry.clientId,
          action: 'PAYROLL_CHANGE_DELIVERED',
          entityType: 'PayrollEntry',
          entityId: entryId,
          newValues: { changeStatus: 'DELIVERED', cashOutMovementId: movement.id },
        },
      });
      return entryItem(updated);
    });
  }

  async updateStatus(
    scope: PortfolioScope,
    id: string,
    status: PayrollRunStatus,
  ): Promise<PayrollRunSummary> {
    await this.loadRun(scope, id);
    if (!['OPEN', 'CLOSED'].includes(status))
      throw new BadRequestException('Invalid payroll status');
    return runSummary(
      await prisma.payrollRun.update({
        where: { id },
        data: { status, closedAt: status === 'CLOSED' ? new Date() : null },
        include: { ...runInclude, entries: { where: entryWhereVisible(scope) } },
      }),
    );
  }

  async pendingChanges(scope: PortfolioScope): Promise<PayrollEntryItem[]> {
    return (
      await prisma.payrollEntry.findMany({
        where: { AND: [{ changeStatus: 'PENDING' }, entryWhereVisible(scope)] },
        include: entryInclude,
        orderBy: { withdrawnDate: 'desc' },
      })
    ).map(entryItem);
  }
}
