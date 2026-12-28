import {
  GoneException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { hasPgPool, prisma, runPgTransaction } from '@inversiones/database';
import { randomBytes, randomUUID } from 'node:crypto';
import { assertClientAccess, type PortfolioScope } from '../../common/portfolio-scope';

const CAPTURE_SESSION_TTL_MS = 10 * 60 * 1000;
const MAX_PHOTO_DATA_LENGTH = 1_500_000;

interface CapturedPhotoInput {
  contents: Buffer;
  mimeType: string;
}

type DirectCaptureSession = {
  id: string;
  token: string;
  clientId: number | null;
  createdById: string;
  expiresAt: Date;
  uploadedAt: Date | null;
  closedAt: Date | null;
  photoData: string | null;
  createdAt: Date;
  client: { firstName: string; lastName: string } | null;
};

@Injectable()
export class ClientPhotoCaptureSessionsService {
  async create(clientId: number | undefined, createdById: string, scope: PortfolioScope) {
    if (clientId) {
      await assertClientAccess(scope, clientId);
      if (typeof hasPgPool === 'function' && hasPgPool()) {
        const clients = await prisma.$queryRaw<Array<{ id: number }>>`
          SELECT id FROM clients WHERE id = ${clientId} LIMIT 1
        `;
        if (!clients[0]) throw new NotFoundException('Client not found');
      } else {
        const client = await prisma.client.findUnique({
          where: { id: clientId },
          select: { id: true },
        });
        if (!client) throw new NotFoundException('Client not found');
      }
    }

    if (typeof hasPgPool === 'function' && hasPgPool()) {
      await runPgTransaction(
        (tx) => tx.$executeRaw`DELETE FROM client_photo_capture_sessions WHERE expires_at < NOW()`,
      ).catch(() => undefined);
      const session = await runPgTransaction(async (tx) => {
        const id = randomUUID();
        const token = randomBytes(24).toString('base64url');
        const expiresAt = new Date(Date.now() + CAPTURE_SESSION_TTL_MS);
        const [row] = await tx.$queryRaw<DirectCaptureSession[]>`
          WITH inserted AS (
            INSERT INTO client_photo_capture_sessions (
              id, token, client_id, created_by, expires_at
            ) VALUES (${id}, ${token}, ${clientId ?? null}, ${createdById}, ${expiresAt})
            RETURNING *
          )
          SELECT i.id, i.token, i.client_id AS "clientId", i.created_by AS "createdById",
            i.expires_at AS "expiresAt", i.uploaded_at AS "uploadedAt",
            i.closed_at AS "closedAt", i.photo_data AS "photoData", i.created_at AS "createdAt",
            CASE WHEN c.id IS NULL THEN NULL ELSE jsonb_build_object(
              'firstName', c.first_name, 'lastName', c.last_name
            ) END AS client
          FROM inserted i LEFT JOIN clients c ON c.id = i.client_id
        `;
        return row;
      });
      return this.toSessionItem(session);
    }

    await prisma.clientPhotoCaptureSession
      .deleteMany({ where: { expiresAt: { lt: new Date() } } })
      .catch(() => undefined);

    const session = await prisma.clientPhotoCaptureSession.create({
      data: {
        token: randomBytes(24).toString('base64url'),
        clientId: clientId ?? null,
        createdById,
        expiresAt: new Date(Date.now() + CAPTURE_SESSION_TTL_MS),
      },
      include: { client: { select: { firstName: true, lastName: true } } },
    });

    return this.toSessionItem(session);
  }

  async findPublic(token: string) {
    const session = await this.findActive(token);
    return this.toSessionItem(session);
  }

  async getStatus(token: string, userId: string) {
    const session = await this.findOwned(token, userId);
    return this.toSessionItem(session);
  }

  async getPhoto(token: string, userId: string) {
    const session = await this.findOwned(token, userId);
    if (!session.photoData) throw new NotFoundException('Captured photo not found');
    return { photo: session.photoData };
  }

  async upload(token: string, input: CapturedPhotoInput) {
    const photoData = `data:${input.mimeType};base64,${input.contents.toString('base64')}`;
    if (photoData.length > MAX_PHOTO_DATA_LENGTH) {
      throw new PayloadTooLargeException('Captured photo is too large');
    }

    if (typeof hasPgPool === 'function' && hasPgPool()) {
      await runPgTransaction(async (tx) => {
        const updated = await tx.$executeRaw`
          UPDATE client_photo_capture_sessions
          SET photo_data = ${photoData}, uploaded_at = NOW()
          WHERE token = ${token} AND photo_data IS NULL AND closed_at IS NULL AND expires_at > NOW()
        `;
        if (updated === 0) {
          const existing = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id FROM client_photo_capture_sessions WHERE token = ${token} LIMIT 1
          `;
          if (!existing[0]) throw new NotFoundException('Photo capture session not found');
          throw new GoneException('Photo capture session expired');
        }
      });
      return { uploaded: true };
    }

    const updated = await prisma.clientPhotoCaptureSession.updateMany({
      where: {
        token,
        photoData: null,
        closedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { photoData, uploadedAt: new Date() },
    });

    if (updated.count === 0) {
      const existing = await prisma.clientPhotoCaptureSession.findUnique({ where: { token } });
      if (!existing) throw new NotFoundException('Photo capture session not found');
      throw new GoneException('Photo capture session expired');
    }

    return { uploaded: true };
  }

  async close(token: string, userId: string) {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      await runPgTransaction(async (tx) => {
        const deleted = await tx.$executeRaw`
          DELETE FROM client_photo_capture_sessions
          WHERE token = ${token} AND created_by = ${userId}
        `;
        if (deleted === 0) throw new NotFoundException('Photo capture session not found');
      });
      return { closed: true };
    }
    const session = await prisma.clientPhotoCaptureSession.findFirst({
      where: { token, createdById: userId },
      select: { id: true },
    });
    if (!session) throw new NotFoundException('Photo capture session not found');

    await prisma.clientPhotoCaptureSession.delete({ where: { id: session.id } });
    return { closed: true };
  }

  private async findActive(token: string) {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const [session] = await prisma.$queryRaw<DirectCaptureSession[]>`
        SELECT s.id, s.token, s.client_id AS "clientId", s.created_by AS "createdById",
          s.expires_at AS "expiresAt", s.uploaded_at AS "uploadedAt",
          s.closed_at AS "closedAt", s.photo_data AS "photoData", s.created_at AS "createdAt",
          CASE WHEN c.id IS NULL THEN NULL ELSE jsonb_build_object(
            'firstName', c.first_name, 'lastName', c.last_name
          ) END AS client
        FROM client_photo_capture_sessions s LEFT JOIN clients c ON c.id = s.client_id
        WHERE s.token = ${token} LIMIT 1
      `;
      if (!session) throw new NotFoundException('Photo capture session not found');
      if (session.closedAt || session.expiresAt.getTime() <= Date.now() || session.photoData) {
        throw new GoneException('Photo capture session expired');
      }
      return session;
    }
    const session = await prisma.clientPhotoCaptureSession.findUnique({
      where: { token },
      include: { client: { select: { firstName: true, lastName: true } } },
    });
    if (!session) throw new NotFoundException('Photo capture session not found');
    if (session.closedAt || session.expiresAt.getTime() <= Date.now() || session.photoData) {
      throw new GoneException('Photo capture session expired');
    }
    return session;
  }

  private async findOwned(token: string, userId: string) {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const [session] = await prisma.$queryRaw<DirectCaptureSession[]>`
        SELECT s.id, s.token, s.client_id AS "clientId", s.created_by AS "createdById",
          s.expires_at AS "expiresAt", s.uploaded_at AS "uploadedAt",
          s.closed_at AS "closedAt", s.photo_data AS "photoData", s.created_at AS "createdAt",
          CASE WHEN c.id IS NULL THEN NULL ELSE jsonb_build_object(
            'firstName', c.first_name, 'lastName', c.last_name
          ) END AS client
        FROM client_photo_capture_sessions s LEFT JOIN clients c ON c.id = s.client_id
        WHERE s.token = ${token} AND s.created_by = ${userId} LIMIT 1
      `;
      if (!session) throw new NotFoundException('Photo capture session not found');
      if (session.closedAt || session.expiresAt.getTime() <= Date.now()) {
        throw new GoneException('Photo capture session expired');
      }
      return session;
    }
    const session = await prisma.clientPhotoCaptureSession.findFirst({
      where: { token, createdById: userId },
      include: { client: { select: { firstName: true, lastName: true } } },
    });
    if (!session) throw new NotFoundException('Photo capture session not found');
    if (session.closedAt || session.expiresAt.getTime() <= Date.now()) {
      throw new GoneException('Photo capture session expired');
    }
    return session;
  }

  private toSessionItem(session: {
    token: string;
    clientId: number | null;
    expiresAt: Date;
    photoData: string | null;
    client: { firstName: string; lastName: string } | null;
  }) {
    return {
      token: session.token,
      clientId: session.clientId ?? undefined,
      clientName: session.client
        ? `${session.client.firstName} ${session.client.lastName}`.trim()
        : 'Nuevo cliente',
      expiresAt: session.expiresAt.toISOString(),
      photoReady: Boolean(session.photoData),
    };
  }
}
