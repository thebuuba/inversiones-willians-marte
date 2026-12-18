import { invalidateSettingsCache } from '../../common/settings-cache';
import { Injectable } from '@nestjs/common';
import { prisma } from '@inversiones/database';
import { UpdateSettingsDto } from './dto/update-settings.dto';

@Injectable()
export class SettingsService {
  private cached?: {
    value: NonNullable<Awaited<ReturnType<typeof prisma.systemSettings.findUnique>>>;
    expiresAt: number;
  };
  private generation = 0;

  async get() {
    if (this.cached && this.cached.expiresAt > Date.now()) return this.cached.value;
    const version = this.generation;
    const value =
      (await prisma.systemSettings.findUnique({ where: { id: 1 } })) ??
      (await prisma.systemSettings.upsert({
        where: { id: 1 },
        update: {},
        create: { id: 1, graceDays: 5, earlyPayoffMinInterestDays: 15 },
      }));
    if (version === this.generation) this.cached = { value, expiresAt: Date.now() + 30_000 };
    return value;
  }

  async update(dto: UpdateSettingsDto) {
    const updated = await prisma.systemSettings.upsert({
      where: { id: 1 },
      update: dto,
      create: { id: 1, ...dto },
    });
    this.generation++;
    this.cached = undefined;
    invalidateSettingsCache();
    return updated;
  }
}
