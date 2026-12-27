import { GoneException, NotFoundException } from '@nestjs/common';
import { prisma } from '@inversiones/database';
import type { PayrollQueueClient } from '@inversiones/shared';
import { PayrollService } from './payroll.service';
import { SettingsService } from '../settings/settings.service';
import {
  parseVoucherJson,
  rankVoucherCandidates,
  PayrollVoucherScannerService,
} from './payroll-voucher-scanner.service';
import { invalidateReadCaches } from '../../common/read-cache';

jest.mock('../../common/read-cache', () => ({ invalidateReadCaches: jest.fn() }));
jest.mock('@inversiones/database', () => ({
  prisma: {
    payrollVoucherCaptureSession: {
      findUnique: jest.fn(),
      update: jest.fn(),
      create: jest.fn(),
      deleteMany: jest.fn(),
    },
    payrollVoucherDraft: { deleteMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));

const extracted = parseVoucherJson(
  JSON.stringify({
    bank: 'Banreservas',
    last4: '4821',
    withdrawnAmount: 2000,
    availableBalance: 15000,
    confidence: 'HIGH',
  }),
);
const queue = [
  {
    clientId: 1,
    firstName: 'Ana',
    lastName: 'Marte',
    expectedTotal: 2000,
    cards: [{ id: 'card-1', bank: 'Banco de Reservas (Banreservas)', last4: '4821', active: true }],
    voucherDraft: { amount: 500, scanCount: 1 },
  },
  {
    clientId: 2,
    firstName: 'Juan',
    lastName: 'Díaz',
    expectedTotal: 500,
    cards: [{ id: 'card-2', bank: 'Banco Popular', last4: '4821', active: true }],
  },
  {
    clientId: 3,
    firstName: 'Inés',
    lastName: 'Díaz',
    expectedTotal: 1000,
    cards: [{ id: 'inactive', bank: 'Banreservas', last4: '4821', active: false }],
  },
] as PayrollQueueClient[];

function activeSession() {
  return {
    id: 'session',
    token: 'token',
    runId: 'run',
    createdById: 'admin',
    expiresAt: new Date(Date.now() + 60000),
    closedAt: null,
    confirmedCount: 0,
    run: { id: 'run', title: 'Nómina', status: 'OPEN' },
    createdBy: { id: 'admin', role: 'ADMIN', active: true },
  };
}

describe('voucher parsing and matching', () => {
  it('keeps withdrawal isolated from balance and tolerates Markdown fences', () => {
    expect(
      parseVoucherJson('```json\n{"withdrawnAmount":2000,"availableBalance":15000}\n```'),
    ).toMatchObject({ withdrawnAmount: 2000, availableBalance: 15000 });
    expect(parseVoucherJson('{"availableBalance":15000}').withdrawnAmount).toBeNull();
    expect(parseVoucherJson('{"withdrawnAmount":"invalid","last4":"12345"}')).toMatchObject({
      withdrawnAmount: null,
      last4: null,
      confidence: 'LOW',
    });
    expect(() => parseVoucherJson('not JSON')).toThrow();
  });
  it('prioritizes bank and last four, preserves all clients for manual choice', () => {
    const result = rankVoucherCandidates(queue, extracted);
    expect(result.matchedCandidates.map((item) => item.clientId)).toEqual([1]);
    expect(result.matchedCandidates[0]).toMatchObject({
      matchRank: 'EXACT_BANK_AND_LAST4',
      existingDraftAmount: 500,
      existingScanCount: 1,
    });
    expect(result.allRunClients).toHaveLength(3);
    expect(result.allRunClients[2].matchRank).toBe('MANUAL');
  });
  it('falls back to all last-four matches and supports missing digits', () => {
    expect(
      rankVoucherCandidates(queue, { ...extracted, bank: 'BHD' }).matchedCandidates.map(
        (item) => item.clientId,
      ),
    ).toEqual([1, 2]);
    expect(rankVoucherCandidates(queue, { ...extracted, last4: null }).matchedCandidates).toEqual(
      [],
    );
  });
});

describe('PayrollVoucherScannerService', () => {
  const payroll = { findRun: jest.fn() };
  const settings = { resolveGeminiApiKey: jest.fn() };
  const service = new PayrollVoucherScannerService(
    payroll as unknown as PayrollService,
    settings as unknown as SettingsService,
  );
  const find = jest.mocked(prisma.payrollVoucherCaptureSession.findUnique);
  const tx = {
    payrollRun: { updateMany: jest.fn() },
    payrollVoucherCaptureSession: { updateMany: jest.fn(), findUniqueOrThrow: jest.fn() },
    payrollVoucherDraft: { findUnique: jest.fn(), upsert: jest.fn() },
    auditLog: { create: jest.fn() },
  };
  const originalFetch = globalThis.fetch;
  beforeEach(() => {
    jest.resetAllMocks();
    find.mockResolvedValue(activeSession() as any);
    payroll.findRun.mockResolvedValue({ run: { status: 'OPEN' }, queue });
    settings.resolveGeminiApiKey.mockResolvedValue('test-key');
    tx.payrollRun.updateMany.mockResolvedValue({ count: 1 });
    tx.payrollVoucherCaptureSession.updateMany.mockResolvedValue({ count: 1 });
    tx.payrollVoucherCaptureSession.findUniqueOrThrow.mockResolvedValue({ confirmedCount: 2 });
    tx.payrollVoucherDraft.upsert.mockImplementation(({ create }) =>
      Promise.resolve({
        ...create,
        id: 'draft',
        updatedAt: new Date(),
      }),
    );
    jest
      .mocked(prisma.$transaction)
      .mockImplementation(((callback: (transaction: typeof tx) => Promise<unknown>) =>
        callback(tx)) as any);
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it.each([
    { closedAt: new Date() },
    { expiresAt: new Date(Date.now() - 1) },
    { run: { status: 'CLOSED' } },
  ])('rejects inactive sessions', async (changes) => {
    find.mockResolvedValue({ ...activeSession(), ...changes } as any);
    await expect(service.findPublic('token')).rejects.toThrow(GoneException);
    await expect(service.confirm('token', { clientId: 1, amount: 100 })).rejects.toThrow(
      GoneException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
  it('rejects unknown sessions and ownership mismatches', async () => {
    find.mockResolvedValueOnce(null);
    await expect(service.findPublic('unknown')).rejects.toThrow(NotFoundException);
    await expect(service.getStatus('token', 'other')).rejects.toThrow(NotFoundException);
    await expect(service.close('token', 'other')).rejects.toThrow(NotFoundException);
  });
  it.each([
    ['ADD', 700.3, 3],
    ['REPLACE', 200.2, 1],
    [undefined, 200.2, 1],
  ] as const)('upserts %s multi-voucher drafts atomically', async (mode, amount, scanCount) => {
    tx.payrollVoucherDraft.findUnique.mockResolvedValue({
      amount: 500.1,
      scanCount: 2,
      cardId: 'card-1',
      bankSnapshot: 'Banreservas',
      last4Snapshot: '4821',
    });
    const result = await service.confirm('token', {
      clientId: 1,
      amount: 200.2,
      mode,
      last4Snapshot: '****4821',
    });
    expect(tx.payrollVoucherDraft.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { runId_clientId: { runId: 'run', clientId: 1 } },
        update: expect.objectContaining({
          amount,
          scanCount,
          cardId: 'card-1',
          last4Snapshot: '4821',
          updatedById: 'admin',
        }),
      }),
    );
    expect(result).toMatchObject({ draft: { amount, scanCount }, confirmedCount: 2 });
    expect(tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'PAYROLL_VOUCHER_SCANNED' }),
      }),
    );
    expect(invalidateReadCaches).toHaveBeenCalled();
  });
  it('starts ADD at one scan when there is no existing draft', async () => {
    tx.payrollVoucherDraft.findUnique.mockResolvedValue(null);
    expect(
      (await service.confirm('token', { clientId: 1, amount: 100, mode: 'ADD' })).draft,
    ).toMatchObject({ amount: 100, scanCount: 1 });
  });
  it('rolls back when the session closes during confirmation', async () => {
    tx.payrollVoucherCaptureSession.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.confirm('token', { clientId: 1, amount: 100 })).rejects.toThrow(
      GoneException,
    );
    expect(tx.payrollVoucherDraft.upsert).not.toHaveBeenCalled();
  });
  it('rejects invalid amounts, clients and foreign cards', async () => {
    for (const dto of [
      { clientId: 1, amount: 0 },
      { clientId: 1, amount: 1.001 },
      { clientId: 999, amount: 100 },
      { clientId: 1, amount: 100, cardId: 'card-2' },
    ])
      await expect(service.confirm('token', dto)).rejects.toThrow();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
  it('requires a configured key before requesting Gemini', async () => {
    settings.resolveGeminiApiKey.mockResolvedValue(null);
    await expect(service.scan('token', {} as any)).rejects.toThrow('Configura primero');
  });
  it.each([
    [404, 'NOT_FOUND'],
    [429, 'RESOURCE_EXHAUSTED'],
  ])(
    'sends inline image data and falls back for a %s model response',
    async (status, errorStatus) => {
      const fetchMock = jest
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ error: { status: errorStatus } }), { status }),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: JSON.stringify(extracted) }] } }],
            }),
          ),
        );
      globalThis.fetch = fetchMock;
      const result = await service.scan('token', {
        mimetype: 'image/png',
        buffer: Buffer.from('image'),
      } as any);
      expect(fetchMock.mock.calls[0][0]).toContain('gemini-flash-lite-latest');
      expect(fetchMock.mock.calls[1][0]).toContain('gemini-3.5-flash-lite');
      const body = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(body.contents[0].parts[1].inlineData).toEqual({
        mimeType: 'image/png',
        data: Buffer.from('image').toString('base64'),
      });
      expect(result.matchedCandidates[0].clientId).toBe(1);
    },
  );
  it('returns a sanitized error without retrying authentication failures', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ error: { message: 'test-key' } }), { status: 403 }),
      );
    globalThis.fetch = fetchMock;
    const scanPromise = service.scan('token', {
      mimetype: 'image/png',
      buffer: Buffer.from('image'),
    } as any);
    await expect(scanPromise).rejects.toThrow(/Revisa la clave/);
    await expect(scanPromise).rejects.not.toThrow(/test-key/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
