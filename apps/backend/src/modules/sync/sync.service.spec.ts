import { ForbiddenException } from '@nestjs/common';
import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { prisma } from '@inversiones/database';
import { firstValueFrom, of } from 'rxjs';
import { FileStorageService } from '../../common/storage/file-storage.service';
import { BackupService } from '../backup/backup.service';
import { DesktopSyncInterceptor } from './desktop-sync.interceptor';
import { DesktopSyncService } from './desktop-sync.service';
import { IdempotencyInterceptor } from './idempotency.interceptor';
import { LinkCloudDto } from './dto/link-cloud.dto';
import { inferEntityTypeFromPath, remapBodyIds, remapPathIds } from './sync-id-remapper';

jest.mock('@inversiones/database', () => ({
  prisma: {
    user: { count: jest.fn() },
    client: { count: jest.fn() },
    loan: { count: jest.fn() },
    payment: { count: jest.fn() },
    auditLog: { findFirst: jest.fn() },
    syncIdempotencyKey: { findUnique: jest.fn(), create: jest.fn() },
    desktopSyncConfig: { findUnique: jest.fn(), upsert: jest.fn(), update: jest.fn() },
    desktopSyncOutbox: {
      count: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      upsert: jest.fn(),
      delete: jest.fn(),
    },
  },
  Prisma: { DbNull: Symbol.for('Prisma.DbNull') },
}));

type DbMock = {
  user: { count: jest.Mock };
  client: { count: jest.Mock };
  loan: { count: jest.Mock };
  payment: { count: jest.Mock };
  auditLog: { findFirst: jest.Mock };
  syncIdempotencyKey: { findUnique: jest.Mock; create: jest.Mock };
  desktopSyncConfig: { findUnique: jest.Mock; upsert: jest.Mock; update: jest.Mock };
  desktopSyncOutbox: {
    count: jest.Mock;
    findMany: jest.Mock;
    findUnique: jest.Mock;
    update: jest.Mock;
    upsert: jest.Mock;
    delete: jest.Mock;
  };
};

const db = prisma as unknown as DbMock;
const config = {
  id: 1,
  cloudApiUrl: 'https://cloud.example/api/v1',
  cloudUsername: 'admin',
  cloudRefreshToken: 'refresh-token',
  cloudAccessToken: 'access-token',
  cloudTokenExpiresAt: new Date('2026-01-01T00:10:00.000Z'),
  enabled: true,
  lastSyncedAt: null,
  lastError: null,
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
};

const dto: LinkCloudDto = {
  cloudApiUrl: 'https://cloud.example/api/v1',
  username: 'admin',
  password: 'secret',
};

function jsonResponse(data: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: jest.fn().mockResolvedValue(JSON.stringify(data)),
  };
}

function binaryResponse() {
  const source = Buffer.from('backup-content');
  return {
    ok: true,
    status: 200,
    arrayBuffer: jest
      .fn()
      .mockResolvedValue(
        source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength),
      ),
  };
}

function httpContext(request: Record<string, unknown>, response: Record<string, unknown>) {
  return {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  } as unknown as ExecutionContext;
}

const originalFetch = global.fetch;
const originalDesktop = process.env.IWM_DESKTOP;

describe('offline sync backend', () => {
  const backup = { restoreArchive: jest.fn() };
  const storage = { get: jest.fn(), put: jest.fn(), delete: jest.fn() };
  let service: DesktopSyncService;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.IWM_DESKTOP = 'true';
    global.fetch = jest.fn();

    db.user.count.mockResolvedValue(1);
    db.client.count.mockResolvedValue(0);
    db.loan.count.mockResolvedValue(0);
    db.payment.count.mockResolvedValue(0);
    db.auditLog.findFirst.mockResolvedValue(null);
    db.desktopSyncConfig.findUnique.mockResolvedValue({ ...config });
    db.desktopSyncConfig.upsert.mockImplementation(({ create }: { create: unknown }) => ({
      ...config,
      ...(create as Record<string, unknown>),
    }));
    db.desktopSyncConfig.update.mockImplementation(({ data }: { data: unknown }) => ({
      ...config,
      ...(data as Record<string, unknown>),
    }));
    db.desktopSyncOutbox.count.mockResolvedValue(0);
    db.desktopSyncOutbox.findMany.mockResolvedValue([]);
    db.desktopSyncOutbox.findUnique.mockResolvedValue(null);
    db.desktopSyncOutbox.update.mockResolvedValue({});
    db.desktopSyncOutbox.upsert.mockImplementation(({ create }: { create: unknown }) => ({
      id: 'outbox-1',
      ...(create as Record<string, unknown>),
    }));
    db.syncIdempotencyKey.findUnique.mockResolvedValue(null);
    db.syncIdempotencyKey.create.mockResolvedValue({});
    backup.restoreArchive.mockResolvedValue({ restoredCounts: { users: 1 }, restoredFiles: 0 });
    storage.get.mockResolvedValue(null);
    storage.put.mockResolvedValue(undefined);
    storage.delete.mockResolvedValue(undefined);

    service = new DesktopSyncService(
      backup as unknown as BackupService,
      storage as unknown as FileStorageService,
    );
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalDesktop === undefined) delete process.env.IWM_DESKTOP;
    else process.env.IWM_DESKTOP = originalDesktop;
  });

  describe('IdempotencyInterceptor', () => {
    const interceptor = new IdempotencyInterceptor();
    const key = 'x'.repeat(24);
    const request = {
      method: 'POST',
      originalUrl: '/api/v1/clients?source=offline',
      headers: { 'x-idempotency-key': key },
      user: { id: 'user-1' },
    };

    it('replays a cached 2xx response without calling the handler', async () => {
      db.syncIdempotencyKey.findUnique.mockResolvedValue({
        key,
        method: 'POST',
        path: '/api/v1/clients',
        userId: 'user-1',
        statusCode: 201,
        responseBody: { id: 7 },
      });
      const response = { statusCode: 200, status: jest.fn() };
      const next = { handle: jest.fn().mockReturnValue(of({ id: 99 })) };

      const result = await firstValueFrom(
        interceptor.intercept(httpContext(request, response), next as unknown as CallHandler),
      );

      expect(result).toEqual({ id: 7 });
      expect(response.status).toHaveBeenCalledWith(201);
      expect(next.handle).not.toHaveBeenCalled();
    });

    it('persists a 2xx response for later retries', async () => {
      const response = { statusCode: 201, status: jest.fn() };
      const next = { handle: jest.fn().mockReturnValue(of({ id: 12 })) };

      const result = await firstValueFrom(
        interceptor.intercept(httpContext(request, response), next as unknown as CallHandler),
      );

      expect(result).toEqual({ id: 12 });
      expect(db.syncIdempotencyKey.create).toHaveBeenCalledWith({
        data: {
          key,
          method: 'POST',
          path: '/api/v1/clients',
          userId: 'user-1',
          statusCode: 201,
          responseBody: { id: 12 },
        },
      });
    });

    it('ignores cached records from another user or method', async () => {
      db.syncIdempotencyKey.findUnique.mockResolvedValue({
        key,
        method: 'POST',
        path: '/api/v1/clients',
        userId: 'other-user',
        statusCode: 201,
        responseBody: { id: 7 },
      });
      const response = { statusCode: 200, status: jest.fn() };
      const next = { handle: jest.fn().mockReturnValue(of({ id: 99 })) };

      const result = await firstValueFrom(
        interceptor.intercept(httpContext(request, response), next as unknown as CallHandler),
      );

      expect(result).toEqual({ id: 99 });
      expect(next.handle).toHaveBeenCalledTimes(1);
      expect(db.syncIdempotencyKey.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('sync-id-remapper', () => {
    it('infers entity types and remaps path and body ids preserving numeric types', () => {
      const idMap = { clients: { '88': '91' }, loans: { old: 'new' } };

      expect(inferEntityTypeFromPath('/api/v1/clients/88')).toBe('clients');
      expect(remapPathIds('/api/v1/clients/88?view=full', idMap)).toBe(
        '/api/v1/clients/91?view=full',
      );
      expect(remapBodyIds({ clientId: 88, loanId: 'old' }, idMap)).toEqual({
        clientId: 91,
        loanId: 'new',
      });
      expect(typeof remapBodyIds({ clientId: 88 }, idMap).clientId).toBe('number');
    });
  });

  describe('DesktopSyncService', () => {
    it('blocks linking when users exist unless the caller is an admin', async () => {
      db.user.count.mockResolvedValue(3);

      await expect(service.linkCloud(dto, false)).rejects.toBeInstanceOf(ForbiddenException);
      expect(global.fetch).not.toHaveBeenCalled();
      expect(backup.restoreArchive).not.toHaveBeenCalled();
    });

    it('restores the cloud snapshot preserving local auth when relinking with users', async () => {
      (global.fetch as jest.Mock)
        .mockResolvedValueOnce(jsonResponse({ accessToken: 'a', refreshToken: 'r' }))
        .mockResolvedValueOnce(binaryResponse());

      const result = await service.linkCloud(dto, true);

      expect(result).toEqual({
        linked: true,
        restoredCounts: { users: 1 },
        restoredFiles: 0,
      });
      expect(backup.restoreArchive).toHaveBeenCalledWith(expect.any(Buffer), {
        preserveLocalAuthAndSync: true,
      });
    });

    it('writes through when online with an empty queue and pulls the snapshot', async () => {
      (global.fetch as jest.Mock)
        .mockResolvedValueOnce(jsonResponse({ id: 12 }, 201))
        .mockResolvedValueOnce(binaryResponse());

      const result = await service.tryOnlineWriteThrough({
        method: 'POST',
        path: '/api/v1/clients',
        body: { name: 'Ana' },
        idempotencyKey: 'x'.repeat(24),
      });

      expect(result).toEqual({ handled: true, payload: { id: 12 } });
      expect(backup.restoreArchive).toHaveBeenCalledWith(expect.any(Buffer), {
        preserveLocalAuthAndSync: true,
      });
    });

    it('falls back to the local queue on network failures', async () => {
      (global.fetch as jest.Mock).mockRejectedValueOnce(new Error('ECONNREFUSED'));

      const result = await service.tryOnlineWriteThrough({
        method: 'POST',
        path: '/api/v1/clients',
        body: { name: 'Ana' },
      });

      expect(result).toEqual({ handled: false, shouldQueueLocally: true });
      expect(backup.restoreArchive).not.toHaveBeenCalled();
    });

    it('falls back to the local queue on 503 responses', async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce(
        jsonResponse({ error: 'Servicio no disponible' }, 503),
      );

      const result = await service.tryOnlineWriteThrough({
        method: 'POST',
        path: '/api/v1/clients',
        body: { name: 'Ana' },
      });

      expect(result).toEqual({ handled: false, shouldQueueLocally: true });
    });

    it('rethrows business 4xx responses instead of queueing them', async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce(
        jsonResponse({ error: 'Conflicto de cobro' }, 409),
      );

      await expect(
        service.tryOnlineWriteThrough({
          method: 'POST',
          path: '/api/v1/payments',
          body: { amount: 10 },
        }),
      ).rejects.toMatchObject({ status: 409 });
    });

    it('replays the outbox in FIFO order with remapped ids and keeps 409 conflicts', async () => {
      const baseItem = {
        queryString: '',
        contentType: 'application/json',
        fileStorageKey: null,
        fileFieldName: null,
        fileName: null,
        fileMimeType: null,
        remoteEntityId: null,
        attempts: 0,
        lastError: null,
        syncedAt: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      };
      db.desktopSyncOutbox.findMany.mockResolvedValue([
        {
          ...baseItem,
          id: 'o1',
          idempotencyKey: 'key-0000000000001',
          method: 'POST',
          path: '/api/v1/clients',
          bodyJson: { name: 'Ana' },
          localEntityType: 'clients',
          localEntityId: '88',
          status: 'PENDING',
        },
        {
          ...baseItem,
          id: 'o2',
          idempotencyKey: 'key-0000000000002',
          method: 'POST',
          path: '/api/v1/clients/88/loans',
          bodyJson: { clientId: 88, principal: 100 },
          localEntityType: 'loans',
          localEntityId: null,
          status: 'PENDING',
        },
        {
          ...baseItem,
          id: 'o3',
          idempotencyKey: 'key-0000000000003',
          method: 'POST',
          path: '/api/v1/payments',
          bodyJson: { clientId: 88, amount: 5 },
          localEntityType: 'payments',
          localEntityId: null,
          status: 'PENDING',
        },
      ]);
      db.desktopSyncOutbox.count.mockImplementation(
        ({ where }: { where: { status: string | { in: string[] } } }) =>
          where.status === 'CONFLICT' ? 1 : 0,
      );
      (global.fetch as jest.Mock)
        .mockResolvedValueOnce(jsonResponse({ id: 91 }, 201))
        .mockResolvedValueOnce(jsonResponse({ id: 'loan-remote' }, 201))
        .mockResolvedValueOnce(jsonResponse({ error: 'Cobro duplicado' }, 409));

      const status = await service.syncNow();

      expect(status.conflictCount).toBe(1);
      expect(global.fetch).toHaveBeenCalledTimes(3);
      expect((global.fetch as jest.Mock).mock.calls[0][0]).toBe(
        'https://cloud.example/api/v1/clients',
      );
      expect((global.fetch as jest.Mock).mock.calls[1][0]).toBe(
        'https://cloud.example/api/v1/clients/91/loans',
      );
      const secondBody = JSON.parse(
        (global.fetch as jest.Mock).mock.calls[1][1].body as string,
      ) as { clientId: number };
      expect(secondBody.clientId).toBe(91);
      expect(db.desktopSyncOutbox.update).toHaveBeenCalledWith({
        where: { id: 'o1' },
        data: expect.objectContaining({ status: 'SYNCED', remoteEntityId: '91' }),
      });
      expect(db.desktopSyncOutbox.update).toHaveBeenCalledWith({
        where: { id: 'o3' },
        data: expect.objectContaining({ status: 'CONFLICT' }),
      });
      expect(backup.restoreArchive).not.toHaveBeenCalled();
    });

    it('persists queued multipart files and enqueues them after a local mutation', async () => {
      process.env.IWM_DESKTOP = 'true';
      await service.getStatus();
      const enqueueSpy = jest.spyOn(service, 'enqueueLocalOutbox').mockResolvedValue({} as never);
      const interceptor = new DesktopSyncInterceptor(
        service,
        storage as unknown as FileStorageService,
      );
      const file = {
        buffer: Buffer.from('pdf'),
        fieldname: 'file',
        originalname: 'contrato.pdf',
        mimetype: 'application/pdf',
      };
      const request = {
        method: 'POST',
        originalUrl: '/api/v1/documents',
        headers: { 'content-type': 'multipart/form-data' },
        user: { id: 'user-1' },
        body: { name: 'Contrato' },
        file,
      };
      const response = { statusCode: 201, status: jest.fn() };
      const next = { handle: jest.fn().mockReturnValue(of({ id: 'doc-local' })) };
      jest.spyOn(service, 'tryOnlineWriteThrough').mockResolvedValue({
        handled: false,
        shouldQueueLocally: true,
      });

      const result = await firstValueFrom(
        interceptor.intercept(httpContext(request, response), next as unknown as CallHandler),
      );

      expect(result).toEqual({ id: 'doc-local' });
      expect(storage.put).toHaveBeenCalledWith(
        expect.stringMatching(/^sync-outbox\/[^/]+\/contrato\.pdf$/),
        file.buffer,
        'application/pdf',
      );
      expect(enqueueSpy).toHaveBeenCalledWith(
        expect.objectContaining({ method: 'POST', localEntityId: 'doc-local' }),
      );
    });
  });
});
