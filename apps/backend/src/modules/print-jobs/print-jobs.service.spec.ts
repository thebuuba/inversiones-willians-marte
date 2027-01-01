import { NotFoundException } from '@nestjs/common';
import { hasPgPool, prisma } from '@inversiones/database';
import { PrintJobsService } from './print-jobs.service';

jest.mock('@inversiones/database', () => ({
  hasPgPool: jest.fn().mockReturnValue(true),
  Prisma: {
    sql: (strings: TemplateStringsArray, ...values: unknown[]) => ({ strings, values }),
  },
  prisma: {
    $executeRaw: jest.fn(),
    $queryRaw: jest.fn(),
    printJob: {
      create: jest.fn(),
      count: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
    printBridge: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      upsert: jest.fn(),
    },
  },
}));

describe('PrintJobsService', () => {
  let service: PrintJobsService;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(hasPgPool).mockReturnValue(true);
    service = new PrintJobsService();
  });

  it('creates a remote print job and reports active office bridge status in direct pg mode', async () => {
    jest.mocked(prisma.$executeRaw).mockResolvedValue(1);
    jest.mocked(prisma.$queryRaw).mockResolvedValue([
      {
        id: 'bridge-1',
        name: 'PC Oficina',
        receiptPrinter: 'EPSON TM-T20III',
        documentPrinter: 'HP LaserJet',
        lastSeenAt: new Date(),
      },
    ]);

    const created = await service.createJob(
      {
        title: 'Recibo #219',
        kind: 'RECEIPT_THERMAL',
        html: '<html><body>Recibo</body></html>',
        sourceDevice: 'IOS',
      },
      'user-1',
    );

    expect(created.status).toBe('PENDING');
    expect(created.bridgeOnline).toBe(true);
    expect(created.activeBridgeName).toBe('PC Oficina');
    expect(created.activePrinterName).toBe('EPSON TM-T20III');
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it('claims pending jobs atomically via FOR UPDATE SKIP LOCKED during bridge poll', async () => {
    jest.mocked(prisma.$executeRaw).mockResolvedValue(1);
    jest.mocked(prisma.$queryRaw).mockResolvedValue([
      {
        id: 'job-1',
        title: 'Recibo #219',
        kind: 'RECEIPT_THERMAL',
        html: '<html><body>Ticket</body></html>',
        sourceDevice: 'ANDROID',
        createdAt: new Date('2027-01-01T05:00:00.000Z'),
      },
    ]);

    const polled = await service.pollBridge(
      {
        bridgeId: 'bridge-pc-1',
        name: 'Caja Principal',
        receiptPrinter: 'EPSON TM-T20III',
        documentPrinter: 'HP OfficeJet',
      },
      'user-1',
    );

    expect(polled.ok).toBe(true);
    expect(polled.jobs).toHaveLength(1);
    expect(polled.jobs[0].id).toBe('job-1');
    const claimCall = jest.mocked(prisma.$queryRaw).mock.calls[0][0] as unknown as string[];
    expect(claimCall.join(' ')).toContain('FOR UPDATE SKIP LOCKED');
  });

  it('marks jobs completed and throws NotFoundException when missing', async () => {
    jest.mocked(prisma.$queryRaw).mockResolvedValueOnce([{ id: 'job-1' }]);
    const completed = await service.completeJob('job-1', {
      printerName: 'EPSON TM-T20III',
      bridgeId: 'bridge-pc-1',
    });
    expect(completed.status).toBe('PRINTED');
    expect(completed.printerName).toBe('EPSON TM-T20III');

    jest.mocked(prisma.$queryRaw).mockResolvedValueOnce([]);
    await expect(service.failJob('missing-job', { errorMessage: 'Sin papel' })).rejects.toThrow(
      NotFoundException,
    );
  });
});
