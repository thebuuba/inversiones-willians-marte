import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { hasPgPool, Prisma, prisma } from '@inversiones/database';
import {
  assertClientAccess,
  loanScopeSql,
  loanWhereVisible,
  type PortfolioScope,
} from '../../common/portfolio-scope';

export interface HistoryEvent {
  id: string;
  type: 'Cliente' | 'Préstamo' | 'Pago' | 'Documento' | 'Nota';
  title: string;
  detail?: string;
  amount?: number;
  author: string;
  createdAt: Date;
}

const clientFieldLabels: Record<string, string> = {
  firstName: 'Nombre',
  lastName: 'Apellido',
  phone: 'Teléfono',
  altPhone: 'Teléfono alternativo',
  email: 'Correo',
  identification: 'Cédula',
  address: 'Dirección',
  birthDate: 'Fecha de nacimiento',
  gender: 'Género',
  maritalStatus: 'Estado civil',
  nationality: 'Nacionalidad',
  dependents: 'Dependientes',
  active: 'Estado',
};

type AuditWithUser = {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  newValues: Prisma.JsonValue;
  user?: { name: string } | null;
  createdAt: Date;
};

type ClientChange = {
  field: string;
  before?: unknown;
  after?: unknown;
};

@Injectable()
export class AuditService {
  async log(params: {
    userId: string;
    action: string;
    entityType: string;
    entityId: string;
    clientId?: number;
    oldValues?: Record<string, unknown>;
    newValues?: Record<string, unknown>;
  }) {
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const id = randomUUID();
      const rows = await prisma.$queryRaw<
        Array<Awaited<ReturnType<typeof prisma.auditLog.create>>>
      >(Prisma.sql`
        INSERT INTO audit_logs (
          id, user_id, action, entity_type, entity_id, client_id,
          old_values, new_values, created_at
        )
        VALUES (
          ${id},
          ${params.userId},
          ${params.action},
          ${params.entityType},
          ${params.entityId},
          ${params.clientId ?? null},
          ${params.oldValues !== undefined ? JSON.stringify(params.oldValues) : null}::jsonb,
          ${params.newValues !== undefined ? JSON.stringify(params.newValues) : null}::jsonb,
          NOW()
        )
        RETURNING id,
                  user_id AS "userId",
                  action,
                  entity_type AS "entityType",
                  entity_id AS "entityId",
                  old_values AS "oldValues",
                  new_values AS "newValues",
                  created_at AS "createdAt",
                  client_id AS "clientId"
      `);
      return rows[0];
    }
    return prisma.auditLog.create({
      data: {
        userId: params.userId,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId,
        clientId: params.clientId,
        oldValues: params.oldValues as Prisma.InputJsonValue | undefined,
        newValues: params.newValues as Prisma.InputJsonValue | undefined,
      },
    });
  }

  async findAll(entityType?: string, entityId?: string, take = 6) {
    const limit = Math.min(100, Math.max(1, take));
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const conditions: Prisma.Sql[] = [];
      if (entityType) conditions.push(Prisma.sql`a.entity_type = ${entityType}`);
      if (entityId) conditions.push(Prisma.sql`a.entity_id = ${entityId}`);
      const whereClause =
        conditions.length > 0
          ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`
          : Prisma.empty;
      const rows = await prisma.$queryRaw<
        Array<{
          id: string;
          userId: string;
          action: string;
          entityType: string;
          entityId: string;
          oldValues: Prisma.JsonValue;
          newValues: Prisma.JsonValue;
          clientId: number | null;
          createdAt: Date;
          userName: string | null;
        }>
      >(
        Prisma.sql`
          SELECT a.id, a.user_id AS "userId", a.action,
                 a.entity_type AS "entityType", a.entity_id AS "entityId",
                 a.old_values AS "oldValues", a.new_values AS "newValues",
                 a.client_id AS "clientId", a.created_at AS "createdAt",
                 u.name AS "userName"
          FROM audit_logs a
          LEFT JOIN users u ON u.id = a.user_id
          ${whereClause}
          ORDER BY a.created_at DESC
          LIMIT ${limit}
        `,
      );
      const auditLoanIds = rows.map(getAuditLoanId).filter((id): id is string => Boolean(id));
      const uniqueLoanIds = [...new Set(auditLoanIds)];
      const loans =
        uniqueLoanIds.length > 0
          ? await prisma.$queryRaw<Array<{ id: string; loanNumber: number }>>(
              Prisma.sql`SELECT id, loan_number AS "loanNumber" FROM loans WHERE id IN (${Prisma.join(uniqueLoanIds)})`,
            )
          : [];
      const loanNumbers = new Map(loans.map((loan) => [loan.id, loan.loanNumber]));
      return rows.map((row) => {
        const { userName, ...audit } = row;
        const loanId = getAuditLoanId(row);
        return {
          ...audit,
          user: row.userId && userName ? { id: row.userId, name: userName } : null,
          loanId,
          loanNumber: loanId ? loanNumbers.get(loanId) : undefined,
        };
      });
    }

    const where: Prisma.AuditLogWhereInput = {};
    if (entityType) where.entityType = entityType;
    if (entityId) where.entityId = entityId;

    const audits = await prisma.auditLog.findMany({
      where,
      include: { user: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    const auditLoanIds = audits.map(getAuditLoanId).filter((id): id is string => Boolean(id));
    const loans =
      auditLoanIds.length > 0
        ? await prisma.loan.findMany({
            where: { id: { in: [...new Set(auditLoanIds)] } },
            select: { id: true, loanNumber: true },
          })
        : [];
    const loanNumbers = new Map(loans.map((loan) => [loan.id, loan.loanNumber]));

    return audits.map((audit) => {
      const loanId = getAuditLoanId(audit);
      return {
        ...audit,
        loanId,
        loanNumber: loanId ? loanNumbers.get(loanId) : undefined,
      };
    });
  }

  async findClientHistory(scope: PortfolioScope, clientId: number): Promise<HistoryEvent[]> {
    await assertClientAccess(scope, clientId);
    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const loanScopeClause = scope.isAdmin
        ? Prisma.empty
        : Prisma.sql`AND ${loanScopeSql(scope, 'l')}`;
      const [clientRows, loanRows, documentRows, auditRows] = await Promise.all([
        prisma.$queryRaw<Array<{ id: number; createdAt: Date; createdByName: string }>>(Prisma.sql`
          SELECT c.id, c.created_at AS "createdAt", u.name AS "createdByName"
          FROM clients c
          JOIN users u ON u.id = c.created_by
          WHERE c.id = ${clientId}
          LIMIT 1
        `),
        prisma.$queryRaw<
          Array<{ id: string; loanNumber: number; createdAt: Date; createdByName: string }>
        >(Prisma.sql`
          SELECT l.id,
                 l.loan_number AS "loanNumber",
                 l.created_at AS "createdAt",
                 u.name AS "createdByName"
          FROM loans l
          JOIN users u ON u.id = l.created_by
          WHERE l.client_id = ${clientId} ${loanScopeClause}
          ORDER BY l.created_at DESC
          LIMIT 100
        `),
        prisma.$queryRaw<
          Array<{ id: string; name: string; createdAt: Date; uploadedByName: string }>
        >(Prisma.sql`
          SELECT d.id, d.name, d.created_at AS "createdAt", u.name AS "uploadedByName"
          FROM documents d
          JOIN users u ON u.id = d.uploaded_by
          WHERE d.client_id = ${clientId}
          ORDER BY d.created_at DESC
          LIMIT 200
        `),
        prisma.$queryRaw<
          Array<{
            id: string;
            action: string;
            entityType: string;
            entityId: string;
            newValues: Prisma.JsonValue;
            createdAt: Date;
            userName: string | null;
          }>
        >(Prisma.sql`
          SELECT a.id,
                 a.action,
                 a.entity_type AS "entityType",
                 a.entity_id AS "entityId",
                 a.new_values AS "newValues",
                 a.created_at AS "createdAt",
                 u.name AS "userName"
          FROM audit_logs a
          LEFT JOIN users u ON u.id = a.user_id
          WHERE a.client_id = ${clientId}
          ORDER BY a.created_at DESC
          LIMIT 500
        `),
      ]);

      const client = clientRows[0];
      if (!client) return [];

      const loanIds = loanRows.map((loan) => loan.id);
      const paymentRows =
        loanIds.length > 0
          ? await prisma.$queryRaw<
              Array<{
                id: string;
                loanId: string;
                amount: unknown;
                createdAt: Date;
                receivedByName: string;
              }>
            >(Prisma.sql`
              SELECT id, loan_id AS "loanId", amount, created_at AS "createdAt", "receivedByName"
              FROM (
                SELECT p.id,
                       p.loan_id,
                       p.amount,
                       p.created_at,
                       u.name AS "receivedByName",
                       ROW_NUMBER() OVER (PARTITION BY p.loan_id ORDER BY p.created_at DESC) AS rn
                FROM payments p
                JOIN users u ON u.id = p.received_by
                WHERE p.loan_id IN (${Prisma.join(loanIds)})
              ) ranked
              WHERE rn <= 200
              ORDER BY created_at DESC
            `)
          : [];

      const events: HistoryEvent[] = [
        {
          id: `client:${client.id}`,
          type: 'Cliente',
          title: 'Cliente creado',
          author: client.createdByName,
          createdAt: client.createdAt,
        },
      ];

      const loanNumbersById = new Map<string, number>();
      for (const loan of loanRows) {
        loanNumbersById.set(loan.id, loan.loanNumber);
        events.push({
          id: `loan:${loan.id}`,
          type: 'Préstamo',
          title: `Préstamo #${loan.loanNumber} creado`,
          author: loan.createdByName,
          createdAt: loan.createdAt,
        });
      }

      const reconstructedPaymentIds = new Set<string>();
      for (const payment of paymentRows) {
        reconstructedPaymentIds.add(payment.id);
        const loanNumber = loanNumbersById.get(payment.loanId);
        events.push({
          id: `payment:${payment.id}`,
          type: 'Pago',
          title: `Pago registrado en Préstamo #${loanNumber}`,
          amount: Number(payment.amount),
          author: payment.receivedByName,
          createdAt: payment.createdAt,
        });
      }

      for (const document of documentRows) {
        events.push({
          id: `document:${document.id}`,
          type: 'Documento',
          title: `Documento subido: ${document.name}`,
          author: document.uploadedByName,
          createdAt: document.createdAt,
        });
      }

      const reconstructedLoanIds = new Set(loanIds);
      const filteredAudits = auditRows.filter((audit) => {
        if (audit.action === 'LOAN_CREATED' && reconstructedLoanIds.has(audit.entityId)) {
          return false;
        }
        if (audit.action === 'PAYMENT_CREATED' && reconstructedPaymentIds.has(audit.entityId)) {
          return false;
        }
        return true;
      });

      events.push(
        ...filteredAudits.map((audit) =>
          this.mapAuditEvent(
            {
              id: audit.id,
              action: audit.action,
              entityType: audit.entityType,
              entityId: audit.entityId,
              newValues: audit.newValues,
              user: audit.userName ? { name: audit.userName } : null,
              createdAt: audit.createdAt,
            },
            loanNumbersById,
          ),
        ),
      );
      return events.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }

    const [client, audits] = await Promise.all([
      prisma.client.findUnique({
        where: { id: clientId },
        include: {
          createdBy: { select: { name: true } },
          loans: {
            where: loanWhereVisible(scope),
            take: 100,
            orderBy: { createdAt: 'desc' },
            include: {
              createdBy: { select: { name: true } },
              payments: {
                take: 200,
                orderBy: { createdAt: 'desc' },
                include: { receivedBy: { select: { name: true } } },
              },
            },
          },
          documents: {
            take: 200,
            orderBy: { createdAt: 'desc' },
            include: { uploadedBy: { select: { name: true } } },
          },
        },
      }),
      prisma.auditLog.findMany({
        where: { clientId },
        include: { user: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take: 500,
      }),
    ]);

    if (!client) return [];

    const events: HistoryEvent[] = [
      {
        id: `client:${client.id}`,
        type: 'Cliente',
        title: 'Cliente creado',
        author: client.createdBy.name,
        createdAt: client.createdAt,
      },
    ];

    for (const loan of client.loans) {
      events.push({
        id: `loan:${loan.id}`,
        type: 'Préstamo',
        title: `Préstamo #${loan.loanNumber} creado`,
        author: loan.createdBy.name,
        createdAt: loan.createdAt,
      });
      for (const payment of loan.payments) {
        events.push({
          id: `payment:${payment.id}`,
          type: 'Pago',
          title: `Pago registrado en Préstamo #${loan.loanNumber}`,
          amount: Number(payment.amount),
          author: payment.receivedBy.name,
          createdAt: payment.createdAt,
        });
      }
    }

    for (const document of client.documents) {
      events.push({
        id: `document:${document.id}`,
        type: 'Documento',
        title: `Documento subido: ${document.name}`,
        author: document.uploadedBy.name,
        createdAt: document.createdAt,
      });
    }

    const reconstructedLoanIds = new Set(client.loans.map((loan) => loan.id));
    const reconstructedPaymentIds = new Set(
      client.loans.flatMap((loan) => loan.payments.map((payment) => payment.id)),
    );
    const loanNumbersById = new Map(client.loans.map((loan) => [loan.id, loan.loanNumber]));

    const filteredAudits = audits.filter((audit) => {
      if (audit.action === 'LOAN_CREATED' && reconstructedLoanIds.has(audit.entityId)) return false;
      if (audit.action === 'PAYMENT_CREATED' && reconstructedPaymentIds.has(audit.entityId)) {
        return false;
      }
      return true;
    });

    events.push(...filteredAudits.map((audit) => this.mapAuditEvent(audit, loanNumbersById)));
    return events.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  private mapAuditEvent(audit: AuditWithUser, loanNumbersById: Map<string, number>): HistoryEvent {
    const newValues = isRecord(audit.newValues) ? audit.newValues : {};
    const loanId = getAuditLoanId(audit);
    const loanNumber =
      (loanId ? loanNumbersById.get(loanId) : undefined) ??
      (typeof newValues.loanNumber === 'number' ? newValues.loanNumber : undefined);
    const type = getAuditHistoryType(audit.action);
    const titles: Record<string, string> = {
      CLIENT_UPDATED: 'Cliente actualizado',
      CLIENT_DELETED: 'Cliente eliminado',
      CLIENT_CARD_CREATED: 'Tarjeta de cobro agregada',
      CLIENT_CARD_UPDATED: 'Tarjeta de cobro actualizada',
      CLIENT_CARD_REMOVED: 'Tarjeta de cobro eliminada',
      CARD_PIN_UPDATED: 'PIN de tarjeta actualizado',
      CARD_PIN_REVEALED: 'PIN de tarjeta consultado',
      CARD_PIN_REVEAL_FAILED: 'Intento fallido de consulta de PIN',
      LOAN_CREATED: loanNumber != null ? `Préstamo #${loanNumber} creado` : 'Préstamo creado',
      LOAN_UPDATED:
        loanNumber != null ? `Préstamo #${loanNumber} actualizado` : 'Préstamo actualizado',
      LOAN_STATUS_CHANGED:
        loanNumber != null
          ? `Estado del Préstamo #${loanNumber} actualizado`
          : 'Estado del préstamo actualizado',
      LOAN_CAPITAL_ADDED:
        loanNumber != null
          ? `Capital agregado al Préstamo #${loanNumber}`
          : 'Capital agregado al préstamo',
      LOAN_REQUEST_CREATED: 'Solicitud de préstamo creada',
      LOAN_REQUEST_UPDATED: 'Solicitud de préstamo actualizada',
      PAYMENT_CREATED:
        loanNumber != null ? `Pago registrado en Préstamo #${loanNumber}` : 'Pago registrado',
      PAYMENT_UPDATED:
        loanNumber != null ? `Pago editado en Préstamo #${loanNumber}` : 'Pago editado',
      PAYMENT_PROMISE_UPDATED: 'Promesa de pago actualizada',
      COLLECTION_INTERACTION_CREATED:
        loanNumber != null
          ? `Gestión de cobro en Préstamo #${loanNumber}`
          : 'Gestión de cobro registrada',
      PAYROLL_ENTRY_CREATED: 'Cobro de nómina registrado',
      PAYROLL_CLIENT_SKIPPED: 'Cliente omitido en nómina',
      PAYROLL_CLIENT_UNSKIPPED: 'Omisión de nómina revertida',
      PAYROLL_CHANGE_DELIVERED: 'Cambio de nómina entregado',
      DOCUMENT_DELETED: `Documento eliminado: ${getStringValue(newValues.name) ?? 'Documento'}`,
      DOCUMENT_RENAMED: `Documento renombrado: ${getStringValue(newValues.name) ?? 'Documento'}`,
      NOTE_CREATED: 'Nota creada',
      NOTE_UPDATED: 'Nota actualizada',
      NOTE_DELETED: 'Nota eliminada',
    };
    const changes = parseClientChanges(newValues.changes);
    const detail =
      changes.length > 0
        ? changes
            .map(
              (change) =>
                `${clientFieldLabels[change.field] ?? change.field}: ${formatAuditValue(change.before)} → ${formatAuditValue(change.after)}`,
            )
            .join(' · ')
        : undefined;
    const amountActions = new Set([
      'LOAN_CAPITAL_ADDED',
      'PAYMENT_UPDATED',
      'PAYROLL_ENTRY_CREATED',
    ]);
    const amount =
      amountActions.has(audit.action) &&
      typeof newValues.amount === 'number' &&
      Number.isFinite(newValues.amount) &&
      newValues.amount > 0
        ? newValues.amount
        : undefined;

    return {
      id: `audit:${audit.id}`,
      type,
      title: titles[audit.action] ?? humanizeAction(audit.action),
      detail,
      ...(amount !== undefined ? { amount } : {}),
      author: audit.user?.name ?? 'Sistema',
      createdAt: audit.createdAt,
    };
  }
}

function getAuditHistoryType(action: string): HistoryEvent['type'] {
  if (action.startsWith('NOTE_')) return 'Nota';
  if (action.startsWith('DOCUMENT_')) return 'Documento';
  if (
    action.startsWith('PAYMENT_') ||
    action === 'PAYROLL_ENTRY_CREATED' ||
    action === 'PAYROLL_CHANGE_DELIVERED'
  ) {
    return 'Pago';
  }
  if (action.startsWith('LOAN_') || action.startsWith('COLLECTION_INTERACTION_')) {
    return 'Préstamo';
  }
  return 'Cliente';
}

function humanizeAction(action: string): string {
  const text = action.replace(/_/g, ' ').trim().toLocaleLowerCase('es-DO');
  return text.replace(/^./, (letter) => letter.toLocaleUpperCase('es-DO'));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getAuditLoanId(audit: {
  entityType: string;
  entityId: string;
  newValues: unknown;
}): string | undefined {
  if (audit.entityType === 'Loan') return audit.entityId;
  return isRecord(audit.newValues) ? getStringValue(audit.newValues.loanId) : undefined;
}

function getStringValue(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function parseClientChanges(value: unknown): ClientChange[] {
  if (!Array.isArray(value)) return [];
  return value.filter((change): change is ClientChange => {
    return isRecord(change) && typeof change.field === 'string';
  });
}

function formatAuditValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (value instanceof Date) return value.toISOString();
  return JSON.stringify(value);
}
