import { CallHandler, ExecutionContext, Injectable, NestInterceptor, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import { from, map, Observable, of, switchMap } from 'rxjs';
import { FileStorageService } from '../../common/storage/file-storage.service';
import { DesktopSyncService, SyncFilePart } from './desktop-sync.service';

interface UploadedFileLike {
  buffer: Buffer;
  fieldname?: string;
  originalname?: string;
  mimetype?: string;
}

type SyncRequest = Request & {
  user?: { id?: string };
  file?: UploadedFileLike;
  files?: UploadedFileLike[] | Record<string, UploadedFileLike[]>;
};

function readIdempotencyKey(request: SyncRequest): string {
  const header = request.headers['x-idempotency-key'];
  const value = Array.isArray(header) ? header[0] : header;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length >= 16 && trimmed.length <= 128) return trimmed;
  }
  return randomUUID();
}

function queryOnly(url: string): string {
  const index = url.indexOf('?');
  return index === -1 ? '' : url.slice(index + 1);
}

function safeStorageName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'file';
  const safe = base.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+$/, 'file');
  return safe.slice(0, 180) || 'file';
}

function findUploadedFile(request: SyncRequest): UploadedFileLike | undefined {
  if (request.file?.buffer) return request.file;
  const files = request.files;
  if (!files) return undefined;
  if (Array.isArray(files)) return files.find((entry) => Boolean(entry?.buffer));
  for (const entries of Object.values(files)) {
    const found = entries?.find((entry) => Boolean(entry?.buffer));
    if (found) return found;
  }
  return undefined;
}

function toSyncFile(uploaded: UploadedFileLike): SyncFilePart {
  return {
    buffer: uploaded.buffer,
    fieldName: uploaded.fieldname ?? 'file',
    originalName: uploaded.originalname ?? 'file',
    mimeType: uploaded.mimetype ?? 'application/octet-stream',
  };
}

function payloadEntityId(payload: unknown): string | null {
  const value =
    typeof payload === 'object' && payload !== null && 'data' in payload
      ? (payload as { data?: unknown }).data
      : payload;
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  const candidate = record.id ?? record.clientId ?? record.loanNumber ?? record.receiptNumber;
  return typeof candidate === 'string' || typeof candidate === 'number' ? String(candidate) : null;
}

@Injectable()
export class DesktopSyncInterceptor implements NestInterceptor {
  private readonly logger = new Logger(DesktopSyncInterceptor.name);

  constructor(
    private readonly desktopSync: DesktopSyncService,
    private readonly storage: FileStorageService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<SyncRequest>();
    if (
      process.env.IWM_DESKTOP !== 'true' ||
      !this.desktopSync.shouldProxyMutation(
        request.originalUrl ?? request.url ?? '',
        request.method,
      )
    ) {
      return next.handle();
    }

    const idempotencyKey = readIdempotencyKey(request);
    const header = request.headers['content-type'] as string | string[] | undefined;
    const contentType = Array.isArray(header) ? header[0] : header;
    const uploaded = findUploadedFile(request);
    const file = uploaded ? toSyncFile(uploaded) : undefined;
    const path = request.originalUrl ?? request.url ?? '';
    const input = {
      method: request.method,
      path,
      queryString: queryOnly(path),
      body: request.body as unknown,
      contentType,
      file,
      idempotencyKey,
    };

    return from(this.desktopSync.tryOnlineWriteThrough(input)).pipe(
      switchMap((result) => {
        if (result.handled) return of(result.payload);
        if (!result.shouldQueueLocally) return next.handle();

        return next
          .handle()
          .pipe(
            switchMap((payload: unknown) =>
              from(this.enqueueLocally(input, file, idempotencyKey, payload)).pipe(
                map(() => payload),
              ),
            ),
          );
      }),
    );
  }

  private async enqueueLocally(
    input: {
      method: string;
      path: string;
      queryString: string;
      body: unknown;
      contentType?: string;
      file?: SyncFilePart;
    },
    file: SyncFilePart | undefined,
    idempotencyKey: string,
    payload: unknown,
  ) {
    let fileStorageKey: string | null = null;
    if (file) {
      fileStorageKey = `sync-outbox/${idempotencyKey}/${safeStorageName(file.originalName)}`;
      await this.storage.put(fileStorageKey, file.buffer, file.mimeType);
    }

    try {
      await this.desktopSync.enqueueLocalOutbox({
        ...input,
        idempotencyKey,
        fileStorageKey,
        localEntityId: payloadEntityId(payload),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`No se pudo encolar la mutación local: ${message}`);
    }
  }
}
