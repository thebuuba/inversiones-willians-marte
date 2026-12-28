import { BadRequestException, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import {
  hasPgPool,
  Prisma,
  prisma,
  runPgTransaction,
  type PgTransactionClient,
  type PrismaClient,
} from '@inversiones/database';

const gzipAsync = promisify(gzip);
const gunzipAsync = promisify(gunzip);
import { invalidateReadCaches } from '../../common/read-cache';
import { invalidateSettingsCache } from '../../common/settings-cache';
import { FileStorageService } from '../../common/storage/file-storage.service';

const EXPORT_BATCH_SIZE = 10;
const FILE_BATCH_SIZE = 8;
const FORMAT_VERSION = 1;
const APP_NAME = 'inversiones-willians-marte';
const MAX_COMPRESSED_BYTES = 50 * 1024 * 1024;
const MAX_UNCOMPRESSED_BYTES = 150 * 1024 * 1024;
const RESTORE_TIMEOUT_MS = 60_000;

export const BACKUP_TABLES = [
  'systemSettings',
  'users',
  'portfolios',
  'userPortfolios',
  'cashAccounts',
  'cashSessions',
  'loanProducts',
  'clients',
  'investors',
  'investorInvestments',
  'investorInvestmentMovements',
  'loans',
  'loanCollaterals',
  'loanReplacements',
  'loanReceipts',
  'paymentSchedule',
  'payments',
  'paymentAllocations',
  'lateFees',
  'loanCapitalMovements',
  'collectionInteractions',
  'paymentPromises',
  'investorPayments',
  'loanRequests',
  'loanRequestPhotos',
  'documents',
  'tasks',
  'notificationReads',
  'cashMovements',
  'cashLedgerExclusions',
  'auditLogs',
] as const;

const RESTORE_DELETE_ORDER = [
  'auditLogs',
  'cashLedgerExclusions',
  'cashMovements',
  'notificationReads',
  'tasks',
  'documents',
  'loanRequestPhotos',
  'loanRequests',
  'investorPayments',
  'paymentPromises',
  'collectionInteractions',
  'loanCapitalMovements',
  'lateFees',
  'paymentAllocations',
  'payments',
  'paymentSchedule',
  'loanReceipts',
  'loanReplacements',
  'loanCollaterals',
  'loans',
  'investorInvestmentMovements',
  'investorInvestments',
  'investors',
  'authSessions',
  'documentCaptureSessions',
  'clientPhotoCaptureSessions',
  'payrollVoucherDrafts',
  'payrollVoucherCaptureSessions',
  'clients',
  'loanProducts',
  'cashSessions',
  'cashAccounts',
  'userPortfolios',
  'portfolios',
  'users',
  'systemSettings',
] as const;

type BackupTableName = (typeof BACKUP_TABLES)[number];

// Generated scalar enums reflect this installed client's schema, including older desktops.
// An absent enum (for example in a partial mock) fails closed instead of accepting cloud keys.
const scalarColumns = (fields: Record<string, string> | undefined): ReadonlySet<string> =>
  new Set(Object.values(fields ?? {}));

export const ALLOWED_COLUMNS_BY_TABLE: Record<BackupTableName, ReadonlySet<string>> = {
  systemSettings: scalarColumns(Prisma?.SystemSettingsScalarFieldEnum),
  users: scalarColumns(Prisma?.UserScalarFieldEnum),
  portfolios: scalarColumns(Prisma?.PortfolioScalarFieldEnum),
  userPortfolios: scalarColumns(Prisma?.UserPortfolioScalarFieldEnum),
  cashAccounts: scalarColumns(Prisma?.CashAccountScalarFieldEnum),
  cashSessions: scalarColumns(Prisma?.CashSessionScalarFieldEnum),
  loanProducts: scalarColumns(Prisma?.LoanProductScalarFieldEnum),
  clients: scalarColumns(Prisma?.ClientScalarFieldEnum),
  investors: scalarColumns(Prisma?.InvestorScalarFieldEnum),
  investorInvestments: scalarColumns(Prisma?.InvestorInvestmentScalarFieldEnum),
  investorInvestmentMovements: scalarColumns(Prisma?.InvestorInvestmentMovementScalarFieldEnum),
  loans: scalarColumns(Prisma?.LoanScalarFieldEnum),
  loanCollaterals: scalarColumns(Prisma?.LoanCollateralScalarFieldEnum),
  loanReplacements: scalarColumns(Prisma?.LoanReplacementScalarFieldEnum),
  loanReceipts: scalarColumns(Prisma?.LoanReceiptScalarFieldEnum),
  paymentSchedule: scalarColumns(Prisma?.PaymentScheduleScalarFieldEnum),
  payments: scalarColumns(Prisma?.PaymentScalarFieldEnum),
  paymentAllocations: scalarColumns(Prisma?.PaymentAllocationScalarFieldEnum),
  lateFees: scalarColumns(Prisma?.LateFeeScalarFieldEnum),
  loanCapitalMovements: scalarColumns(Prisma?.LoanCapitalMovementScalarFieldEnum),
  collectionInteractions: scalarColumns(Prisma?.CollectionInteractionScalarFieldEnum),
  paymentPromises: scalarColumns(Prisma?.PaymentPromiseScalarFieldEnum),
  investorPayments: scalarColumns(Prisma?.InvestorPaymentScalarFieldEnum),
  loanRequests: scalarColumns(Prisma?.LoanRequestScalarFieldEnum),
  loanRequestPhotos: scalarColumns(Prisma?.LoanRequestPhotoScalarFieldEnum),
  documents: scalarColumns(Prisma?.DocumentScalarFieldEnum),
  tasks: scalarColumns(Prisma?.TaskScalarFieldEnum),
  notificationReads: scalarColumns(Prisma?.NotificationReadScalarFieldEnum),
  cashMovements: scalarColumns(Prisma?.CashMovementScalarFieldEnum),
  cashLedgerExclusions: scalarColumns(Prisma?.CashLedgerExclusionScalarFieldEnum),
  auditLogs: scalarColumns(Prisma?.AuditLogScalarFieldEnum),
};
type RestoreDeleteTableName = (typeof RESTORE_DELETE_ORDER)[number];
type PrismaModelDelegateKey = {
  [K in keyof PrismaClient]: PrismaClient[K] extends { findMany: (...args: any[]) => any }
    ? K
    : never;
}[keyof PrismaClient];

export const BACKUP_PRISMA_DELEGATES: Record<RestoreDeleteTableName, PrismaModelDelegateKey> = {
  systemSettings: 'systemSettings',
  users: 'user',
  portfolios: 'portfolio',
  userPortfolios: 'userPortfolio',
  cashAccounts: 'cashAccount',
  cashSessions: 'cashSession',
  loanProducts: 'loanProduct',
  clients: 'client',
  investors: 'investor',
  investorInvestments: 'investorInvestment',
  investorInvestmentMovements: 'investorInvestmentMovement',
  loans: 'loan',
  loanCollaterals: 'loanCollateral',
  loanReplacements: 'loanReplacement',
  loanReceipts: 'loanReceipt',
  paymentSchedule: 'paymentSchedule',
  payments: 'payment',
  paymentAllocations: 'paymentAllocation',
  lateFees: 'lateFee',
  loanCapitalMovements: 'loanCapitalMovement',
  collectionInteractions: 'collectionInteraction',
  paymentPromises: 'paymentPromise',
  investorPayments: 'investorPayment',
  loanRequests: 'loanRequest',
  loanRequestPhotos: 'loanRequestPhoto',
  documents: 'document',
  tasks: 'task',
  notificationReads: 'notificationRead',
  cashMovements: 'cashMovement',
  cashLedgerExclusions: 'cashLedgerExclusion',
  auditLogs: 'auditLog',
  authSessions: 'authSession',
  documentCaptureSessions: 'documentCaptureSession',
  clientPhotoCaptureSessions: 'clientPhotoCaptureSession',
  payrollVoucherDrafts: 'payrollVoucherDraft',
  payrollVoucherCaptureSessions: 'payrollVoucherCaptureSession',
};

const BACKUP_PG_TABLES: Record<RestoreDeleteTableName, string> = {
  systemSettings: 'system_settings',
  users: 'users',
  portfolios: 'portfolios',
  userPortfolios: 'user_portfolios',
  cashAccounts: 'cash_accounts',
  cashSessions: 'cash_sessions',
  loanProducts: 'loan_products',
  clients: 'clients',
  investors: 'investors',
  investorInvestments: 'investor_investments',
  investorInvestmentMovements: 'investor_investment_movements',
  loans: 'loans',
  loanCollaterals: 'loan_collaterals',
  loanReplacements: 'loan_replacements',
  loanReceipts: 'loan_receipts',
  paymentSchedule: 'payment_schedule',
  payments: 'payments',
  paymentAllocations: 'payment_allocations',
  lateFees: 'late_fees',
  loanCapitalMovements: 'loan_capital_movements',
  collectionInteractions: 'collection_interactions',
  paymentPromises: 'payment_promises',
  investorPayments: 'investor_payments',
  loanRequests: 'loan_requests',
  loanRequestPhotos: 'loan_request_photos',
  documents: 'documents',
  tasks: 'tasks',
  notificationReads: 'notification_reads',
  cashMovements: 'cash_movements',
  cashLedgerExclusions: 'cash_ledger_exclusions',
  auditLogs: 'audit_logs',
  authSessions: 'auth_sessions',
  documentCaptureSessions: 'document_capture_sessions',
  clientPhotoCaptureSessions: 'client_photo_capture_sessions',
  payrollVoucherDrafts: 'payroll_voucher_drafts',
  payrollVoucherCaptureSessions: 'payroll_voucher_capture_sessions',
};

const PG_COLUMN_OVERRIDES: Partial<Record<RestoreDeleteTableName, Record<string, string>>> = {
  loans: { paymentFreq: 'payment_frequency' },
  paymentSchedule: { paidAmount: 'paidAmount' },
  investors: { phone2: 'phone_2' },
};

const BY_ID_FIELDS = new Set([
  'createdById',
  'deliveredById',
  'openedById',
  'closedById',
  'generatedById',
  'receivedById',
  'uploadedById',
  'updatedById',
  'assignedToId',
  'scheduledWithdrawalCreatedById',
]);

const RESTORE_CHUNK_SIZE = 500;

function fieldToPgColumn(table: RestoreDeleteTableName, field: string): string {
  const override = PG_COLUMN_OVERRIDES[table]?.[field];
  if (override) return override;
  if (BY_ID_FIELDS.has(field)) {
    return field
      .slice(0, -2)
      .replace(/([A-Z])/g, '_$1')
      .toLowerCase();
  }
  return field.replace(/([A-Z])/g, '_$1').toLowerCase();
}

function quoteIdent(identifier: string): string {
  return `"${identifier.replace(/"/g, '""')}"`;
}

function allowedFieldsFor(table: BackupTableName | 'authSessions'): ReadonlySet<string> {
  if (table === 'authSessions') return scalarColumns(Prisma?.AuthSessionScalarFieldEnum);
  return ALLOWED_COLUMNS_BY_TABLE[table];
}

function selectAllSql(table: BackupTableName | 'authSessions'): Prisma.Sql {
  const pgTable = BACKUP_PG_TABLES[table];
  const fields = [...allowedFieldsFor(table)];
  const selectList = fields
    .map((field) => `${quoteIdent(fieldToPgColumn(table, field))} AS ${quoteIdent(field)}`)
    .join(', ');
  return Prisma.raw(`SELECT ${selectList} FROM ${quoteIdent(pgTable)}`);
}

async function insertRowsPg(
  tx: PgTransactionClient,
  table: BackupTableName | 'authSessions',
  rows: unknown[],
  skipDuplicates = false,
): Promise<void> {
  const allowed = allowedFieldsFor(table);
  const pgTable = BACKUP_PG_TABLES[table];
  const mappedRows: Record<string, unknown>[] = [];
  const columnSet = new Set<string>();

  for (const row of rows) {
    if (!isRecord(row)) continue;
    const mapped: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row)) {
      if (!allowed.has(key) || value === undefined) continue;
      const col = fieldToPgColumn(table, key);
      mapped[col] = value instanceof Date ? value.toISOString() : value;
      columnSet.add(col);
    }
    if (Object.keys(mapped).length > 0) mappedRows.push(mapped);
  }

  const columns = [...columnSet];
  if (mappedRows.length === 0 || columns.length === 0) return;

  const colList = columns.map(quoteIdent).join(', ');
  const tableIdent = quoteIdent(pgTable);
  const conflictClause = skipDuplicates ? ' ON CONFLICT DO NOTHING' : '';

  for (let offset = 0; offset < mappedRows.length; offset += RESTORE_CHUNK_SIZE) {
    const chunk = mappedRows.slice(offset, offset + RESTORE_CHUNK_SIZE);
    const jsonPayload = JSON.stringify(chunk);
    await tx.$executeRaw(
      Prisma.sql`INSERT INTO ${Prisma.raw(tableIdent)} (${Prisma.raw(colList)}) SELECT ${Prisma.raw(colList)} FROM jsonb_populate_recordset(NULL::${Prisma.raw(tableIdent)}, ${jsonPayload}::jsonb)${Prisma.raw(conflictClause)}`,
    );
  }
}

export interface BackupFile {
  key: string;
  contentBase64: string;
}

interface BackupPayload {
  formatVersion: number;
  app: string;
  exportedAt: string;
  tables: Record<string, unknown>;
  files: BackupFile[];
}

interface BackupDelegate {
  findMany: () => Promise<unknown[]>;
  deleteMany: () => Promise<unknown>;
  createMany: (args: { data: unknown[] }) => Promise<unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getDelegate(client: unknown, table: RestoreDeleteTableName): BackupDelegate {
  const delegateKey = BACKUP_PRISMA_DELEGATES[table];
  const delegate = (client as Record<string, unknown>)[delegateKey];
  if (!delegate) throw new Error(`No se encontró el modelo Prisma para ${table} (${delegateKey})`);
  return delegate as unknown as BackupDelegate;
}

function normalizeRowsForRestore(table: BackupTableName, rows: unknown[]): unknown[] {
  return rows.map((row) => {
    if (!isRecord(row)) return row;
    const cleanRow = Object.fromEntries(
      Object.entries(row).filter(([key]) => ALLOWED_COLUMNS_BY_TABLE[table].has(key)),
    );
    if (table !== 'auditLogs') return cleanRow;
    return {
      ...cleanRow,
      ...(cleanRow.oldValues === null ? { oldValues: Prisma.DbNull } : {}),
      ...(cleanRow.newValues === null ? { newValues: Prisma.DbNull } : {}),
    };
  });
}

function canonicalJson(value: unknown): string {
  if (value === null) return 'null';
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entryValue]) => entryValue !== undefined)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
  return `{${entries
    .map(([key, entryValue]) => `${JSON.stringify(key)}:${canonicalJson(entryValue)}`)
    .join(',')}}`;
}

function checksumPayload(payload: BackupPayload) {
  return createHash('sha256').update(canonicalJson(payload), 'utf8').digest('hex');
}

function isRemoteOrInlineKey(key: string) {
  return /^(https?:|data:)/i.test(key);
}

function collectFileKey(target: Set<string>, value: unknown) {
  if (typeof value !== 'string') return;
  const key = value.trim();
  if (!key || isRemoteOrInlineKey(key)) return;
  target.add(key);
}

function getTableRows(tables: Record<string, unknown>, table: string): unknown[] {
  const rows = tables[table];
  if (rows === undefined) return [];
  if (!Array.isArray(rows)) {
    throw new BadRequestException('El archivo de respaldo no es compatible');
  }
  return rows;
}

function parseFiles(value: unknown[]): BackupFile[] {
  return value.map((entry) => {
    if (
      !isRecord(entry) ||
      typeof entry.key !== 'string' ||
      !entry.key.trim() ||
      typeof entry.contentBase64 !== 'string'
    ) {
      throw new BadRequestException('El archivo de respaldo no es compatible');
    }
    return { key: entry.key, contentBase64: entry.contentBase64 };
  });
}

@Injectable()
export class BackupService {
  constructor(private readonly storage: FileStorageService) {}

  async exportArchive(options?: { includeFiles?: boolean }): Promise<{
    buffer: Buffer;
    filename: string;
    counts: Record<string, number>;
    fileCount: number;
  }> {
    const tables: Record<string, unknown[]> = {};
    const counts: Record<string, number> = {};

    const usePg = typeof hasPgPool === 'function' && hasPgPool();
    for (let offset = 0; offset < BACKUP_TABLES.length; offset += EXPORT_BATCH_SIZE) {
      const batch = BACKUP_TABLES.slice(offset, offset + EXPORT_BATCH_SIZE);
      const results = await Promise.all(
        batch.map((table) =>
          usePg
            ? prisma.$queryRaw<unknown[]>(selectAllSql(table))
            : getDelegate(prisma, table).findMany(),
        ),
      );
      for (const [index, table] of batch.entries()) {
        const rows =
          table === 'systemSettings'
            ? results[index].map((row) => {
                if (!isRecord(row)) return row;
                const {
                  cardPinVaultHash: _omittedCardPinVaultHash,
                  encryptedGeminiApiKey: _omittedEncryptedGeminiApiKey,
                  ...safeRow
                } = row;
                void _omittedCardPinVaultHash;
                void _omittedEncryptedGeminiApiKey;
                return safeRow;
              })
            : results[index];
        tables[table] = rows;
        counts[table] = rows.length;
      }
    }

    const files: BackupFile[] = [];
    if (options?.includeFiles !== false) {
      const fileKeys = new Set<string>();
      for (const row of tables.documents) {
        if (!isRecord(row)) continue;
        collectFileKey(fileKeys, row.fileUrl);
        collectFileKey(fileKeys, row.originalFileUrl);
        collectFileKey(fileKeys, row.processedFileUrl);
      }
      for (const row of tables.loanRequestPhotos) {
        if (!isRecord(row)) continue;
        collectFileKey(fileKeys, row.fileKey);
      }

      const keys = [...fileKeys];
      for (let offset = 0; offset < keys.length; offset += FILE_BATCH_SIZE) {
        const batch = keys.slice(offset, offset + FILE_BATCH_SIZE);
        const contentsBatch = await Promise.all(batch.map((key) => this.storage.get(key)));
        for (const [index, contents] of contentsBatch.entries()) {
          if (!contents) continue;
          files.push({ key: batch[index], contentBase64: contents.toString('base64') });
        }
      }
    }

    const exportedAt = new Date().toISOString();
    const rawPayload: BackupPayload = {
      formatVersion: FORMAT_VERSION,
      app: APP_NAME,
      exportedAt,
      tables,
      files,
    };
    const payload = JSON.parse(JSON.stringify(rawPayload)) as BackupPayload;
    const checksumSha256 = checksumPayload(payload);
    const archive = { ...payload, checksumSha256 };
    const buffer = await gzipAsync(Buffer.from(JSON.stringify(archive), 'utf8'), { level: 1 });

    return {
      buffer,
      filename: `iwm-backup-${exportedAt.slice(0, 10)}.iwmbackup`,
      counts,
      fileCount: files.length,
    };
  }

  async listReferencedFileKeys(): Promise<string[]> {
    const [documents, photos] =
      typeof hasPgPool === 'function' && hasPgPool()
        ? await Promise.all([
            prisma.$queryRaw<
              Array<{
                fileUrl: string | null;
                originalFileUrl: string | null;
                processedFileUrl: string | null;
              }>
            >`
              SELECT file_url AS "fileUrl",
                     original_file_url AS "originalFileUrl",
                     processed_file_url AS "processedFileUrl"
              FROM documents
            `,
            prisma.$queryRaw<Array<{ fileKey: string }>>`
              SELECT file_key AS "fileKey" FROM loan_request_photos
            `,
          ])
        : await Promise.all([
            prisma.document.findMany({
              select: { fileUrl: true, originalFileUrl: true, processedFileUrl: true },
            }),
            prisma.loanRequestPhoto.findMany({ select: { fileKey: true } }),
          ]);
    const fileKeys = new Set<string>();
    for (const row of documents) {
      collectFileKey(fileKeys, row.fileUrl);
      collectFileKey(fileKeys, row.originalFileUrl);
      collectFileKey(fileKeys, row.processedFileUrl);
    }
    for (const row of photos) collectFileKey(fileKeys, row.fileKey);
    return [...fileKeys];
  }

  async findMissingFileKeys(): Promise<string[]> {
    const keys = await this.listReferencedFileKeys();
    const missing: string[] = [];
    for (let offset = 0; offset < keys.length; offset += 8) {
      const batch = keys.slice(offset, offset + 8);
      const present = await Promise.all(
        batch.map((key) =>
          this.storage.exists(key).catch((error: unknown) => {
            if (error instanceof Error && error.message === 'Invalid storage key') return true;
            throw error;
          }),
        ),
      );
      missing.push(...batch.filter((_, index) => !present[index]));
    }
    return missing;
  }

  async readFileByKey(key: string): Promise<Buffer | null> {
    key = key.trim();
    if (!key || isRemoteOrInlineKey(key)) return null;
    const [document, photo] =
      typeof hasPgPool === 'function' && hasPgPool()
        ? await Promise.all([
            prisma.$queryRaw<Array<{ id: string }>>`
                SELECT id FROM documents
                WHERE file_url = ${key} OR original_file_url = ${key} OR processed_file_url = ${key}
                LIMIT 1
              `.then((rows) => rows[0] ?? null),
            prisma.$queryRaw<Array<{ id: string }>>`
                SELECT id FROM loan_request_photos
                WHERE file_key = ${key}
                LIMIT 1
              `.then((rows) => rows[0] ?? null),
          ])
        : await Promise.all([
            prisma.document.findFirst({
              where: {
                OR: [{ fileUrl: key }, { originalFileUrl: key }, { processedFileUrl: key }],
              },
              select: { id: true },
            }),
            prisma.loanRequestPhoto.findFirst({
              where: { fileKey: key },
              select: { id: true },
            }),
          ]);
    if (!document && !photo) return null;
    try {
      return await this.storage.get(key);
    } catch (error) {
      if (error instanceof Error && error.message === 'Invalid storage key') return null;
      throw error;
    }
  }

  async restoreArchive(
    compressedBuffer: Buffer,
    options?: { preserveLocalAuthAndSync?: boolean },
  ): Promise<{ restoredCounts: Record<string, number>; restoredFiles: number }> {
    if (!Buffer.isBuffer(compressedBuffer) || compressedBuffer.length === 0) {
      throw new BadRequestException('Archivo de respaldo vacío');
    }
    if (compressedBuffer.length > MAX_COMPRESSED_BYTES) {
      throw new BadRequestException('El archivo de respaldo excede el tamaño máximo permitido');
    }

    let rawJson: string;
    try {
      rawJson = (
        await gunzipAsync(compressedBuffer, {
          maxOutputLength: MAX_UNCOMPRESSED_BYTES,
        })
      ).toString('utf8');
    } catch {
      throw new BadRequestException('Archivo de respaldo inválido o demasiado grande');
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new BadRequestException('Archivo de respaldo inválido o demasiado grande');
    }

    if (!isRecord(parsed)) {
      throw new BadRequestException('El archivo de respaldo no es compatible');
    }

    const { checksumSha256 } = parsed;
    const formatVersion = parsed.formatVersion;
    const app = parsed.app;
    const exportedAt = parsed.exportedAt;
    const tables = parsed.tables;
    const filesValue = parsed.files;

    if (
      formatVersion !== FORMAT_VERSION ||
      app !== APP_NAME ||
      typeof exportedAt !== 'string' ||
      !isRecord(tables) ||
      !Array.isArray(filesValue)
    ) {
      throw new BadRequestException('El archivo de respaldo no es compatible');
    }

    const files = parseFiles(filesValue);
    const payload: BackupPayload = {
      formatVersion,
      app,
      exportedAt,
      tables,
      files,
    };

    if (typeof checksumSha256 !== 'string' || checksumSha256 !== checksumPayload(payload)) {
      throw new BadRequestException('El archivo de respaldo está dañado o alterado');
    }

    const restoredTables: Record<string, unknown[]> = {};
    for (const table of BACKUP_TABLES) {
      restoredTables[table] = getTableRows(tables, table);
    }

    const hasAdmin = restoredTables.users.some((row) => isRecord(row) && row.role === 'ADMIN');
    if (!hasAdmin) {
      throw new BadRequestException('El respaldo debe incluir al menos un usuario administrador');
    }

    const restoredCounts: Record<string, number> = {};
    const preserveLocalAuth = options?.preserveLocalAuthAndSync === true;

    if (typeof hasPgPool === 'function' && hasPgPool()) {
      await runPgTransaction(async (tx) => {
        const preservedSessions = preserveLocalAuth
          ? await tx.$queryRaw<Array<Record<string, unknown>>>(selectAllSql('authSessions'))
          : [];
        const existingSettings = preserveLocalAuth
          ? await tx.$queryRaw<Array<Record<string, unknown>>>(selectAllSql('systemSettings'))
          : [];
        const localSettings = existingSettings[0];

        for (const table of RESTORE_DELETE_ORDER) {
          if (preserveLocalAuth && table === 'authSessions') continue;
          await tx.$executeRaw(Prisma.raw(`DELETE FROM ${quoteIdent(BACKUP_PG_TABLES[table])}`));
        }

        for (const table of BACKUP_TABLES) {
          let data = restoredTables[table];
          if (
            table === 'systemSettings' &&
            preserveLocalAuth &&
            localSettings &&
            data.length === 0
          ) {
            data = [localSettings];
          }
          restoredCounts[table] = restoredTables[table].length;
          if (data.length === 0) continue;
          if (table === 'systemSettings' && preserveLocalAuth && localSettings) {
            data = data.map((row) =>
              isRecord(row)
                ? {
                    ...row,
                    cardPinVaultHash: row.cardPinVaultHash ?? localSettings.cardPinVaultHash,
                    encryptedGeminiApiKey:
                      row.encryptedGeminiApiKey ?? localSettings.encryptedGeminiApiKey,
                  }
                : row,
            );
          }
          await insertRowsPg(tx, table, data);
        }

        if (preservedSessions.length > 0) {
          const restoredUserIds = new Set(
            restoredTables.users
              .map((row) => (isRecord(row) ? row.id : undefined))
              .filter((id): id is string => typeof id === 'string'),
          );
          const sessionsToRestore = preservedSessions.filter(
            (session) => typeof session.userId === 'string' && restoredUserIds.has(session.userId),
          );
          if (sessionsToRestore.length > 0) {
            await insertRowsPg(tx, 'authSessions', sessionsToRestore, true);
          }
        }

        await tx.$executeRaw`SELECT setval(pg_get_serial_sequence('clients', 'id'), COALESCE((SELECT MAX(id) FROM clients), 1), (SELECT COUNT(*) > 0 FROM clients))`;
        await tx.$executeRaw`SELECT setval(pg_get_serial_sequence('loans', 'loan_number'), COALESCE((SELECT MAX(loan_number) FROM loans), 1), (SELECT COUNT(*) > 0 FROM loans))`;
      });
    } else {
      await prisma.$transaction(
        async (tx) => {
          const preservedSessions = preserveLocalAuth ? await tx.authSession.findMany() : [];
          const existingSettings = preserveLocalAuth ? await tx.systemSettings.findMany() : [];
          const localSettings = existingSettings[0];

          for (const table of RESTORE_DELETE_ORDER) {
            if (preserveLocalAuth && table === 'authSessions') continue;
            await getDelegate(tx, table).deleteMany();
          }

          for (const table of BACKUP_TABLES) {
            let data = restoredTables[table];
            if (
              table === 'systemSettings' &&
              preserveLocalAuth &&
              localSettings &&
              data.length === 0
            ) {
              data = [localSettings];
            }
            restoredCounts[table] = restoredTables[table].length;
            if (data.length === 0) continue;
            if (table === 'systemSettings' && preserveLocalAuth && localSettings) {
              data = data.map((row) =>
                isRecord(row)
                  ? {
                      ...row,
                      cardPinVaultHash: row.cardPinVaultHash ?? localSettings.cardPinVaultHash,
                      encryptedGeminiApiKey:
                        row.encryptedGeminiApiKey ?? localSettings.encryptedGeminiApiKey,
                    }
                  : row,
              );
            }
            await getDelegate(tx, table).createMany({ data: normalizeRowsForRestore(table, data) });
          }

          if (preservedSessions.length > 0) {
            const restoredUserIds = new Set(
              restoredTables.users
                .map((row) => (isRecord(row) ? row.id : undefined))
                .filter((id): id is string => typeof id === 'string'),
            );
            const sessionsToRestore = preservedSessions
              .filter((session) => restoredUserIds.has(session.userId))
              .map((session) => ({ ...session }));
            if (sessionsToRestore.length > 0) {
              await tx.authSession.createMany({ data: sessionsToRestore, skipDuplicates: true });
            }
          }

          await tx.$executeRaw`SELECT setval(pg_get_serial_sequence('clients', 'id'), COALESCE((SELECT MAX(id) FROM clients), 1), (SELECT COUNT(*) > 0 FROM clients))`;
          await tx.$executeRaw`SELECT setval(pg_get_serial_sequence('loans', 'loan_number'), COALESCE((SELECT MAX(loan_number) FROM loans), 1), (SELECT COUNT(*) > 0 FROM loans))`;
        },
        { timeout: RESTORE_TIMEOUT_MS },
      );
    }

    invalidateReadCaches();
    invalidateSettingsCache();

    for (const file of files) {
      await this.storage.put(file.key, Buffer.from(file.contentBase64, 'base64'));
    }

    return { restoredCounts, restoredFiles: files.length };
  }
}
