import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Prisma, prisma } from '@inversiones/database';
import type { Request, Response } from 'express';
import { from, map, Observable, of, switchMap, tap } from 'rxjs';
import { invalidateSyncHeadCache } from './desktop-sync.service';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const NON_MUTATING_POST_PATH = /\/(?:auth\/(?:login|refresh|logout)|reveal-pin)$/i;
const SENSITIVE_IDEMPOTENCY_PATH = /\/(?:reveal-pin|card-pin-vault)$/i;
const MIN_KEY_LENGTH = 16;
const MAX_KEY_LENGTH = 128;

type IdempotencyRequest = Request & { user?: { id?: string } };

function readIdempotencyKey(request: IdempotencyRequest): string | null {
  const header = request.headers['x-idempotency-key'];
  const key = Array.isArray(header) ? header[0] : header;
  if (typeof key !== 'string') return null;
  const trimmed = key.trim();
  return trimmed.length >= MIN_KEY_LENGTH && trimmed.length <= MAX_KEY_LENGTH ? trimmed : null;
}

function pathOnly(url: string): string {
  const index = url.indexOf('?');
  return (index === -1 ? url : url.slice(0, index)).replace(/\/+$/, '') || '/';
}

function asInputJsonValue(payload: unknown): Prisma.InputJsonValue {
  try {
    return JSON.parse(JSON.stringify(payload ?? null)) as Prisma.InputJsonValue;
  } catch {
    return null as unknown as Prisma.InputJsonValue;
  }
}

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<IdempotencyRequest>();
    const response = http.getResponse<Response>();
    const method = (request.method ?? '').toUpperCase();
    const key = readIdempotencyKey(request);
    const userId = request.user?.id;

    const path = pathOnly(request.originalUrl ?? request.url ?? '');
    if (!MUTATING_METHODS.has(method)) return next.handle();
    if (method === 'POST' && NON_MUTATING_POST_PATH.test(path)) {
      return next.handle();
    }
    if (!key || !userId) {
      return next.handle().pipe(tap(() => invalidateSyncHeadCache()));
    }

    if (SENSITIVE_IDEMPOTENCY_PATH.test(path)) {
      return next.handle().pipe(tap(() => invalidateSyncHeadCache()));
    }

    return from(this.findRecord(key)).pipe(
      switchMap((record) => {
        if (
          record &&
          record.userId === userId &&
          record.method === method &&
          record.path === path
        ) {
          response.status(record.statusCode);
          return of(record.responseBody as unknown);
        }

        return next.handle().pipe(
          switchMap((payload: unknown) => {
            const statusCode = response.statusCode;
            if (statusCode < 200 || statusCode >= 300) return of(payload);
            invalidateSyncHeadCache();
            return from(this.persist(key, method, path, userId, statusCode, payload)).pipe(
              map(() => payload),
            );
          }),
        );
      }),
    );
  }

  private async findRecord(key: string) {
    try {
      return await prisma.syncIdempotencyKey.findUnique({ where: { key } });
    } catch {
      return null;
    }
  }

  private async persist(
    key: string,
    method: string,
    path: string,
    userId: string,
    statusCode: number,
    payload: unknown,
  ) {
    try {
      await prisma.syncIdempotencyKey.create({
        data: {
          key,
          method,
          path,
          userId,
          statusCode,
          responseBody: asInputJsonValue(payload),
        },
      });
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      if (code !== 'P2002') return;
    }
  }
}
