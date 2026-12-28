import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { hasPgPool, prisma, Prisma } from '@inversiones/database';
import { CreateInvestorDto } from './dto/create-investor.dto';
import { UpdateInvestorDto } from './dto/update-investor.dto';
import {
  getInvestmentPeriodStatus,
  investmentBusinessDate,
} from '../investments/investment-period-status';
import { paymentReference } from '../investor-payments/payment-reference';
import { formatPersonName } from '../../common/text/name-case';
import { cachedRead, invalidateReadCaches } from '../../common/read-cache';

@Injectable()
export class InvestorsService {
  private readonly logger = new Logger(InvestorsService.name);

  async create(dto: CreateInvestorDto, userId: string) {
    try {
      return await this.createWithRetry(dto, userId);
    } catch (error) {
      this.handlePrismaError(error, 'Error al guardar el inversionista');
    }
  }

  private async createWithRetry(
    dto: CreateInvestorDto,
    userId: string,
    attempt = 1,
  ): Promise<unknown> {
    const code = await this.nextInvestorCode();
    try {
      const investor = await prisma.$transaction(async (tx) => {
        const created = await tx.investor.create({
          data: {
            name: formatPersonName(dto.name),
            email: dto.email,
            phone: dto.phone,
            phone2: dto.phone2,
            cedula: dto.cedula,
            birthDate: dto.birthDate ? new Date(dto.birthDate) : null,
            nationality: dto.nationality,
            type: dto.type ?? 'individual',
            photo: dto.photo,
            capital: dto.capital,
            monthlyPayment: Math.round(dto.capital * dto.rate) / 100,
            rate: dto.rate,
            startDate: dto.startDate ? new Date(dto.startDate) : investmentBusinessDate(new Date()),
            term: dto.term,
            bank: dto.bank,
            notes: dto.notes,
            code,
            createdById: userId,
          },
        });

        await tx.investorInvestment.create({
          data: {
            investorId: created.id,
            code: `${created.code}-01`,
            capital: dto.capital,
            monthlyPayment: Math.round(dto.capital * dto.rate) / 100,
            rate: dto.rate,
            startDate: dto.startDate ? new Date(dto.startDate) : investmentBusinessDate(new Date()),
            term: dto.term,
            notes: dto.notes,
            createdById: userId,
          },
        });

        return created;
      });
      invalidateReadCaches();
      return this.findOne(investor.id);
    } catch (error) {
      if (
        attempt < 3 &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return this.createWithRetry(dto, userId, attempt + 1);
      }
      throw error;
    }
  }

  private async nextInvestorCode(): Promise<string> {
    const lastInvestor = await prisma.investor.findFirst({
      where: { code: { startsWith: 'INV-' } },
      orderBy: { code: 'desc' },
      select: { code: true },
    });
    const lastSequence = Number(lastInvestor?.code.match(/^INV-(\d+)$/)?.[1] ?? 0);
    return `INV-${String(lastSequence + 1).padStart(4, '0')}`;
  }

  async findAll(take = 100, skip = 0) {
    return cachedRead(`investors:list:${take}:${skip}`, 60_000, async () => {
      let investors: Array<
        Prisma.InvestorGetPayload<{ include: ReturnType<InvestorsService['investorListInclude']> }>
      >;
      if (typeof hasPgPool === 'function' && hasPgPool()) {
        const investorRows = await prisma.$queryRaw<
          Array<
            Omit<Prisma.InvestorGetPayload<Record<string, never>>, 'investments'> & {
              investments?: unknown;
            }
          >
        >`
          SELECT
            i.id, i.code, i.name, i.email, i.phone, i.phone_2 AS "phone2",
            i.cedula, i.birth_date AS "birthDate", i.nationality, i.type,
            i.photo, i.capital, i.monthly_payment AS "monthlyPayment", i.rate,
            i.start_date AS "startDate", i.term, i.bank, i.status::text AS status,
            i.notes, i.created_by AS "createdById",
            i.created_at AS "createdAt", i.updated_at AS "updatedAt"
          FROM investors i
          ORDER BY i.created_at DESC
          LIMIT ${take} OFFSET ${skip}
        `;
        if (!investorRows.length) return [];

        const investorIds = investorRows.map((row) => row.id);
        const investmentRows = await prisma.$queryRaw<
          Array<
            Prisma.InvestorInvestmentGetPayload<Record<string, never>> & {
              movements?: unknown;
              payments?: unknown;
            }
          >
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
            WHERE ii.investor_id IN (${Prisma.join(investorIds)})
            ORDER BY ii.created_at DESC
          `,
        );
        const investmentIds = investmentRows.map((row) => row.id);
        const movementRows = investmentIds.length
          ? await prisma.$queryRaw<
              Array<{
                id: string;
                investmentId: string;
                type: string;
                amount: Prisma.Decimal;
                movementDate: Date;
              }>
            >(
              Prisma.sql`
                SELECT
                  m.id, m.investment_id AS "investmentId", m.type::text AS type,
                  m.amount, m.movement_date AS "movementDate"
                FROM investor_investment_movements m
                WHERE m.investment_id IN (${Prisma.join(investmentIds)})
              `,
            )
          : [];
        const paymentRows = investmentIds.length
          ? await prisma.$queryRaw<
              Array<{
                id: string;
                investmentId: string;
                receiptNumber: number;
                periodMonth: number;
                periodYear: number;
                amount: Prisma.Decimal;
                paymentDate: Date;
                reference: string | null;
              }>
            >(
              Prisma.sql`
                SELECT
                  p.id, p.investment_id AS "investmentId",
                  p.receipt_number AS "receiptNumber",
                  p.period_month AS "periodMonth", p.period_year AS "periodYear",
                  p.amount, p.payment_date AS "paymentDate", p.reference
                FROM investor_payments p
                WHERE p.investment_id IN (${Prisma.join(investmentIds)})
                ORDER BY p.period_year DESC, p.period_month DESC
              `,
            )
          : [];

        const movementsByInvestment = new Map<string, Array<Record<string, unknown>>>();
        for (const { investmentId, ...movement } of movementRows) {
          const list = movementsByInvestment.get(investmentId);
          if (list) list.push(movement);
          else movementsByInvestment.set(investmentId, [movement]);
        }
        const paymentsByInvestment = new Map<string, Array<Record<string, unknown>>>();
        for (const { investmentId, ...payment } of paymentRows) {
          const list = paymentsByInvestment.get(investmentId);
          if (list) list.push(payment);
          else paymentsByInvestment.set(investmentId, [payment]);
        }
        const investmentsByInvestor = new Map<string, Array<Record<string, unknown>>>();
        for (const investment of investmentRows) {
          const withRelations = {
            ...investment,
            movements: movementsByInvestment.get(investment.id) ?? [],
            payments: paymentsByInvestment.get(investment.id) ?? [],
          };
          const list = investmentsByInvestor.get(investment.investorId);
          if (list) list.push(withRelations);
          else investmentsByInvestor.set(investment.investorId, [withRelations]);
        }
        investors = investorRows.map((row) => ({
          ...row,
          investments: investmentsByInvestor.get(row.id) ?? [],
        })) as typeof investors;
      } else {
        investors = await prisma.investor.findMany({
          include: this.investorListInclude(),
          orderBy: { createdAt: 'desc' },
          take,
          skip,
        });
      }
      if (!investors.length) return [];
      const year = Number(
        new Intl.DateTimeFormat('en', {
          year: 'numeric',
          timeZone: 'America/Santo_Domingo',
        }).format(new Date()),
      );
      const yearStart = new Date(`${year}-01-01T00:00:00-04:00`);
      const nextYearStart = new Date(`${year + 1}-01-01T00:00:00-04:00`);
      return investors.map((investor) => {
        let totalGainsPaid = 0;
        let yearGainsPaid = 0;
        for (const investment of investor.investments) {
          for (const payment of investment.payments ?? []) {
            const amount = Number(payment.amount);
            totalGainsPaid += amount;
            if (payment.paymentDate >= yearStart && payment.paymentDate < nextYearStart) {
              yearGainsPaid += amount;
            }
          }
        }
        return {
          ...this.decorateInvestor(investor, totalGainsPaid),
          totalGainsPaid,
          yearGainsPaid,
        };
      });
    });
  }

  async findOne(id: string) {
    return cachedRead(`investors:one:${id}`, 60_000, async () => {
      if (typeof hasPgPool === 'function' && hasPgPool()) {
        const investorRows = await prisma.$queryRaw<
          Array<Prisma.InvestorGetPayload<Record<string, never>>>
        >(
          Prisma.sql`
            SELECT
              i.id, i.code, i.name, i.email, i.phone, i.phone_2 AS "phone2",
              i.cedula, i.birth_date AS "birthDate", i.nationality, i.type,
              i.photo, i.capital, i.monthly_payment AS "monthlyPayment", i.rate,
              i.start_date AS "startDate", i.term, i.bank, i.status::text AS status,
              i.notes, i.created_by AS "createdById",
              i.created_at AS "createdAt", i.updated_at AS "updatedAt"
            FROM investors i
            WHERE i.id = ${id}
          `,
        );
        const investorRow = investorRows[0];
        if (!investorRow) throw new NotFoundException('Investor not found');

        const investmentRows = await prisma.$queryRaw<
          Array<
            Prisma.InvestorInvestmentGetPayload<Record<string, never>> & {
              movements?: unknown;
              payments?: unknown;
            }
          >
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
            WHERE ii.investor_id = ${id}
            ORDER BY ii.created_at DESC
          `,
        );
        const investmentIds = investmentRows.map((row) => row.id);
        const movementRows = investmentIds.length
          ? await prisma.$queryRaw<
              Array<
                Prisma.InvestorInvestmentMovementGetPayload<Record<string, never>> & {
                  investmentId: string;
                }
              >
            >(
              Prisma.sql`
                SELECT
                  m.id, m.investment_id AS "investmentId", m.type::text AS type,
                  m.amount, m.movement_date AS "movementDate", m.notes,
                  m.affects_balance AS "affectsBalance",
                  m.created_by AS "createdById", m.created_at AS "createdAt"
                FROM investor_investment_movements m
                WHERE m.investment_id IN (${Prisma.join(investmentIds)})
              `,
            )
          : [];
        const paymentRows = investmentIds.length
          ? await prisma.$queryRaw<
              Array<
                Prisma.InvestorPaymentGetPayload<Record<string, never>> & {
                  investmentId: string | null;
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
                  p.created_at AS "createdAt"
                FROM investor_payments p
                WHERE p.investment_id IN (${Prisma.join(investmentIds)})
                ORDER BY p.period_year DESC, p.period_month DESC
              `,
            )
          : [];

        const movementsByInvestment = new Map<string, Array<Record<string, unknown>>>();
        for (const movement of movementRows) {
          const list = movementsByInvestment.get(movement.investmentId);
          if (list) list.push(movement);
          else movementsByInvestment.set(movement.investmentId, [movement]);
        }
        const paymentsByInvestment = new Map<string, Array<Record<string, unknown>>>();
        for (const payment of paymentRows) {
          if (!payment.investmentId) continue;
          const list = paymentsByInvestment.get(payment.investmentId);
          if (list) list.push(payment);
          else paymentsByInvestment.set(payment.investmentId, [payment]);
        }
        const investor = {
          ...investorRow,
          investments: investmentRows.map((investment) => ({
            ...investment,
            movements: movementsByInvestment.get(investment.id) ?? [],
            payments: paymentsByInvestment.get(investment.id) ?? [],
          })),
        } as unknown as Prisma.InvestorGetPayload<{
          include: ReturnType<InvestorsService['investorInclude']>;
        }>;
        return this.decorateInvestor(investor);
      }
      const investor = await prisma.investor.findUnique({
        where: { id },
        include: this.investorInclude(),
      });
      if (!investor) throw new NotFoundException('Investor not found');
      return this.decorateInvestor(investor);
    });
  }

  async update(id: string, dto: UpdateInvestorDto) {
    try {
      await this.findOne(id);
      await prisma.$transaction(
        async (tx) => {
          const firstInvestment = await tx.investorInvestment.findFirst({
            where: { investorId: id },
            orderBy: { createdAt: 'asc' },
            include: {
              payments: { select: { id: true }, take: 1 },
              movements: { select: { id: true }, take: 1 },
            },
          });
          const financialChange =
            firstInvestment &&
            ((dto.capital !== undefined && dto.capital !== Number(firstInvestment.capital)) ||
              (dto.rate !== undefined && dto.rate !== Number(firstInvestment.rate)) ||
              (dto.monthlyPayment !== undefined &&
                dto.monthlyPayment !== Number(firstInvestment.monthlyPayment)) ||
              (dto.startDate !== undefined &&
                dto.startDate.slice(0, 10) !==
                  firstInvestment.startDate?.toISOString().slice(0, 10)));
          if (
            financialChange &&
            ((firstInvestment.payments?.length ?? 0) > 0 ||
              (firstInvestment.movements?.length ?? 0) > 0)
          ) {
            throw new BadRequestException(
              'Esta inversión tiene historial. Registra un aporte o una nueva inversión para conservar sus condiciones anteriores',
            );
          }
          const monthlyPayment =
            firstInvestment && financialChange
              ? Math.round(
                  (dto.capital ?? Number(firstInvestment.capital)) *
                    (dto.rate ?? Number(firstInvestment.rate)),
                ) / 100
              : undefined;
          await tx.investor.update({
            where: { id },
            data: {
              ...dto,
              name: dto.name === undefined ? undefined : formatPersonName(dto.name),
              birthDate: dto.birthDate ? new Date(dto.birthDate) : undefined,
              startDate: dto.startDate ? new Date(dto.startDate) : undefined,
              monthlyPayment,
            },
          });
          if (firstInvestment) {
            await tx.investorInvestment.update({
              where: { id: firstInvestment.id },
              data: {
                capital: dto.capital,
                rate: dto.rate,
                monthlyPayment,
                startDate: dto.startDate ? new Date(dto.startDate) : undefined,
                term: dto.term,
                notes: dto.notes,
              },
            });
          }
        },
        { isolationLevel: 'Serializable' },
      );
      invalidateReadCaches();
      return this.findOne(id);
    } catch (error) {
      this.handlePrismaError(error, 'Error al actualizar el inversionista');
    }
  }
  async remove(id: string, userId: string) {
    try {
      const deleted = await prisma.$transaction(
        async (tx) => {
          const investor = await tx.investor.findUnique({
            where: { id },
            select: { id: true, code: true },
          });
          if (!investor) throw new NotFoundException('Investor not found');

          const investmentCount = await tx.investorInvestment.count({ where: { investorId: id } });
          const paymentCount = await tx.investorPayment.count({ where: { investorId: id } });
          const movementCount = await tx.investorInvestmentMovement.count({
            where: { investment: { investorId: id } },
          });
          if (investmentCount > 0 || paymentCount > 0 || movementCount > 0) {
            throw new BadRequestException(
              'No se puede eliminar un inversionista con inversiones registradas, historial de pagos o movimientos de capital',
            );
          }

          await tx.document.updateMany({ where: { investorId: id }, data: { investorId: null } });
          const deleted = await tx.investor.delete({ where: { id } });
          await tx.auditLog.create({
            data: {
              userId,
              action: 'INVESTOR_DELETED',
              entityType: 'Investor',
              entityId: id,
              oldValues: { code: investor.code },
            },
          });
          return deleted;
        },
        { isolationLevel: 'Serializable' },
      );
      invalidateReadCaches();
      return deleted;
    } catch (error) {
      this.handlePrismaError(error, 'Error al eliminar el inversionista');
    }
  }

  private handlePrismaError(error: unknown, fallbackMessage: string): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      switch (error.code) {
        case 'P2002':
          throw new ConflictException(
            'Ya existe un inversionista con ese código. Intenta de nuevo.',
          );
        case 'P2003':
          throw new BadRequestException('Referencia inválida (usuario no encontrado)');
        case 'P2025':
          throw new NotFoundException('Registro no encontrado');
      }
    }
    if (
      error instanceof NotFoundException ||
      error instanceof BadRequestException ||
      error instanceof ConflictException ||
      error instanceof InternalServerErrorException
    ) {
      throw error;
    }
    const errorMessage = error instanceof Error ? error.message : String(error);
    this.logger.error(
      `Error en operación de inversionista: ${errorMessage}`,
      error instanceof Error ? error.stack : undefined,
    );
    throw new InternalServerErrorException(fallbackMessage);
  }

  private investorListInclude() {
    return {
      investments: {
        include: {
          movements: {
            select: {
              id: true,
              type: true,
              amount: true,
              movementDate: true,
            },
          },
          payments: {
            select: {
              id: true,
              receiptNumber: true,
              periodMonth: true,
              periodYear: true,
              amount: true,
              paymentDate: true,
              reference: true,
            },
            orderBy: [{ periodYear: 'desc' as const }, { periodMonth: 'desc' as const }],
          },
        },
        orderBy: { createdAt: 'desc' as const },
      },
    };
  }

  private investorInclude() {
    return {
      investments: {
        include: {
          movements: true,
          payments: {
            orderBy: [{ periodYear: 'desc' as const }, { periodMonth: 'desc' as const }],
          },
        },
        orderBy: { createdAt: 'desc' as const },
      },
    };
  }

  private decorateInvestor<
    T extends Prisma.InvestorGetPayload<{
      include: ReturnType<InvestorsService['investorListInclude']>;
    }>,
  >(investor: T, precomputedTotalGainsPaid?: number) {
    const activeInvestments = investor.investments.filter(
      (investment) => investment.status === 'ACTIVE',
    );
    const totalCapital = activeInvestments.reduce(
      (sum, investment) => sum + Number(investment.capital),
      0,
    );
    const totalMonthlyReturn = activeInvestments.reduce(
      (sum, investment) => sum + Number(investment.monthlyPayment),
      0,
    );
    const primaryInvestment = activeInvestments[0] ?? investor.investments[0];
    const totalGainsPaid =
      precomputedTotalGainsPaid ??
      investor.investments.reduce(
        (sum, investment) =>
          sum +
          (investment.payments ?? []).reduce((paid, payment) => paid + Number(payment.amount), 0),
        0,
      );

    return {
      ...investor,
      capital: totalCapital,
      monthlyPayment: totalMonthlyReturn,
      rate: primaryInvestment ? Number(primaryInvestment.rate) : Number(investor.rate),
      startDate: primaryInvestment?.startDate ?? investor.startDate,
      term: primaryInvestment?.term ?? investor.term,
      totalGainsPaid,
      totalCapital,
      totalMonthlyReturn,
      activeInvestments: activeInvestments.length,
      investments: investor.investments.map((investment) => ({
        ...investment,
        payments: (investment.payments ?? []).map((payment) => ({
          ...payment,
          reference: paymentReference(payment.reference),
        })),
        ...getInvestmentPeriodStatus(
          investment.startDate ??
            (investment.createdAt ? investmentBusinessDate(investment.createdAt) : null),
          investment.payments,
          new Date(),
          investment.monthlyPayment,
          { rate: investment.rate, capital: investment.capital, movements: investment.movements },
        ),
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
      })),
    };
  }
}
