import { ConflictException, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { prisma } from '@inversiones/database';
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
    const [userCount, settings] = await Promise.all([
      prisma.user.count(),
      prisma.systemSettings.findUnique({ where: { id: 1 } }),
    ]);

    return {
      needsSetup: userCount === 0,
      desktopMode: process.env.IWM_DESKTOP === 'true',
      hasUsers: userCount > 0,
      companyName: settings?.companyName ?? DEFAULT_COMPANY_NAME,
    };
  }

  async initialize(dto: InitializeSetupDto) {
    const adminUser = await runSerializableTransaction(async (tx) => {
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

    return this.auth.createPersistentSessionForUser(adminUser);
  }

  async restoreInitialBackup(buffer: Buffer) {
    const count = await prisma.user.count();
    if (count > 0) throw new ConflictException('El sistema ya fue inicializado');
    return this.backup.restoreArchive(buffer);
  }
}
