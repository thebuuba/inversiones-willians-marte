import {
  Controller,
  ForbiddenException,
  Module,
  Post,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { APP_INTERCEPTOR, NestFactory } from '@nestjs/core';
import { prisma } from '@inversiones/database';
import { JwtService } from '@nestjs/jwt';
import type { Request, Response } from 'express';
import { firstValueFrom, of } from 'rxjs';
import { ResponseInterceptor } from '../../common/interceptors/response.interceptor';
import { FileStorageService } from '../../common/storage/file-storage.service';
import { BackupService } from '../backup/backup.service';
import { DesktopSyncInterceptor } from './desktop-sync.interceptor';
import {
  computeHeadEtag,
  DEFAULT_CLOUD_API_URL,
  DesktopSyncService,
  invalidateSyncHeadCache,
} from './desktop-sync.service';
import { SyncController } from './sync.controller';
import { IdempotencyInterceptor } from './idempotency.interceptor';
import { LinkCloudDto } from './dto/link-cloud.dto';
import { inferEntityTypeFromPath, remapBodyIds, remapPathIds } from './sync-id-remapper';

jest.mock('@inversiones/database', () => ({
  prisma: {
    $queryRaw: jest.fn(),
    user: { count: jest.fn() },
    client: { count: jest.fn() },
    loan: { count: jest.fn() },
    payment: { count: jest.fn() },
    auditLog: { findFirst: jest.fn() },
    syncIdempotencyKey: { findUnique: jest.fn(), create: jest.fn() },
    desktopSyncConfig: { findUnique: jest.fn(), upsert: jest.fn(), update: jest.fn() },
    desktopSyncOutbox: {
      count: jest.fn(),
      groupBy: jest.fn(),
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
  $queryRaw: jest.Mock;
  user: { count: jest.Mock };
  client: { count: jest.Mock };
  loan: { count: jest.Mock };
  payment: { count: jest.Mock };
  auditLog: { findFirst: jest.Mock };
  syncIdempotencyKey: { findUnique: jest.Mock; create: jest.Mock };
  desktopSyncConfig: { findUnique: jest.Mock; upsert: jest.Mock; update: jest.Mock };
  desktopSyncOutbox: {
    count: jest.Mock;
    groupBy: jest.Mock;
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
  const backup = { restoreArchive: jest.fn(), findMissingFileKeys: jest.fn() };
  const storage = { get: jest.fn(), put: jest.fn(), delete: jest.fn() };
  let service: DesktopSyncService;

  beforeEach(() => {
    invalidateSyncHeadCache();
    jest.clearAllMocks();
    process.env.IWM_DESKTOP = 'true';
    global.fetch = jest.fn();

    db.$queryRaw.mockResolvedValue([
      {
        users: 0,
        clients: 0,
        loans: 0,
        payments: 0,
        audit_logs: 0,
        cash_movements: 0,
        payroll_entries: 0,
        investors: 0,
        investor_investments: 0,
        investor_payments: 0,
        loan_requests: 0,
        latest_audit: null,
        latest_settings: null,
      },
    ]);
    backup.findMissingFileKeys.mockReset().mockResolvedValue([]);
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
    db.desktopSyncOutbox.groupBy.mockResolvedValue([]);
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

  describe('loginViaCloudAndSync', () => {
    it('restores first-run metadata while attachment downloads remain pending', async () => {
      db.user.count.mockResolvedValue(0);
      backup.findMissingFileKeys.mockResolvedValue(['attachment.pdf']);
      let finishFile!: (value: unknown) => void;
      const file = new Promise((done) => {
        finishFile = done;
      });
      (global.fetch as jest.Mock)
        .mockResolvedValueOnce(jsonResponse({ accessToken: 'admin-token' }))
        .mockResolvedValueOnce(binaryResponse())
        .mockReturnValueOnce(file);
      await service.loginViaCloudAndSync(' ADMIN ', 'secret');
      expect(global.fetch).toHaveBeenNthCalledWith(
        1,
        `${config.cloudApiUrl}/auth/login`,
        expect.objectContaining({
          body: JSON.stringify({ username: 'admin', password: 'secret' }),
        }),
      );
      expect(global.fetch).toHaveBeenNthCalledWith(
        2,
        `${config.cloudApiUrl}/backup/export?includeFiles=false`,
        expect.anything(),
      );
      expect(backup.restoreArchive).toHaveBeenCalledWith(expect.any(Buffer), {
        preserveLocalAuthAndSync: false,
      });
      expect(storage.put).not.toHaveBeenCalled();
      finishFile(binaryResponse());
      await new Promise((done) => setImmediate(done));
      expect(storage.put).toHaveBeenCalled();
    });

    it('requires an administrator on an empty PC and disables a rejected link', async () => {
      db.user.count.mockResolvedValue(0);
      (global.fetch as jest.Mock)
        .mockResolvedValueOnce(jsonResponse({ accessToken: 'collector-token' }))
        .mockResolvedValueOnce(jsonResponse({ message: 'Forbidden' }, 403));
      await expect(service.loginViaCloudAndSync('collector', 'secret')).rejects.toThrow(
        new ForbiddenException(
          'La primera vez en este equipo debe iniciar sesión un administrador para descargar los datos de la oficina.',
        ),
      );
      expect(db.desktopSyncConfig.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { enabled: false },
      });
      expect(backup.restoreArchive).not.toHaveBeenCalled();
    });

    it('validates a collector then refreshes the snapshot using existing admin credentials', async () => {
      (global.fetch as jest.Mock)
        .mockResolvedValueOnce(
          jsonResponse({ accessToken: 'collector-token', user: { role: 'COLLECTOR' } }),
        )
        .mockResolvedValueOnce(binaryResponse());
      await service.loginViaCloudAndSync('collector', 'secret');
      expect(global.fetch).toHaveBeenNthCalledWith(
        1,
        `${config.cloudApiUrl}/auth/login`,
        expect.anything(),
      );
      expect(global.fetch).toHaveBeenNthCalledWith(
        2,
        `${config.cloudApiUrl}/backup/export?includeFiles=false`,
        expect.objectContaining({
          headers: expect.objectContaining({ authorization: 'Bearer access-token' }),
        }),
      );
      expect(backup.restoreArchive).toHaveBeenCalledWith(expect.any(Buffer), {
        preserveLocalAuthAndSync: true,
      });
      expect(db.desktopSyncConfig.upsert).not.toHaveBeenCalled();
      expect(db.desktopSyncConfig.update).not.toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ cloudAccessToken: 'collector-token' }),
        }),
      );
    });

    it('reports unavailable cloud on first-run network failure', async () => {
      db.user.count.mockResolvedValue(0);
      (global.fetch as jest.Mock).mockRejectedValueOnce(new Error('offline'));
      await expect(service.loginViaCloudAndSync('admin', 'secret')).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('uses the default cloud URL on an empty unconfigured desktop', async () => {
      db.user.count.mockResolvedValue(0);
      db.desktopSyncConfig.findUnique.mockResolvedValue(null);
      const originalUrl = process.env.IWM_CLOUD_API_URL;
      delete process.env.IWM_CLOUD_API_URL;
      const link = jest
        .spyOn(service, 'linkCloud')
        .mockResolvedValue({ linked: true, restoredCounts: {}, restoredFiles: 0 });
      try {
        await service.loginViaCloudAndSync(' ADMIN ', 'secret');
        expect(link).toHaveBeenCalledWith(
          { cloudApiUrl: DEFAULT_CLOUD_API_URL, username: 'admin', password: 'secret' },
          true,
          { backgroundFiles: true },
        );
      } finally {
        if (originalUrl === undefined) delete process.env.IWM_CLOUD_API_URL;
        else process.env.IWM_CLOUD_API_URL = originalUrl;
      }
    });

    it('converts snapshot network failure into a clear service unavailable error', async () => {
      db.user.count.mockResolvedValue(0);
      (global.fetch as jest.Mock)
        .mockResolvedValueOnce(jsonResponse({ accessToken: 'admin-token' }))
        .mockRejectedValueOnce(new Error('offline'));
      await expect(service.loginViaCloudAndSync('admin', 'secret')).rejects.toThrow(
        new ServiceUnavailableException(
          'No pudimos descargar los datos desde la nube. Verifica tu conexi\u00f3n a internet.',
        ),
      );
    });

    it('links an existing unlinked desktop only with administrator credentials', async () => {
      db.desktopSyncConfig.findUnique.mockResolvedValue({ ...config, enabled: false });
      (global.fetch as jest.Mock).mockResolvedValueOnce(
        jsonResponse({ accessToken: 'admin-token', user: { role: 'ADMIN' } }),
      );
      const link = jest
        .spyOn(service, 'linkCloud')
        .mockResolvedValue({ linked: true, restoredCounts: {}, restoredFiles: 0 });
      await service.loginViaCloudAndSync('admin', 'secret');
      expect(link).toHaveBeenCalledWith(
        { cloudApiUrl: config.cloudApiUrl, username: 'admin', password: 'secret' },
        true,
        { backgroundFiles: true },
      );
    });

    it.each([401, 403, 503])(
      'rejects cloud login HTTP %s without restoring data',
      async (status) => {
        (global.fetch as jest.Mock).mockResolvedValueOnce(jsonResponse({}, status));
        await expect(service.loginViaCloudAndSync('collector', 'secret')).rejects.toBeInstanceOf(
          status === 503 ? ServiceUnavailableException : UnauthorizedException,
        );
        expect(backup.restoreArchive).not.toHaveBeenCalled();
      },
    );

    it('rejects malformed cloud sessions before syncing', async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce(jsonResponse({ user: { role: 'ADMIN' } }));
      await expect(service.loginViaCloudAndSync('admin', 'secret')).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(backup.restoreArchive).not.toHaveBeenCalled();
    });

    it('returns a credential error when an existing desktop is offline', async () => {
      (global.fetch as jest.Mock).mockRejectedValueOnce(new Error('offline'));
      await expect(service.loginViaCloudAndSync('collector', 'wrong')).rejects.toThrow(
        new UnauthorizedException('Usuario o contraseña incorrectos'),
      );
      expect(backup.restoreArchive).not.toHaveBeenCalled();
    });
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
      const head = await service.getHead();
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
      expect(await service.getHead()).toBe(head);
      expect(db.$queryRaw).toHaveBeenCalledTimes(1);
    });

    it('persists a 2xx response for later retries', async () => {
      await service.getHead();
      const response = { statusCode: 201, status: jest.fn() };
      const next = { handle: jest.fn().mockReturnValue(of({ id: 12 })) };

      const result = await firstValueFrom(
        interceptor.intercept(httpContext(request, response), next as unknown as CallHandler),
      );

      expect(result).toEqual({ id: 12 });
      await service.getHead();
      expect(db.$queryRaw).toHaveBeenCalledTimes(2);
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

    it.each([
      ['POST', {}, undefined],
      ['PUT', {}, { id: 'user-1' }],
      ['PATCH', { 'x-idempotency-key': key }, undefined],
      ['DELETE', {}, undefined],
    ])(
      'invalidates after a %s mutation without an idempotency key or identity',
      async (method, headers, user) => {
        await service.getHead();
        const next = { handle: jest.fn().mockReturnValue(of({ id: 12 })) };
        await firstValueFrom(
          interceptor.intercept(
            httpContext({ method, headers, user }, { statusCode: 200 }),
            next as unknown as CallHandler,
          ),
        );
        await service.getHead();
        expect(db.$queryRaw).toHaveBeenCalledTimes(2);
        expect(db.syncIdempotencyKey.findUnique).not.toHaveBeenCalled();
      },
    );

    it.each([
      '/api/v1/auth/login',
      '/api/v1/auth/refresh',
      '/api/v1/auth/logout',
      '/api/v1/clients/1/cards/card-1/reveal-pin',
    ])('does not invalidate the sync head cache on non-mutating POST %s', async (url) => {
      const head = await service.getHead();
      const next = { handle: jest.fn().mockReturnValue(of({ ok: true })) };
      await firstValueFrom(
        interceptor.intercept(
          httpContext(
            { method: 'POST', originalUrl: url, headers: {}, user: { id: 'user-1' } },
            { statusCode: 200 },
          ),
          next as unknown as CallHandler,
        ),
      );
      expect(await service.getHead()).toBe(head);
      expect(db.$queryRaw).toHaveBeenCalledTimes(1);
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

  describe('SyncController', () => {
    it.each([
      { header: '"tag"' },
      { header: 'W/"tag"' },
      { header: ' "other", W/"tag" ' },
      { header: '*' },
      { header: ['"other"', 'W/"tag"'] },
    ])('returns 304 for matching If-None-Match $header', async ({ header }) => {
      const head = await service.getHead();
      jest.spyOn(service, 'getHeadWithEtag').mockResolvedValue({ head, etag: '"tag"' });
      const response = {
        setHeader: jest.fn(),
        status: jest.fn().mockReturnThis(),
        end: jest.fn(),
        json: jest.fn(),
      };
      const controller = new SyncController(service, {} as JwtService);
      await controller.getHead(
        { headers: { 'if-none-match': header } } as unknown as Request,
        response as unknown as Response,
      );
      expect(response.setHeader).toHaveBeenCalledWith('ETag', '"tag"');
      expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
      expect(response.status).toHaveBeenCalledWith(304);
      expect(response.end).toHaveBeenCalledTimes(1);
      expect(response.json).not.toHaveBeenCalled();
    });

    it.each([undefined, '"different"'])('returns 200 with head and ETag for %p', async (header) => {
      const { head, etag } = await service.getHeadWithEtag();
      const response = {
        setHeader: jest.fn(),
        status: jest.fn().mockReturnThis(),
        end: jest.fn(),
        json: jest.fn(),
      };
      const controller = new SyncController(service, {} as JwtService);
      await controller.getHead(
        { headers: { 'if-none-match': header } } as unknown as Request,
        response as unknown as Response,
      );
      expect(response.setHeader).toHaveBeenCalledWith('ETag', etag);
      expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
      expect(response.status).toHaveBeenCalledWith(200);
      expect(response.json).toHaveBeenCalledWith({ success: true, data: head });
      expect(response.end).not.toHaveBeenCalled();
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
    it('reuses the head for 250ms and refreshes on expiration, invalidation or bypass', async () => {
      jest.useFakeTimers();
      try {
        const first = await service.getHeadWithEtag();
        jest.advanceTimersByTime(249);
        expect(await service.getHead()).toBe(first.head);
        expect(db.$queryRaw).toHaveBeenCalledTimes(1);
        jest.advanceTimersByTime(1);
        const refreshed = await service.getHeadWithEtag();
        expect(refreshed.head).not.toBe(first.head);
        expect(refreshed.etag).toBe(first.etag);
        expect(db.$queryRaw).toHaveBeenCalledTimes(2);
        invalidateSyncHeadCache();
        await service.getHead();
        expect(db.$queryRaw).toHaveBeenCalledTimes(3);
        await service.getHead({ bypassCache: true });
        expect(db.$queryRaw).toHaveBeenCalledTimes(4);
      } finally {
        jest.useRealTimers();
      }
    });

    it.each([
      ['cash_movements', 'cashMovements'],
      ['payroll_entries', 'payrollEntries'],
      ['investors', 'investors'],
      ['investor_investments', 'investorInvestments'],
      ['investor_payments', 'investorPayments'],
      ['loan_requests', 'loanRequests'],
    ])(
      'detects a %s deletion even when the maximum timestamp is unchanged',
      async (column, key) => {
        const row = {
          users: 1,
          clients: 2,
          loans: 3,
          payments: 4,
          audit_logs: 5,
          cash_movements: 6,
          payroll_entries: 7,
          investors: 8,
          investor_investments: 9,
          investor_payments: 10,
          loan_requests: 11,
          latest_audit: new Date('2026-01-10T00:00:00.000Z'),
          latest_cash: new Date('2026-01-09T00:00:00.000Z'),
          latest_payroll: new Date('2026-01-09T00:00:00.000Z'),
        };
        const previousCount = row[column as keyof typeof row] as number;
        db.$queryRaw
          .mockResolvedValueOnce([row])
          .mockResolvedValueOnce([{ ...row, [column]: previousCount - 1 }]);

        const before = await service.getHead({ bypassCache: true });
        const after = await service.getHead({ bypassCache: true });

        expect(before.counts).toEqual({
          users: 1,
          clients: 2,
          loans: 3,
          payments: 4,
          auditLogs: 5,
          cashMovements: 6,
          payrollEntries: 7,
          investors: 8,
          investorInvestments: 9,
          investorPayments: 10,
          loanRequests: 11,
        });
        expect(after.counts).toEqual({ ...before.counts, [key]: previousCount - 1 });
        expect(after.latestMutationAt).toBe('2026-01-10T00:00:00.000Z');
        expect(after.latestMutationAt).toBe(before.latestMutationAt);
        expect(computeHeadEtag(after)).not.toBe(computeHeadEtag(before));
        const query = db.$queryRaw.mock.calls[0][0] as TemplateStringsArray;
        expect(query.join('')).toContain(`(SELECT COUNT(*)::int FROM ${column}) AS ${column}`);
      },
    );

    it('changes the head etag when an investor movement advances the latest mutation', async () => {
      const row = { latest_audit: new Date('2026-01-01T00:00:00.000Z') };
      db.$queryRaw
        .mockResolvedValueOnce([row])
        .mockResolvedValueOnce([
          { ...row, latest_investor_movement: new Date('2026-01-02T00:00:00.000Z') },
        ]);

      const before = await service.getHead({ bypassCache: true });
      const after = await service.getHead({ bypassCache: true });

      expect(after.counts).toEqual(before.counts);
      expect(after.latestMutationAt).toBe('2026-01-02T00:00:00.000Z');
      expect(computeHeadEtag(after)).not.toBe(computeHeadEtag(before));
      const query = db.$queryRaw.mock.calls[0][0] as TemplateStringsArray;
      expect(query.join('')).toContain(
        '(SELECT MAX(created_at) FROM investor_investment_movements) AS latest_investor_movement',
      );
    });

    it('sends If-None-Match and skips restoration for a 304 response', async () => {
      const head = await service.getHead();
      const etag = computeHeadEtag(head);
      (global.fetch as jest.Mock)
        .mockResolvedValueOnce({
          ...jsonResponse({ success: true, data: head }),
          headers: new Headers({ etag }),
        })
        .mockResolvedValueOnce(binaryResponse())
        .mockResolvedValueOnce(jsonResponse(null, 304));
      await service.syncNow();
      expect(backup.restoreArchive).toHaveBeenCalledTimes(1);
      backup.restoreArchive.mockClear();
      const status = await service.syncNow();
      expect(status.online).toBe(true);
      expect(backup.restoreArchive).not.toHaveBeenCalled();
      expect(global.fetch).toHaveBeenLastCalledWith(
        'https://cloud.example/api/v1/sync/head',
        expect.objectContaining({ headers: expect.objectContaining({ 'if-none-match': etag }) }),
      );
      expect(db.desktopSyncConfig.update).not.toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ lastError: expect.any(String) }),
        }),
      );
    });

    it('returns write-through results while missing binary downloads remain pending', async () => {
      backup.findMissingFileKeys.mockResolvedValue(['documents/deferred.pdf']);
      let finishDownload!: (response: ReturnType<typeof binaryResponse>) => void;
      const pendingDownload = new Promise<ReturnType<typeof binaryResponse>>((resolve) => {
        finishDownload = resolve;
      });
      (global.fetch as jest.Mock)
        .mockResolvedValueOnce(jsonResponse({ id: 12 }, 201))
        .mockResolvedValueOnce(binaryResponse())
        .mockReturnValueOnce(pendingDownload);
      await expect(
        service.tryOnlineWriteThrough({ method: 'POST', path: '/clients' }),
      ).resolves.toEqual({ handled: true, payload: { id: 12 } });
      expect(backup.restoreArchive).toHaveBeenCalledTimes(1);
      expect(storage.put).not.toHaveBeenCalled();
      finishDownload(binaryResponse());
      await new Promise<void>((resolve) => setImmediate(resolve));
      expect(storage.put).toHaveBeenCalledWith(
        'documents/deferred.pdf',
        Buffer.from('backup-content'),
      );
    });

    it.each([
      ['2026-01-01', '2026-01-02', '2026-01-02T00:00:00.000Z'],
      ['2026-01-03', '2026-01-02', '2026-01-03T00:00:00.000Z'],
      [null, '2026-01-02', '2026-01-02T00:00:00.000Z'],
      ['2026-01-03', null, '2026-01-03T00:00:00.000Z'],
      [null, null, null],
    ])(
      'gets the newest mutation timestamp in a single query (%s, %s)',
      async (audit, settings, expected) => {
        db.$queryRaw.mockResolvedValue([
          {
            users: 1,
            clients: 2,
            loans: 3,
            payments: 4,
            audit_logs: 5,
            latest_audit: audit ? new Date(audit) : null,
            latest_settings: settings ? new Date(settings) : null,
          },
        ]);
        await expect(service.getHead()).resolves.toMatchObject({
          latestMutationAt: expected,
          counts: { users: 1, clients: 2, loans: 3, payments: 4, auditLogs: 5 },
        });
        expect(db.$queryRaw).toHaveBeenCalledTimes(1);
        expect(db.user.count).not.toHaveBeenCalled();
        expect(db.auditLog.findFirst).not.toHaveBeenCalled();
      },
    );

    it('uses metadata-only pulls, downloads missing files, and avoids an immediate duplicate pull', async () => {
      backup.findMissingFileKeys.mockResolvedValue(['documents/a b.pdf']);
      (global.fetch as jest.Mock)
        .mockResolvedValueOnce(jsonResponse({ id: 12 }, 201))
        .mockResolvedValueOnce(binaryResponse())
        .mockResolvedValueOnce(binaryResponse())
        .mockResolvedValueOnce(
          jsonResponse({
            latestMutationAt: null,
            counts: {
              auditLogs: 0,
              payments: 0,
              clients: 0,
              loans: 0,
              users: 0,
              cashMovements: 0,
              payrollEntries: 0,
              investors: 0,
              investorInvestments: 0,
              investorPayments: 0,
              loanRequests: 0,
            },
          }),
        );
      await service.tryOnlineWriteThrough({ method: 'POST', path: '/api/v1/clients', body: {} });
      await new Promise<void>((resolve) => setImmediate(resolve));
      expect((global.fetch as jest.Mock).mock.calls[1][0]).toBe(
        'https://cloud.example/api/v1/backup/export?includeFiles=false',
      );
      expect((global.fetch as jest.Mock).mock.calls[2][0]).toBe(
        'https://cloud.example/api/v1/backup/file?key=documents%2Fa%20b.pdf',
      );
      expect(storage.put).toHaveBeenCalledWith('documents/a b.pdf', Buffer.from('backup-content'));
      await service.syncNow();
      expect(backup.restoreArchive).toHaveBeenCalledTimes(1);
      expect(global.fetch).toHaveBeenCalledTimes(4);
    });

    it('continues a database pull when an individual missing file fails', async () => {
      backup.findMissingFileKeys.mockResolvedValue(['documents/missing', 'documents/present']);
      (global.fetch as jest.Mock)
        .mockResolvedValueOnce(jsonResponse({ id: 12 }, 201))
        .mockResolvedValueOnce(binaryResponse())
        .mockResolvedValueOnce(jsonResponse({ error: 'Missing' }, 404))
        .mockResolvedValueOnce(binaryResponse());
      await expect(
        service.tryOnlineWriteThrough({ method: 'POST', path: '/clients' }),
      ).resolves.toMatchObject({ handled: true });
      await new Promise<void>((resolve) => setImmediate(resolve));
      expect(storage.put).toHaveBeenCalledTimes(1);
      expect(storage.put).toHaveBeenCalledWith('documents/present', expect.any(Buffer));
    });

    it.each([
      ['latest_loan', '2026-01-01', '2026-01-05T12:00:00.000Z'],
      ['latest_task', null, '2026-01-06T08:30:00.000Z'],
      ['latest_cash', '2026-01-02', '2026-01-07T15:45:00.000Z'],
      ['latest_investor_movement', null, '2026-01-08T15:45:00.000Z'],
    ])(
      'detects %s mutations in getHead even when latest_audit is null or older',
      async (column, audit, expected) => {
        db.$queryRaw.mockResolvedValue([
          {
            users: 1,
            clients: 2,
            loans: 3,
            payments: 4,
            audit_logs: 5,
            latest_audit: audit ? new Date(audit) : null,
            latest_settings: null,
            [column]: new Date(expected),
          },
        ]);
        await expect(service.getHead({ bypassCache: true })).resolves.toMatchObject({
          latestMutationAt: expected,
          counts: { users: 1, clients: 2, loans: 3, payments: 4, auditLogs: 5 },
        });
      },
    );

    it('coalesces concurrent syncNow calls so callers await the active pull and get fresh lastSyncedAt', async () => {
      let currentConfig: Omit<typeof config, 'lastSyncedAt' | 'lastError'> & {
        lastSyncedAt: Date | null;
        lastError: string | null;
      } = { ...config };
      let savedSyncedAt: Date | null = null;
      db.desktopSyncConfig.findUnique.mockImplementation(() =>
        Promise.resolve({ ...currentConfig }),
      );
      db.desktopSyncConfig.update.mockImplementation(
        ({ data }: { data: { lastSyncedAt?: Date; lastError?: string | null } }) => {
          if (data.lastSyncedAt) savedSyncedAt = data.lastSyncedAt;
          currentConfig = { ...currentConfig, ...data };
          return Promise.resolve({ ...currentConfig });
        },
      );

      let resolveHead!: (value: unknown) => void;
      const pendingHead = new Promise((resolve) => {
        resolveHead = resolve;
      });
      (global.fetch as jest.Mock)
        .mockReturnValueOnce(pendingHead)
        .mockResolvedValueOnce(binaryResponse());

      backup.restoreArchive.mockResolvedValue({ restoredCounts: { clients: 1 }, restoredFiles: 0 });

      const firstPromise = service.syncNow();
      const secondPromise = service.syncNow();
      expect(secondPromise).toBe(firstPromise);

      resolveHead({
        ...jsonResponse({
          success: true,
          data: {
            serverTime: '2026-05-01T12:34:56.000Z',
            latestMutationAt: '2026-05-01T12:34:56.000Z',
            counts: { users: 1, clients: 1, loans: 0, payments: 0, auditLogs: 1 },
          },
        }),
        headers: new Headers({ etag: '"fresh-etag"' }),
      });

      const [first, second] = await Promise.all([firstPromise, secondPromise]);
      expect(savedSyncedAt).toBeInstanceOf(Date);
      expect(first.lastSyncedAt).toBe(savedSyncedAt!.toISOString());
      expect(second.lastSyncedAt).toBe(savedSyncedAt!.toISOString());
      expect(first.syncing).toBe(false);
      expect(second.syncing).toBe(false);
      expect(backup.restoreArchive).toHaveBeenCalledTimes(1);
    });

    it('polls fast when active, slowly when idle, and backs off offline up to twenty seconds', async () => {
      service.markClientActive(100_000);
      expect(service.getNextPollDelayMs(130_000)).toBe(1000);
      expect(service.getNextPollDelayMs(130_001)).toBe(6000);
      (global.fetch as jest.Mock).mockRejectedValue(new Error('offline'));
      await service.tryOnlineWriteThrough({ method: 'POST', path: '/clients' });
      expect(service.getNextPollDelayMs()).toBe(2000);
      for (const expected of [4000, 8000, 16000, 20000, 20000]) {
        await service.syncNow();
        expect(service.getNextPollDelayMs()).toBe(expected);
      }
    });

    it('reschedules an idle timer on activity and stops scheduling after destruction', async () => {
      jest.useFakeTimers();
      try {
        await service.getStatus();
        const internals = service as unknown as { scheduleNextPoll(): void; lastActiveAt: number };
        internals.lastActiveAt = Date.now() - 30_001;
        const poll = jest.spyOn(service, 'syncNow').mockResolvedValue({} as never);
        internals.scheduleNextPoll();
        service.markClientActive();
        await jest.advanceTimersByTimeAsync(1500);
        expect(poll).toHaveBeenCalledTimes(1);
        service.onModuleDestroy();
        await jest.advanceTimersByTimeAsync(30000);
        expect(poll).toHaveBeenCalledTimes(1);
      } finally {
        service.onModuleDestroy();
        jest.useRealTimers();
      }
    });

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

    it('counts downloaded missing files when linking and uses a metadata-only export', async () => {
      backup.findMissingFileKeys.mockResolvedValue(['documents/link.pdf']);
      (global.fetch as jest.Mock)
        .mockResolvedValueOnce(jsonResponse({ accessToken: 'a', refreshToken: 'r' }))
        .mockResolvedValueOnce(binaryResponse())
        .mockResolvedValueOnce(binaryResponse());
      await expect(service.linkCloud(dto, true)).resolves.toMatchObject({ restoredFiles: 1 });
      expect((global.fetch as jest.Mock).mock.calls[1][0]).toBe(
        'https://cloud.example/api/v1/backup/export?includeFiles=false',
      );
      expect(storage.put).toHaveBeenCalledWith('documents/link.pdf', Buffer.from('backup-content'));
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
          queryString: 'foo=bar',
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
      db.desktopSyncOutbox.groupBy.mockResolvedValue([{ status: 'CONFLICT', _count: { _all: 1 } }]);
      (global.fetch as jest.Mock)
        .mockResolvedValueOnce(jsonResponse({ id: 91 }, 201))
        .mockResolvedValueOnce(jsonResponse({ id: 'loan-remote' }, 201))
        .mockResolvedValueOnce(jsonResponse({ error: 'Cobro duplicado' }, 409));

      const status = await service.syncNow();

      expect(status.conflictCount).toBe(1);
      expect(global.fetch).toHaveBeenCalledTimes(3);
      expect((global.fetch as jest.Mock).mock.calls[0][0]).toBe(
        'https://cloud.example/api/v1/clients?foo=bar',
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

    it('groups status counts once and reuses that status for an idle sync without a pull', async () => {
      db.desktopSyncOutbox.groupBy.mockResolvedValue([
        { status: 'PENDING', _count: { _all: 2 } },
        { status: 'SYNCING', _count: { _all: 1 } },
        { status: 'CONFLICT', _count: { _all: 1 } },
        { status: 'FAILED', _count: { _all: 3 } },
      ]);

      await expect(service.syncNow()).resolves.toMatchObject({
        pendingCount: 3,
        conflictCount: 1,
        failedCount: 3,
      });
      expect(db.desktopSyncOutbox.groupBy).toHaveBeenCalledTimes(1);
      expect(db.desktopSyncOutbox.groupBy).toHaveBeenCalledWith({
        by: ['status'],
        where: { status: { in: ['PENDING', 'SYNCING', 'CONFLICT', 'FAILED'] } },
        _count: { _all: true },
      });
      expect(global.fetch).not.toHaveBeenCalled();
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

    it('wraps short-circuited desktop write-through responses in { success, data } without double-wrapping local responses', async () => {
      process.env.IWM_DESKTOP = 'true';
      await service.getStatus();
      jest.spyOn(service, 'tryOnlineWriteThrough').mockImplementation((input) => {
        if (input.path.includes('/clients')) {
          return Promise.resolve({ handled: true, payload: { id: 42, firstName: 'Ana' } });
        }
        return Promise.resolve({ handled: false, shouldQueueLocally: false });
      });

      @Controller('api/v1')
      class TestSyncHttpController {
        @Post('clients')
        createClient() {
          return { id: 1, firstName: 'LocalFallback' };
        }

        @Post('local-only')
        localOnly() {
          return { id: 7, name: 'Direct' };
        }
      }

      @Module({
        controllers: [TestSyncHttpController],
        providers: [
          { provide: DesktopSyncService, useValue: service },
          { provide: FileStorageService, useValue: storage },
          { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
          { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
          { provide: APP_INTERCEPTOR, useClass: DesktopSyncInterceptor },
        ],
      })
      class TestSyncHttpModule {}

      const app = await NestFactory.create(TestSyncHttpModule, { logger: false });
      app.useGlobalInterceptors(new ResponseInterceptor());
      await app.listen(0, '127.0.0.1');
      try {
        const server = app.getHttpServer() as { address: () => { port: number } };
        const address = server.address();
        const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
        const proxied = await originalFetch(`${baseUrl}/clients`, { method: 'POST' });
        expect(proxied.status).toBe(201);
        expect(await proxied.json()).toEqual({
          success: true,
          data: { id: 42, firstName: 'Ana' },
        });

        const local = await originalFetch(`${baseUrl}/local-only`, { method: 'POST' });
        expect(local.status).toBe(201);
        expect(await local.json()).toEqual({
          success: true,
          data: { id: 7, name: 'Direct' },
        });
      } finally {
        await app.close();
      }
    });

    it('serializes concurrent cloud snapshot restores so write-through and polling never overlap', async () => {
      backup.findMissingFileKeys.mockResolvedValue([]);
      let activeRestores = 0;
      let maxConcurrentRestores = 0;
      backup.restoreArchive.mockImplementation(async () => {
        activeRestores += 1;
        maxConcurrentRestores = Math.max(maxConcurrentRestores, activeRestores);
        await new Promise((resolve) => setTimeout(resolve, 25));
        activeRestores -= 1;
        return { restoredCounts: {}, restoredFiles: 0 };
      });
      (global.fetch as jest.Mock)
        .mockResolvedValueOnce(jsonResponse({ success: true, data: { id: 101 } }, 201))
        .mockResolvedValueOnce(jsonResponse({ success: true, data: { id: 102 } }, 201))
        .mockResolvedValueOnce(binaryResponse())
        .mockResolvedValueOnce(binaryResponse());

      const [first, second] = await Promise.all([
        service.tryOnlineWriteThrough({ method: 'POST', path: '/api/v1/clients', body: {} }),
        service.tryOnlineWriteThrough({ method: 'POST', path: '/api/v1/clients', body: {} }),
      ]);

      expect(first).toEqual({ handled: true, payload: { id: 101 } });
      expect(second).toEqual({ handled: true, payload: { id: 102 } });
      expect(backup.restoreArchive).toHaveBeenCalledTimes(2);
      expect(maxConcurrentRestores).toBe(1);
    });

    it('caches remote 404 file keys so subsequent syncs stop re-requesting missing files', async () => {
      backup.findMissingFileKeys.mockResolvedValue(['missing-photo.webp']);
      (global.fetch as jest.Mock)
        .mockResolvedValueOnce(jsonResponse({ success: true, data: { id: 11 } }, 201))
        .mockResolvedValueOnce(binaryResponse())
        .mockResolvedValueOnce(jsonResponse({ error: 'Archivo no encontrado' }, 404))
        .mockResolvedValueOnce(jsonResponse({ success: true, data: { id: 12 } }, 201))
        .mockResolvedValueOnce(binaryResponse());

      await service.tryOnlineWriteThrough({ method: 'POST', path: '/api/v1/clients', body: {} });
      await new Promise<void>((resolve) => setImmediate(resolve));
      await service.tryOnlineWriteThrough({ method: 'POST', path: '/api/v1/clients', body: {} });
      await new Promise<void>((resolve) => setImmediate(resolve));

      const fileDownloads = (global.fetch as jest.Mock).mock.calls.filter(([url]: [string]) =>
        url.includes('/backup/file?key=missing-photo.webp'),
      );
      expect(fileDownloads).toHaveLength(1);
    });

    it('skips loading desktop sync config during onModuleInit outside desktop runtime', async () => {
      process.env.IWM_DESKTOP = 'false';
      const originalNodeEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      db.desktopSyncConfig.findUnique.mockClear();
      try {
        await service.onModuleInit();
        expect(db.desktopSyncConfig.findUnique).not.toHaveBeenCalled();
      } finally {
        process.env.NODE_ENV = originalNodeEnv;
        service.onModuleDestroy();
      }
    });
  });
});
