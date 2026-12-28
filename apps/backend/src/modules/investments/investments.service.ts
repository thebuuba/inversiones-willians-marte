import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { hasPgPool, prisma, Prisma, runPgTransaction } from '@inversiones/database';
import { randomUUID } from 'node:crypto';
import { paymentReference } from '../investor-payments/payment-reference';
import { runSerializableTransaction } from '../payments/serializable-transaction';
import { AddCapitalDto } from './dto/add-capital.dto';
import { CreateInvestmentDto } from './dto/create-investment.dto';
import { ScheduleWithdrawalDto } from './dto/schedule-withdrawal.dto';
import { UpdateInvestmentDto } from './dto/update-investment.dto';
import { WithdrawCapitalDto } from './dto/withdraw-capital.dto';
import { getInvestmentPeriodStatus, investmentBusinessDate } from './investment-period-status';
import { cachedRead, invalidateReadCaches } from '../../common/read-cache';

@Injectable()
export class InvestmentsService {
  async create(investorId: string, dto: CreateInvestmentDto, userId: string) {
    const useDirectSql = typeof hasPgPool === 'function' && hasPgPool();
    const investor = useDirectSql
      ? (
          await prisma.$queryRaw<Array<{ id: string; code: string }>>`
            SELECT id, code FROM investors WHERE id = ${investorId} LIMIT 1
          `
        )[0]
      : await prisma.investor.findUnique({
          where: { id: investorId },
          select: { id: true, code: true },
        });
    if (!investor) throw new NotFoundException('Investor not found');

    const monthlyPayment = this.calculateMonthlyPayment(dto.capital, dto.rate);
    const startDate = dto.startDate ? new Date(dto.startDate) : investmentBusinessDate(new Date());

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        if (useDirectSql) {
          const createdId = await runPgTransaction(
            async (tx) => {
              const countRows = await tx.$queryRaw<Array<{ count: bigint | number }>>`
                SELECT COUNT(*)::int AS count FROM investor_investments WHERE investor_id = ${investorId}
              `;
              const count = Number(countRows[0]?.count ?? 0);
              const code = `${investor.code}-${String(count + 1).padStart(2, '0')}`;
              const id = randomUUID();
              await tx.$executeRaw`
                INSERT INTO investor_investments (
                  id, investor_id, code, capital, monthly_payment, rate,
                  start_date, term, status, notes, created_by,
                  created_at, updated_at
                )
                VALUES (
                  ${id}, ${investorId}, ${code}, ${dto.capital}, ${monthlyPayment},
                  ${dto.rate}, ${startDate}, ${dto.term ?? null},
                  'ACTIVE'::"InvestorInvestmentStatus", ${dto.notes ?? null},
                  ${userId}, NOW(), NOW()
                )
              `;
              const auditNewValues = JSON.stringify({
                investorId,
                code,
                capital: dto.capital,
                monthlyPayment,
                rate: dto.rate,
              });
              await tx.$executeRaw`
                INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, new_values, created_at)
                VALUES (${randomUUID()}, ${userId}, 'INVESTMENT_CREATED', 'InvestorInvestment', ${id}, ${auditNewValues}::jsonb, NOW())
              `;
              return id;
            },
            { isolationLevel: 'Serializable' },
          );
          invalidateReadCaches();
          return this.findOne(createdId);
        }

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
                startDate,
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
        invalidateReadCaches();
        return this.toInvestmentDetail(investment);
      } catch (error: unknown) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
          if ((error.code === 'P2002' || error.code === 'P2034') && attempt < 3) continue;
          if (error.code === 'P2002') {
            throw new ConflictException('No se pudo reservar un código de inversión único');
          }
        }
        const pgCode =
          typeof error === 'object' && error !== null && 'code' in error
            ? (error as { code?: unknown }).code
            : undefined;
        if ((pgCode === '23505' || pgCode === '40001' || pgCode === '40P01') && attempt < 3) {
          continue;
        }
        if (pgCode === '23505') {
          throw new ConflictException('No se pudo reservar un código de inversión único');
        }
        throw error;
      }
    }

    throw new ConflictException('No se pudo crear la inversión después de varios intentos');
  }

  async listByInvestor(investorId: string) {
    return cachedRead(`investments:list:${investorId}`, 30_000, async () => {
      if (typeof hasPgPool === 'function' && hasPgPool()) {
        const investorRows = await prisma.$queryRaw<Array<{ id: string }>>(
          Prisma.sql`SELECT id FROM investors WHERE id = ${investorId}`,
        );
        if (!investorRows.length) throw new NotFoundException('Investor not found');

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
            WHERE ii.investor_id = ${investorId}
            ORDER BY ii.created_at DESC
            LIMIT 100
          `,
        );
        if (!investmentRows.length) return [];

        const ids = investmentRows.map((row) => row.id);
        const movementRows = await prisma.$queryRaw<
          Array<Prisma.InvestorInvestmentMovementGetPayload<Record<string, never>>>
        >(
          Prisma.sql`
            SELECT
              m.id, m.investment_id AS "investmentId", m.type::text AS type,
              m.amount, m.movement_date AS "movementDate", m.notes,
              m.affects_balance AS "affectsBalance",
              m.created_by AS "createdById", m.created_at AS "createdAt"
            FROM investor_investment_movements m
            WHERE m.investment_id IN (${Prisma.join(ids)})
          `,
        );
        const paymentRows = await prisma.$queryRaw<
          Array<Prisma.InvestorPaymentGetPayload<Record<string, never>>>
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
            WHERE p.investment_id IN (${Prisma.join(ids)})
            ORDER BY p.period_year DESC, p.period_month DESC
          `,
        );

        const movementsByInvestment = new Map<
          string,
          Array<Prisma.InvestorInvestmentMovementGetPayload<Record<string, never>>>
        >();
        for (const movement of movementRows) {
          const list = movementsByInvestment.get(movement.investmentId);
          if (list) list.push(movement);
          else movementsByInvestment.set(movement.investmentId, [movement]);
        }
        const paymentsByInvestment = new Map<
          string,
          Array<Prisma.InvestorPaymentGetPayload<Record<string, never>>>
        >();
        for (const payment of paymentRows) {
          if (!payment.investmentId) continue;
          const list = paymentsByInvestment.get(payment.investmentId);
          if (list) list.push(payment);
          else paymentsByInvestment.set(payment.investmentId, [payment]);
        }

        return investmentRows.map((investment) =>
          this.toInvestmentSummary({
            ...investment,
            movements: movementsByInvestment.get(investment.id) ?? [],
            payments: paymentsByInvestment.get(investment.id) ?? [],
          } as unknown as Prisma.InvestorInvestmentGetPayload<{ include: { payments: true } }>),
        );
      }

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
    });
  }

  async findOne(id: string) {
    return cachedRead(`investments:one:${id}`, 30_000, async () => {
      if (typeof hasPgPool === 'function' && hasPgPool()) {
        const investmentRows = await prisma.$queryRaw<
          Array<Prisma.InvestorInvestmentGetPayload<Record<string, never>>>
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
            WHERE ii.id = ${id}
          `,
        );
        const investmentRow = investmentRows[0];
        if (!investmentRow) throw new NotFoundException('Investment not found');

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
            WHERE i.id = ${investmentRow.investorId}
          `,
        );
        const investor = investorRows[0];

        const paymentRows = await prisma.$queryRaw<
          Array<
            Prisma.InvestorPaymentGetPayload<Record<string, never>> & {
              receiverId: string;
              receiverName: string;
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
              p.created_at AS "createdAt",
              u.id AS "receiverId", u.name AS "receiverName"
            FROM investor_payments p
            JOIN users u ON u.id = p.received_by
            WHERE p.investment_id = ${id}
            ORDER BY p.period_year DESC, p.period_month DESC
          `,
        );
        const payments = paymentRows.map(({ receiverId, receiverName, ...payment }) => ({
          ...payment,
          receivedBy: { id: receiverId, name: receiverName },
        }));

        const movementRows = await prisma.$queryRaw<
          Array<
            Prisma.InvestorInvestmentMovementGetPayload<Record<string, never>> & {
              creatorId: string;
              creatorName: string;
            }
          >
        >(
          Prisma.sql`
            SELECT
              m.id, m.investment_id AS "investmentId", m.type::text AS type,
              m.amount, m.movement_date AS "movementDate", m.notes,
              m.affects_balance AS "affectsBalance",
              m.created_by AS "createdById", m.created_at AS "createdAt",
              u.id AS "creatorId", u.name AS "creatorName"
            FROM investor_investment_movements m
            JOIN users u ON u.id = m.created_by
            WHERE m.investment_id = ${id}
            ORDER BY m.movement_date DESC
          `,
        );
        const movements = movementRows.map(({ creatorId, creatorName, ...movement }) => ({
          ...movement,
          createdBy: { id: creatorId, name: creatorName },
        }));

        return this.toInvestmentDetail({
          ...investmentRow,
          investor,
          payments,
          movements,
        });
      }

      const investment = await prisma.investorInvestment.findUnique({
        where: { id },
        include: this.detailInclude(),
      });
      if (!investment) throw new NotFoundException('Investment not found');
      return this.toInvestmentDetail(investment);
    });
  }

  async update(id: string, dto: UpdateInvestmentDto, userId: string) {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      await runPgTransaction(
        async (tx) => {
          const rows = await tx.$queryRaw<
            Array<{
              id: string;
              capital: Prisma.Decimal;
              rate: Prisma.Decimal;
              startDate: Date | null;
            }>
          >`
            SELECT id, capital, rate, start_date AS "startDate"
            FROM investor_investments
            WHERE id = ${id}
            LIMIT 1
          `;
          const investment = rows[0];
          if (!investment) throw new NotFoundException('Investment not found');

          const capital = dto.capital ?? Number(investment.capital);
          const rate = dto.rate ?? Number(investment.rate);
          const startDate = dto.startDate === undefined ? undefined : new Date(dto.startDate);
          const financialChange =
            capital !== Number(investment.capital) ||
            rate !== Number(investment.rate) ||
            (startDate !== undefined && startDate.getTime() !== investment.startDate?.getTime());
          if (financialChange) {
            const [paymentRows, movementRows] = await Promise.all([
              tx.$queryRaw<Array<{ id: string }>>`
                SELECT id FROM investor_payments WHERE investment_id = ${id} LIMIT 1
              `,
              tx.$queryRaw<Array<{ id: string }>>`
                SELECT id FROM investor_investment_movements WHERE investment_id = ${id} LIMIT 1
              `,
            ]);
            if (paymentRows.length || movementRows.length) {
              throw new BadRequestException(
                'Esta inversión ya tiene pagos o movimientos. Usa Sumar capital o Retirar capital para conservar su historial.',
              );
            }
          }

          const monthlyPayment = financialChange
            ? this.calculateMonthlyPayment(capital, rate)
            : undefined;
          const setClauses: Prisma.Sql[] = [Prisma.sql`updated_at = NOW()`];
          if (dto.term !== undefined) setClauses.push(Prisma.sql`term = ${dto.term}`);
          if (dto.notes !== undefined) setClauses.push(Prisma.sql`notes = ${dto.notes}`);
          if (dto.status !== undefined) {
            setClauses.push(Prisma.sql`status = ${dto.status}::"InvestorInvestmentStatus"`);
          }
          if (financialChange) {
            if (dto.capital !== undefined) setClauses.push(Prisma.sql`capital = ${dto.capital}`);
            if (dto.rate !== undefined) setClauses.push(Prisma.sql`rate = ${dto.rate}`);
            if (startDate !== undefined) setClauses.push(Prisma.sql`start_date = ${startDate}`);
            setClauses.push(Prisma.sql`monthly_payment = ${monthlyPayment}`);
          }

          await tx.$executeRaw(
            Prisma.sql`
              UPDATE investor_investments
              SET ${Prisma.join(setClauses, ', ')}
              WHERE id = ${id}
            `,
          );
          const auditNewValues = JSON.stringify({
            term: dto.term,
            notes: dto.notes,
            status: dto.status,
            ...(financialChange && {
              capital: dto.capital,
              rate: dto.rate,
              startDate: startDate?.toISOString(),
              monthlyPayment,
            }),
          });
          await tx.$executeRaw`
            INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, new_values, created_at)
            VALUES (${randomUUID()}, ${userId}, 'INVESTMENT_UPDATED', 'InvestorInvestment', ${id}, ${auditNewValues}::jsonb, NOW())
          `;
        },
        { isolationLevel: 'Serializable' },
      );
      invalidateReadCaches();
      return this.findOne(id);
    }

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
    invalidateReadCaches();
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
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      await runPgTransaction(
        async (tx) => {
          const rows = await tx.$queryRaw<
            Array<{
              id: string;
              investorId: string;
              status: string;
              capital: Prisma.Decimal;
            }>
          >`
            SELECT id, investor_id AS "investorId", status::text AS status, capital
            FROM investor_investments
            WHERE id = ${id}
            LIMIT 1
          `;
          const investment = rows[0];
          if (!investment) throw new NotFoundException('Investment not found');
          if (investment.status !== 'ACTIVE') {
            throw new BadRequestException(
              'Solo se puede programar retiro en una inversión activa.',
            );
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
          await tx.$executeRaw`
            UPDATE investor_investments
            SET
              scheduled_withdrawal_date = ${scheduledWithdrawalDate},
              scheduled_withdrawal_amount = ${dto.amount},
              scheduled_withdrawal_notes = ${trimmedNotes},
              scheduled_withdrawal_created_at = NOW(),
              scheduled_withdrawal_created_by = ${userId},
              updated_at = NOW()
            WHERE id = ${id}
          `;
          const auditNewValues = JSON.stringify({
            investmentId: id,
            investorId: investment.investorId,
            scheduledDate: dateOnly,
            amount: dto.amount,
            notes: trimmedNotes,
          });
          await tx.$executeRaw`
            INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, new_values, created_at)
            VALUES (${randomUUID()}, ${userId}, 'INVESTMENT_WITHDRAWAL_SCHEDULED', 'InvestorInvestment', ${id}, ${auditNewValues}::jsonb, NOW())
          `;
        },
        { isolationLevel: 'Serializable' },
      );

      invalidateReadCaches();
      return this.findOne(id);
    }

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

    invalidateReadCaches();
    return this.findOne(id);
  }

  async cancelScheduledWithdrawal(id: string, userId: string) {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      await runPgTransaction(
        async (tx) => {
          const rows = await tx.$queryRaw<
            Array<{
              id: string;
              scheduledWithdrawalDate: Date | null;
              scheduledWithdrawalAmount: Prisma.Decimal | null;
              scheduledWithdrawalNotes: string | null;
            }>
          >`
            SELECT
              id,
              scheduled_withdrawal_date AS "scheduledWithdrawalDate",
              scheduled_withdrawal_amount AS "scheduledWithdrawalAmount",
              scheduled_withdrawal_notes AS "scheduledWithdrawalNotes"
            FROM investor_investments
            WHERE id = ${id}
            LIMIT 1
          `;
          const investment = rows[0];
          if (!investment) throw new NotFoundException('Investment not found');

          await tx.$executeRaw`
            UPDATE investor_investments
            SET
              scheduled_withdrawal_date = NULL,
              scheduled_withdrawal_amount = NULL,
              scheduled_withdrawal_notes = NULL,
              scheduled_withdrawal_created_at = NULL,
              scheduled_withdrawal_created_by = NULL,
              updated_at = NOW()
            WHERE id = ${id}
          `;
          const auditOldValues = JSON.stringify({
            scheduledWithdrawalDate: investment.scheduledWithdrawalDate?.toISOString() ?? null,
            scheduledWithdrawalAmount:
              investment.scheduledWithdrawalAmount != null
                ? Number(investment.scheduledWithdrawalAmount)
                : null,
            scheduledWithdrawalNotes: investment.scheduledWithdrawalNotes ?? null,
          });
          await tx.$executeRaw`
            INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, old_values, created_at)
            VALUES (${randomUUID()}, ${userId}, 'INVESTMENT_WITHDRAWAL_SCHEDULE_CANCELLED', 'InvestorInvestment', ${id}, ${auditOldValues}::jsonb, NOW())
          `;
        },
        { isolationLevel: 'Serializable' },
      );

      invalidateReadCaches();
      return this.findOne(id);
    }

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

    invalidateReadCaches();
    return this.findOne(id);
  }

  async withdrawCapital(id: string, dto: WithdrawCapitalDto, userId: string) {
    const affectsBalance = dto.affectsBalance ?? true;
    const interestAmount = dto.interestAmount ?? 0;
    if (!Number.isFinite(interestAmount) || interestAmount < 0) {
      throw new BadRequestException('El monto de interés acordado debe ser cero o mayor.');
    }
    const hasInterest = Math.round(interestAmount * 100) > 0;

    if (typeof hasPgPool === 'function' && hasPgPool()) {
      await runPgTransaction(
        async (tx) => {
          const investmentRows = await tx.$queryRaw<
            Array<{
              id: string;
              investorId: string;
              capital: Prisma.Decimal;
              rate: Prisma.Decimal;
              monthlyPayment: Prisma.Decimal;
              startDate: Date | null;
              createdAt: Date;
              status: string;
              scheduledWithdrawalDate: Date | null;
              scheduledWithdrawalAmount: Prisma.Decimal | null;
            }>
          >`
            SELECT
              id,
              investor_id AS "investorId",
              capital,
              rate,
              monthly_payment AS "monthlyPayment",
              start_date AS "startDate",
              created_at AS "createdAt",
              status::text AS status,
              scheduled_withdrawal_date AS "scheduledWithdrawalDate",
              scheduled_withdrawal_amount AS "scheduledWithdrawalAmount"
            FROM investor_investments
            WHERE id = ${id}
            LIMIT 1
          `;
          const investment = investmentRows[0];
          if (!investment) throw new NotFoundException('Investment not found');

          if (dto.requestId && hasInterest) {
            const prefix = `request:${dto.requestId}|%`;
            const existing = await tx.$queryRaw<Array<{ id: string }>>`
              SELECT id
              FROM investor_payments
              WHERE investment_id = ${id} AND reference LIKE ${prefix}
              LIMIT 1
            `;
            if (existing.length > 0) {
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
          const movementDate = new Date(dto.movementDate);
          if (hasInterest) {
            const [payments, movements] = await Promise.all([
              tx.$queryRaw<
                Array<{
                  id: string;
                  receiptNumber: number;
                  periodMonth: number;
                  periodYear: number;
                  amount: Prisma.Decimal;
                }>
              >`
                SELECT
                  id,
                  receipt_number AS "receiptNumber",
                  period_month AS "periodMonth",
                  period_year AS "periodYear",
                  amount
                FROM investor_payments
                WHERE investment_id = ${id}
              `,
              tx.$queryRaw<
                Array<{
                  type: string;
                  amount: Prisma.Decimal;
                  movementDate: Date;
                }>
              >`
                SELECT
                  type::text AS type,
                  amount,
                  movement_date AS "movementDate"
                FROM investor_investment_movements
                WHERE investment_id = ${id}
              `,
            ]);
            const before = this.periodStatus({
              ...investment,
              payments,
              movements,
            });
            const lastReceiptRows = await tx.$queryRaw<Array<{ receiptNumber: number }>>`
              SELECT receipt_number AS "receiptNumber"
              FROM investor_payments
              ORDER BY receipt_number DESC
              LIMIT 1
            `;
            const receiptNumber = (lastReceiptRows[0]?.receiptNumber ?? 0) + 1;
            const reference = dto.requestId
              ? `request:${dto.requestId}|${dto.reference ?? ''}`
              : (dto.reference ?? null);
            const paymentId = randomUUID();
            const paymentNotes = dto.notes?.trim() || 'Interés acordado al retirar capital';
            await tx.$executeRaw`
              INSERT INTO investor_payments (
                id, investor_id, investment_id, receipt_number, amount,
                period_month, period_year, payment_date, payment_method,
                reference, notes, affects_balance, received_by, created_at
              )
              VALUES (
                ${paymentId}, ${investment.investorId}, ${investment.id},
                ${receiptNumber}, ${interestAmount},
                ${before.currentPeriodMonth}, ${before.currentPeriodYear},
                ${movementDate}, ${dto.paymentMethod ?? null},
                ${reference}, ${paymentNotes}, ${affectsBalance}, ${userId}, NOW()
              )
            `;
            createdPaymentId = paymentId;
            createdReceiptNumber = receiptNumber;
            const payAuditValues = JSON.stringify({
              investorId: investment.investorId,
              investmentId: investment.id,
              amount: interestAmount,
              periodMonth: before.currentPeriodMonth,
              periodYear: before.currentPeriodYear,
              receiptNumber,
              withCapitalWithdrawal: true,
              affectsBalance,
            });
            await tx.$executeRaw`
              INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, new_values, created_at)
              VALUES (${randomUUID()}, ${userId}, 'INVESTOR_PAYMENT_CREATED', 'InvestorPayment', ${paymentId}, ${payAuditValues}::jsonb, NOW())
            `;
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

          const nextMonthlyPayment = closed
            ? 0
            : this.calculateMonthlyPayment(nextCapital, Number(investment.rate));
          const updateSets: Prisma.Sql[] = [
            Prisma.sql`capital = ${nextCapital}`,
            Prisma.sql`monthly_payment = ${nextMonthlyPayment}`,
            Prisma.sql`updated_at = NOW()`,
          ];
          if (closed) {
            updateSets.push(Prisma.sql`status = 'CLOSED'::"InvestorInvestmentStatus"`);
          }
          if (shouldClearSchedule) {
            updateSets.push(Prisma.sql`scheduled_withdrawal_date = NULL`);
            updateSets.push(Prisma.sql`scheduled_withdrawal_amount = NULL`);
            updateSets.push(Prisma.sql`scheduled_withdrawal_notes = NULL`);
            updateSets.push(Prisma.sql`scheduled_withdrawal_created_at = NULL`);
            updateSets.push(Prisma.sql`scheduled_withdrawal_created_by = NULL`);
          } else if (shouldCapSchedule) {
            updateSets.push(Prisma.sql`scheduled_withdrawal_amount = ${nextCapital}`);
          }
          await tx.$executeRaw(
            Prisma.sql`
              UPDATE investor_investments
              SET ${Prisma.join(updateSets, ', ')}
              WHERE id = ${id}
            `,
          );

          const movementId = randomUUID();
          await tx.$executeRaw`
            INSERT INTO investor_investment_movements (
              id, investment_id, type, amount, movement_date, notes,
              affects_balance, created_by, created_at
            )
            VALUES (
              ${movementId}, ${id}, 'CAPITAL_WITHDRAWAL'::"InvestorInvestmentMovementType",
              ${dto.amount}, ${movementDate}, ${dto.notes ?? null},
              ${affectsBalance}, ${userId}, NOW()
            )
          `;
          const movAuditValues = JSON.stringify({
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
          });
          await tx.$executeRaw`
            INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, new_values, created_at)
            VALUES (${randomUUID()}, ${userId}, 'INVESTMENT_CAPITAL_WITHDRAWN', 'InvestorInvestmentMovement', ${movementId}, ${movAuditValues}::jsonb, NOW())
          `;
        },
        { isolationLevel: 'Serializable' },
      );
      invalidateReadCaches();
      return this.findOne(id);
    }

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
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      await runPgTransaction(
        async (tx) => {
          const rows = await tx.$queryRaw<
            Array<{
              id: string;
              capital: Prisma.Decimal;
              rate: Prisma.Decimal;
              monthlyPayment: Prisma.Decimal;
              status: string;
            }>
          >`
            SELECT
              id,
              capital,
              rate,
              monthly_payment AS "monthlyPayment",
              status::text AS status
            FROM investor_investments
            WHERE id = ${id}
            LIMIT 1
          `;
          const investment = rows[0];
          if (!investment) throw new NotFoundException('Investment not found');
          if (investment.status !== 'ACTIVE') {
            throw new BadRequestException('Only active investments can receive capital additions');
          }
          this.assertConsistentPayment(investment);

          const updatedRows = await tx.$queryRaw<
            Array<{ capital: Prisma.Decimal; rate: Prisma.Decimal }>
          >`
            UPDATE investor_investments
            SET capital = capital + ${dto.amount}, updated_at = NOW()
            WHERE id = ${id}
            RETURNING capital, rate
          `;
          const nextCapital = Number(updatedRows[0].capital);
          const nextMonthlyPayment = this.calculateMonthlyPayment(
            nextCapital,
            Number(updatedRows[0].rate),
          );
          await tx.$executeRaw`
            UPDATE investor_investments
            SET monthly_payment = ${nextMonthlyPayment}, updated_at = NOW()
            WHERE id = ${id}
          `;

          const movementId = randomUUID();
          await tx.$executeRaw`
            INSERT INTO investor_investment_movements (
              id, investment_id, type, amount, movement_date, notes,
              affects_balance, created_by, created_at
            )
            VALUES (
              ${movementId}, ${id}, 'CAPITAL_ADDITION'::"InvestorInvestmentMovementType",
              ${dto.amount}, ${new Date(dto.movementDate)}, ${dto.notes ?? null},
              ${affectsBalance}, ${userId}, NOW()
            )
          `;
          const auditNewValues = JSON.stringify({
            investmentId: id,
            amount: dto.amount,
            previousCapital: nextCapital - dto.amount,
            nextCapital,
            movementDate: dto.movementDate,
            affectsBalance,
          });
          await tx.$executeRaw`
            INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, new_values, created_at)
            VALUES (${randomUUID()}, ${userId}, 'INVESTMENT_CAPITAL_ADDED', 'InvestorInvestmentMovement', ${movementId}, ${auditNewValues}::jsonb, NOW())
          `;
        },
        { isolationLevel: 'Serializable' },
      );
      invalidateReadCaches();
      return this.findOne(id);
    }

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
    const investments =
      typeof hasPgPool === 'function' && hasPgPool()
        ? await prisma.$queryRaw<Array<Prisma.InvestorInvestmentGetPayload<Record<string, never>>>>(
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
              WHERE ii.investor_id = ${investorId} AND ii.status = 'ACTIVE'
              ORDER BY ii.created_at ASC
            `,
          )
        : await prisma.investorInvestment.findMany({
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
