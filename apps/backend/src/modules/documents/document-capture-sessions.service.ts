import { BadRequestException, GoneException, Injectable, NotFoundException } from '@nestjs/common';
import { hasPgPool, Prisma, prisma, type UserRole } from '@inversiones/database';
import { randomBytes, randomUUID } from 'node:crypto';
import { DocumentsService } from './documents.service';
import { UploadedDocumentFile } from './document-processing.service';
import {
  assertClientAccess,
  resolvePortfolioScope,
  type PortfolioScope,
} from '../../common/portfolio-scope';

const CAPTURE_SESSION_TTL_MS = 30 * 60 * 1000;
const DEFAULT_MAX_UPLOADS = 5;

interface CaptureUploadInput {
  name: string;
  fileUrl: string;
  fileSize: number;
  mimeType: string;
  uploadedFile: UploadedDocumentFile;
}

@Injectable()
export class DocumentCaptureSessionsService {
  constructor(private documents: DocumentsService) {}

  async create(
    target: number | { clientId?: number; investorId?: string },
    createdById: string,
    scope: PortfolioScope,
  ) {
    const { clientId, investorId } = typeof target === 'number' ? { clientId: target } : target;
    if ((clientId != null) === (investorId != null)) {
      throw new BadRequestException('Exactly one of clientId or investorId is required');
    }
    if (clientId != null) await assertClientAccess(scope, clientId);
    let investor: { name: string } | null = null;
    if (investorId != null) {
      investor =
        typeof hasPgPool === 'function' && hasPgPool()
          ? ((
              await prisma.$queryRaw<Array<{ name: string }>>(Prisma.sql`
            SELECT name FROM investors WHERE id = ${investorId} LIMIT 1
          `)
            )[0] ?? null)
          : await prisma.investor.findUnique({ where: { id: investorId }, select: { name: true } });
      if (!investor) throw new NotFoundException('Investor not found');
    }
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const id = randomUUID();
      const token = this.generateToken();
      const expiresAt = new Date(Date.now() + CAPTURE_SESSION_TTL_MS);
      await prisma.$executeRaw(Prisma.sql`
        INSERT INTO document_capture_sessions (
          id, token, client_id, investor_id, created_by, expires_at, upload_count, max_uploads, created_at
        ) VALUES (
          ${id},
          ${token},
          ${clientId ?? null},
          ${investorId ?? null},
          ${createdById},
          ${expiresAt}::timestamp,
          0,
          ${DEFAULT_MAX_UPLOADS},
          NOW()
        )
      `);
      const rows =
        clientId == null
          ? []
          : await prisma.$queryRaw<Array<{ firstName: string; lastName: string }>>(Prisma.sql`
        SELECT first_name AS "firstName", last_name AS "lastName"
        FROM clients
        WHERE id = ${clientId}
        LIMIT 1
      `);
      return this.toSessionItem({
        token,
        clientId: clientId ?? null,
        investorId: investorId ?? null,
        investor,
        expiresAt,
        uploadCount: 0,
        maxUploads: DEFAULT_MAX_UPLOADS,
        client: rows[0] ?? { firstName: '', lastName: '' },
      });
    }
    const session = await prisma.documentCaptureSession.create({
      data: {
        token: this.generateToken(),
        clientId: clientId ?? null,
        investorId: investorId ?? null,
        createdById,
        expiresAt: new Date(Date.now() + CAPTURE_SESSION_TTL_MS),
        maxUploads: DEFAULT_MAX_UPLOADS,
      },
      include: {
        client: { select: { firstName: true, lastName: true } },
        investor: { select: { name: true } },
      },
    });

    return this.toSessionItem(session);
  }

  async findActive(token: string) {
    const session = await this.getActiveSession(token);
    return this.toSessionItem(session);
  }

  async upload(token: string, input: CaptureUploadInput) {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const updated = await prisma.$executeRaw(Prisma.sql`
        UPDATE document_capture_sessions
        SET upload_count = upload_count + 1
        WHERE token = ${token}
          AND used_at IS NULL
          AND closed_at IS NULL
          AND expires_at > NOW()
          AND upload_count < max_uploads
      `);

      if (updated === 0) {
        const existing = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
          SELECT id FROM document_capture_sessions WHERE token = ${token} LIMIT 1
        `);
        if (!existing[0]) throw new NotFoundException('Capture session not found');
        throw new GoneException('Capture session expired');
      }

      const sessionRows = await prisma.$queryRaw<
        Array<{
          token: string;
          clientId: number | null;
          investorId: string | null;
          investorName: string | null;
          createdById: string;
          firstName: string | null;
          lastName: string | null;
        }>
      >(Prisma.sql`
        SELECT s.token,
               s.client_id AS "clientId",
               s.investor_id AS "investorId",
               i.name AS "investorName",
               s.created_by AS "createdById",
               c.first_name AS "firstName",
               c.last_name AS "lastName"
        FROM document_capture_sessions s
        LEFT JOIN clients c ON c.id = s.client_id
        LEFT JOIN investors i ON i.id = s.investor_id
        WHERE s.token = ${token}
        LIMIT 1
      `);
      const session = sessionRows[0];
      if (!session) throw new NotFoundException('Capture session not found');

      const creatorRows = await prisma.$queryRaw<
        Array<{ role: UserRole; permissions: Record<string, boolean> | null }>
      >(Prisma.sql`
        SELECT role::text AS role, permissions FROM users WHERE id = ${session.createdById} LIMIT 1
      `);
      const scope = await resolvePortfolioScope({
        id: session.createdById,
        role: creatorRows[0]?.role ?? 'COLLECTOR',
        permissions: creatorRows[0]?.permissions,
      });

      try {
        return await this.documents.create(
          scope,
          {
            name: input.name,
            category: 'general',
            ...(session.investorId != null
              ? { investorId: session.investorId }
              : { clientId: Number(session.clientId) }),
            fileUrl: input.fileUrl,
            fileSize: input.fileSize,
            mimeType: input.mimeType,
            uploadedFile: input.uploadedFile,
          },
          session.createdById,
        );
      } catch (error) {
        await prisma
          .$executeRaw(
            Prisma.sql`
            UPDATE document_capture_sessions
            SET upload_count = GREATEST(0, upload_count - 1)
            WHERE token = ${token}
          `,
          )
          .catch(() => undefined);
        throw error;
      }
    }

    const reservation = await prisma.documentCaptureSession.updateMany({
      where: {
        token,
        usedAt: null,
        closedAt: null,
        expiresAt: { gt: new Date() },
        uploadCount: { lt: prisma.documentCaptureSession.fields.maxUploads },
      },
      data: { uploadCount: { increment: 1 } },
    });

    if (reservation.count === 0) {
      const existing = await prisma.documentCaptureSession.findUnique({ where: { token } });
      if (!existing) throw new NotFoundException('Capture session not found');
      throw new GoneException('Capture session expired');
    }

    const session = await prisma.documentCaptureSession.findUnique({
      where: { token },
      include: {
        client: { select: { firstName: true, lastName: true } },
        investor: { select: { name: true } },
      },
    });
    if (!session) throw new NotFoundException('Capture session not found');

    const creator = await prisma.user.findUnique({
      where: { id: session.createdById },
      select: { role: true, permissions: true },
    });
    const scope = await resolvePortfolioScope({
      id: session.createdById,
      role: creator?.role ?? 'COLLECTOR',
      permissions: creator?.permissions as Record<string, boolean> | null | undefined,
    });

    try {
      return await this.documents.create(
        scope,
        {
          name: input.name,
          category: 'general',
          ...(session.investorId != null
            ? { investorId: session.investorId }
            : { clientId: session.clientId! }),
          fileUrl: input.fileUrl,
          fileSize: input.fileSize,
          mimeType: input.mimeType,
          uploadedFile: input.uploadedFile,
        },
        session.createdById,
      );
    } catch (error) {
      await prisma.documentCaptureSession
        .update({
          where: { token },
          data: { uploadCount: { decrement: 1 } },
        })
        .catch(() => undefined);
      throw error;
    }
  }

  async close(token: string) {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<
        Array<{
          id: string;
          token: string;
          clientId: number | null;
          investorId: string | null;
          createdById: string;
          expiresAt: Date;
          usedAt: Date | null;
          closedAt: Date | null;
          uploadCount: number;
          maxUploads: number;
          createdAt: Date;
        }>
      >(Prisma.sql`
        SELECT id, token, client_id AS "clientId", investor_id AS "investorId", created_by AS "createdById",
               expires_at AS "expiresAt", used_at AS "usedAt", closed_at AS "closedAt",
               upload_count AS "uploadCount", max_uploads AS "maxUploads", created_at AS "createdAt"
        FROM document_capture_sessions
        WHERE token = ${token}
        LIMIT 1
      `);
      const session = rows[0];
      if (!session) throw new NotFoundException('Capture session not found');
      if (session.closedAt) return session;

      const updatedRows = await prisma.$queryRaw<typeof rows>(Prisma.sql`
        UPDATE document_capture_sessions
        SET closed_at = NOW()
        WHERE token = ${token}
        RETURNING id, token, client_id AS "clientId", investor_id AS "investorId", created_by AS "createdById",
                  expires_at AS "expiresAt", used_at AS "usedAt", closed_at AS "closedAt",
                  upload_count AS "uploadCount", max_uploads AS "maxUploads", created_at AS "createdAt"
      `);
      return updatedRows[0];
    }

    const session = await prisma.documentCaptureSession.findUnique({ where: { token } });
    if (!session) throw new NotFoundException('Capture session not found');
    if (session.closedAt) return session;

    return prisma.documentCaptureSession.update({
      where: { token },
      data: { closedAt: new Date() },
    });
  }

  private async getActiveSession(token: string) {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const rows = await prisma.$queryRaw<
        Array<{
          token: string;
          clientId: number | null;
          investorId: string | null;
          investorName: string | null;
          expiresAt: Date;
          usedAt: Date | null;
          closedAt: Date | null;
          uploadCount: number;
          maxUploads: number;
          firstName: string | null;
          lastName: string | null;
        }>
      >(Prisma.sql`
        SELECT s.token,
               s.client_id AS "clientId",
               s.investor_id AS "investorId",
               i.name AS "investorName",
               s.expires_at AS "expiresAt",
               s.used_at AS "usedAt",
               s.closed_at AS "closedAt",
               s.upload_count AS "uploadCount",
               s.max_uploads AS "maxUploads",
               c.first_name AS "firstName",
               c.last_name AS "lastName"
        FROM document_capture_sessions s
        LEFT JOIN clients c ON c.id = s.client_id
        LEFT JOIN investors i ON i.id = s.investor_id
        WHERE s.token = ${token}
        LIMIT 1
      `);
      const row = rows[0];
      if (!row) throw new NotFoundException('Capture session not found');
      const expiresAt = row.expiresAt instanceof Date ? row.expiresAt : new Date(row.expiresAt);
      if (
        row.usedAt ||
        row.closedAt ||
        expiresAt.getTime() <= Date.now() ||
        Number(row.uploadCount) >= Number(row.maxUploads)
      ) {
        throw new GoneException('Capture session expired');
      }
      return {
        token: row.token,
        clientId: row.clientId == null ? null : Number(row.clientId),
        investorId: row.investorId,
        investor: row.investorName == null ? null : { name: row.investorName },
        expiresAt,
        uploadCount: Number(row.uploadCount),
        maxUploads: Number(row.maxUploads),
        client:
          row.clientId == null
            ? null
            : { firstName: row.firstName ?? '', lastName: row.lastName ?? '' },
      };
    }

    const session = await prisma.documentCaptureSession.findUnique({
      where: { token },
      include: {
        client: { select: { firstName: true, lastName: true } },
        investor: { select: { name: true } },
      },
    });

    if (!session) throw new NotFoundException('Capture session not found');
    if (
      session.usedAt ||
      session.closedAt ||
      session.expiresAt.getTime() <= Date.now() ||
      session.uploadCount >= session.maxUploads
    ) {
      throw new GoneException('Capture session expired');
    }

    return session;
  }

  private toSessionItem(session: {
    token: string;
    clientId: number | null;
    investorId?: string | null;
    investor?: { name: string } | null;
    expiresAt: Date;
    uploadCount?: number;
    maxUploads?: number;
    client: { firstName: string; lastName: string } | null;
  }) {
    const ownerName =
      session.investorId != null
        ? (session.investor?.name ?? '')
        : `${session.client?.firstName ?? ''} ${session.client?.lastName ?? ''}`.trim();
    return {
      token: session.token,
      clientId: session.clientId,
      investorId: session.investorId ?? null,
      clientName: ownerName,
      ownerName,
      ownerKind: session.investorId != null ? 'investor' : 'client',
      expiresAt: session.expiresAt.toISOString(),
      uploadCount: session.uploadCount,
      maxUploads: session.maxUploads,
    };
  }

  private generateToken() {
    return randomBytes(24).toString('base64url');
  }
}
