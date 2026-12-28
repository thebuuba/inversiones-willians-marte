import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { hasPgPool, Prisma, prisma, runPgTransaction } from '@inversiones/database';
import { cachedRead, invalidateReadCaches } from '../../common/read-cache';
import { CreateLoanProductDto } from './dto/create-loan-product.dto';
import { UpdateLoanProductDto } from './dto/update-loan-product.dto';

type LoanProductRow = NonNullable<Awaited<ReturnType<typeof prisma.loanProduct.findUnique>>>;

const loanProductColumns = () => Prisma.sql`
  id,
  name,
  interest_type AS "interestType",
  interest_rate AS "interestRate",
  interest_frequency AS "interestFrequency",
  payment_frequency AS "paymentFrequency",
  max_amount AS "maxAmount",
  min_amount AS "minAmount",
  max_term AS "maxTerm",
  late_penalty_type AS "latePenaltyType",
  late_penalty_value AS "latePenaltyValue",
  active,
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

@Injectable()
export class LoanProductsService {
  async create(dto: CreateLoanProductDto) {
    let created: LoanProductRow;
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const id = randomUUID();
      const rows = await prisma.$queryRaw<LoanProductRow[]>(Prisma.sql`
        INSERT INTO loan_products (
          id, name, interest_type, interest_rate, interest_frequency, payment_frequency,
          max_amount, min_amount, max_term, late_penalty_type, late_penalty_value,
          active, created_at, updated_at
        )
        VALUES (
          ${id},
          ${dto.name},
          ${dto.interestType}::"InterestType",
          ${dto.interestRate},
          ${dto.interestFrequency ?? null}::"PaymentFrequency",
          ${dto.paymentFrequency}::"PaymentFrequency",
          ${dto.maxAmount ?? null},
          ${dto.minAmount ?? null},
          ${dto.maxTerm ?? null},
          ${dto.latePenaltyType ?? null},
          ${dto.latePenaltyValue ?? null},
          TRUE,
          NOW(),
          NOW()
        )
        RETURNING ${loanProductColumns()}
      `);
      created = rows[0]!;
    } else {
      created = await prisma.loanProduct.create({
        data: {
          name: dto.name,
          interestType: dto.interestType,
          interestRate: dto.interestRate,
          interestFrequency: dto.interestFrequency,
          paymentFrequency: dto.paymentFrequency,
          maxAmount: dto.maxAmount,
          minAmount: dto.minAmount,
          maxTerm: dto.maxTerm,
          latePenaltyType: dto.latePenaltyType,
          latePenaltyValue: dto.latePenaltyValue,
        },
      });
    }
    invalidateReadCaches();
    return created;
  }

  async findAll() {
    return cachedRead('loan-products:all', 300_000, async () => {
      if (typeof hasPgPool === 'function' && hasPgPool()) {
        return prisma.$queryRaw<
          Array<{
            id: string;
            name: string;
            interestType: string;
            interestRate: number;
            paymentFrequency: string;
            minAmount: number | null;
            maxAmount: number | null;
            maxTerm: number | null;
          }>
        >`
          SELECT id,
                 name,
                 interest_type::text AS "interestType",
                 interest_rate::float8 AS "interestRate",
                 payment_frequency::text AS "paymentFrequency",
                 min_amount::float8 AS "minAmount",
                 max_amount::float8 AS "maxAmount",
                 max_term AS "maxTerm"
          FROM loan_products
          WHERE active = TRUE
          ORDER BY name ASC
        `;
      }
      return prisma.loanProduct.findMany({
        where: { active: true },
        select: {
          id: true,
          name: true,
          interestType: true,
          interestRate: true,
          paymentFrequency: true,
          minAmount: true,
          maxAmount: true,
          maxTerm: true,
        },
        orderBy: { name: 'asc' },
      });
    });
  }

  async findOne(id: string) {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<LoanProductRow[]>(Prisma.sql`
        SELECT ${loanProductColumns()}
        FROM loan_products
        WHERE id = ${id}
        LIMIT 1
      `);
      const product = rows[0];
      if (!product) throw new NotFoundException('Loan product not found');
      return product;
    }
    const product = await prisma.loanProduct.findUnique({ where: { id } });
    if (!product) throw new NotFoundException('Loan product not found');
    return product;
  }

  async update(id: string, dto: UpdateLoanProductDto) {
    await this.findOne(id);
    let updated: LoanProductRow;
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const setClauses: Prisma.Sql[] = [Prisma.sql`updated_at = NOW()`];
      if (dto.name !== undefined) setClauses.push(Prisma.sql`name = ${dto.name}`);
      if (dto.interestType !== undefined) {
        setClauses.push(Prisma.sql`interest_type = ${dto.interestType}::"InterestType"`);
      }
      if (dto.interestRate !== undefined) {
        setClauses.push(Prisma.sql`interest_rate = ${dto.interestRate}`);
      }
      if (dto.interestFrequency !== undefined) {
        setClauses.push(
          Prisma.sql`interest_frequency = ${dto.interestFrequency}::"PaymentFrequency"`,
        );
      }
      if (dto.paymentFrequency !== undefined) {
        setClauses.push(
          Prisma.sql`payment_frequency = ${dto.paymentFrequency}::"PaymentFrequency"`,
        );
      }
      if (dto.maxAmount !== undefined) setClauses.push(Prisma.sql`max_amount = ${dto.maxAmount}`);
      if (dto.minAmount !== undefined) setClauses.push(Prisma.sql`min_amount = ${dto.minAmount}`);
      if (dto.maxTerm !== undefined) setClauses.push(Prisma.sql`max_term = ${dto.maxTerm}`);
      if (dto.latePenaltyType !== undefined) {
        setClauses.push(Prisma.sql`late_penalty_type = ${dto.latePenaltyType}`);
      }
      if (dto.latePenaltyValue !== undefined) {
        setClauses.push(Prisma.sql`late_penalty_value = ${dto.latePenaltyValue}`);
      }
      const rows = await prisma.$queryRaw<LoanProductRow[]>(Prisma.sql`
        UPDATE loan_products
        SET ${Prisma.join(setClauses, ', ')}
        WHERE id = ${id}
        RETURNING ${loanProductColumns()}
      `);
      updated = rows[0]!;
    } else {
      updated = await prisma.loanProduct.update({ where: { id }, data: dto });
    }
    invalidateReadCaches();
    return updated;
  }

  async remove(id: string, userId?: string) {
    const product = await this.findOne(id);
    let updated: LoanProductRow;
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      updated = await runPgTransaction(async (tx) => {
        const rows = await tx.$queryRaw<LoanProductRow[]>(Prisma.sql`
          UPDATE loan_products
          SET active = FALSE, updated_at = NOW()
          WHERE id = ${id}
          RETURNING ${loanProductColumns()}
        `);
        if (userId) {
          await tx.$executeRaw`
            INSERT INTO audit_logs (
              id, user_id, action, entity_type, entity_id, old_values, new_values, created_at
            )
            VALUES (
              ${randomUUID()},
              ${userId},
              'LOAN_PRODUCT_DELETED',
              'LoanProduct',
              ${id},
              ${JSON.stringify({ active: product.active, name: product.name })}::jsonb,
              ${JSON.stringify({ active: false })}::jsonb,
              NOW()
            )
          `;
        }
        return rows[0];
      });
    } else {
      updated = await prisma.loanProduct.update({ where: { id }, data: { active: false } });

      if (userId) {
        await prisma.auditLog.create({
          data: {
            userId,
            action: 'LOAN_PRODUCT_DELETED',
            entityType: 'LoanProduct',
            entityId: id,
            oldValues: { active: product.active, name: product.name },
            newValues: { active: false },
          },
        });
      }
    }

    invalidateReadCaches();
    return updated;
  }
}
