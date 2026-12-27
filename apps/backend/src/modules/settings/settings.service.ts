import { invalidateReadCaches } from '../../common/read-cache';
import { invalidateSettingsCache } from '../../common/settings-cache';
import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { hasPgPool, prisma, Prisma } from '@inversiones/database';
import { mergeWhatsAppTemplates, type WhatsAppTemplates } from '@inversiones/shared';
import * as bcrypt from 'bcryptjs';
import { encryptSecret, decryptSecret } from '../../common/secret-crypto';
import { UpdateSettingsDto } from './dto/update-settings.dto';
import { UpdateCardPinVaultDto } from './dto/update-card-pin-vault.dto';

function serializeSettings(
  value: NonNullable<Awaited<ReturnType<typeof prisma.systemSettings.findUnique>>>,
) {
  const { cardPinVaultHash, encryptedGeminiApiKey, ...settings } = value;
  return {
    ...settings,
    whatsappTemplates: mergeWhatsAppTemplates(
      value.whatsappTemplates as Partial<WhatsAppTemplates> | null,
    ),
    holidays: Array.isArray(value.holidays) ? value.holidays : [],
    hasCardPinVaultCode: Boolean(cardPinVaultHash),
    hasGeminiApiKey: Boolean(encryptedGeminiApiKey || process.env.GEMINI_API_KEY?.trim()),
  };
}

@Injectable()
export class SettingsService {
  private cached?: {
    value: ReturnType<typeof serializeSettings>;
    expiresAt: number;
  };
  private generation = 0;

  private async findSettings() {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<
        NonNullable<Awaited<ReturnType<typeof prisma.systemSettings.findUnique>>>[]
      >`
        SELECT id,
               grace_days AS "graceDays",
               early_payoff_min_interest_days AS "earlyPayoffMinInterestDays",
               company_name AS "companyName",
               company_tax_id AS "companyTaxId",
               company_email AS "companyEmail",
               company_phone AS "companyPhone",
               company_address AS "companyAddress",
               whatsapp_templates AS "whatsappTemplates",
               holidays,
               updated_at AS "updatedAt",
               card_pin_vault_hash AS "cardPinVaultHash",
               encrypted_gemini_api_key AS "encryptedGeminiApiKey"
        FROM system_settings
        WHERE id = 1
        LIMIT 1
      `;
      return rows[0] ?? null;
    }
    return prisma.systemSettings.findUnique({ where: { id: 1 } });
  }

  async get() {
    if (this.cached && this.cached.expiresAt > Date.now()) return this.cached.value;
    const version = this.generation;
    const value =
      (await this.findSettings()) ??
      (await prisma.systemSettings.upsert({
        where: { id: 1 },
        update: {},
        create: { id: 1, graceDays: 7, earlyPayoffMinInterestDays: 15 },
      }));
    const serialized = serializeSettings(value);
    if (version === this.generation)
      this.cached = { value: serialized, expiresAt: Date.now() + 30_000 };
    return serialized;
  }

  async update(dto: UpdateSettingsDto) {
    const updateData: Prisma.SystemSettingsUpdateInput = { ...dto };
    const createData: Prisma.SystemSettingsCreateInput = { ...dto };
    const updated = await prisma.systemSettings.upsert({
      where: { id: 1 },
      update: updateData,
      create: { id: 1, ...createData },
    });
    this.generation++;
    this.cached = undefined;
    invalidateSettingsCache();
    invalidateReadCaches();
    return serializeSettings(updated);
  }

  async updateGeminiApiKey(apiKey: string, userId: string): Promise<{ hasGeminiApiKey: boolean }> {
    if (typeof apiKey !== 'string') throw new BadRequestException('Clave de Gemini inválida');
    const trimmed = apiKey.trim();
    if (trimmed && (trimmed.length < 16 || trimmed.length > 256)) {
      throw new BadRequestException('La clave de Gemini debe contener entre 16 y 256 caracteres');
    }
    const encryptedGeminiApiKey = trimmed ? encryptSecret(trimmed) : null;
    await prisma.systemSettings.upsert({
      where: { id: 1 },
      update: { encryptedGeminiApiKey },
      create: { id: 1, encryptedGeminiApiKey },
    });
    this.generation++;
    this.cached = undefined;
    invalidateSettingsCache();
    invalidateReadCaches();
    await prisma.auditLog.create({
      data: {
        userId,
        action: 'GEMINI_API_KEY_UPDATED',
        entityType: 'SystemSettings',
        entityId: '1',
      },
    });
    return { hasGeminiApiKey: Boolean(trimmed || process.env.GEMINI_API_KEY?.trim()) };
  }

  async resolveGeminiApiKey(): Promise<string | null> {
    const settings = await this.findSettings();
    if (settings?.encryptedGeminiApiKey) {
      try {
        const secret = decryptSecret(settings.encryptedGeminiApiKey).trim();
        if (secret) return secret;
      } catch {
        // A rotated vault key must not prevent using the deployment secret.
      }
    }
    return process.env.GEMINI_API_KEY?.trim() || null;
  }

  async updateCardPinVault(dto: UpdateCardPinVaultDto, userId: string) {
    const existing = await this.findSettings();
    if (
      existing?.cardPinVaultHash &&
      (!dto.currentAccessPin ||
        !(await bcrypt.compare(dto.currentAccessPin, existing.cardPinVaultHash)))
    ) {
      throw new UnauthorizedException('El PIN de acceso actual es incorrecto');
    }
    const cardPinVaultHash = await bcrypt.hash(dto.newAccessPin, 10);
    await prisma.systemSettings.upsert({
      where: { id: 1 },
      update: { cardPinVaultHash },
      create: { id: 1, cardPinVaultHash },
    });
    this.generation++;
    this.cached = undefined;
    invalidateSettingsCache();
    await prisma.auditLog.create({
      data: {
        userId,
        action: 'CARD_PIN_VAULT_UPDATED',
        entityType: 'SystemSettings',
        entityId: '1',
      },
    });
    return { hasCardPinVaultCode: true };
  }
}
