import { prisma } from '@inversiones/database';
import { DEFAULT_WHATSAPP_TEMPLATES } from '@inversiones/shared';
import { getCachedGraceDays, invalidateSettingsCache } from '../../common/settings-cache';
import { SettingsService } from './settings.service';
import { UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { decryptSecret, encryptSecret } from '../../common/secret-crypto';

jest.mock('@inversiones/database', () => ({
  prisma: {
    systemSettings: { findUnique: jest.fn(), upsert: jest.fn() },
    auditLog: { create: jest.fn() },
  },
}));

describe('SettingsService grace days', () => {
  const find = jest.mocked(prisma.systemSettings.findUnique);

  afterEach(() => {
    invalidateSettingsCache();
    jest.useRealTimers();
    jest.resetAllMocks();
  });

  it('caches the default for 30 seconds and respects zero grace days', async () => {
    jest.useFakeTimers();
    find.mockResolvedValueOnce(null).mockResolvedValueOnce({ graceDays: 0 } as any);
    expect(await getCachedGraceDays()).toBe(7);
    jest.advanceTimersByTime(29_999);
    expect(await getCachedGraceDays()).toBe(7);
    expect(find).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    expect(await getCachedGraceDays()).toBe(0);
    expect(find).toHaveBeenCalledTimes(2);
  });

  it('invalidates the shared value after an update', async () => {
    find.mockResolvedValueOnce(null).mockResolvedValueOnce({ graceDays: 8 } as any);
    jest.mocked(prisma.systemSettings.upsert).mockResolvedValueOnce({ graceDays: 8 } as any);
    expect(await getCachedGraceDays()).toBe(7);
    await new SettingsService().update({ graceDays: 8 });
    expect(await getCachedGraceDays()).toBe(8);
  });
});

describe('SettingsService card PIN vault', () => {
  const find = jest.mocked(prisma.systemSettings.findUnique);
  const upsert = jest.mocked(prisma.systemSettings.upsert);
  const audit = jest.mocked(prisma.auditLog.create);

  afterEach(() => {
    invalidateSettingsCache();
    jest.resetAllMocks();
  });

  it('allows first setup, stores a bcrypt hash and audits without PIN values', async () => {
    find.mockResolvedValueOnce(null);
    const result = await new SettingsService().updateCardPinVault(
      { newAccessPin: '012345' },
      'admin',
    );
    expect(result).toEqual({ hasCardPinVaultCode: true });
    const data = upsert.mock.calls[0][0];
    const hash = data.create.cardPinVaultHash as string;
    expect(hash).not.toBe('012345');
    expect(bcrypt.getRounds(hash)).toBe(10);
    expect(await bcrypt.compare('012345', hash)).toBe(true);
    expect(data.update.cardPinVaultHash).toBe(hash);
    expect(audit).toHaveBeenCalledWith({
      data: {
        userId: 'admin',
        action: 'CARD_PIN_VAULT_UPDATED',
        entityType: 'SystemSettings',
        entityId: '1',
      },
    });
    expect(JSON.stringify(audit.mock.calls)).not.toContain('012345');
    expect(JSON.stringify(audit.mock.calls)).not.toContain(hash);
  });

  it.each([undefined, '9999'])(
    'rejects missing or incorrect current PIN %s',
    async (currentAccessPin) => {
      find.mockResolvedValueOnce({ cardPinVaultHash: await bcrypt.hash('1234', 4) } as any);
      await expect(
        new SettingsService().updateCardPinVault(
          { currentAccessPin, newAccessPin: '5678' },
          'admin',
        ),
      ).rejects.toThrow(UnauthorizedException);
      expect(upsert).not.toHaveBeenCalled();
      expect(audit).not.toHaveBeenCalled();
    },
  );

  it('rotates the access PIN after verification and invalidates cached settings', async () => {
    const oldHash = await bcrypt.hash('1234', 4);
    const service = new SettingsService();
    find
      .mockResolvedValueOnce({ id: 1, cardPinVaultHash: oldHash } as any)
      .mockResolvedValueOnce({ id: 1, cardPinVaultHash: oldHash } as any)
      .mockResolvedValueOnce({ id: 1, cardPinVaultHash: 'new-hash' } as any);
    await service.get();
    await service.updateCardPinVault({ currentAccessPin: '1234', newAccessPin: '5678' }, 'admin');
    const newHash = upsert.mock.calls[0][0].create.cardPinVaultHash as string;
    expect(await bcrypt.compare('5678', newHash)).toBe(true);
    expect(await bcrypt.compare('1234', newHash)).toBe(false);
    await service.get();
    expect(find).toHaveBeenCalledTimes(3);
  });

  it('strips the hash from fresh and cached GET responses', async () => {
    find.mockResolvedValueOnce({ id: 1, graceDays: 5, cardPinVaultHash: 'secret-hash' } as any);
    const service = new SettingsService();
    const result = await service.get();
    expect(result).toEqual({
      id: 1,
      graceDays: 5,
      whatsappTemplates: DEFAULT_WHATSAPP_TEMPLATES,
      holidays: [],
      hasCardPinVaultCode: true,
      hasGeminiApiKey: false,
    });
    expect(await service.get()).toEqual(result);
    expect(find).toHaveBeenCalledTimes(1);
    expect(result).not.toHaveProperty('cardPinVaultHash');
  });

  it('returns false when the access PIN has not been configured', async () => {
    find.mockResolvedValueOnce({ id: 1, cardPinVaultHash: null } as any);
    expect(await new SettingsService().get()).toEqual({
      id: 1,
      whatsappTemplates: DEFAULT_WHATSAPP_TEMPLATES,
      holidays: [],
      hasCardPinVaultCode: false,
      hasGeminiApiKey: false,
    });
  });

  it('strips the hash from PATCH responses', async () => {
    upsert.mockResolvedValueOnce({ id: 1, graceDays: 8, cardPinVaultHash: 'secret-hash' } as any);
    expect(await new SettingsService().update({ graceDays: 8 })).toEqual({
      id: 1,
      graceDays: 8,
      whatsappTemplates: DEFAULT_WHATSAPP_TEMPLATES,
      holidays: [],
      hasCardPinVaultCode: true,
      hasGeminiApiKey: false,
    });
  });

  it('merges stored WhatsApp templates with defaults and returns configured holidays', async () => {
    find.mockResolvedValueOnce({
      id: 1,
      graceDays: 7,
      whatsappTemplates: { overdue_notice: 'Pago pendiente: {monto}' },
      holidays: ['2026-12-25', '2027-01-01'],
      cardPinVaultHash: null,
    } as any);

    const result = await new SettingsService().get();

    expect(result.whatsappTemplates).toEqual({
      ...DEFAULT_WHATSAPP_TEMPLATES,
      overdue_notice: 'Pago pendiente: {monto}',
    });
    expect(result.holidays).toEqual(['2026-12-25', '2027-01-01']);
  });

  it('stores WhatsApp templates and holidays in PATCH updates', async () => {
    const whatsappTemplates = { upcoming_reminder: 'Recordatorio: {monto}' };
    const holidays = ['2027-02-27'];
    upsert.mockResolvedValueOnce({
      id: 1,
      graceDays: 7,
      whatsappTemplates,
      holidays,
      cardPinVaultHash: null,
    } as any);

    const result = await new SettingsService().update({ whatsappTemplates, holidays });

    expect(upsert).toHaveBeenCalledWith({
      where: { id: 1 },
      update: { whatsappTemplates, holidays },
      create: { id: 1, whatsappTemplates, holidays },
    });
    expect(result.whatsappTemplates).toEqual({
      ...DEFAULT_WHATSAPP_TEMPLATES,
      ...whatsappTemplates,
    });
    expect(result.holidays).toEqual(holidays);
  });
});

describe('SettingsService Gemini key', () => {
  const originalKey = process.env.GEMINI_API_KEY;
  const originalVaultKey = process.env.CARD_PIN_ENCRYPTION_KEY;
  const find = jest.mocked(prisma.systemSettings.findUnique);
  const upsert = jest.mocked(prisma.systemSettings.upsert);
  beforeEach(() => {
    delete process.env.GEMINI_API_KEY;
    process.env.CARD_PIN_ENCRYPTION_KEY = 'test-vault-key';
  });
  afterEach(() => {
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
    if (originalVaultKey === undefined) delete process.env.CARD_PIN_ENCRYPTION_KEY;
    else process.env.CARD_PIN_ENCRYPTION_KEY = originalVaultKey;
    jest.resetAllMocks();
  });

  it('encrypts the trimmed key, invalidates its cache and audits without secrets', async () => {
    const service = new SettingsService();
    find.mockResolvedValueOnce({ id: 1 } as any);
    expect((await service.get()).hasGeminiApiKey).toBe(false);
    expect(await service.updateGeminiApiKey('  test-gemini-secret-key  ', 'admin')).toEqual({
      hasGeminiApiKey: true,
    });
    const stored = upsert.mock.calls[0][0].create.encryptedGeminiApiKey as string;
    expect(stored).toMatch(/^v1:/);
    expect(decryptSecret(stored)).toBe('test-gemini-secret-key');
    expect(JSON.stringify(jest.mocked(prisma.auditLog.create).mock.calls)).not.toContain(
      'test-gemini-secret-key',
    );
    expect(JSON.stringify(jest.mocked(prisma.auditLog.create).mock.calls)).not.toContain(stored);
    find.mockResolvedValueOnce({
      id: 1,
      cardPinVaultHash: 'private-hash',
      encryptedGeminiApiKey: stored,
    } as any);
    const result = await service.get();
    expect(result.hasGeminiApiKey).toBe(true);
    expect(result).not.toHaveProperty('encryptedGeminiApiKey');
    expect(result).not.toHaveProperty('cardPinVaultHash');
    expect(await service.get()).toEqual(result);
    upsert.mockResolvedValueOnce({ id: 1, encryptedGeminiApiKey: stored } as any);
    expect(await service.update({ graceDays: 5 })).not.toHaveProperty('encryptedGeminiApiKey');
  });

  it('clears the stored key and respects the environment fallback', async () => {
    const service = new SettingsService();
    expect(await service.updateGeminiApiKey('', 'admin')).toEqual({ hasGeminiApiKey: false });
    expect(upsert.mock.calls[0][0].update.encryptedGeminiApiKey).toBeNull();
    process.env.GEMINI_API_KEY = ' environment-secret ';
    expect(await service.updateGeminiApiKey(' ', 'admin')).toEqual({ hasGeminiApiKey: true });
    find.mockResolvedValueOnce(null);
    expect(await service.resolveGeminiApiKey()).toBe('environment-secret');
    find.mockResolvedValueOnce({ encryptedGeminiApiKey: 'corrupted' } as any);
    expect(await service.resolveGeminiApiKey()).toBe('environment-secret');
    find.mockResolvedValueOnce({ encryptedGeminiApiKey: encryptSecret('stored-secret') } as any);
    expect(await service.resolveGeminiApiKey()).toBe('stored-secret');
  });

  it.each(['short', 'x'.repeat(257)])('rejects invalid key length', async (key) => {
    await expect(new SettingsService().updateGeminiApiKey(key, 'admin')).rejects.toThrow();
    expect(upsert).not.toHaveBeenCalled();
  });

  it('authenticates encrypted data and uses a unique IV', () => {
    expect(decryptSecret(encryptSecret(''))).toBe('');
    const encrypted = encryptSecret('test-secret');
    expect(encryptSecret('test-secret')).not.toBe(encrypted);
    const parts = encrypted.split(':');
    parts[2] = Buffer.alloc(16).toString('base64');
    expect(() => decryptSecret(parts.join(':'))).toThrow();
  });
});
