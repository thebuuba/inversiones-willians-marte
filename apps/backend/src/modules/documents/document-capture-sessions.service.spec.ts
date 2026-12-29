import {
  BadRequestException,
  ForbiddenException,
  GoneException,
  NotFoundException,
} from '@nestjs/common';
import { hasPgPool, prisma } from '@inversiones/database';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DocumentCaptureSessionsController } from './document-capture-sessions.controller';
import { CreateDocumentCaptureSessionDto } from './dto/create-document-capture-session.dto';
import { DocumentCaptureSessionsService } from './document-capture-sessions.service';
import { DocumentsService } from './documents.service';
import type { PortfolioScope } from '../../common/portfolio-scope';

const adminScope: PortfolioScope = { userId: 'admin', isAdmin: true, portfolioIds: [] };

jest.mock('@inversiones/database', () => ({
  hasPgPool: jest.fn().mockReturnValue(false),
  Prisma: {
    sql: (strings: TemplateStringsArray, ...values: unknown[]) => ({
      sql: strings.join('?'),
      values,
    }),
  },
  prisma: {
    $executeRaw: jest.fn(),
    $queryRaw: jest.fn(),
    investor: { findUnique: jest.fn() },
    userPortfolio: { findMany: jest.fn().mockResolvedValue([]) },
    documentCaptureSession: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      fields: {
        maxUploads: 'maxUploads',
      },
    },
    user: {
      findUnique: jest.fn().mockResolvedValue({ role: 'ADMIN' }),
    },
  },
}));

describe('DocumentCaptureSessionsService', () => {
  const documents = { create: jest.fn() } as unknown as jest.Mocked<DocumentsService>;
  let service: DocumentCaptureSessionsService;

  beforeEach(() => {
    service = new DocumentCaptureSessionsService(documents);
  });

  afterEach(() => jest.clearAllMocks());

  it('creates a temporary capture session for a client', async () => {
    jest.mocked(prisma.documentCaptureSession.create).mockResolvedValue({
      token: 'capture-token',
      clientId: 8,
      expiresAt: new Date('2026-06-11T14:40:00.000Z'),
      client: { firstName: 'Juan', lastName: 'Perez' },
    } as any);

    await expect(service.create(8, 'user-1', adminScope)).resolves.toEqual({
      token: 'capture-token',
      clientId: 8,
      clientName: 'Juan Perez',
      investorId: null,
      ownerKind: 'client',
      ownerName: 'Juan Perez',
      expiresAt: '2026-06-11T14:40:00.000Z',
    });

    expect(prisma.documentCaptureSession.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        clientId: 8,
        createdById: 'user-1',
        token: expect.any(String),
        expiresAt: expect.any(Date),
      }),
      include: {
        client: { select: { firstName: true, lastName: true } },
        investor: { select: { name: true } },
      },
    });
  });

  it('returns session details for an active token', async () => {
    jest.mocked(prisma.documentCaptureSession.findUnique).mockResolvedValue({
      token: 'active-token',
      clientId: 8,
      usedAt: null,
      closedAt: null,
      uploadCount: 0,
      maxUploads: 5,
      expiresAt: new Date(Date.now() + 60_000),
      client: { firstName: 'Ana', lastName: 'Diaz' },
    } as any);

    await expect(service.findActive('active-token')).resolves.toMatchObject({
      token: 'active-token',
      clientId: 8,
      clientName: 'Ana Diaz',
    });
  });

  it('throws NotFoundException when token does not exist', async () => {
    jest.mocked(prisma.documentCaptureSession.findUnique).mockResolvedValue(null);

    await expect(service.findActive('missing-token')).rejects.toThrow(NotFoundException);
  });

  it('throws GoneException when token is expired or already used', async () => {
    jest.mocked(prisma.documentCaptureSession.findUnique).mockResolvedValue({
      token: 'expired-token',
      clientId: 8,
      usedAt: null,
      closedAt: null,
      uploadCount: 0,
      maxUploads: 5,
      expiresAt: new Date(Date.now() - 60_000),
      client: { firstName: 'Ana', lastName: 'Diaz' },
    } as any);

    await expect(service.findActive('expired-token')).rejects.toThrow(GoneException);
  });

  it('throws GoneException when token is closed', async () => {
    jest.mocked(prisma.documentCaptureSession.findUnique).mockResolvedValue({
      token: 'closed-token',
      clientId: 8,
      usedAt: null,
      closedAt: new Date(),
      uploadCount: 0,
      maxUploads: 5,
      expiresAt: new Date(Date.now() + 60_000),
      client: { firstName: 'Ana', lastName: 'Diaz' },
    } as any);

    await expect(service.findActive('closed-token')).rejects.toThrow(GoneException);
  });

  it('throws GoneException when upload limit is reached', async () => {
    jest.mocked(prisma.documentCaptureSession.findUnique).mockResolvedValue({
      token: 'full-token',
      clientId: 8,
      usedAt: null,
      closedAt: null,
      uploadCount: 5,
      maxUploads: 5,
      expiresAt: new Date(Date.now() + 60_000),
      client: { firstName: 'Ana', lastName: 'Diaz' },
    } as any);

    await expect(service.findActive('full-token')).rejects.toThrow(GoneException);
  });

  it('reserves upload capacity before creating the document', async () => {
    jest.mocked(prisma.documentCaptureSession.updateMany).mockResolvedValue({ count: 1 });
    jest.mocked(prisma.documentCaptureSession.findUnique).mockResolvedValue({
      token: 'active-token',
      clientId: 8,
      createdById: 'user-1',
      usedAt: null,
      closedAt: null,
      uploadCount: 1,
      maxUploads: 5,
      expiresAt: new Date(Date.now() + 60_000),
      client: { firstName: 'Ana', lastName: 'Diaz' },
    } as any);
    documents.create.mockResolvedValue({ id: 'doc-1' });

    await service.upload('active-token', {
      name: 'cedula',
      fileUrl: 'cedula.webp',
      fileSize: 100,
      mimeType: 'image/webp',
      uploadedFile: {
        filename: 'cedula.webp',
        originalname: 'cedula.webp',
        mimetype: 'image/webp',
      },
    });

    expect(prisma.documentCaptureSession.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        token: 'active-token',
        closedAt: null,
        usedAt: null,
        uploadCount: { lt: expect.anything() },
      }),
      data: { uploadCount: { increment: 1 } },
    });
    expect(documents.create).toHaveBeenCalled();
    expect(prisma.documentCaptureSession.update).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: { uploadCount: { increment: 1 } },
      }),
    );
  });

  it('throws GoneException when upload capacity cannot be reserved for an existing token', async () => {
    jest.mocked(prisma.documentCaptureSession.updateMany).mockResolvedValue({ count: 0 });
    jest.mocked(prisma.documentCaptureSession.findUnique).mockResolvedValue({
      token: 'full-token',
      clientId: 8,
    } as any);

    await expect(
      service.upload('full-token', {
        name: 'cedula',
        fileUrl: 'cedula.webp',
        fileSize: 100,
        mimeType: 'image/webp',
        uploadedFile: {
          filename: 'cedula.webp',
          originalname: 'cedula.webp',
          mimetype: 'image/webp',
        },
      }),
    ).rejects.toThrow(GoneException);

    expect(documents.create).not.toHaveBeenCalled();
  });

  it('throws NotFoundException when upload capacity cannot be reserved for a missing token', async () => {
    jest.mocked(prisma.documentCaptureSession.updateMany).mockResolvedValue({ count: 0 });
    jest.mocked(prisma.documentCaptureSession.findUnique).mockResolvedValue(null);

    await expect(
      service.upload('missing-token', {
        name: 'cedula',
        fileUrl: 'cedula.webp',
        fileSize: 100,
        mimeType: 'image/webp',
        uploadedFile: {
          filename: 'cedula.webp',
          originalname: 'cedula.webp',
          mimetype: 'image/webp',
        },
      }),
    ).rejects.toThrow(NotFoundException);

    expect(documents.create).not.toHaveBeenCalled();
  });

  it('rolls back the reserved upload count when document creation fails', async () => {
    jest.mocked(prisma.documentCaptureSession.updateMany).mockResolvedValue({ count: 1 });
    jest
      .mocked(prisma.documentCaptureSession.update)
      .mockResolvedValue({ token: 'active-token' } as any);
    jest.mocked(prisma.documentCaptureSession.findUnique).mockResolvedValue({
      token: 'active-token',
      clientId: 8,
      createdById: 'user-1',
      usedAt: null,
      closedAt: null,
      uploadCount: 1,
      maxUploads: 5,
      expiresAt: new Date(Date.now() + 60_000),
      client: { firstName: 'Ana', lastName: 'Diaz' },
    } as any);
    documents.create.mockRejectedValue(new Error('create failed'));

    await expect(
      service.upload('active-token', {
        name: 'cedula',
        fileUrl: 'cedula.webp',
        fileSize: 100,
        mimeType: 'image/webp',
        uploadedFile: {
          filename: 'cedula.webp',
          originalname: 'cedula.webp',
          mimetype: 'image/webp',
        },
      }),
    ).rejects.toThrow('create failed');

    expect(prisma.documentCaptureSession.update).toHaveBeenCalledWith({
      where: { token: 'active-token' },
      data: { uploadCount: { decrement: 1 } },
    });
  });

  it('closes an active session', async () => {
    jest
      .mocked(prisma.documentCaptureSession.update)
      .mockResolvedValue({ token: 'active-token' } as any);

    await service.close('active-token');

    expect(prisma.documentCaptureSession.update).toHaveBeenCalledWith({
      where: { token: 'active-token' },
      data: { closedAt: expect.any(Date) },
    });
  });

  it('returns an already closed session without updating it again', async () => {
    const closedAt = new Date();
    jest.mocked(prisma.documentCaptureSession.findUnique).mockResolvedValue({
      token: 'closed-token',
      closedAt,
    } as any);

    await expect(service.close('closed-token')).resolves.toMatchObject({
      token: 'closed-token',
      closedAt,
    });

    expect(prisma.documentCaptureSession.update).not.toHaveBeenCalled();
  });
});

const uploadInput = {
  name: 'cedula',
  fileUrl: 'cedula.webp',
  fileSize: 100,
  mimeType: 'image/webp',
  uploadedFile: { filename: 'cedula.webp', originalname: 'cedula.webp', mimetype: 'image/webp' },
};

for (const raw of [false, true]) {
  describe(`capture owner coverage (${raw ? 'SQL' : 'Prisma'})`, () => {
    const documents = { create: jest.fn() } as unknown as jest.Mocked<DocumentsService>;
    const service = new DocumentCaptureSessionsService(documents);
    beforeEach(() => {
      jest.clearAllMocks();
      jest.mocked(hasPgPool).mockReturnValue(raw);
      jest.mocked(prisma.$executeRaw).mockReset().mockResolvedValue(1);
      jest.mocked(prisma.$queryRaw).mockReset();
      jest.mocked(prisma.documentCaptureSession.updateMany).mockResolvedValue({ count: 1 });
      jest.mocked(prisma.documentCaptureSession.update).mockResolvedValue({} as any);
      jest.mocked(prisma.investor.findUnique).mockResolvedValue({ name: 'Maria Lopez' } as any);
      jest.mocked(prisma.user.findUnique).mockResolvedValue({ role: 'ADMIN' } as any);
      documents.create.mockReset().mockResolvedValue({ id: 'document' });
    });
    afterEach(() => jest.mocked(hasPgPool).mockReturnValue(false));

    for (const ownerKind of ['client', 'investor'] as const) {
      const investor = ownerKind === 'investor';
      const target = investor ? { investorId: 'investor-1' } : { clientId: 8 };
      const session = () => ({
        token: 'token',
        clientId: investor ? null : 8,
        investorId: investor ? 'investor-1' : null,
        createdById: 'creator',
        expiresAt: new Date(Date.now() + 60_000),
        closedAt: null,
        usedAt: null,
        uploadCount: 0,
        maxUploads: 5,
        client: investor ? null : { firstName: 'Ana', lastName: 'Diaz' },
        investor: investor ? { name: 'Maria Lopez' } : null,
        firstName: investor ? null : 'Ana',
        lastName: investor ? null : 'Diaz',
        investorName: investor ? 'Maria Lopez' : null,
      });
      it(`creates ${ownerKind} sessions with exactly one owner`, async () => {
        jest
          .mocked(prisma.$queryRaw)
          .mockResolvedValue(
            investor ? [{ name: 'Maria Lopez' }] : [{ firstName: 'Ana', lastName: 'Diaz' }],
          );
        jest.mocked(prisma.documentCaptureSession.create).mockResolvedValue(session() as any);
        const result = await service.create(target, 'creator', adminScope);
        expect(result).toMatchObject({
          ...target,
          ownerKind,
          ownerName: investor ? 'Maria Lopez' : 'Ana Diaz',
          clientName: investor ? 'Maria Lopez' : 'Ana Diaz',
        });
        expect(result.clientId).toBe(investor ? null : 8);
        if (raw) {
          const query = jest.mocked(prisma.$executeRaw).mock.calls[0][0] as unknown as {
            sql: string;
            values: unknown[];
          };
          expect(query.sql).toContain('client_id, investor_id');
          expect(query.values.slice(2, 4)).toEqual([
            investor ? null : 8,
            investor ? 'investor-1' : null,
          ]);
        } else {
          expect(prisma.documentCaptureSession.create).toHaveBeenCalledWith(
            expect.objectContaining({
              data: expect.objectContaining({
                clientId: investor ? null : 8,
                investorId: investor ? 'investor-1' : null,
              }),
            }),
          );
        }
      });
      it(`finds active ${ownerKind} sessions`, async () => {
        jest.mocked(prisma.$queryRaw).mockResolvedValue([session()]);
        jest.mocked(prisma.documentCaptureSession.findUnique).mockResolvedValue(session() as any);
        expect(await service.findActive('token')).toMatchObject({ ownerKind, ...target });
        if (raw) {
          expect((jest.mocked(prisma.$queryRaw).mock.calls[0][0] as any).sql).toContain(
            'LEFT JOIN investors',
          );
          expect((jest.mocked(prisma.$queryRaw).mock.calls[0][0] as any).sql).toContain(
            'LEFT JOIN clients',
          );
        }
      });
      for (const role of ['SECRETARIA', 'SECRETARIO'] as const) {
        it(`uploads ${ownerKind} documents with ${role} creator permissions`, async () => {
          const creator = {
            role,
            permissions: { 'scope.allPortfolios': true, 'investors.view': true },
          };
          jest
            .mocked(prisma.$queryRaw)
            .mockResolvedValueOnce([session()])
            .mockResolvedValueOnce([creator]);
          jest.mocked(prisma.documentCaptureSession.findUnique).mockResolvedValue(session() as any);
          jest.mocked(prisma.user.findUnique).mockResolvedValue(creator as any);
          await service.upload('token', uploadInput);
          expect(documents.create).toHaveBeenCalledWith(
            expect.objectContaining({ userId: 'creator', unrestricted: true }),
            expect.objectContaining(target),
            'creator',
          );
          const dto = documents.create.mock.calls[0][1];
          expect(investor ? dto.clientId : dto.investorId).toBeUndefined();
          if (!raw)
            expect(prisma.user.findUnique).toHaveBeenCalledWith({
              where: { id: 'creator' },
              select: { role: true, permissions: true },
            });
          else
            expect((jest.mocked(prisma.$queryRaw).mock.calls[1][0] as any).sql).toContain(
              'permissions',
            );
        });
      }
      it(`releases capacity if ${ownerKind} document creation fails`, async () => {
        jest
          .mocked(prisma.$queryRaw)
          .mockResolvedValueOnce([session()])
          .mockResolvedValueOnce([{ role: 'ADMIN' }]);
        jest.mocked(prisma.documentCaptureSession.findUnique).mockResolvedValue(session() as any);
        documents.create.mockRejectedValue(new Error('storage failed'));
        await expect(service.upload('token', uploadInput)).rejects.toThrow('storage failed');
        if (raw)
          expect((jest.mocked(prisma.$executeRaw).mock.calls[1][0] as any).sql).toContain(
            'GREATEST(0, upload_count - 1)',
          );
        else
          expect(prisma.documentCaptureSession.update).toHaveBeenCalledWith({
            where: { token: 'token' },
            data: { uploadCount: { decrement: 1 } },
          });
      });
      it(`closes ${ownerKind} sessions idempotently`, async () => {
        const closed = { ...session(), closedAt: new Date() };
        jest
          .mocked(prisma.$queryRaw)
          .mockResolvedValueOnce([session()])
          .mockResolvedValueOnce([closed])
          .mockResolvedValueOnce([closed]);
        jest
          .mocked(prisma.documentCaptureSession.findUnique)
          .mockResolvedValueOnce(session() as any)
          .mockResolvedValueOnce(closed as any);
        jest.mocked(prisma.documentCaptureSession.update).mockResolvedValue(closed as any);
        expect(await service.close('token')).toMatchObject({ closedAt: expect.any(Date) });
        expect(await service.close('token')).toMatchObject({ closedAt: expect.any(Date) });
        if (!raw) expect(prisma.documentCaptureSession.update).toHaveBeenCalledTimes(1);
        else expect(prisma.$queryRaw).toHaveBeenCalledTimes(3);
      });
    }
    it('rejects missing investors before inserting a session', async () => {
      jest.mocked(prisma.$queryRaw).mockResolvedValue([]);
      jest.mocked(prisma.investor.findUnique).mockResolvedValue(null);
      await expect(
        service.create({ investorId: 'missing' }, 'creator', adminScope),
      ).rejects.toThrow('Investor not found');
      expect(prisma.$executeRaw).not.toHaveBeenCalled();
      expect(prisma.documentCaptureSession.create).not.toHaveBeenCalled();
    });
    it('rejects missing and unavailable upload tokens without creating documents', async () => {
      jest.mocked(prisma.$executeRaw).mockResolvedValue(0);
      jest.mocked(prisma.documentCaptureSession.updateMany).mockResolvedValue({ count: 0 });
      jest
        .mocked(prisma.$queryRaw)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ id: 'session' }]);
      jest
        .mocked(prisma.documentCaptureSession.findUnique)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ token: 'token' } as any);
      await expect(service.upload('missing', uploadInput)).rejects.toThrow(NotFoundException);
      await expect(service.upload('token', uploadInput)).rejects.toThrow(GoneException);
      expect(documents.create).not.toHaveBeenCalled();
    });
  });
}

describe('capture target validation and permissions', () => {
  const capture = { create: jest.fn() };
  const controller = new DocumentCaptureSessionsController(capture as any);
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(hasPgPool).mockReturnValue(false);
  });
  it('transforms client IDs and accepts either optional owner', async () => {
    const client = plainToInstance(CreateDocumentCaptureSessionDto, { clientId: '8' });
    expect(client.clientId).toBe(8);
    expect(await validate(client)).toHaveLength(0);
    expect(
      await validate(plainToInstance(CreateDocumentCaptureSessionDto, { investorId: 'investor' })),
    ).toHaveLength(0);
    expect(
      await validate(plainToInstance(CreateDocumentCaptureSessionDto, { clientId: 'wrong' })),
    ).not.toHaveLength(0);
    expect(
      await validate(plainToInstance(CreateDocumentCaptureSessionDto, { investorId: 8 })),
    ).not.toHaveLength(0);
  });
  it('rejects missing and ambiguous targets', async () => {
    for (const target of [{}, { clientId: 8, investorId: 'investor' }]) {
      await expect(controller.create(target, { id: 'admin', role: 'ADMIN' })).rejects.toThrow(
        BadRequestException,
      );
    }
    expect(capture.create).not.toHaveBeenCalled();
  });
  it('requires investor visibility before resolving or creating sessions', async () => {
    await expect(
      controller.create(
        { investorId: 'investor' },
        { id: 'secretary', role: 'SECRETARIA', permissions: { 'investors.view': false } },
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(capture.create).not.toHaveBeenCalled();
  });
  it('allows administrators and explicit investor visibility', async () => {
    for (const user of [
      { id: 'admin', role: 'ADMIN' as const },
      {
        id: 'secretary',
        role: 'SECRETARIO' as const,
        permissions: { 'investors.view': true, 'scope.allPortfolios': true },
      },
    ]) {
      await controller.create({ investorId: 'investor' }, user);
      expect(capture.create).toHaveBeenLastCalledWith(
        { investorId: 'investor', clientId: undefined },
        user.id,
        expect.objectContaining({ userId: user.id }),
      );
    }
  });
  it('does not require investor visibility for client sessions', async () => {
    await controller.create(
      { clientId: 8 },
      {
        id: 'secretary',
        role: 'SECRETARIA',
        permissions: { 'investors.view': false, 'scope.allPortfolios': true },
      },
    );
    expect(capture.create).toHaveBeenCalledWith(
      { clientId: 8, investorId: undefined },
      'secretary',
      expect.anything(),
    );
  });
});
