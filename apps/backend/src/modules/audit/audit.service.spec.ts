import { Test, TestingModule } from '@nestjs/testing';
import { AuditService } from './audit.service';
import { prisma } from '@inversiones/database';
import type { PortfolioScope } from '../../common/portfolio-scope';

const adminScope: PortfolioScope = { userId: 'admin', isAdmin: true, portfolioIds: [] };

jest.mock('@inversiones/database', () => ({
  prisma: {
    auditLog: { create: jest.fn(), findMany: jest.fn() },
    client: { findUnique: jest.fn() },
    loan: { findMany: jest.fn() },
  },
}));

describe('AuditService', () => {
  let service: AuditService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [AuditService],
    }).compile();
    service = module.get(AuditService);
  });

  afterEach(() => jest.clearAllMocks());

  it('adds a linkable loan number to recent payment audit entries', async () => {
    jest.mocked(prisma.auditLog.findMany).mockResolvedValue([
      {
        id: 'audit-payment',
        action: 'PAYMENT_CREATED',
        entityType: 'Payment',
        entityId: 'payment-1',
        newValues: { loanId: 'loan-1', amount: 500 },
        createdAt: new Date('2026-06-05T10:00:00Z'),
        user: { id: 'user-1', name: 'Rosa' },
      },
    ] as any);
    jest.mocked(prisma.loan.findMany).mockResolvedValue([{ id: 'loan-1', loanNumber: 12 }] as any);

    const result = await service.findAll();

    expect(result[0]).toEqual(expect.objectContaining({ loanId: 'loan-1', loanNumber: 12 }));
  });

  it('merges reconstructed client activity with audit-backed events newest first', async () => {
    jest.mocked(prisma.client.findUnique).mockResolvedValue({
      id: 7,
      createdAt: new Date('2026-06-01T10:00:00Z'),
      createdBy: { name: 'Ana' },
      loans: [
        {
          id: 'loan-1',
          loanNumber: 12,
          createdAt: new Date('2026-06-02T10:00:00Z'),
          createdBy: { name: 'Luis' },
          payments: [
            {
              id: 'payment-1',
              amount: 500,
              createdAt: new Date('2026-06-04T10:00:00Z'),
              receivedBy: { name: 'Marta' },
            },
          ],
        },
      ],
      documents: [
        {
          id: 'doc-1',
          name: 'Cédula',
          createdAt: new Date('2026-06-03T10:00:00Z'),
          uploadedBy: { name: 'Pedro' },
        },
      ],
    } as any);
    jest.mocked(prisma.auditLog.findMany).mockResolvedValue([
      {
        id: 'audit-1',
        action: 'CLIENT_UPDATED',
        entityType: 'Client',
        entityId: '7',
        newValues: { changes: [{ field: 'phone', before: '809', after: '829' }] },
        createdAt: new Date('2026-06-05T10:00:00Z'),
        user: { name: 'Rosa' },
      },
    ] as any);

    const result = await service.findClientHistory(adminScope, 7);

    expect(result.map((event) => event.id)).toEqual([
      'audit:audit-1',
      'payment:payment-1',
      'document:doc-1',
      'loan:loan-1',
      'client:7',
    ]);
    expect(result[0]).toEqual(
      expect.objectContaining({
        type: 'Cliente',
        title: 'Cliente actualizado',
        detail: 'Teléfono: 809 → 829',
        author: 'Rosa',
      }),
    );
    expect(result[1]).toEqual(
      expect.objectContaining({
        type: 'Pago',
        title: 'Pago registrado en Préstamo #12',
        amount: 500,
      }),
    );
  });

  it('deduplicates reconstructed loan/payment audits and translates all audit actions to Spanish', async () => {
    jest.mocked(prisma.client.findUnique).mockResolvedValue({
      id: 7,
      createdAt: new Date('2026-06-01T10:00:00Z'),
      createdBy: { name: 'Ana' },
      loans: [
        {
          id: 'loan-1',
          loanNumber: 12,
          createdAt: new Date('2026-06-02T10:00:00Z'),
          createdBy: { name: 'Luis' },
          payments: [
            {
              id: 'payment-1',
              amount: 500,
              createdAt: new Date('2026-06-04T10:00:00Z'),
              receivedBy: { name: 'Marta' },
            },
          ],
        },
      ],
      documents: [],
    } as any);
    jest.mocked(prisma.auditLog.findMany).mockResolvedValue([
      {
        id: 'dup-loan',
        action: 'LOAN_CREATED',
        entityType: 'Loan',
        entityId: 'loan-1',
        newValues: { loanNumber: 12 },
        createdAt: new Date('2026-06-02T10:00:01Z'),
        user: { name: 'Luis' },
      },
      {
        id: 'dup-payment',
        action: 'PAYMENT_CREATED',
        entityType: 'Payment',
        entityId: 'payment-1',
        newValues: { loanId: 'loan-1', amount: 500 },
        createdAt: new Date('2026-06-04T10:00:01Z'),
        user: { name: 'Marta' },
      },
      {
        id: 'orphan-loan',
        action: 'LOAN_CREATED',
        entityType: 'Loan',
        entityId: 'loan-99',
        newValues: { loanNumber: 99 },
        createdAt: new Date('2026-06-05T10:00:00Z'),
        user: { name: 'Luis' },
      },
      {
        id: 'loan-updated',
        action: 'LOAN_UPDATED',
        entityType: 'Loan',
        entityId: 'loan-1',
        newValues: {},
        createdAt: new Date('2026-06-06T10:00:00Z'),
        user: { name: 'Luis' },
      },
      {
        id: 'loan-capital',
        action: 'LOAN_CAPITAL_ADDED',
        entityType: 'Loan',
        entityId: 'loan-1',
        newValues: { amount: 2500 },
        createdAt: new Date('2026-06-07T10:00:00Z'),
        user: { name: 'Luis' },
      },
      {
        id: 'card-created',
        action: 'CLIENT_CARD_CREATED',
        entityType: 'ClientCard',
        entityId: 'card-1',
        newValues: {},
        createdAt: new Date('2026-06-08T10:00:00Z'),
        user: { name: 'Ana' },
      },
      {
        id: 'payment-updated',
        action: 'PAYMENT_UPDATED',
        entityType: 'Payment',
        entityId: 'payment-1',
        newValues: { loanId: 'loan-1', amount: 750 },
        createdAt: new Date('2026-06-09T10:00:00Z'),
        user: { name: 'Marta' },
      },
      {
        id: 'collection-interaction',
        action: 'COLLECTION_INTERACTION_CREATED',
        entityType: 'CollectionInteraction',
        entityId: 'ci-1',
        newValues: { loanId: 'loan-1' },
        createdAt: new Date('2026-06-10T10:00:00Z'),
        user: { name: 'Pedro' },
      },
      {
        id: 'unknown-action',
        action: 'CUSTOM_AUDIT_EVENT',
        entityType: 'Client',
        entityId: '7',
        newValues: {},
        createdAt: new Date('2026-06-11T10:00:00Z'),
        user: null,
      },
    ] as any);

    const result = await service.findClientHistory(adminScope, 7);
    const ids = result.map((event) => event.id);

    expect(ids).not.toContain('audit:dup-loan');
    expect(ids).not.toContain('audit:dup-payment');
    expect(ids).toContain('loan:loan-1');
    expect(ids).toContain('payment:payment-1');

    const byId = new Map(result.map((event) => [event.id, event]));
    expect(byId.get('audit:orphan-loan')).toEqual(
      expect.objectContaining({
        type: 'Préstamo',
        title: 'Préstamo #99 creado',
      }),
    );
    expect(byId.get('audit:loan-updated')).toEqual(
      expect.objectContaining({
        type: 'Préstamo',
        title: 'Préstamo #12 actualizado',
      }),
    );
    expect(byId.get('audit:loan-capital')).toEqual(
      expect.objectContaining({
        type: 'Préstamo',
        title: 'Capital agregado al Préstamo #12',
        amount: 2500,
      }),
    );
    expect(byId.get('audit:card-created')).toEqual(
      expect.objectContaining({
        type: 'Cliente',
        title: 'Tarjeta de cobro agregada',
      }),
    );
    expect(byId.get('audit:payment-updated')).toEqual(
      expect.objectContaining({
        type: 'Pago',
        title: 'Pago editado en Préstamo #12',
        amount: 750,
      }),
    );
    expect(byId.get('audit:collection-interaction')).toEqual(
      expect.objectContaining({
        type: 'Préstamo',
        title: 'Gestión de cobro en Préstamo #12',
      }),
    );
    expect(byId.get('audit:unknown-action')).toEqual(
      expect.objectContaining({
        type: 'Cliente',
        title: 'Custom audit event',
        author: 'Sistema',
      }),
    );
  });
});
