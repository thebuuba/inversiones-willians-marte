import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { DocumentsService } from './documents.service';
import { DocumentProcessingService } from './document-processing.service';
import { AuditService } from '../audit/audit.service';
import { prisma } from '@inversiones/database';
import { FileStorageService } from '../../common/storage/file-storage.service';
import type { PortfolioScope } from '../../common/portfolio-scope';

const adminScope: PortfolioScope = { userId: 'admin', isAdmin: true, portfolioIds: [] };

jest.mock('@inversiones/database', () => ({
  prisma: {
    loan: {
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([{ id: 'visible-loan' }]),
    },
    client: { findUnique: jest.fn() },
    document: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
  },
}));

describe('DocumentsService', () => {
  const audit = { log: jest.fn() };
  const documentProcessing = { analyze: jest.fn() };
  const storage = { put: jest.fn(), get: jest.fn(), delete: jest.fn() };
  let service: DocumentsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DocumentsService,
        { provide: AuditService, useValue: audit },
        { provide: DocumentProcessingService, useValue: documentProcessing },
        { provide: FileStorageService, useValue: storage },
      ],
    }).compile();
    service = module.get(DocumentsService);
  });

  afterEach(() => jest.clearAllMocks());

  const collectorScope: PortfolioScope = {
    userId: 'collector',
    isAdmin: false,
    portfolioIds: ['allowed'],
  };

  it.each([null, 7])(
    'denies another portfolio loan attachment when clientId is %s',
    async (clientId) => {
      jest
        .mocked(prisma.document.findUnique)
        .mockResolvedValue({ id: 'doc-1', loanId: 'loan-1', clientId } as any);
      jest
        .mocked(prisma.loan.findUnique)
        .mockResolvedValue({ id: 'loan-1', portfolioId: 'other', createdById: 'other' } as any);
      await expect(service.getFileForDownload(collectorScope, 'doc-1')).rejects.toThrow(
        ForbiddenException,
      );
      await expect(service.updateName(collectorScope, 'doc-1', 'New', 'collector')).rejects.toThrow(
        ForbiddenException,
      );
      await expect(service.remove(collectorScope, 'doc-1', 'collector')).rejects.toThrow(
        ForbiddenException,
      );
      expect(storage.get).not.toHaveBeenCalled();
      expect(prisma.document.update).not.toHaveBeenCalled();
      expect(prisma.document.delete).not.toHaveBeenCalled();
    },
  );

  it('allows downloading a loan-only document in the assigned portfolio', async () => {
    jest.mocked(prisma.document.findUnique).mockResolvedValue({
      id: 'doc-1',
      loanId: 'loan-1',
      clientId: null,
      fileUrl: 'file.pdf',
      name: 'Loan',
    } as any);
    jest
      .mocked(prisma.loan.findUnique)
      .mockResolvedValue({ portfolioId: 'allowed', createdById: 'other' } as any);
    storage.get.mockResolvedValue(Buffer.from('loan'));
    await expect(service.getFileForDownload(collectorScope, 'doc-1')).resolves.toMatchObject({
      contents: Buffer.from('loan'),
    });
  });

  it('rejects mismatched client and loan before creating or storing a document, including for admins', async () => {
    jest.mocked(prisma.loan.findUnique).mockResolvedValue({ clientId: 8 } as any);
    await expect(
      service.create(
        adminScope,
        {
          name: 'Loan',
          category: 'general',
          clientId: 7,
          loanId: 'loan-1',
          fileUrl: 'loan.pdf',
          fileSize: 1,
          mimeType: 'application/pdf',
        },
        'admin',
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.document.create).not.toHaveBeenCalled();
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('accepts matching client and loan and checks loan portfolio on creation', async () => {
    jest
      .mocked(prisma.loan.findUnique)
      .mockResolvedValue({ clientId: 7, portfolioId: 'allowed', createdById: 'other' } as any);
    jest.mocked(prisma.document.create).mockResolvedValue({ id: 'doc-new' } as any);
    await expect(
      service.create(
        collectorScope,
        {
          name: 'Loan',
          category: 'general',
          clientId: 7,
          loanId: 'loan-1',
          fileUrl: 'loan.pdf',
          fileSize: 1,
          mimeType: 'application/pdf',
        },
        'collector',
      ),
    ).resolves.toMatchObject({ id: 'doc-new' });
    expect(prisma.loan.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ select: { id: true, portfolioId: true, createdById: true } }),
    );
  });

  it('rejects creation for an inaccessible loan even when a client is supplied', async () => {
    jest.mocked(prisma.loan.findUnique).mockResolvedValue({
      clientId: 7,
      portfolioId: 'other',
      createdById: 'other',
    } as any);
    await expect(
      service.create(
        collectorScope,
        {
          name: 'Loan',
          category: 'general',
          clientId: 7,
          loanId: 'loan-1',
          fileUrl: 'loan.pdf',
          fileSize: 1,
          mimeType: 'application/pdf',
        },
        'collector',
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.document.create).not.toHaveBeenCalled();
    expect(documentProcessing.analyze).not.toHaveBeenCalled();
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('lists loan-only attachments but requires loan visibility even when a client or investor is visible', async () => {
    await service.findAll(collectorScope);
    expect(prisma.loan.findMany).toHaveBeenCalledWith({
      where: { OR: [{ portfolioId: { in: ['allowed'] } }, { createdById: 'collector' }] },
      select: { id: true },
    });
    expect(prisma.document.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: [
            {
              OR: [
                { loanId: null },
                {
                  loanId: { in: ['visible-loan'] },
                },
              ],
            },
          ],
          OR: expect.arrayContaining([
            {
              loanId: { in: ['visible-loan'] },
            },
          ]),
        }),
      }),
    );
  });

  it('persists processing metadata when creating a document with an uploaded file', async () => {
    documentProcessing.analyze.mockResolvedValue({
      originalFileUrl: 'stored.webp',
      documentType: 'cedula',
      detectionConfidence: 92,
      processingStatus: 'needs_review',
      processingNotes: 'Documento detectado; recorte automatico pendiente de motor de imagen.',
    });
    jest.mocked(prisma.document.create).mockResolvedValue({ id: 'doc-1' } as any);

    await service.create(
      adminScope,
      {
        name: 'Cedula',
        category: 'general',
        clientId: 7,
        fileUrl: 'stored.webp',
        fileSize: 12345,
        mimeType: 'image/webp',
        uploadedFile: {
          filename: 'stored.webp',
          originalname: 'cedula juan.jpg',
          mimetype: 'image/jpeg',
        },
      },
      'user-1',
    );

    expect(documentProcessing.analyze).toHaveBeenCalledWith({
      filename: 'stored.webp',
      originalname: 'cedula juan.jpg',
      mimetype: 'image/jpeg',
    });
    expect(prisma.document.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        clientId: 7,
        fileUrl: 'stored.webp',
        originalFileUrl: 'stored.webp',
        documentType: 'cedula',
        detectionConfidence: 92,
        processingStatus: 'needs_review',
        processingNotes: 'Documento detectado; recorte automatico pendiente de motor de imagen.',
      }),
    });
  });

  it('stores the original and processed contents before creating the database record', async () => {
    const original = Buffer.from('original');
    const processed = Buffer.from('processed');
    documentProcessing.analyze.mockResolvedValue({
      originalFileUrl: 'documents/original.jpg',
      processedFileUrl: 'documents/original-processed.webp',
      processedContents: processed,
      documentType: 'cedula',
      detectionConfidence: 92,
      processingStatus: 'processed',
    });
    jest.mocked(prisma.document.create).mockResolvedValue({ id: 'doc-stored' } as any);

    await service.create(
      adminScope,
      {
        name: 'Cédula',
        category: 'general',
        clientId: 7,
        fileUrl: 'documents/original.jpg',
        fileSize: original.length,
        mimeType: 'image/jpeg',
        uploadedFile: {
          filename: 'documents/original.jpg',
          originalname: 'cedula.jpg',
          mimetype: 'image/jpeg',
          buffer: original,
        },
      },
      'user-1',
    );

    expect(storage.put).toHaveBeenNthCalledWith(
      1,
      'documents/original.jpg',
      original,
      'image/jpeg',
    );
    expect(storage.put).toHaveBeenNthCalledWith(
      2,
      'documents/original-processed.webp',
      processed,
      'image/webp',
    );
    expect(prisma.document.create).toHaveBeenCalled();
  });

  it('removes stored objects if the database record cannot be created', async () => {
    const original = Buffer.from('original');
    documentProcessing.analyze.mockResolvedValue({
      originalFileUrl: 'documents/original.jpg',
      processedFileUrl: 'documents/original-processed.webp',
      processedContents: Buffer.from('processed'),
      documentType: 'cedula',
      detectionConfidence: 92,
      processingStatus: 'processed',
    });
    jest.mocked(prisma.document.create).mockRejectedValueOnce(new Error('database unavailable'));

    await expect(
      service.create(
        adminScope,
        {
          name: 'Cédula',
          category: 'general',
          fileUrl: 'documents/original.jpg',
          fileSize: original.length,
          mimeType: 'image/jpeg',
          uploadedFile: {
            filename: 'documents/original.jpg',
            originalname: 'cedula.jpg',
            mimetype: 'image/jpeg',
            buffer: original,
          },
        },
        'user-1',
      ),
    ).rejects.toThrow('database unavailable');

    expect(storage.delete).toHaveBeenCalledWith([
      'documents/original.jpg',
      'documents/original-processed.webp',
    ]);
  });

  it('logs the client document name when deleting an attachment', async () => {
    jest
      .mocked(prisma.document.findUnique)
      .mockResolvedValue({ id: 'doc-1', clientId: 7, name: 'Cédula' } as any);
    jest.mocked(prisma.document.delete).mockResolvedValue({ id: 'doc-1' } as any);

    await service.remove(adminScope, 'doc-1', 'user-1');

    expect(audit.log).toHaveBeenCalledWith({
      userId: 'user-1',
      clientId: 7,
      entityType: 'Document',
      entityId: 'doc-1',
      action: 'DOCUMENT_DELETED',
      newValues: { name: 'Cédula' },
    });
  });

  it('removes the stored original and processed objects when deleting a document', async () => {
    const originalName = 'documents/original.jpg';
    const processedName = 'documents/original-processed.webp';
    jest.mocked(prisma.document.findUnique).mockResolvedValue({
      id: 'doc-files',
      clientId: null,
      name: 'Documento',
      fileUrl: originalName,
      originalFileUrl: originalName,
      processedFileUrl: processedName,
    } as any);
    jest.mocked(prisma.document.delete).mockResolvedValue({ id: 'doc-files' } as any);

    await service.remove(adminScope, 'doc-files', 'user-1');
    expect(storage.delete).toHaveBeenCalledWith([originalName, processedName]);
  });

  it('renames a client document and records the old and new names', async () => {
    jest.mocked(prisma.document.findUnique).mockResolvedValue({
      id: 'doc-1',
      clientId: 7,
      name: 'Documento sin nombre',
    } as any);
    jest.mocked(prisma.document.update).mockResolvedValue({
      id: 'doc-1',
      clientId: 7,
      name: 'Cédula frontal',
    } as any);

    await expect(
      service.updateName(adminScope, 'doc-1', '  Cédula frontal  ', 'user-1'),
    ).resolves.toMatchObject({
      name: 'Cédula frontal',
    });
    expect(prisma.document.update).toHaveBeenCalledWith({
      where: { id: 'doc-1' },
      data: { name: 'Cédula frontal' },
    });
    expect(audit.log).toHaveBeenCalledWith({
      userId: 'user-1',
      clientId: 7,
      entityType: 'Document',
      entityId: 'doc-1',
      action: 'DOCUMENT_RENAMED',
      oldValues: { name: 'Documento sin nombre' },
      newValues: { name: 'Cédula frontal' },
    });
  });

  it('lists documents without reprocessing pending images', async () => {
    const document = {
      id: 'doc-1',
      name: 'Cedula',
      clientId: 7,
      fileUrl: 'cedula.webp',
      mimeType: 'image/webp',
      processedFileUrl: null,
      processingStatus: 'needs_review',
    };
    jest.mocked(prisma.document.findMany).mockResolvedValue([document] as any);

    await expect(service.findAll(adminScope, 7)).resolves.toEqual([document]);

    expect(documentProcessing.analyze).not.toHaveBeenCalled();
    expect(prisma.document.update).not.toHaveBeenCalled();
  });

  it('resolves stored contents for authenticated downloads', async () => {
    const storedName = 'documents/receipt.pdf';
    jest.mocked(prisma.document.findUnique).mockResolvedValue({
      id: 'doc-1',
      fileUrl: storedName,
      name: 'Receipt',
      mimeType: 'application/pdf',
    } as any);
    storage.get.mockResolvedValue(Buffer.from('receipt'));

    await expect(service.getFileForDownload(adminScope, 'doc-1')).resolves.toMatchObject({
      filename: 'Receipt',
      mimeType: 'application/pdf',
      contents: Buffer.from('receipt'),
    });
  });

  it('falls back to the original file when the processed variant is missing', async () => {
    const originalName = 'documents/document-fallback.jpg';

    jest.mocked(prisma.document.findUnique).mockResolvedValue({
      id: 'doc-fallback',
      fileUrl: originalName,
      processedFileUrl: `${originalName}-missing.webp`,
      name: 'Cédula',
      mimeType: 'image/jpeg',
    } as any);
    storage.get.mockResolvedValueOnce(null).mockResolvedValueOnce(Buffer.from('original'));

    await expect(
      service.getFileForDownload(adminScope, 'doc-fallback', true),
    ).resolves.toMatchObject({
      contents: Buffer.from('original'),
      mimeType: 'image/jpeg',
    });
  });

  it('throws NotFoundException when every stored file variant is missing', async () => {
    jest.mocked(prisma.document.findUnique).mockResolvedValue({
      id: 'doc-missing-file',
      fileUrl: 'missing-original.jpg',
      processedFileUrl: 'missing-processed.webp',
      name: 'Cédula',
      mimeType: 'image/jpeg',
    } as any);
    storage.get.mockResolvedValue(null);

    await expect(service.getFileForDownload(adminScope, 'doc-missing-file', true)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('throws NotFoundException when deleting a missing document', async () => {
    jest.mocked(prisma.document.findUnique).mockResolvedValue(null);

    await expect(service.remove(adminScope, 'missing-doc', 'user-1')).rejects.toThrow(
      NotFoundException,
    );

    expect(prisma.document.delete).not.toHaveBeenCalled();
  });
});
