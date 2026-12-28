import { ConflictException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import { hasPgPool, Prisma, prisma, runPgTransaction } from '@inversiones/database';
import { AuthService } from '../auth/auth.service';
import { BackupService } from '../backup/backup.service';
import { runSerializableTransaction } from '../payments/serializable-transaction';
import { InitializeSetupDto } from './dto/initialize-setup.dto';

const DEFAULT_COMPANY_NAME = 'Inversiones Willians Marte';

const DEFAULT_LOAN_PRODUCTS = [
  {
    name: 'Interés Fijo Mensual 5%',
    interestType: 'FIXED' as const,
    interestRate: 5,
    paymentFrequency: 'MONTHLY' as const,
    maxTerm: 24,
    minAmount: 1000,
    maxAmount: 500000,
  },
  {
    name: 'Diario Flat 10%',
    interestType: 'FLAT' as const,
    interestRate: 10,
    paymentFrequency: 'DAILY' as const,
    maxTerm: 30,
    minAmount: 500,
    maxAmount: 50000,
  },
  {
    name: 'Comercial Sobre Saldo 18%',
    interestType: 'REDUCING' as const,
    interestRate: 18,
    paymentFrequency: 'MONTHLY' as const,
    maxTerm: 60,
    minAmount: 10000,
    maxAmount: 5000000,
  },
];

@Injectable()
export class SetupService {
  constructor(
    private readonly auth: AuthService,
    private readonly backup: BackupService,
  ) {}

  async getStatus() {
    let userCount: number;
    let companyName: string | null;

    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const [countRows, settingsRows] = await Promise.all([
        prisma.$queryRaw<Array<{ count: number }>>`SELECT COUNT(*)::int AS count FROM users`,
        prisma.$queryRaw<Array<{ companyName: string }>>`
          SELECT company_name AS "companyName" FROM system_settings WHERE id = 1 LIMIT 1
        `,
      ]);
      userCount = Number(countRows[0]?.count ?? 0);
      companyName = settingsRows[0]?.companyName ?? null;
    } else {
      const [count, settings] = await Promise.all([
        prisma.user.count(),
        prisma.systemSettings.findUnique({ where: { id: 1 } }),
      ]);
      userCount = count;
      companyName = settings?.companyName ?? null;
    }

    return {
      needsSetup: userCount === 0,
      desktopMode: process.env.IWM_DESKTOP === 'true',
      hasUsers: userCount > 0,
      companyName: companyName ?? DEFAULT_COMPANY_NAME,
    };
  }

  async initialize(dto: InitializeSetupDto) {
    type CreatedUser = Awaited<ReturnType<typeof prisma.user.create>>;
    let adminUser: CreatedUser;

    if (typeof hasPgPool === 'function' && hasPgPool()) {
      adminUser = await runPgTransaction(
        async (tx) => {
          const countRows = await tx.$queryRaw<Array<{ count: number }>>`
            SELECT COUNT(*)::int AS count FROM users
          `;
          if (Number(countRows[0]?.count ?? 0) > 0) {
            throw new ConflictException('El sistema ya fue inicializado');
          }

          const username = dto.adminUsername.trim().toLowerCase();
          const passwordHash = await bcrypt.hash(dto.adminPassword, 10);
          const userId = randomUUID();
          const createdRows = await tx.$queryRaw<CreatedUser[]>(Prisma.sql`
            INSERT INTO users (
              id, name, username, email, password_hash, role, active, created_at, updated_at
            )
            VALUES (
              ${userId},
              ${dto.adminName.trim()},
              ${username},
              ${`${username}@local.iwm`},
              ${passwordHash},
              'ADMIN'::"UserRole",
              TRUE,
              NOW(),
              NOW()
            )
            RETURNING id,
                      name,
                      username,
                      email,
                      password_hash AS "passwordHash",
                      role,
                      permissions,
                      commission_rate AS "commissionRate",
                      active,
                      created_at AS "createdAt",
                      updated_at AS "updatedAt"
          `);

          const companyName = dto.companyName?.trim() || DEFAULT_COMPANY_NAME;
          const companyPhone = dto.companyPhone?.trim() || null;
          const companyAddress = dto.companyAddress?.trim() || null;

          await tx.$executeRaw`
            INSERT INTO system_settings (
              id, company_name, company_phone, company_address, updated_at
            )
            VALUES (1, ${companyName}, ${companyPhone}, ${companyAddress}, NOW())
            ON CONFLICT (id) DO UPDATE
            SET company_name = EXCLUDED.company_name,
                company_phone = EXCLUDED.company_phone,
                company_address = EXCLUDED.company_address,
                updated_at = NOW()
          `;

          if (dto.seedDefaultProducts !== false) {
            const productCountRows = await tx.$queryRaw<Array<{ count: number }>>`
              SELECT COUNT(*)::int AS count FROM loan_products
            `;
            if (Number(productCountRows[0]?.count ?? 0) === 0) {
              const values = DEFAULT_LOAN_PRODUCTS.map(
                (p) => Prisma.sql`(
                  ${randomUUID()},
                  ${p.name},
                  ${p.interestType}::"InterestType",
                  ${p.interestRate},
                  ${p.paymentFrequency}::"PaymentFrequency",
                  ${p.maxTerm},
                  ${p.minAmount},
                  ${p.maxAmount},
                  TRUE,
                  NOW(),
                  NOW()
                )`,
              );
              await tx.$executeRaw(Prisma.sql`
                INSERT INTO loan_products (
                  id, name, interest_type, interest_rate, payment_frequency,
                  max_term, min_amount, max_amount, active, created_at, updated_at
                )
                VALUES ${Prisma.join(values)}
              `);
            }
          }

          return createdRows[0];
        },
        { isolationLevel: 'Serializable' },
      );
    } else {
      adminUser = await runSerializableTransaction(async (tx) => {
        const count = await tx.user.count();
        if (count > 0) throw new ConflictException('El sistema ya fue inicializado');

        const username = dto.adminUsername.trim().toLowerCase();
        const passwordHash = await bcrypt.hash(dto.adminPassword, 10);
        const created = await tx.user.create({
          data: {
            name: dto.adminName.trim(),
            username,
            email: `${username}@local.iwm`,
            passwordHash,
            role: 'ADMIN',
          },
        });

        const companyName = dto.companyName?.trim() || DEFAULT_COMPANY_NAME;
        const companyPhone = dto.companyPhone?.trim() || null;
        const companyAddress = dto.companyAddress?.trim() || null;

        await tx.systemSettings.upsert({
          where: { id: 1 },
          update: { companyName, companyPhone, companyAddress },
          create: { id: 1, companyName, companyPhone, companyAddress },
        });

        if (dto.seedDefaultProducts !== false) {
          const productCount = await tx.loanProduct.count();
          if (productCount === 0) {
            await tx.loanProduct.createMany({ data: [...DEFAULT_LOAN_PRODUCTS] });
          }
        }

        return created;
      });
    }

    return this.auth.createPersistentSessionForUser(adminUser);
  }

  async restoreInitialBackup(buffer: Buffer) {
    let count: number;
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<Array<{ count: number }>>`
        SELECT COUNT(*)::int AS count FROM users
      `;
      count = Number(rows[0]?.count ?? 0);
    } else {
      count = await prisma.user.count();
    }
    if (count > 0) throw new ConflictException('El sistema ya fue inicializado');
    return this.backup.restoreArchive(buffer);
  }
}
