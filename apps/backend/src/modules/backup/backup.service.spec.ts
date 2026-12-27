import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { FileStorageService } from '../../common/storage/file-storage.service';
import {
  ALLOWED_COLUMNS_BY_TABLE,
  BACKUP_PRISMA_DELEGATES,
  BACKUP_TABLES,
  BackupService,
} from './backup.service';

const MOCK_MODELS = [
  'systemSettings',
  'user',
  'portfolio',
  'userPortfolio',
  'cashAccount',
  'cashSession',
  'loanProduct',
  'client',
  'investor',
  'investorInvestment',
  'investorInvestmentMovement',
  'loan',
  'loanCollateral',
  'loanReplacement',
  'loanReceipt',
  'paymentSchedule',
  'payment',
  'paymentAllocation',
  'lateFee',
  'loanCapitalMovement',
  'collectionInteraction',
  'paymentPromise',
  'investorPayment',
  'loanRequest',
  'loanRequestPhoto',
  'document',
  'task',
  'notificationRead',
  'cashMovement',
  'cashLedgerExclusion',
  'auditLog',
  'authSession',
  'documentCaptureSession',
  'clientPhotoCaptureSession',
  'payrollVoucherDraft',
  'payrollVoucherCaptureSession',
];

jest.mock('@inversiones/database', () => {
  const model = () => ({
    findMany: jest.fn().mockResolvedValue([]),
    findFirst: jest.fn().mockResolvedValue(null),
    deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    createMany: jest.fn().mockResolvedValue({ count: 0 }),
  });
  const prisma: Record<string, unknown> = {
    $transaction: jest.fn(),
    $executeRaw: jest.fn().mockResolvedValue(0),
  };
  for (const name of [
    'systemSettings',
    'user',
    'portfolio',
    'userPortfolio',
    'cashAccount',
    'cashSession',
    'loanProduct',
    'client',
    'investor',
    'investorInvestment',
    'investorInvestmentMovement',
    'loan',
    'loanCollateral',
    'loanReplacement',
    'loanReceipt',
    'paymentSchedule',
    'payment',
    'paymentAllocation',
    'lateFee',
    'loanCapitalMovement',
    'collectionInteraction',
    'paymentPromise',
    'investorPayment',
    'loanRequest',
    'loanRequestPhoto',
    'document',
    'task',
    'notificationRead',
    'cashMovement',
    'cashLedgerExclusion',
    'auditLog',
    'authSession',
    'documentCaptureSession',
    'clientPhotoCaptureSession',
    'payrollVoucherDraft',
    'payrollVoucherCaptureSession',
  ]) {
    prisma[name] = model();
  }
  const { Prisma } =
    jest.requireActual<typeof import('@inversiones/database')>('@inversiones/database');
  return { prisma, Prisma: { ...Prisma, DbNull: Symbol.for('Prisma.DbNull') } };
});

import { prisma } from '@inversiones/database';

type ModelMock = {
  findMany: jest.Mock;
  findFirst: jest.Mock;
  deleteMany: jest.Mock;
  createMany: jest.Mock;
};

type BackupDatabaseMock = Record<string, ModelMock> & {
  $transaction: jest.Mock;
  $executeRaw: jest.Mock;
};

type ParsedArchive = {
  tables: Record<string, Array<Record<string, unknown>>>;
  files: Array<{ key: string; contentBase64: string }>;
};

const db = prisma as unknown as BackupDatabaseMock;

const adminUser = {
  id: 'user-1',
  name: 'Administrador',
  username: 'admin',
  email: 'admin@local.iwm',
  passwordHash: 'hash',
  role: 'ADMIN',
  active: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const documentRow = {
  id: 'doc-1',
  name: 'Contrato',
  category: 'general',
  fileUrl: 'documents/contrato.pdf',
  originalFileUrl: 'https://example.com/remoto.pdf',
  processedFileUrl: 'data:image/png;base64,AAAA',
  uploadedById: 'user-1',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const photoRow = {
  id: 'photo-1',
  requestId: 'request-1',
  fileKey: 'requests/foto.jpg',
  mimeType: 'image/jpeg',
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('BackupService', () => {
  let service: BackupService;
  const storage = {
    get: jest.fn(),
    exists: jest.fn(),
    put: jest.fn(),
  };

  beforeEach(() => {
    for (const name of MOCK_MODELS) {
      db[name].findMany.mockReset().mockResolvedValue([]);
      db[name].findFirst.mockReset().mockResolvedValue(null);
      db[name].deleteMany.mockReset().mockResolvedValue({ count: 0 });
      db[name].createMany.mockReset().mockResolvedValue({ count: 0 });
    }
    db.$transaction
      .mockReset()
      .mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback(db));
    db.$executeRaw.mockReset().mockResolvedValue(0);
    storage.exists.mockReset().mockResolvedValue(true);
    storage.get.mockReset().mockResolvedValue(null);
    storage.put.mockReset().mockResolvedValue(undefined);
    service = new BackupService(storage as unknown as FileStorageService);
  });

  async function exportWithAdmin() {
    db.user.findMany.mockResolvedValue([adminUser]);
    const result = await service.exportArchive();
    db.$transaction.mockClear();
    return result;
  }

  it('maps every backup table to generated scalar fields', () => {
    expect(Object.keys(ALLOWED_COLUMNS_BY_TABLE)).toEqual([...BACKUP_TABLES]);
    for (const table of BACKUP_TABLES)
      expect(ALLOWED_COLUMNS_BY_TABLE[table].size).toBeGreaterThan(0);
  });

  it('strips future cloud columns before restoring installed Prisma models', async () => {
    db.user.findMany.mockResolvedValue([adminUser]);
    db.systemSettings.findMany.mockResolvedValue([{ id: 1, futureCloudColumn: 'x' }]);
    db.client.findMany.mockResolvedValue([{ id: 42, futureCloudColumn: 'x' }]);
    const archive = await service.exportArchive({ includeFiles: false });
    await service.restoreArchive(archive.buffer);
    expect(db.systemSettings.createMany).toHaveBeenCalledWith({ data: [{ id: 1 }] });
    expect(db.client.createMany).toHaveBeenCalledWith({ data: [{ id: 42 }] });
  });

  it('redacts local secrets from exports and preserves them during background sync restores', async () => {
    const localSettings = {
      id: 1,
      cardPinVaultHash: 'private-pin-hash',
      encryptedGeminiApiKey: 'encrypted-gemini-key',
    };
    db.user.findMany.mockResolvedValue([adminUser]);
    db.systemSettings.findMany.mockResolvedValue([localSettings]);
    const archive = await service.exportArchive({ includeFiles: false });
    const parsed = JSON.parse(gunzipSync(archive.buffer).toString('utf8')) as ParsedArchive;
    expect(parsed.tables.systemSettings).toEqual([{ id: 1 }]);

    await service.restoreArchive(archive.buffer, { preserveLocalAuthAndSync: true });

    expect(db.systemSettings.findMany).toHaveBeenCalledTimes(2);
    expect(db.systemSettings.createMany).toHaveBeenCalledWith({ data: [localSettings] });
  });

  it('exports a restorable metadata-only archive without reading files', async () => {
    db.user.findMany.mockResolvedValue([adminUser]);
    db.document.findMany.mockResolvedValue([documentRow]);
    const archive = await service.exportArchive({ includeFiles: false });
    expect(archive.fileCount).toBe(0);
    expect(storage.get).not.toHaveBeenCalled();
    expect(JSON.parse(gunzipSync(archive.buffer).toString('utf8')).files).toEqual([]);
    await expect(service.restoreArchive(archive.buffer)).resolves.toMatchObject({
      restoredFiles: 0,
    });
  });

  it('reads tables in batches of ten and preserves insertion order despite completion order', async () => {
    let active = 0;
    let peak = 0;
    const pending: Array<() => void> = [];
    for (const table of BACKUP_TABLES) {
      db[BACKUP_PRISMA_DELEGATES[table]].findMany.mockImplementation(() => {
        active += 1;
        peak = Math.max(peak, active);
        return new Promise((resolve) =>
          pending.push(() => {
            active -= 1;
            resolve([]);
          }),
        );
      });
    }
    const exported = service.exportArchive();
    expect(pending).toHaveLength(10);
    for (let offset = 0; offset < BACKUP_TABLES.length; offset += 10) {
      pending
        .splice(0)
        .reverse()
        .forEach((resolve) => resolve());
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    const archive = await exported;
    const parsed = JSON.parse(gunzipSync(archive.buffer).toString('utf8')) as ParsedArchive;
    expect(peak).toBe(10);
    expect(Object.keys(parsed.tables)).toEqual([...BACKUP_TABLES]);
    expect(Object.keys(archive.counts)).toEqual([...BACKUP_TABLES]);
  });

  it('checks only referenced local keys and returns only missing files', async () => {
    db.document.findMany.mockResolvedValue([documentRow, documentRow]);
    db.loanRequestPhoto.findMany.mockResolvedValue([photoRow]);
    storage.exists.mockImplementation((key: string) => Promise.resolve(key !== photoRow.fileKey));
    await expect(service.findMissingFileKeys()).resolves.toEqual([photoRow.fileKey]);
    expect(storage.exists.mock.calls).toEqual([[documentRow.fileUrl], [photoRow.fileKey]]);
    expect(db.document.findMany).toHaveBeenCalledWith({
      select: { fileUrl: true, originalFileUrl: true, processedFileUrl: true },
    });
    expect(db.loanRequestPhoto.findMany).toHaveBeenCalledWith({ select: { fileKey: true } });
  });

  it('reads only referenced files and rejects remote, unreferenced and invalid storage keys', async () => {
    const referenced = new Set([documentRow.fileUrl, '../private']);
    db.document.findFirst.mockImplementation(
      ({ where }: { where: { OR: Array<Record<string, string>> } }) => {
        const key = Object.values(where.OR[0])[0];
        return Promise.resolve(referenced.has(key) ? { id: 'doc-1' } : null);
      },
    );
    const contents = Buffer.from('pdf');
    storage.get.mockImplementation((key: string) => {
      if (key === '../private') throw new Error('Invalid storage key');
      return Promise.resolve(contents);
    });
    await expect(service.readFileByKey(` ${documentRow.fileUrl} `)).resolves.toEqual(contents);
    await expect(service.readFileByKey('sync-outbox/private')).resolves.toBeNull();
    await expect(service.readFileByKey('https://example.com/file')).resolves.toBeNull();
    await expect(service.readFileByKey('../private')).resolves.toBeNull();
    await expect(service.readFileByKey(' ')).resolves.toBeNull();
    expect(db.document.findMany).not.toHaveBeenCalled();
    expect(db.loanRequestPhoto.findMany).not.toHaveBeenCalled();
    expect(storage.get).toHaveBeenCalledTimes(2);
    storage.get.mockRejectedValue(new Error('Storage unavailable'));
    await expect(service.readFileByKey(documentRow.fileUrl)).rejects.toThrow('Storage unavailable');
  });

  it('exports and restores an archive with checksum, tables and files', async () => {
    db.user.findMany.mockResolvedValue([adminUser]);
    db.document.findMany.mockResolvedValue([documentRow]);
    db.loanRequestPhoto.findMany.mockResolvedValue([photoRow]);
    db.auditLog.findMany.mockResolvedValue([
      {
        id: 'audit-1',
        userId: 'user-1',
        action: 'CREATE',
        entityType: 'client',
        entityId: '1',
        oldValues: null,
        newValues: { name: 'Ana' },
        createdAt: '2026-01-01T00:00:00.000Z',
        clientId: null,
      },
    ]);
    storage.get.mockImplementation((key: string) => {
      if (key === 'documents/contrato.pdf') return Buffer.from('pdf-content');
      if (key === 'requests/foto.jpg') return Buffer.from('jpg-content');
      return null;
    });

    const exported = await service.exportArchive();

    expect(exported.filename).toMatch(/^iwm-backup-\d{4}-\d{2}-\d{2}\.iwmbackup$/);
    expect(exported.counts.users).toBe(1);
    expect(exported.counts.documents).toBe(1);
    expect(exported.counts.loanRequestPhotos).toBe(1);
    expect(exported.counts.auditLogs).toBe(1);
    expect(exported.fileCount).toBe(2);
    expect(storage.get).toHaveBeenCalledTimes(2);
    expect(storage.get).toHaveBeenCalledWith('documents/contrato.pdf');
    expect(storage.get).toHaveBeenCalledWith('requests/foto.jpg');

    const parsed = JSON.parse(gunzipSync(exported.buffer).toString('utf8')) as ParsedArchive &
      Record<string, unknown>;
    expect(parsed.tables.users).toHaveLength(1);
    expect(parsed.files.map((file) => file.key)).toEqual([
      'documents/contrato.pdf',
      'requests/foto.jpg',
    ]);

    await service.restoreArchive(exported.buffer);

    expect(db.$transaction).toHaveBeenCalledWith(expect.any(Function), { timeout: 60_000 });
    for (const model of [
      'user',
      'document',
      'loanRequestPhoto',
      'authSession',
      'documentCaptureSession',
      'clientPhotoCaptureSession',
      'payrollVoucherDraft',
      'payrollVoucherCaptureSession',
    ]) {
      expect(db[model].deleteMany).toHaveBeenCalledTimes(1);
    }
    expect(db.user.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ id: 'user-1', role: 'ADMIN' })],
    });
    expect(db.document.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ id: 'doc-1', fileUrl: 'documents/contrato.pdf' })],
    });
    expect(db.loanRequestPhoto.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ id: 'photo-1', fileKey: 'requests/foto.jpg' })],
    });
    expect(db.auditLog.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ id: 'audit-1', oldValues: Symbol.for('Prisma.DbNull') })],
    });
    expect(db.authSession.createMany).not.toHaveBeenCalled();
    expect(db.documentCaptureSession.createMany).not.toHaveBeenCalled();
    expect(db.clientPhotoCaptureSession.createMany).not.toHaveBeenCalled();
    expect(db.$executeRaw).toHaveBeenCalledTimes(2);
    expect(storage.put).toHaveBeenCalledWith('documents/contrato.pdf', Buffer.from('pdf-content'));
    expect(storage.put).toHaveBeenCalledWith('requests/foto.jpg', Buffer.from('jpg-content'));
  });

  it('returns restored counts and restored file count', async () => {
    db.user.findMany.mockResolvedValue([adminUser]);
    db.document.findMany.mockResolvedValue([documentRow]);
    storage.get.mockResolvedValue(Buffer.from('pdf-content'));
    const exported = await service.exportArchive();
    db.$transaction.mockClear();

    const restored = await service.restoreArchive(exported.buffer);

    expect(restored.restoredCounts.users).toBe(1);
    expect(restored.restoredCounts.documents).toBe(1);
    expect(restored.restoredCounts.auditLogs).toBe(0);
    expect(restored.restoredFiles).toBe(1);
  });

  it('rejects invalid gzip input', async () => {
    await expect(service.restoreArchive(Buffer.from('no-es-un-respaldo'))).rejects.toThrow(
      new BadRequestException('Archivo de respaldo inválido o demasiado grande'),
    );
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('rejects an empty archive buffer', async () => {
    await expect(service.restoreArchive(Buffer.alloc(0))).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects archives with a tampered checksum', async () => {
    const exported = await exportWithAdmin();
    const parsed = JSON.parse(gunzipSync(exported.buffer).toString('utf8')) as ParsedArchive;
    parsed.tables.users[0].name = 'Usuario alterado';
    const tampered = gzipSync(Buffer.from(JSON.stringify(parsed), 'utf8'));

    await expect(service.restoreArchive(tampered)).rejects.toThrow(
      new BadRequestException('El archivo de respaldo está dañado o alterado'),
    );
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('rejects archives without an ADMIN user', async () => {
    db.user.findMany.mockResolvedValue([{ ...adminUser, role: 'COLLECTOR' }]);
    const exported = await service.exportArchive();
    db.$transaction.mockClear();

    await expect(service.restoreArchive(exported.buffer)).rejects.toThrow(
      /al menos un usuario administrador/,
    );
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('never exports auth sessions or capture sessions', async () => {
    const exported = await service.exportArchive();
    const parsed = JSON.parse(gunzipSync(exported.buffer).toString('utf8')) as ParsedArchive;

    expect(Object.keys(parsed.tables)).toEqual([...BACKUP_TABLES]);
    expect(parsed.tables).not.toHaveProperty('authSessions');
    expect(parsed.tables).not.toHaveProperty('documentCaptureSessions');
    expect(parsed.tables).not.toHaveProperty('clientPhotoCaptureSessions');
    expect(parsed.tables).not.toHaveProperty('payrollVoucherDrafts');
    expect(parsed.tables).not.toHaveProperty('payrollVoucherCaptureSessions');
    expect(db.authSession.findMany).not.toHaveBeenCalled();
    expect(db.documentCaptureSession.findMany).not.toHaveBeenCalled();
    expect(db.clientPhotoCaptureSession.findMany).not.toHaveBeenCalled();
    expect(db.payrollVoucherDraft.findMany).not.toHaveBeenCalled();
    expect(db.payrollVoucherCaptureSession.findMany).not.toHaveBeenCalled();
  });

  it('preserves local auth sessions when restoring for a background sync pull', async () => {
    const exported = await exportWithAdmin();
    db.$transaction.mockClear();
    const session = {
      id: 'session-1',
      userId: adminUser.id,
      familyId: 'family-1',
      tokenHash: 'hash-1',
      expiresAt: new Date('2026-02-01T00:00:00.000Z'),
      revokedAt: null,
      lastUsedAt: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    db.authSession.findMany.mockResolvedValue([session]);

    const restored = await service.restoreArchive(exported.buffer, {
      preserveLocalAuthAndSync: true,
    });

    expect(restored.restoredCounts.users).toBe(1);
    expect(db.authSession.findMany).toHaveBeenCalledTimes(1);
    expect(db.authSession.deleteMany).not.toHaveBeenCalled();
    expect(db.authSession.createMany).toHaveBeenCalledWith({
      data: [session],
      skipDuplicates: true,
    });
    expect(db.documentCaptureSession.deleteMany).toHaveBeenCalledTimes(1);
  });

  it('gracefully restores older archives missing cashAccounts, cashSessions, and loanCollaterals keys', async () => {
    const exported = await exportWithAdmin();
    const parsed = JSON.parse(gunzipSync(exported.buffer).toString('utf8')) as ParsedArchive & {
      checksumSha256: string;
    };
    delete parsed.tables.cashAccounts;
    delete parsed.tables.cashSessions;
    delete parsed.tables.loanCollaterals;
    const { checksumSha256: _ignored, ...payload } = parsed;
    void _ignored;
    const canonical = (value: unknown): string => {
      if (value === null) return 'null';
      if (typeof value !== 'object') return JSON.stringify(value) ?? 'null';
      if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
      const entries = Object.entries(value as Record<string, unknown>)
        .filter(([, entryValue]) => entryValue !== undefined)
        .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
      return `{${entries
        .map(([key, entryValue]) => `${JSON.stringify(key)}:${canonical(entryValue)}`)
        .join(',')}}`;
    };
    const legacyArchive = gzipSync(
      Buffer.from(
        JSON.stringify({
          ...payload,
          checksumSha256: createHash('sha256').update(canonical(payload), 'utf8').digest('hex'),
        }),
        'utf8',
      ),
    );
    db.$transaction.mockClear();

    const restored = await service.restoreArchive(legacyArchive);

    expect(restored.restoredCounts.cashAccounts).toBe(0);
    expect(restored.restoredCounts.cashSessions).toBe(0);
    expect(restored.restoredCounts.loanCollaterals).toBe(0);
    expect(db.cashAccount.createMany).not.toHaveBeenCalled();
    expect(db.cashSession.createMany).not.toHaveBeenCalled();
    expect(db.loanCollateral.createMany).not.toHaveBeenCalled();
  });
});
