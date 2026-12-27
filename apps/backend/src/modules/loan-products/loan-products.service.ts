import { Injectable, NotFoundException } from '@nestjs/common';
import { hasPgPool, prisma } from '@inversiones/database';
import { cachedRead, invalidateReadCaches } from '../../common/read-cache';
import { CreateLoanProductDto } from './dto/create-loan-product.dto';
import { UpdateLoanProductDto } from './dto/update-loan-product.dto';

@Injectable()
export class LoanProductsService {
  async create(dto: CreateLoanProductDto) {
    const created = await prisma.loanProduct.create({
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
    const product = await prisma.loanProduct.findUnique({ where: { id } });
    if (!product) throw new NotFoundException('Loan product not found');
    return product;
  }

  async update(id: string, dto: UpdateLoanProductDto) {
    await this.findOne(id);
    const updated = await prisma.loanProduct.update({ where: { id }, data: dto });
    invalidateReadCaches();
    return updated;
  }

  async remove(id: string, userId?: string) {
    const product = await this.findOne(id);
    const updated = await prisma.loanProduct.update({ where: { id }, data: { active: false } });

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

    invalidateReadCaches();
    return updated;
  }
}
