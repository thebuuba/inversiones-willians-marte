import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { hasPgPool, Prisma, prisma } from '@inversiones/database';
import type {
  CompletePrintJobDto,
  CreatePrintJobDto,
  FailPrintJobDto,
  PollPrintBridgeDto,
  PrintJobKind,
  PrintSourceDevice,
} from './dto/print-jobs.dto';

const BRIDGE_ONLINE_WINDOW_MS = 25_000;
const STALE_PRINTING_RECLAIM_MS = 60_000;
const JOB_RETENTION_DAYS = 7;

export interface BridgeSummary {
  id: string;
  name: string;
  receiptPrinter: string | null;
  documentPrinter: string | null;
  lastSeenAt: string;
  online: boolean;
}

export interface PrintJobSummary {
  id: string;
  title: string;
  kind: PrintJobKind;
  sourceDevice: PrintSourceDevice;
  status: string;
  printerName: string | null;
  errorMessage: string | null;
  createdAt: string;
  printedAt: string | null;
}

export interface ClaimedPrintJob {
  id: string;
  title: string;
  kind: PrintJobKind;
  html: string;
  sourceDevice: PrintSourceDevice;
  createdAt: string;
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toISOString();
}

function normalizePrinterName(value?: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

@Injectable()
export class PrintJobsService {
  private lastCleanupAt = 0;

  async createJob(dto: CreatePrintJobDto, userId: string) {
    const id = randomUUID();
    const title = dto.title.trim() || 'Recibo IWM';
    const kind: PrintJobKind = dto.kind ?? 'RECEIPT_THERMAL';
    const sourceDevice: PrintSourceDevice = dto.sourceDevice ?? 'IOS';
    const now = new Date();

    if (typeof hasPgPool === 'function' && hasPgPool()) {
      await prisma.$executeRaw`
        INSERT INTO print_jobs (
          id, title, kind, html, source_device, status, created_by, created_at
        )
        VALUES (
          ${id}, ${title}, ${kind}, ${dto.html}, ${sourceDevice}, 'PENDING', ${userId}, ${now}
        )
      `;
    } else {
      await prisma.printJob.create({
        data: {
          id,
          title,
          kind,
          html: dto.html,
          sourceDevice,
          status: 'PENDING',
          createdById: userId,
          createdAt: now,
        },
      });
    }

    const activeBridge = await this.findActiveBridge();
    const activePrinterName =
      kind === 'DOCUMENT_LETTER'
        ? (activeBridge?.documentPrinter ?? activeBridge?.receiptPrinter ?? null)
        : (activeBridge?.receiptPrinter ?? activeBridge?.documentPrinter ?? null);

    return {
      id,
      title,
      kind,
      sourceDevice,
      status: 'PENDING' as const,
      createdAt: now.toISOString(),
      bridgeOnline: Boolean(activeBridge),
      activeBridgeName: activeBridge?.name ?? null,
      activePrinterName,
    };
  }

  async getBridgeStatus() {
    const cutoff = new Date(Date.now() - BRIDGE_ONLINE_WINDOW_MS);

    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const [bridgeRows, pendingRows, recentRows] = await Promise.all([
        prisma.$queryRaw<
          Array<{
            id: string;
            name: string;
            receiptPrinter: string | null;
            documentPrinter: string | null;
            lastSeenAt: Date;
          }>
        >`
          SELECT id,
                 name,
                 receipt_printer AS "receiptPrinter",
                 document_printer AS "documentPrinter",
                 last_seen_at AS "lastSeenAt"
          FROM print_bridges
          ORDER BY last_seen_at DESC
          LIMIT 8
        `,
        prisma.$queryRaw<Array<{ count: number }>>`
          SELECT COUNT(*)::int AS count
          FROM print_jobs
          WHERE status IN ('PENDING', 'PRINTING')
        `,
        prisma.$queryRaw<
          Array<{
            id: string;
            title: string;
            kind: PrintJobKind;
            sourceDevice: PrintSourceDevice;
            status: string;
            printerName: string | null;
            errorMessage: string | null;
            createdAt: Date;
            printedAt: Date | null;
          }>
        >`
          SELECT id,
                 title,
                 kind,
                 source_device AS "sourceDevice",
                 status,
                 printer_name AS "printerName",
                 error_message AS "errorMessage",
                 created_at AS "createdAt",
                 printed_at AS "printedAt"
          FROM print_jobs
          ORDER BY created_at DESC
          LIMIT 12
        `,
      ]);

      const bridges: BridgeSummary[] = bridgeRows.map((row) => ({
        id: row.id,
        name: row.name,
        receiptPrinter: row.receiptPrinter,
        documentPrinter: row.documentPrinter,
        lastSeenAt: toIso(row.lastSeenAt) ?? new Date().toISOString(),
        online: new Date(row.lastSeenAt).getTime() >= cutoff.getTime(),
      }));
      const activeBridge = bridges.find((bridge) => bridge.online) ?? null;

      return {
        online: Boolean(activeBridge),
        bridges,
        activeBridge,
        pendingCount: pendingRows[0]?.count ?? 0,
        recentJobs: recentRows.map(
          (row): PrintJobSummary => ({
            id: row.id,
            title: row.title,
            kind: row.kind,
            sourceDevice: row.sourceDevice,
            status: row.status,
            printerName: row.printerName,
            errorMessage: row.errorMessage,
            createdAt: toIso(row.createdAt) ?? new Date().toISOString(),
            printedAt: toIso(row.printedAt),
          }),
        ),
      };
    }

    const [bridgeRows, pendingCount, recentRows] = await Promise.all([
      prisma.printBridge.findMany({ orderBy: { lastSeenAt: 'desc' }, take: 8 }),
      prisma.printJob.count({ where: { status: { in: ['PENDING', 'PRINTING'] } } }),
      prisma.printJob.findMany({ orderBy: { createdAt: 'desc' }, take: 12 }),
    ]);

    const bridges: BridgeSummary[] = bridgeRows.map((row) => ({
      id: row.id,
      name: row.name,
      receiptPrinter: row.receiptPrinter,
      documentPrinter: row.documentPrinter,
      lastSeenAt: row.lastSeenAt.toISOString(),
      online: row.lastSeenAt.getTime() >= cutoff.getTime(),
    }));
    const activeBridge = bridges.find((bridge) => bridge.online) ?? null;

    return {
      online: Boolean(activeBridge),
      bridges,
      activeBridge,
      pendingCount,
      recentJobs: recentRows.map(
        (row): PrintJobSummary => ({
          id: row.id,
          title: row.title,
          kind: row.kind as PrintJobKind,
          sourceDevice: row.sourceDevice as PrintSourceDevice,
          status: row.status,
          printerName: row.printerName,
          errorMessage: row.errorMessage,
          createdAt: row.createdAt.toISOString(),
          printedAt: toIso(row.printedAt),
        }),
      ),
    };
  }

  async pollBridge(dto: PollPrintBridgeDto, userId: string) {
    const bridgeId = dto.bridgeId.trim();
    const name = dto.name.trim() || 'PC Oficina';
    const receiptPrinter = normalizePrinterName(dto.receiptPrinter);
    const documentPrinter = normalizePrinterName(dto.documentPrinter);
    const maxJobs = Math.min(5, Math.max(1, dto.maxJobs ?? 3));
    const now = new Date();
    const staleBefore = new Date(now.getTime() - STALE_PRINTING_RECLAIM_MS);

    if (typeof hasPgPool === 'function' && hasPgPool()) {
      await prisma.$executeRaw`
        INSERT INTO print_bridges (
          id, name, receipt_printer, document_printer, user_id, last_seen_at, updated_at
        )
        VALUES (
          ${bridgeId}, ${name}, ${receiptPrinter}, ${documentPrinter}, ${userId}, ${now}, ${now}
        )
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          receipt_printer = EXCLUDED.receipt_printer,
          document_printer = EXCLUDED.document_printer,
          user_id = EXCLUDED.user_id,
          last_seen_at = EXCLUDED.last_seen_at,
          updated_at = EXCLUDED.updated_at
      `;

      // Atomically claim pending jobs (and reclaim stale PRINTING jobs > 60s)
      // using FOR UPDATE SKIP LOCKED so concurrent office PCs never double-print.
      const claimed = await prisma.$queryRaw<
        Array<{
          id: string;
          title: string;
          kind: PrintJobKind;
          html: string;
          sourceDevice: PrintSourceDevice;
          createdAt: Date;
        }>
      >`
        WITH next_jobs AS (
          SELECT id
          FROM print_jobs
          WHERE status = 'PENDING'
             OR (status = 'PRINTING' AND claimed_at IS NOT NULL AND claimed_at < ${staleBefore})
          ORDER BY created_at ASC
          FOR UPDATE SKIP LOCKED
          LIMIT ${maxJobs}
        )
        UPDATE print_jobs pj
        SET status = 'PRINTING',
            bridge_id = ${bridgeId},
            claimed_at = ${now}
        FROM next_jobs
        WHERE pj.id = next_jobs.id
        RETURNING pj.id,
                  pj.title,
                  pj.kind,
                  pj.html,
                  pj.source_device AS "sourceDevice",
                  pj.created_at AS "createdAt"
      `;

      void this.maybeCleanupOldJobsPg(now);

      return {
        ok: true,
        jobs: claimed.map(
          (row): ClaimedPrintJob => ({
            id: row.id,
            title: row.title,
            kind: row.kind,
            html: row.html,
            sourceDevice: row.sourceDevice,
            createdAt: toIso(row.createdAt) ?? now.toISOString(),
          }),
        ),
      };
    }

    await prisma.printBridge.upsert({
      where: { id: bridgeId },
      create: {
        id: bridgeId,
        name,
        receiptPrinter,
        documentPrinter,
        userId,
        lastSeenAt: now,
      },
      update: {
        name,
        receiptPrinter,
        documentPrinter,
        userId,
        lastSeenAt: now,
      },
    });

    const candidates = await prisma.printJob.findMany({
      where: {
        OR: [{ status: 'PENDING' }, { status: 'PRINTING', claimedAt: { lt: staleBefore } }],
      },
      orderBy: { createdAt: 'asc' },
      take: maxJobs,
    });

    const jobs: ClaimedPrintJob[] = [];
    for (const candidate of candidates) {
      const updated = await prisma.printJob.updateMany({
        where: { id: candidate.id, status: candidate.status },
        data: { status: 'PRINTING', bridgeId, claimedAt: now },
      });
      if (updated.count > 0) {
        jobs.push({
          id: candidate.id,
          title: candidate.title,
          kind: candidate.kind as PrintJobKind,
          html: candidate.html,
          sourceDevice: candidate.sourceDevice as PrintSourceDevice,
          createdAt: candidate.createdAt.toISOString(),
        });
      }
    }

    return { ok: true, jobs };
  }

  async getJob(id: string): Promise<PrintJobSummary> {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<
        Array<{
          id: string;
          title: string;
          kind: PrintJobKind;
          sourceDevice: PrintSourceDevice;
          status: string;
          printerName: string | null;
          errorMessage: string | null;
          createdAt: Date;
          printedAt: Date | null;
        }>
      >`
        SELECT id,
               title,
               kind,
               source_device AS "sourceDevice",
               status,
               printer_name AS "printerName",
               error_message AS "errorMessage",
               created_at AS "createdAt",
               printed_at AS "printedAt"
        FROM print_jobs
        WHERE id = ${id}
        LIMIT 1
      `;
      const row = rows[0];
      if (!row) throw new NotFoundException('Trabajo de impresión no encontrado');
      return {
        id: row.id,
        title: row.title,
        kind: row.kind,
        sourceDevice: row.sourceDevice,
        status: row.status,
        printerName: row.printerName,
        errorMessage: row.errorMessage,
        createdAt: toIso(row.createdAt) ?? new Date().toISOString(),
        printedAt: toIso(row.printedAt),
      };
    }

    const row = await prisma.printJob.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Trabajo de impresión no encontrado');
    return {
      id: row.id,
      title: row.title,
      kind: row.kind as PrintJobKind,
      sourceDevice: row.sourceDevice as PrintSourceDevice,
      status: row.status,
      printerName: row.printerName,
      errorMessage: row.errorMessage,
      createdAt: row.createdAt.toISOString(),
      printedAt: toIso(row.printedAt),
    };
  }

  async completeJob(id: string, dto: CompletePrintJobDto) {
    const printerName = normalizePrinterName(dto.printerName);
    const bridgeId = normalizePrinterName(dto.bridgeId);
    const now = new Date();

    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<Array<{ id: string }>>`
        UPDATE print_jobs
        SET status = 'PRINTED',
            printer_name = COALESCE(${printerName}, printer_name),
            bridge_id = COALESCE(${bridgeId}, bridge_id),
            error_message = NULL,
            printed_at = ${now}
        WHERE id = ${id}
        RETURNING id
      `;
      if (!rows[0]) throw new NotFoundException('Trabajo de impresión no encontrado');
    } else {
      const updated = await prisma.printJob.updateMany({
        where: { id },
        data: {
          status: 'PRINTED',
          ...(printerName ? { printerName } : {}),
          ...(bridgeId ? { bridgeId } : {}),
          errorMessage: null,
          printedAt: now,
        },
      });
      if (updated.count === 0) throw new NotFoundException('Trabajo de impresión no encontrado');
    }

    return {
      id,
      status: 'PRINTED' as const,
      printerName,
      printedAt: now.toISOString(),
    };
  }

  async failJob(id: string, dto: FailPrintJobDto) {
    const errorMessage = dto.errorMessage.trim().slice(0, 400) || 'No se pudo imprimir.';
    const bridgeId = normalizePrinterName(dto.bridgeId);

    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<Array<{ id: string }>>`
        UPDATE print_jobs
        SET status = 'FAILED',
            error_message = ${errorMessage},
            bridge_id = COALESCE(${bridgeId}, bridge_id)
        WHERE id = ${id}
        RETURNING id
      `;
      if (!rows[0]) throw new NotFoundException('Trabajo de impresión no encontrado');
    } else {
      const updated = await prisma.printJob.updateMany({
        where: { id },
        data: {
          status: 'FAILED',
          errorMessage,
          ...(bridgeId ? { bridgeId } : {}),
        },
      });
      if (updated.count === 0) throw new NotFoundException('Trabajo de impresión no encontrado');
    }

    return {
      id,
      status: 'FAILED' as const,
      errorMessage,
    };
  }

  private async findActiveBridge(): Promise<BridgeSummary | null> {
    const cutoff = new Date(Date.now() - BRIDGE_ONLINE_WINDOW_MS);
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<
        Array<{
          id: string;
          name: string;
          receiptPrinter: string | null;
          documentPrinter: string | null;
          lastSeenAt: Date;
        }>
      >`
        SELECT id,
               name,
               receipt_printer AS "receiptPrinter",
               document_printer AS "documentPrinter",
               last_seen_at AS "lastSeenAt"
        FROM print_bridges
        WHERE last_seen_at >= ${cutoff}
        ORDER BY last_seen_at DESC
        LIMIT 1
      `;
      const row = rows[0];
      if (!row) return null;
      return {
        id: row.id,
        name: row.name,
        receiptPrinter: row.receiptPrinter,
        documentPrinter: row.documentPrinter,
        lastSeenAt: toIso(row.lastSeenAt) ?? new Date().toISOString(),
        online: true,
      };
    }

    const row = await prisma.printBridge.findFirst({
      where: { lastSeenAt: { gte: cutoff } },
      orderBy: { lastSeenAt: 'desc' },
    });
    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      receiptPrinter: row.receiptPrinter,
      documentPrinter: row.documentPrinter,
      lastSeenAt: row.lastSeenAt.toISOString(),
      online: true,
    };
  }

  private async maybeCleanupOldJobsPg(now: Date) {
    if (now.getTime() - this.lastCleanupAt < 3_600_000) return;
    this.lastCleanupAt = now.getTime();
    const cutoff = new Date(now.getTime() - JOB_RETENTION_DAYS * 86_400_000);
    await prisma
      .$executeRaw(
        Prisma.sql`
      DELETE FROM print_jobs
      WHERE created_at < ${cutoff}
        AND status IN ('PRINTED', 'FAILED')
    `,
      )
      .catch(() => undefined);
  }
}
