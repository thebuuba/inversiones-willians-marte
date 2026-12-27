import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma, prisma } from '@inversiones/database';
import { createHash, randomUUID } from 'node:crypto';
import { FileStorageService } from '../../common/storage/file-storage.service';
import { invalidateReadCaches } from '../../common/read-cache';
import { BackupService } from '../backup/backup.service';
import { LinkCloudDto } from './dto/link-cloud.dto';
import {
  EntityIdMap,
  inferEntityTypeFromPath,
  remapBodyIds,
  remapPathIds,
} from './sync-id-remapper';

export const DEFAULT_CLOUD_API_URL =
  'https://inversiones-willians-marte-api-staging.natanaelpena1202.workers.dev/api/v1';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const BLOCKED_PATH_PREFIXES = new Set(['sync', 'auth', 'setup', 'backup']);
const FAST_POLL_INTERVAL_MS = 1_500;
const INITIAL_BOOT_POLL_DELAY_MS = 1_500;
const IDLE_POLL_INTERVAL_MS = 10_000;
const ACTIVE_WINDOW_MS = 30_000;
const MAX_OFFLINE_BACKOFF_MS = 20_000;
const REQUEST_TIMEOUT_MS = 30_000;
const SYNC_BATCH_SIZE = 200;
const MAX_ERROR_LENGTH = 500;

type SyncConfig = NonNullable<Awaited<ReturnType<typeof prisma.desktopSyncConfig.findUnique>>>;

interface HeadRow {
  users: number;
  clients: number;
  loans: number;
  payments: number;
  audit_logs: number;
  latest_audit?: Date | string | null;
  latest_settings?: Date | string | null;
  latest_client?: Date | string | null;
  latest_loan?: Date | string | null;
  latest_payment?: Date | string | null;
  latest_investor?: Date | string | null;
  latest_investment?: Date | string | null;
  latest_investor_payment?: Date | string | null;
  latest_cash?: Date | string | null;
  latest_task?: Date | string | null;
  latest_document?: Date | string | null;
  latest_request?: Date | string | null;
  latest_interaction?: Date | string | null;
  latest_payroll?: Date | string | null;
  latest_card?: Date | string | null;
  latest_cash_account?: Date | string | null;
  latest_cash_session?: Date | string | null;
  latest_loan_collateral?: Date | string | null;
}

export interface CloudHead {
  serverTime: string;
  latestMutationAt: string | null;
  counts: Record<string, number>;
}

const HEAD_CACHE_TTL_MS = 500;
let cachedHead: { head: CloudHead; etag: string; expiresAt: number } | null = null;

export function invalidateSyncHeadCache() {
  cachedHead = null;
  invalidateReadCaches();
}

export function computeHeadEtag(head: CloudHead): string {
  return `"${createHash('sha1').update(headSignature(head)).digest('base64url')}"`;
}

export interface SyncStatusResponse {
  desktopMode: boolean;
  linked: boolean;
  cloudApiUrl: string | null;
  cloudUsername: string | null;
  online: boolean;
  syncing: boolean;
  pendingCount: number;
  conflictCount: number;
  failedCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
}

export interface SyncFilePart {
  buffer: Buffer;
  fieldName: string;
  originalName: string;
  mimeType: string;
}

export interface ProxyMutationInput {
  method: string;
  path: string;
  queryString?: string;
  body?: unknown;
  contentType?: string;
  file?: SyncFilePart;
  idempotencyKey?: string;
}

export interface ProxyMutationResult {
  handled: boolean;
  payload?: unknown;
  shouldQueueLocally?: boolean;
}

export interface EnqueueOutboxInput extends ProxyMutationInput {
  localEntityType?: string | null;
  localEntityId?: string | null;
  fileStorageKey?: string | null;
}

class CloudRequestError extends Error {
  constructor(
    readonly status: number | null,
    readonly offlineCompatible: boolean,
    message: string,
  ) {
    super(message);
    this.name = 'CloudRequestError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function unwrapPayload(value: unknown): unknown {
  if (isRecord(value) && 'success' in value && 'data' in value) return value.data;
  return value;
}

function apiBaseUrl(url: string): string {
  const normalized = url.trim().replace(/\/+$/, '');
  return normalized.endsWith('/api/v1') ? normalized : `${normalized}/api/v1`;
}

function localPath(path: string): string {
  const pathname = path.split('?')[0] ?? '';
  return pathname.replace(/^\/api\/v1(?=\/|$)/, '');
}

function localPathWithQuery(path: string): string {
  const index = path.indexOf('?');
  return index === -1 ? localPath(path) : `${localPath(path.slice(0, index))}${path.slice(index)}`;
}

function pathOnly(url: string): string {
  const index = url.indexOf('?');
  return (index === -1 ? url : url.slice(0, index)).replace(/\/+$/, '') || '/';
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

function asInputJsonValue(value: unknown): Prisma.InputJsonValue {
  try {
    return JSON.parse(JSON.stringify(value ?? null)) as Prisma.InputJsonValue;
  } catch {
    return null as unknown as Prisma.InputJsonValue;
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function errorMessageFrom(payload: unknown): string | null {
  const value = unwrapPayload(payload);
  if (!isRecord(value)) return typeof value === 'string' ? value.slice(0, 300) : null;
  const message = value.error ?? value.message;
  if (typeof message === 'string') return message.slice(0, 300);
  if (Array.isArray(message)) {
    return message
      .filter((entry): entry is string => typeof entry === 'string')
      .join(', ')
      .slice(0, 300);
  }
  return null;
}

function extractRemoteId(payload: unknown): string | null {
  const value = unwrapPayload(payload);
  if (!isRecord(value)) return null;
  for (const key of ['id', 'clientId', 'loanNumber', 'receiptNumber']) {
    const candidate = value[key];
    if (typeof candidate === 'string' || typeof candidate === 'number') return String(candidate);
  }
  return null;
}

function recordIdMapping(
  idMap: EntityIdMap,
  entityType: string | null | undefined,
  localId: string | null | undefined,
  remoteId: string | null | undefined,
) {
  if (!entityType || !localId || !remoteId) return;
  idMap[entityType] = { ...(idMap[entityType] ?? {}), [String(localId)]: String(remoteId) };
}

function headSignature(head: CloudHead): string {
  const counts = Object.fromEntries(
    Object.keys(head.counts)
      .sort()
      .map((key) => [key, head.counts[key]]),
  );
  return `${head.latestMutationAt ?? ''}|${JSON.stringify(counts)}`;
}

function getTokenExpiry(token: string): Date {
  try {
    const [, encodedPayload] = token.split('.');
    if (encodedPayload) {
      const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as {
        exp?: number;
      };
      if (typeof payload.exp === 'number') return new Date(payload.exp * 1000);
    }
  } catch {
    return new Date(Date.now() + 15 * 60_000);
  }
  return new Date(Date.now() + 15 * 60_000);
}

function toHttpException(error: unknown): HttpException {
  if (error instanceof CloudRequestError) {
    const status = error.status ?? 502;
    return new HttpException(error.message, status >= 400 && status < 600 ? status : 502);
  }
  return new HttpException('No se pudo completar la sincronización con la nube', 500);
}

@Injectable()
export class DesktopSyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DesktopSyncService.name);
  private config: SyncConfig | null | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private lastActiveAt = Date.now();
  private consecutiveFailures = 0;
  private destroyed = false;
  private scheduledDelayMs: number | undefined;
  private syncing = false;
  private online = true;
  private lastHeadSignature: string | undefined;
  private initialBootPollPending = false;
  private lastCloudEtag: string | null = null;
  private downloadingFiles = false;
  private pullInFlight: Promise<void> | null = null;
  private syncInFlight: Promise<SyncStatusResponse> | null = null;
  private readonly missingRemoteFileKeys = new Set<string>();

  constructor(
    private readonly backup: BackupService,
    private readonly storage: FileStorageService,
  ) {}

  async onModuleInit() {
    this.destroyed = false;
    this.lastActiveAt = Date.now();
    if (process.env.IWM_DESKTOP !== 'true' || process.env.NODE_ENV === 'test') return;
    await this.loadConfig();

    this.initialBootPollPending = true;
    setImmediate(() => {
      if (this.destroyed || !this.isLinked(this.config)) return;
      void this.getHead({ bypassCache: true })
        .then((head) => {
          if (!this.destroyed) this.lastHeadSignature = headSignature(head);
        })
        .catch((error: unknown) => {
          this.logger.warn(`No se pudo consultar la cabecera local: ${messageOf(error)}`);
        });
    });
    this.scheduleNextPoll(INITIAL_BOOT_POLL_DELAY_MS);
  }

  onModuleDestroy() {
    this.destroyed = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    this.scheduledDelayMs = undefined;
  }

  getNextPollDelayMs(now = Date.now()): number {
    if (!this.online) {
      return Math.min(
        FAST_POLL_INTERVAL_MS * 2 ** Math.min(this.consecutiveFailures, 4),
        MAX_OFFLINE_BACKOFF_MS,
      );
    }
    return now - this.lastActiveAt <= ACTIVE_WINDOW_MS
      ? FAST_POLL_INTERVAL_MS
      : IDLE_POLL_INTERVAL_MS;
  }

  markClientActive(now = Date.now()) {
    this.lastActiveAt = now;
    if (
      !this.destroyed &&
      !this.initialBootPollPending &&
      this.online &&
      this.isLinked(this.config) &&
      this.scheduledDelayMs !== undefined &&
      this.scheduledDelayMs > FAST_POLL_INTERVAL_MS
    ) {
      this.scheduleNextPoll();
    }
  }

  private scheduleNextPoll(delay = this.getNextPollDelayMs()) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    this.scheduledDelayMs = undefined;
    if (this.destroyed) return;
    this.scheduledDelayMs = delay;
    this.timer = setTimeout(() => {
      this.initialBootPollPending = false;
      this.timer = undefined;
      this.scheduledDelayMs = undefined;
      void this.runScheduledPoll();
    }, delay);
    this.timer.unref?.();
  }

  private async runScheduledPoll() {
    try {
      await this.syncNow();
    } catch (error) {
      this.logger.error(`Ciclo de sincronización fallido: ${messageOf(error)}`);
    } finally {
      if (!this.destroyed) this.scheduleNextPoll();
    }
  }

  async getHead(options?: { bypassCache?: boolean }): Promise<CloudHead> {
    if (!options?.bypassCache && cachedHead && Date.now() < cachedHead.expiresAt) {
      return cachedHead.head;
    }
    const [row] = await prisma.$queryRaw<HeadRow[]>`
      SELECT
        (SELECT COUNT(*)::int FROM users) AS users,
        (SELECT COUNT(*)::int FROM clients) AS clients,
        (SELECT COUNT(*)::int FROM loans) AS loans,
        (SELECT COUNT(*)::int FROM payments) AS payments,
        (SELECT COUNT(*)::int FROM audit_logs) AS audit_logs,
        (SELECT MAX(created_at) FROM audit_logs) AS latest_audit,
        (SELECT MAX(updated_at) FROM system_settings) AS latest_settings,
        (SELECT MAX(updated_at) FROM clients) AS latest_client,
        (SELECT MAX(updated_at) FROM loans) AS latest_loan,
        (SELECT MAX(created_at) FROM payments) AS latest_payment,
        (SELECT MAX(updated_at) FROM investors) AS latest_investor,
        (SELECT MAX(updated_at) FROM investor_investments) AS latest_investment,
        (SELECT MAX(created_at) FROM investor_payments) AS latest_investor_payment,
        (SELECT MAX(created_at) FROM cash_movements) AS latest_cash,
        (SELECT MAX(updated_at) FROM tasks) AS latest_task,
        (SELECT MAX(updated_at) FROM documents) AS latest_document,
        (SELECT MAX(updated_at) FROM loan_requests) AS latest_request,
        (SELECT MAX(created_at) FROM collection_interactions) AS latest_interaction,
        (SELECT MAX(updated_at) FROM payroll_entries) AS latest_payroll,
        (SELECT MAX(updated_at) FROM client_cards) AS latest_card,
        (SELECT MAX(updated_at) FROM cash_accounts) AS latest_cash_account,
        (SELECT MAX(opened_at) FROM cash_sessions) AS latest_cash_session,
        (SELECT MAX(created_at) FROM loan_collaterals) AS latest_loan_collateral
    `;
    const timestamps = [
      row?.latest_audit,
      row?.latest_settings,
      row?.latest_client,
      row?.latest_loan,
      row?.latest_payment,
      row?.latest_investor,
      row?.latest_investment,
      row?.latest_investor_payment,
      row?.latest_cash,
      row?.latest_task,
      row?.latest_document,
      row?.latest_request,
      row?.latest_interaction,
      row?.latest_payroll,
      row?.latest_card,
      row?.latest_cash_account,
      row?.latest_cash_session,
      row?.latest_loan_collateral,
    ]
      .filter((value): value is Date | string => value != null)
      .map((value) => new Date(value).toISOString())
      .sort();
    const head: CloudHead = {
      serverTime: new Date().toISOString(),
      latestMutationAt: timestamps.at(-1) ?? null,
      counts: {
        users: Number(row?.users ?? 0),
        clients: Number(row?.clients ?? 0),
        loans: Number(row?.loans ?? 0),
        payments: Number(row?.payments ?? 0),
        auditLogs: Number(row?.audit_logs ?? 0),
      },
    };
    cachedHead = { head, etag: computeHeadEtag(head), expiresAt: Date.now() + HEAD_CACHE_TTL_MS };
    return head;
  }

  async getHeadWithEtag(options?: {
    bypassCache?: boolean;
  }): Promise<{ head: CloudHead; etag: string }> {
    const head = await this.getHead(options);
    return { head, etag: cachedHead?.head === head ? cachedHead.etag : computeHeadEtag(head) };
  }

  private async fetchCloudHead(config: SyncConfig): Promise<CloudHead | null> {
    try {
      const response = await this.requestCloud(
        '/sync/head',
        {
          method: 'GET',
          headers: this.lastCloudEtag ? { 'if-none-match': this.lastCloudEtag } : undefined,
        },
        config,
        true,
        { allowNotModified: true },
      );
      if (response.status === 304) {
        this.online = true;
        return null;
      }
      const payload = unwrapPayload(await this.parseResponse(response));
      if (!isRecord(payload)) {
        throw new CloudRequestError(502, true, 'Respuesta inválida en /sync/head');
      }
      const etag = response.headers?.get?.('etag') ?? null;
      if (etag) this.lastCloudEtag = etag;
      const countsValue = payload.counts;
      const counts: Record<string, number> = {};
      if (isRecord(countsValue)) {
        for (const [key, value] of Object.entries(countsValue)) {
          if (typeof value === 'number') counts[key] = value;
        }
      }
      this.online = true;
      return {
        serverTime:
          typeof payload.serverTime === 'string' ? payload.serverTime : new Date().toISOString(),
        latestMutationAt:
          typeof payload.latestMutationAt === 'string' ? payload.latestMutationAt : null,
        counts,
      };
    } catch (error) {
      this.online = false;
      throw error;
    }
  }

  async getStatus(): Promise<SyncStatusResponse> {
    const [config, statusCounts] = await Promise.all([
      this.loadConfig(),
      prisma.desktopSyncOutbox.groupBy({
        by: ['status'],
        where: { status: { in: ['PENDING', 'SYNCING', 'CONFLICT', 'FAILED'] } },
        _count: { _all: true },
      }),
    ]);
    const countByStatus = new Map(statusCounts.map((row) => [row.status, Number(row._count._all)]));
    const pendingCount = (countByStatus.get('PENDING') ?? 0) + (countByStatus.get('SYNCING') ?? 0);
    const conflictCount = countByStatus.get('CONFLICT') ?? 0;
    const failedCount = countByStatus.get('FAILED') ?? 0;

    return {
      desktopMode: process.env.IWM_DESKTOP === 'true',
      linked: this.isLinked(config),
      cloudApiUrl: config?.cloudApiUrl ?? null,
      cloudUsername: config?.cloudUsername ?? null,
      online: this.online,
      syncing: this.syncing,
      pendingCount,
      conflictCount,
      failedCount,
      lastSyncedAt: config?.lastSyncedAt?.toISOString() ?? null,
      lastError: config?.lastError ?? null,
    };
  }

  async getOutbox() {
    const items = await prisma.desktopSyncOutbox.findMany({
      where: { status: { in: ['PENDING', 'SYNCING', 'CONFLICT', 'FAILED'] } },
      orderBy: { createdAt: 'asc' },
      take: SYNC_BATCH_SIZE,
    });

    return items.map((item) => ({
      ...item,
      summary: `${item.method} ${item.path}${item.queryString ? `?${item.queryString}` : ''}`,
    }));
  }

  async linkCloud(dto: LinkCloudDto, isAdmin: boolean, options?: { backgroundFiles?: boolean }) {
    this.lastCloudEtag = null;
    this.missingRemoteFileKeys.clear();
    const userCount = await prisma.user.count();
    if (userCount > 0 && !isAdmin) {
      throw new ForbiddenException('Solo un administrador puede conectar la nube');
    }

    const cloudApiUrl = apiBaseUrl(dto.cloudApiUrl);
    const username = dto.username.trim();
    let loginResponse: Response;
    try {
      loginResponse = await fetch(`${cloudApiUrl}/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ username, password: dto.password }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new ServiceUnavailableException(
        'No pudimos conectarnos con el servidor en la nube. Verifica tu conexión a internet.',
      );
    }
    const loginPayload = unwrapPayload(await this.parseResponse(loginResponse));
    if (!loginResponse.ok) {
      const status = loginResponse.status;
      throw new HttpException(
        errorMessageFrom(loginPayload) ?? 'No se pudo iniciar sesión en la nube',
        status >= 400 && status < 600 ? status : 502,
      );
    }
    if (!isRecord(loginPayload) || typeof loginPayload.accessToken !== 'string') {
      throw new BadRequestException('La nube no devolvió una sesión válida');
    }

    const accessToken = loginPayload.accessToken;
    const refreshToken =
      typeof loginPayload.refreshToken === 'string' ? loginPayload.refreshToken : '';
    const tokenExpiry = getTokenExpiry(accessToken);
    const saved = await prisma.desktopSyncConfig.upsert({
      where: { id: 1 },
      create: {
        id: 1,
        cloudApiUrl,
        cloudUsername: username,
        cloudAccessToken: accessToken,
        cloudRefreshToken: refreshToken,
        cloudTokenExpiresAt: tokenExpiry,
        enabled: true,
        lastError: null,
      },
      update: {
        cloudApiUrl,
        cloudUsername: username,
        cloudAccessToken: accessToken,
        cloudRefreshToken: refreshToken,
        cloudTokenExpiresAt: tokenExpiry,
        enabled: true,
        lastError: null,
      },
    });
    this.config = saved;

    try {
      const configuration = await this.loadConfig();
      const response = await this.requestCloud(
        '/backup/export?includeFiles=false',
        { method: 'GET' },
        configuration,
        true,
      );
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length === 0) throw new BadRequestException('La nube devolvió un respaldo vacío');
      const restored = await this.backup.restoreArchive(buffer, {
        preserveLocalAuthAndSync: userCount > 0,
      });
      invalidateSyncHeadCache();
      await prisma.desktopSyncConfig.update({
        where: { id: 1 },
        data: { lastSyncedAt: new Date(), lastError: null },
      });
      this.config = await prisma.desktopSyncConfig.findUnique({ where: { id: 1 } });
      this.online = true;
      let downloaded = 0;
      if (this.config && this.isLinked(this.config)) {
        if (options?.backgroundFiles) this.scheduleMissingFileDownload(this.config);
        else downloaded = await this.downloadMissingFiles(this.config);
      }
      this.lastHeadSignature = headSignature(await this.getHead({ bypassCache: true }));
      return {
        linked: true,
        restoredCounts: restored.restoredCounts,
        restoredFiles: restored.restoredFiles + downloaded,
      };
    } catch (error) {
      await this.recordSyncError(error);
      if (error instanceof CloudRequestError && error.status === 403) {
        if (userCount === 0) {
          this.config = await prisma.desktopSyncConfig.update({
            where: { id: 1 },
            data: { enabled: false },
          });
        }
        throw new ForbiddenException(
          'La primera vez en este equipo debe iniciar sesión un administrador para descargar los datos de la oficina.',
        );
      }
      if (error instanceof CloudRequestError && error.offlineCompatible) {
        throw new ServiceUnavailableException(
          'No pudimos descargar los datos desde la nube. Verifica tu conexión a internet.',
        );
      }
      throw error;
    }
  }

  async loginViaCloudAndSync(username: string, password: string): Promise<void> {
    const normalizedUsername = username.trim().toLowerCase();
    const userCount = await prisma.user.count();
    const existing = await this.loadConfig();
    const cloudApiUrl = apiBaseUrl(
      existing?.cloudApiUrl?.trim() ||
        process.env.IWM_CLOUD_API_URL?.trim() ||
        DEFAULT_CLOUD_API_URL,
    );
    if (userCount === 0) {
      await this.linkCloud({ cloudApiUrl, username: normalizedUsername, password }, true, {
        backgroundFiles: true,
      });
      return;
    }
    let loginResponse: Response;
    try {
      loginResponse = await fetch(`${cloudApiUrl}/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ username: normalizedUsername, password }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new UnauthorizedException('Usuario o contraseña incorrectos');
    }
    if (!loginResponse.ok) {
      if (loginResponse.status === 401 || loginResponse.status === 403) {
        throw new UnauthorizedException('Usuario o contraseña incorrectos');
      }
      throw new ServiceUnavailableException('No pudimos validar tu cuenta en la nube.');
    }
    const loginPayload = unwrapPayload(await this.parseResponse(loginResponse));
    if (!isRecord(loginPayload) || typeof loginPayload.accessToken !== 'string') {
      throw new ServiceUnavailableException('No pudimos validar tu cuenta en la nube.');
    }
    if (this.isLinked(existing)) {
      await this.pullCloudSnapshot(true);
    } else if (isRecord(loginPayload.user) && loginPayload.user.role === 'ADMIN') {
      await this.linkCloud({ cloudApiUrl, username: normalizedUsername, password }, true, {
        backgroundFiles: true,
      });
    } else {
      throw new UnauthorizedException('Usuario o contraseña incorrectos');
    }
  }

  async unlinkCloud() {
    this.lastCloudEtag = null;
    this.missingRemoteFileKeys.clear();
    this.config = await prisma.desktopSyncConfig.upsert({
      where: { id: 1 },
      create: { id: 1, enabled: false },
      update: {
        enabled: false,
        cloudApiUrl: null,
        cloudUsername: null,
        cloudAccessToken: null,
        cloudRefreshToken: null,
        cloudTokenExpiresAt: null,
        lastError: null,
      },
    });
    return { linked: false };
  }

  shouldProxyMutation(url: string, method: string): boolean {
    if (!MUTATING_METHODS.has(method.toUpperCase())) return false;
    const pathname = pathOnly(url).replace(/^\/api\/v1(?=\/|$)/, '');
    if (BLOCKED_PATH_PREFIXES.has(pathname.split('/')[1] ?? '')) return false;
    if (
      /\/(?:reveal-pin|card-pin-vault|gemini-key)$|^\/clients\/\d+\/cards(?:\/|$)/i.test(
        pathname,
      ) ||
      /^\/payroll\/voucher-capture-sessions(?:\/|$)/i.test(pathname) ||
      /^\/payroll\/runs\/[^/]+\/voucher-drafts(?:\/|$)/i.test(pathname) ||
      /^\/(?:documents\/capture-sessions|clients\/photo-capture-sessions)(?:\/|$)/i.test(pathname)
    ) {
      return false;
    }
    return this.isLinked(this.config);
  }

  async tryOnlineWriteThrough(input: ProxyMutationInput): Promise<ProxyMutationResult> {
    const config = await this.loadConfig();
    if (!config || !this.isLinked(config)) return { handled: false, shouldQueueLocally: true };

    const pendingCount = await prisma.desktopSyncOutbox.count({
      where: { status: { in: ['PENDING', 'SYNCING', 'CONFLICT', 'FAILED'] } },
    });
    if (!this.online || pendingCount > 0) return { handled: false, shouldQueueLocally: true };

    try {
      const response = await this.sendMutation(input, config);
      invalidateSyncHeadCache();
      const payload = unwrapPayload(await this.parseResponse(response));
      this.online = true;
      try {
        await this.pullCloudSnapshot(true);
      } catch (error) {
        await this.recordSyncError(error);
      }
      return { handled: true, payload };
    } catch (error) {
      if (error instanceof CloudRequestError && error.offlineCompatible) {
        this.online = false;
        return { handled: false, shouldQueueLocally: true };
      }
      throw toHttpException(error);
    }
  }

  async enqueueLocalOutbox(input: EnqueueOutboxInput) {
    const key = input.idempotencyKey ?? randomUUID();
    let fileStorageKey = input.fileStorageKey ?? null;
    if (input.file && !fileStorageKey) {
      fileStorageKey = `sync-outbox/${key}/${safeStorageName(input.file.originalName)}`;
      await this.storage.put(fileStorageKey, input.file.buffer, input.file.mimeType);
    }

    const path = pathOnly(input.path);
    return prisma.desktopSyncOutbox.upsert({
      where: { idempotencyKey: key },
      create: {
        idempotencyKey: key,
        method: input.method.toUpperCase(),
        path,
        queryString: input.queryString ?? queryOnly(input.path),
        bodyJson: asInputJsonValue(input.body ?? null),
        contentType: input.contentType ?? null,
        fileStorageKey,
        fileFieldName: input.file?.fieldName ?? null,
        fileName: input.file?.originalName ?? null,
        fileMimeType: input.file?.mimeType ?? null,
        localEntityType: input.localEntityType ?? inferEntityTypeFromPath(path) ?? null,
        localEntityId: input.localEntityId ?? null,
        status: 'PENDING',
      },
      update: {},
    });
  }

  syncNow(): Promise<SyncStatusResponse> {
    if (this.syncInFlight) return this.syncInFlight;
    this.syncing = true;
    const inFlight = this.executeSyncNow().finally(() => {
      this.syncing = false;
      if (this.syncInFlight === inFlight) this.syncInFlight = null;
    });
    this.syncInFlight = inFlight;
    return inFlight;
  }

  private async executeSyncNow(): Promise<SyncStatusResponse> {
    const config = await this.loadConfig();
    if (!config || !this.isLinked(config)) return this.getStatus();

    const idMap: EntityIdMap = {};
    const items = await prisma.desktopSyncOutbox.findMany({
      where: { status: { in: ['PENDING', 'SYNCING', 'FAILED'] } },
      orderBy: { createdAt: 'asc' },
      take: SYNC_BATCH_SIZE,
    });

    for (const item of items) {
      await prisma.desktopSyncOutbox.update({
        where: { id: item.id },
        data: { status: 'SYNCING', attempts: { increment: 1 } },
      });

      try {
        const path = remapPathIds(item.path, idMap);
        const body =
          item.bodyJson === null || item.bodyJson === undefined
            ? undefined
            : remapBodyIds(item.bodyJson as unknown, idMap);
        let file: SyncFilePart | undefined;
        if (item.fileStorageKey) {
          const contents = await this.storage.get(item.fileStorageKey);
          if (contents) {
            file = {
              buffer: contents,
              fieldName: item.fileFieldName ?? 'file',
              originalName: item.fileName ?? 'file',
              mimeType: item.fileMimeType ?? 'application/octet-stream',
            };
          }
        }

        const response = await this.sendMutation(
          {
            method: item.method,
            path,
            queryString: item.queryString,
            body,
            contentType: item.contentType ?? undefined,
            file,
            idempotencyKey: item.idempotencyKey,
          },
          config,
        );
        const payload = unwrapPayload(await this.parseResponse(response));
        const remoteId = extractRemoteId(payload);
        const entityType = item.localEntityType ?? inferEntityTypeFromPath(item.path);
        recordIdMapping(idMap, entityType, item.localEntityId, remoteId);

        await prisma.desktopSyncOutbox.update({
          where: { id: item.id },
          data: {
            status: 'SYNCED',
            syncedAt: new Date(),
            lastError: null,
            remoteEntityId: remoteId,
          },
        });
        this.online = true;
        if (item.fileStorageKey) await this.storage.delete(item.fileStorageKey);
      } catch (error) {
        const conflict = error instanceof CloudRequestError && !error.offlineCompatible;
        if (conflict) {
          this.online = true;
          await prisma.desktopSyncOutbox.update({
            where: { id: item.id },
            data: {
              status: 'CONFLICT',
              lastError: messageOf(error).slice(0, MAX_ERROR_LENGTH),
            },
          });
        } else {
          this.online = false;
          await prisma.desktopSyncOutbox.update({
            where: { id: item.id },
            data: {
              status: 'PENDING',
              lastError: messageOf(error).slice(0, MAX_ERROR_LENGTH),
            },
          });
          break;
        }
      }
    }

    const status = await this.getStatus();
    let pulledCloudSnapshot = false;
    if (status.pendingCount === 0 && status.conflictCount === 0 && status.failedCount === 0) {
      try {
        const head = await this.fetchCloudHead(config);
        if (head) {
          const signature = headSignature(head);
          if (this.lastHeadSignature !== signature) {
            await this.pullCloudSnapshot(true, signature);
            pulledCloudSnapshot = true;
          }
        }
      } catch (error) {
        await this.recordSyncError(error);
      }
    }

    const finalStatus =
      items.length === 0 && !pulledCloudSnapshot ? status : await this.getStatus();
    return { ...finalStatus, syncing: false };
  }

  async retryOutboxItem(id: string): Promise<SyncStatusResponse> {
    const item = await prisma.desktopSyncOutbox.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Elemento de sincronización no encontrado');
    await prisma.desktopSyncOutbox.update({
      where: { id },
      data: { status: 'PENDING', lastError: null },
    });
    return this.syncNow();
  }

  async discardOutboxItem(id: string): Promise<SyncStatusResponse> {
    const item = await prisma.desktopSyncOutbox.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Elemento de sincronización no encontrado');
    if (item.fileStorageKey) await this.storage.delete(item.fileStorageKey);
    await prisma.desktopSyncOutbox.delete({ where: { id } });
    return this.getStatus();
  }

  private isLinked(config: SyncConfig | null | undefined): boolean {
    return Boolean(config?.enabled && config.cloudApiUrl);
  }

  private async loadConfig(): Promise<SyncConfig | null> {
    if (this.config === undefined) {
      this.config = await prisma.desktopSyncConfig.findUnique({ where: { id: 1 } });
    }
    return this.config;
  }

  private scheduleMissingFileDownload(config: SyncConfig) {
    if (this.downloadingFiles || this.destroyed) return;
    this.downloadingFiles = true;
    void this.downloadMissingFiles(config)
      .catch((error: unknown) => {
        this.logger.warn(`No se pudieron descargar archivos faltantes: ${messageOf(error)}`);
      })
      .finally(() => {
        this.downloadingFiles = false;
      });
  }

  private async downloadMissingFiles(config: SyncConfig): Promise<number> {
    const missing = (await this.backup.findMissingFileKeys()).filter(
      (key) => !this.missingRemoteFileKeys.has(key),
    );
    let downloaded = 0;
    for (let offset = 0; offset < missing.length; offset += 4) {
      await Promise.all(
        missing.slice(offset, offset + 4).map(async (key) => {
          try {
            const response = await this.requestCloud(
              `/backup/file?key=${encodeURIComponent(key)}`,
              { method: 'GET' },
              config,
              true,
            );
            await this.storage.put(key, Buffer.from(await response.arrayBuffer()));
            downloaded += 1;
          } catch (error) {
            if (error instanceof CloudRequestError && error.status === 404) {
              this.missingRemoteFileKeys.add(key);
            }
            this.logger.warn(`No se pudo descargar ${key}: ${messageOf(error)}`);
          }
        }),
      );
    }
    return downloaded;
  }

  private async pullCloudSnapshot(preserveLocalAuthAndSync: boolean, cloudSignature?: string) {
    const previous = this.pullInFlight;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.pullInFlight = gate;
    if (previous) {
      await previous.catch(() => undefined);
    }
    try {
      await this.executePullCloudSnapshot(preserveLocalAuthAndSync, cloudSignature);
    } finally {
      if (this.pullInFlight === gate) this.pullInFlight = null;
      release();
    }
  }

  private async executePullCloudSnapshot(
    preserveLocalAuthAndSync: boolean,
    cloudSignature?: string,
  ) {
    const config = await this.loadConfig();
    if (!this.isLinked(config)) return;

    const response = await this.requestCloud(
      '/backup/export?includeFiles=false',
      { method: 'GET' },
      config,
      true,
    );
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length === 0) throw new BadRequestException('La nube devolvió un respaldo vacío');
    await this.backup.restoreArchive(buffer, { preserveLocalAuthAndSync });
    invalidateSyncHeadCache();
    await prisma.desktopSyncConfig.update({
      where: { id: 1 },
      data: { lastSyncedAt: new Date(), lastError: null },
    });
    this.config = await prisma.desktopSyncConfig.findUnique({ where: { id: 1 } });
    this.online = true;
    this.lastHeadSignature =
      cloudSignature ?? headSignature(await this.getHead({ bypassCache: true }));
    if (this.config && this.isLinked(this.config)) this.scheduleMissingFileDownload(this.config);
  }

  private async sendMutation(input: ProxyMutationInput, config: SyncConfig) {
    const headers: Record<string, string> = {
      accept: 'application/json',
      'x-idempotency-key': input.idempotencyKey ?? randomUUID(),
      ...(input.contentType && input.contentType.includes('multipart/form-data')
        ? {}
        : { 'content-type': 'application/json' }),
    };
    let body: string | FormData | undefined;

    if (input.file) {
      const form = new FormData();
      if (isRecord(input.body)) {
        for (const [key, value] of Object.entries(input.body)) {
          if (
            typeof value === 'string' ||
            typeof value === 'number' ||
            typeof value === 'boolean'
          ) {
            form.append(key, String(value));
          }
        }
      }
      const bytes = new Uint8Array(input.file.buffer.byteLength);
      bytes.set(input.file.buffer);
      form.append(
        input.file.fieldName || 'file',
        new Blob([bytes], { type: input.file.mimeType || 'application/octet-stream' }),
        input.file.originalName || 'file',
      );
      delete headers['content-type'];
      body = form;
    } else if (input.body !== undefined) {
      body = JSON.stringify(input.body);
    }

    return this.requestCloud(
      `${localPath(input.path)}${input.queryString ? `?${input.queryString}` : ''}`,
      { method: input.method.toUpperCase(), headers, body },
      config,
      true,
    );
  }

  private async requestCloud(
    path: string,
    init: { method: string; headers?: Record<string, string>; body?: string | FormData },
    config: SyncConfig | null,
    retryOnUnauthorized = false,
    options?: { allowNotModified?: boolean },
  ): Promise<Response> {
    if (!config?.cloudApiUrl) throw new CloudRequestError(401, false, 'La nube no está vinculada');
    const url = `${apiBaseUrl(config.cloudApiUrl)}${localPathWithQuery(path)}`;
    const send = () =>
      fetch(url, {
        method: init.method,
        headers: {
          ...(init.headers ?? {}),
          ...(config.cloudAccessToken
            ? { authorization: `Bearer ${config.cloudAccessToken}` }
            : {}),
        },
        body: init.body,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

    let response: Response;
    try {
      response = await send();
    } catch (error) {
      this.consecutiveFailures = Math.min(this.consecutiveFailures + 1, 10);
      throw new CloudRequestError(null, true, `Sin conexión con la nube: ${messageOf(error)}`);
    }

    if (response.status === 401 && retryOnUnauthorized) {
      await this.refreshAccessToken(config);
      try {
        response = await send();
      } catch (error) {
        this.consecutiveFailures = Math.min(this.consecutiveFailures + 1, 10);
        throw new CloudRequestError(null, true, `Sin conexión con la nube: ${messageOf(error)}`);
      }
    }

    if (response.status === 304 && options?.allowNotModified) {
      this.consecutiveFailures = 0;
      return response;
    }

    if (!response.ok) {
      const status = response.status;
      if (status === 502 || status === 503 || status === 504) {
        this.consecutiveFailures = Math.min(this.consecutiveFailures + 1, 10);
      }
      const payload = await this.parseResponse(response);
      throw new CloudRequestError(
        status,
        status === 502 || status === 503 || status === 504,
        errorMessageFrom(payload) ?? `Error ${status} de la nube`,
      );
    }
    this.consecutiveFailures = 0;
    return response;
  }

  private async refreshAccessToken(config: SyncConfig) {
    if (!config.cloudRefreshToken) {
      throw new CloudRequestError(401, false, 'La sesión de la nube expiró');
    }
    const url = `${apiBaseUrl(config.cloudApiUrl ?? '')}/auth/refresh`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ refreshToken: config.cloudRefreshToken }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const payload = unwrapPayload(await this.parseResponse(response));
    if (!response.ok || !isRecord(payload) || typeof payload.accessToken !== 'string') {
      throw new CloudRequestError(401, false, 'No se pudo renovar la sesión de la nube');
    }

    const updated = await prisma.desktopSyncConfig.update({
      where: { id: 1 },
      data: {
        cloudAccessToken: payload.accessToken,
        cloudRefreshToken:
          typeof payload.refreshToken === 'string'
            ? payload.refreshToken
            : config.cloudRefreshToken,
        cloudTokenExpiresAt: getTokenExpiry(payload.accessToken),
        lastError: null,
      },
    });
    config.cloudAccessToken = updated.cloudAccessToken;
    config.cloudRefreshToken = updated.cloudRefreshToken;
    config.cloudTokenExpiresAt = updated.cloudTokenExpiresAt;
    this.config = updated;
  }

  private async parseResponse(response: Response): Promise<unknown> {
    const text = await response.text();
    if (!text) return null;
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return text;
    }
  }

  private async recordSyncError(error: unknown) {
    try {
      await prisma.desktopSyncConfig.update({
        where: { id: 1 },
        data: { lastError: messageOf(error).slice(0, MAX_ERROR_LENGTH) },
      });
      this.config = await prisma.desktopSyncConfig.findUnique({ where: { id: 1 } });
    } catch (updateError) {
      this.logger.warn(
        `No se pudo registrar el error de sincronización: ${messageOf(updateError)}`,
      );
    }
  }
}
