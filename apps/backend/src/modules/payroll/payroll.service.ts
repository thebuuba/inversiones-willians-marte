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
import { PaymentsService } from '../payments/payments.service';
import { CreatePayrollEntryDto } from './dto/create-payroll-entry.dto';
import { CreatePayrollRunDto } from './dto/create-payroll-run.dto';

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
    totalWithdrawn: total(run.entries, 'withdrawnAmount'),
    totalApplied: total(run.entries, 'appliedTotal'),
    pendingChangeTotal: total(run.entries, 'changeAmount', 'PENDING'),
    deliveredChangeTotal: total(run.entries, 'changeAmount', 'DELIVERED'),
    entriesCount: run.entries.length,
    processedClientsCount: new Set(run.entries.map((entry) => entry.clientId)).size,
    pendingChangeCount: run.entries.filter((entry) => entry.changeStatus === 'PENDING').length,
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
    return runs.map(runSummary);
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
    const openLoans: Prisma.LoanWhereInput = {
      AND: [
        loanWhereVisible(scope) ?? {},
        { status: { in: ['ACTIVE', 'OVERDUE'] }, balance: { gt: 0 } },
        ...(run.portfolioId ? [{ portfolioId: run.portfolioId }] : []),
      ],
    };
    const eligibility: Prisma.ClientWhereInput[] = [{ payrollEntries: { some: { runId: id } } }];
    if (run.portfolioId) eligibility.push({ loans: { some: openLoans } });
    else if (run.cutDay)
      eligibility.push({
        payrollDay: {
          in: [String(run.cutDay), ...([15, 30].includes(run.cutDay) ? ['15_30'] : [])],
        },
      });
    else eligibility.push({ cards: { some: { active: true } } }, { loans: { some: openLoans } });
    const clients = await prisma.client.findMany({
      where: { active: true, AND: [clientWhereVisible(scope) ?? {}, { OR: eligibility }] },
      include: {
        cards: { where: { active: true }, orderBy: { createdAt: 'asc' } },
        loans: {
          where: openLoans,
          include: { portfolio: true, schedule: { orderBy: { dueDate: 'asc' } } },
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
    const queue: PayrollQueueClient[] = clients.map((client) => {
      const activeLoans = client.loans.map((loan) => {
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
      const pendingChangeInRun = total(entries, 'changeAmount', 'PENDING');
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
        withdrawnInRun: total(entries, 'withdrawnAmount'),
        appliedInRun: total(entries, 'appliedTotal'),
        pendingChangeInRun,
        deliveredChangeInRun: total(entries, 'changeAmount', 'DELIVERED'),
        rowStatus:
          pendingChangeInRun > 0
            ? 'PENDING_CHANGE'
            : entries.length > 0
              ? 'COMPLETED'
              : 'PENDING_COLLECTION',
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
    const sumQueue = (
      field: 'withdrawnInRun' | 'appliedInRun' | 'pendingChangeInRun' | 'deliveredChangeInRun',
    ) => centsToDecimal(queue.reduce((sum, client) => sum + moneyToCents(client[field]), 0));
    return {
      run: summary,
      queue,
      summary: {
        totalClients: queue.length,
        processedClients: queue.filter((client) => client.entries.length > 0).length,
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
    for (const item of allocations) {
      const loan = await prisma.loan.findFirst({
        where: {
          AND: [
            {
              id: item.loanId,
              clientId: dto.clientId,
              status: { in: ['ACTIVE', 'OVERDUE'] },
              balance: { gt: 0 },
            },
            loanWhereVisible(scope) ?? {},
            ...(run.portfolioId ? [{ portfolioId: run.portfolioId }] : []),
          ],
        },
      });
      if (!loan)
        throw new BadRequestException('Loan is not open or accessible for this client and run');
      if (item.cents > moneyToCents(loan.balance))
        throw new BadRequestException('Allocation exceeds loan balance');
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
