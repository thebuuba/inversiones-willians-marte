import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { hasPgPool, Prisma, prisma } from '@inversiones/database';
import { FileStorageService } from '../../common/storage/file-storage.service';
import { AuditService } from '../audit/audit.service';
import {
  assertClientAccess,
  assertLoanAccess,
  clientScopeSql,
  clientWhereVisible,
  loanScopeSql,
  loanWhereVisible,
  type PortfolioScope,
} from '../../common/portfolio-scope';
import { cachedRead, invalidateReadCaches, scopeCacheKey } from '../../common/read-cache';
import {
  DocumentProcessingResult,
  DocumentProcessingService,
  UploadedDocumentFile,
} from './document-processing.service';

interface CreateDocumentInput {
  name: string;
  category: string;
  clientId?: number;
  investorId?: string;
  loanId?: string;
  notes?: string;
  fileUrl: string;
  fileSize: number;
  mimeType: string;
  uploadedFile?: UploadedDocumentFile;
}

@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);
  constructor(
    private audit: AuditService,
    private documentProcessing: DocumentProcessingService,
    private storage: FileStorageService,
  ) {}

  async create(scope: PortfolioScope, dto: CreateDocumentInput, userId: string) {
    if (dto.loanId) {
      await assertLoanAccess(scope, dto.loanId);
      const loan =
        typeof hasPgPool === 'function' && hasPgPool()
          ? (
              await prisma.$queryRaw<Array<{ clientId: number }>>(Prisma.sql`
                SELECT client_id AS "clientId" FROM loans WHERE id = ${dto.loanId} LIMIT 1
              `)
            )[0]
          : await prisma.loan.findUnique({
              where: { id: dto.loanId },
              select: { clientId: true },
            });
      if (!loan) throw new NotFoundException('Loan not found');
      if (dto.clientId != null && dto.clientId !== loan.clientId) {
        throw new BadRequestException('Client and loan must belong to the same client');
      }
    }
    if (dto.clientId && !dto.loanId) await assertClientAccess(scope, dto.clientId);
    const processing = dto.uploadedFile
      ? await this.documentProcessing.analyze(dto.uploadedFile)
      : this.defaultProcessing(dto.fileUrl);

    try {
      if (dto.uploadedFile?.buffer) {
        await this.storage.put(dto.fileUrl, dto.uploadedFile.buffer, dto.mimeType);
      }
      if (processing.processedFileUrl && processing.processedContents) {
        await this.storage.put(
          processing.processedFileUrl,
          processing.processedContents,
          'image/webp',
        );
      }
      if (typeof hasPgPool === 'function' && hasPgPool()) {
        const id = randomUUID();
        const rows = await prisma.$queryRaw(Prisma.sql`
          INSERT INTO documents (
            id, name, category, client_id, investor_id, loan_id, notes,
            file_url, file_size, mime_type, original_file_url, processed_file_url,
            document_type, detection_confidence, processing_status, processing_notes,
            uploaded_by, created_at, updated_at
          ) VALUES (
            ${id},
            ${dto.name},
            ${dto.category},
            ${dto.clientId ?? null},
            ${dto.investorId ?? null},
            ${dto.loanId ?? null},
            ${dto.notes ?? null},
            ${dto.fileUrl},
            ${dto.fileSize},
            ${dto.mimeType},
            ${processing.originalFileUrl},
            ${processing.processedFileUrl ?? null},
            ${processing.documentType},
            ${processing.detectionConfidence},
            ${processing.processingStatus},
            ${processing.processingNotes ?? null},
            ${userId},
            NOW(),
            NOW()
          )
          RETURNING
            id,
            client_id AS "clientId",
            investor_id AS "investorId",
            loan_id AS "loanId",
            name,
            category,
            file_url AS "fileUrl",
            file_size AS "fileSize",
            mime_type AS "mimeType",
            original_file_url AS "originalFileUrl",
            processed_file_url AS "processedFileUrl",
            document_type AS "documentType",
            detection_confidence AS "detectionConfidence",
            processing_status AS "processingStatus",
            processing_notes AS "processingNotes",
            notes,
            uploaded_by AS "uploadedById",
            created_at AS "createdAt",
            updated_at AS "updatedAt"
        `);
        invalidateReadCaches();
        return (rows as Array<Record<string, unknown>>)[0];
      }
      const created = await prisma.document.create({
        data: {
          name: dto.name,
          category: dto.category,
          clientId: dto.clientId ?? null,
          investorId: dto.investorId ?? null,
          loanId: dto.loanId ?? null,
          notes: dto.notes ?? null,
          fileUrl: dto.fileUrl,
          fileSize: dto.fileSize,
          mimeType: dto.mimeType,
          originalFileUrl: processing.originalFileUrl,
          processedFileUrl: processing.processedFileUrl ?? null,
          documentType: processing.documentType,
          detectionConfidence: processing.detectionConfidence,
          processingStatus: processing.processingStatus,
          processingNotes: processing.processingNotes ?? null,
          uploadedById: userId,
        },
      });
      invalidateReadCaches();
      return created;
    } catch (error) {
      await this.removeStoredFiles([
        dto.fileUrl,
        processing.originalFileUrl,
        processing.processedFileUrl,
      ]);
      throw error;
    }
  }

  private defaultProcessing(fileUrl: string): DocumentProcessingResult {
    return {
      originalFileUrl: fileUrl,
      documentType: 'otro',
      detectionConfidence: 0,
      processingStatus: 'not_applicable',
      processingNotes: 'Documento creado sin archivo analizable.',
    };
  }

  async findAll(
    scope: PortfolioScope,
    clientId?: number,
    investorId?: string,
    take = 100,
    skip = 0,
  ) {
    return cachedRead(
      `documents:all:${scopeCacheKey(scope)}:${clientId ?? ''}:${investorId ?? ''}:${take}:${skip}`,
      30_000,
      async () => {
        if (typeof hasPgPool === 'function' && hasPgPool()) {
          const conditions: Prisma.Sql[] = [];
          if (clientId) conditions.push(Prisma.sql`d.client_id = ${clientId}`);
          if (investorId) conditions.push(Prisma.sql`d.investor_id = ${investorId}`);
          if (!scope.isAdmin) {
            const visibleLoan = loanScopeSql(scope, 'l');
            const visibleClient = clientScopeSql(scope, 'c');
            conditions.push(
              Prisma.sql`(d.loan_id IS NULL OR EXISTS (SELECT 1 FROM loans l WHERE l.id = d.loan_id AND ${visibleLoan}))`,
            );
            conditions.push(
              Prisma.sql`(d.investor_id IS NOT NULL OR EXISTS (SELECT 1 FROM clients c WHERE c.id = d.client_id AND ${visibleClient}) OR EXISTS (SELECT 1 FROM loans l WHERE l.id = d.loan_id AND ${visibleLoan}))`,
            );
          }
          const whereSql =
            conditions.length > 0
              ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`
              : Prisma.empty;
          return prisma.$queryRaw(Prisma.sql`
            SELECT d.id,
                   d.client_id AS "clientId",
                   d.investor_id AS "investorId",
                   d.loan_id AS "loanId",
                   d.name,
                   d.category,
                   d.file_url AS "fileUrl",
                   d.file_size AS "fileSize",
                   d.mime_type AS "mimeType",
                   d.original_file_url AS "originalFileUrl",
                   d.processed_file_url AS "processedFileUrl",
                   d.document_type AS "documentType",
                   d.detection_confidence AS "detectionConfidence",
                   d.processing_status AS "processingStatus",
                   d.processing_notes AS "processingNotes",
                   d.notes,
                   d.uploaded_by AS "uploadedById",
                   d.created_at AS "createdAt",
                   d.updated_at AS "updatedAt"
            FROM documents d
            ${whereSql}
            ORDER BY d.created_at DESC
            LIMIT ${take} OFFSET ${skip}
          `);
        }
        const where: Record<string, unknown> = {};
        if (clientId) where.clientId = clientId;
        if (investorId) where.investorId = investorId;
        if (!scope.isAdmin) {
          const clientScope = clientWhereVisible(scope);
          const loanScope = loanWhereVisible(scope);
          const visibleLoans = await prisma.loan.findMany({
            where: loanScope,
            select: { id: true },
          });
          const visibleLoanIds = visibleLoans.map((loan) => loan.id);
          where.AND = [{ OR: [{ loanId: null }, { loanId: { in: visibleLoanIds } }] }];
          where.OR = [
            { investorId: { not: null } },
            ...(clientScope ? [{ client: { is: clientScope } }] : []),
            { loanId: { in: visibleLoanIds } },
          ];
        }
        return prisma.document.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          take,
          skip,
        });
      },
    );
  }

  async updateName(scope: PortfolioScope, id: string, name: string, userId: string) {
    await this.assertDocumentAccess(scope, id);
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const existing = (
        await prisma.$queryRaw<Array<{ id: string; name: string; clientId: number | null }>>(
          Prisma.sql`
            SELECT id, name, client_id AS "clientId" FROM documents WHERE id = ${id} LIMIT 1
          `,
        )
      )[0];
      if (!existing) throw new NotFoundException('Document not found');

      const normalizedName = name.trim();
      const updatedRows = await prisma.$queryRaw(Prisma.sql`
        UPDATE documents
        SET name = ${normalizedName}, updated_at = NOW()
        WHERE id = ${id}
        RETURNING
          id,
          client_id AS "clientId",
          investor_id AS "investorId",
          loan_id AS "loanId",
          name,
          category,
          file_url AS "fileUrl",
          file_size AS "fileSize",
          mime_type AS "mimeType",
          original_file_url AS "originalFileUrl",
          processed_file_url AS "processedFileUrl",
          document_type AS "documentType",
          detection_confidence AS "detectionConfidence",
          processing_status AS "processingStatus",
          processing_notes AS "processingNotes",
          notes,
          uploaded_by AS "uploadedById",
          created_at AS "createdAt",
          updated_at AS "updatedAt"
      `);
      invalidateReadCaches();

      if (existing.clientId) {
        await this.audit.log({
          userId,
          clientId: existing.clientId,
          entityType: 'Document',
          entityId: existing.id,
          action: 'DOCUMENT_RENAMED',
          oldValues: { name: existing.name },
          newValues: { name: normalizedName },
        });
      }

      return (updatedRows as Array<Record<string, unknown>>)[0];
    }
    const document = await prisma.document.findUnique({ where: { id } });
    if (!document) throw new NotFoundException('Document not found');

    const normalizedName = name.trim();
    const updated = await prisma.document.update({
      where: { id },
      data: { name: normalizedName },
    });
    invalidateReadCaches();

    if (document.clientId) {
      await this.audit.log({
        userId,
        clientId: document.clientId,
        entityType: 'Document',
        entityId: document.id,
        action: 'DOCUMENT_RENAMED',
        oldValues: { name: document.name },
        newValues: { name: normalizedName },
      });
    }

    return updated;
  }

  async getFileForDownload(scope: PortfolioScope, id: string, preferProcessed = false) {
    await this.assertDocumentAccess(scope, id);
    const document =
      typeof hasPgPool === 'function' && hasPgPool()
        ? (
            await prisma.$queryRaw<
              Array<{
                id: string;
                name: string;
                fileUrl: string | null;
                processedFileUrl: string | null;
                mimeType: string | null;
              }>
            >(Prisma.sql`
              SELECT id,
                     name,
                     file_url AS "fileUrl",
                     processed_file_url AS "processedFileUrl",
                     mime_type AS "mimeType"
              FROM documents
              WHERE id = ${id}
              LIMIT 1
            `)
          )[0]
        : await prisma.document.findUnique({ where: { id } });
    if (!document?.fileUrl) throw new NotFoundException('Document file not found');

    const candidates =
      preferProcessed && document.processedFileUrl
        ? [
            { storedFile: document.processedFileUrl, mimeType: 'image/webp' },
            { storedFile: document.fileUrl, mimeType: document.mimeType },
          ]
        : [{ storedFile: document.fileUrl, mimeType: document.mimeType }];
    for (const candidate of candidates) {
      const contents = await this.storage.get(candidate.storedFile);
      if (contents) {
        return {
          contents,
          filename: document.name,
          mimeType: candidate.mimeType ?? 'application/octet-stream',
        };
      }
    }

    throw new NotFoundException('Document file not found');
  }

  async remove(scope: PortfolioScope, id: string, userId: string) {
    await this.assertDocumentAccess(scope, id);
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const document = (
        await prisma.$queryRaw<
          Array<{
            id: string;
            name: string;
            clientId: number | null;
            fileUrl: string | null;
            originalFileUrl: string | null;
            processedFileUrl: string | null;
          }>
        >(Prisma.sql`
          SELECT id,
                 name,
                 client_id AS "clientId",
                 file_url AS "fileUrl",
                 original_file_url AS "originalFileUrl",
                 processed_file_url AS "processedFileUrl"
          FROM documents
          WHERE id = ${id}
          LIMIT 1
        `)
      )[0];
      if (!document) throw new NotFoundException('Document not found');

      await prisma.$executeRaw(Prisma.sql`DELETE FROM documents WHERE id = ${id}`);
      invalidateReadCaches();
      await this.removeStoredFiles([
        document.fileUrl,
        document.originalFileUrl,
        document.processedFileUrl,
      ]);
      if (document.clientId) {
        await this.audit.log({
          userId,
          clientId: document.clientId,
          entityType: 'Document',
          entityId: document.id,
          action: 'DOCUMENT_DELETED',
          newValues: { name: document.name },
        });
      }
      return;
    }
    const document = await prisma.document.findUnique({ where: { id } });
    if (!document) throw new NotFoundException('Document not found');

    await prisma.document.delete({ where: { id } });
    invalidateReadCaches();
    await this.removeStoredFiles([
      document.fileUrl,
      document.originalFileUrl,
      document.processedFileUrl,
    ]);
    if (document?.clientId) {
      await this.audit.log({
        userId,
        clientId: document.clientId,
        entityType: 'Document',
        entityId: document.id,
        action: 'DOCUMENT_DELETED',
        newValues: { name: document.name },
      });
    }
  }

  private async assertDocumentAccess(scope: PortfolioScope, id: string) {
    const document =
      typeof hasPgPool === 'function' && hasPgPool()
        ? (
            await prisma.$queryRaw<
              Array<{ id: string; clientId: number | null; loanId: string | null }>
            >(Prisma.sql`
              SELECT id, client_id AS "clientId", loan_id AS "loanId"
              FROM documents
              WHERE id = ${id}
              LIMIT 1
            `)
          )[0]
        : await prisma.document.findUnique({
            where: { id },
            select: { id: true, clientId: true, loanId: true },
          });
    if (!document) throw new NotFoundException('Document not found');
    if (scope.isAdmin) return;
    if (document.loanId) await assertLoanAccess(scope, document.loanId);
    if (document.clientId !== null) {
      await assertClientAccess(scope, document.clientId);
    }
  }

  private async removeStoredFiles(filenames: Array<string | null | undefined>) {
    const uniqueFilenames = new Set(filenames.filter((value): value is string => Boolean(value)));
    try {
      await this.storage.delete([...uniqueFilenames]);
    } catch (error) {
      this.logger.error('No se pudieron eliminar uno o mas archivos almacenados', error);
    }
  }
}
