import assert from 'node:assert/strict';
import test from 'node:test';
import { toDashboardAuditRow } from './dashboard-audit.ts';

test('maps the audit API contract to a readable dashboard row', () => {
  const row = toDashboardAuditRow({
    id: 'audit-1',
    userId: 'user-1',
    action: 'PAYMENT_CREATED',
    entityType: 'Payment',
    entityId: 'payment-123456789',
    oldValues: null,
    newValues: { amount: 4250, loanId: 'loan-1' },
    loanId: 'loan-1',
    loanNumber: 12,
    createdAt: '2026-07-20T12:00:00.000Z',
    user: { id: 'user-1', name: 'María Pérez' },
  });

  assert.equal(row.actor, 'María Pérez');
  assert.equal(row.action, 'registró un pago');
  assert.equal(row.reference, 'Préstamo #12');
  assert.equal(row.loanHref, '/prestamos/loan-1');
  assert.equal(row.tone, 'success');
});

test('keeps unknown audit actions readable and safe', () => {
  const row = toDashboardAuditRow({
    id: 'audit-2',
    userId: 'user-1',
    action: 'CUSTOM_ACTION',
    entityType: 'CustomEntity',
    entityId: '42',
    createdAt: '2026-07-20T12:00:00.000Z',
    user: null,
  });

  assert.equal(row.actor, 'Sistema');
  assert.equal(row.action, 'custom action');
  assert.equal(row.reference, 'Custom entity');
  assert.equal(row.tone, 'neutral');
});

test('translates card, payroll, investment, and settings audit entries to Spanish', () => {
  const cases = [
    {
      action: 'CARD_PIN_REVEALED',
      entityType: 'ClientCard',
      expectedAction: 'consultó el PIN de una tarjeta',
      expectedEntity: 'Tarjeta',
    },
    {
      action: 'CARD_PIN_REVEAL_FAILED',
      entityType: 'ClientCard',
      expectedAction: 'falló al consultar el PIN de una tarjeta',
      expectedEntity: 'Tarjeta',
    },
    {
      action: 'CARD_PIN_UPDATED',
      entityType: 'ClientCard',
      expectedAction: 'actualizó el PIN de una tarjeta',
      expectedEntity: 'Tarjeta',
    },
    {
      action: 'CARD_PIN_VAULT_UPDATED',
      entityType: 'SystemSettings',
      expectedAction: 'actualizó el PIN maestro de tarjetas',
      expectedEntity: 'Configuración',
    },
    {
      action: 'CASH_MOVEMENT_DELETED',
      entityType: 'CashMovement',
      expectedAction: 'eliminó un movimiento de caja',
      expectedEntity: 'Caja',
    },
    {
      action: 'CLIENT_CARD_CREATED',
      entityType: 'ClientCard',
      expectedAction: 'agregó una tarjeta de cobro',
      expectedEntity: 'Tarjeta',
    },
    {
      action: 'CLIENT_CARD_REMOVED',
      entityType: 'ClientCard',
      expectedAction: 'eliminó una tarjeta de cobro',
      expectedEntity: 'Tarjeta',
    },
    {
      action: 'CLIENT_CARD_UPDATED',
      entityType: 'ClientCard',
      expectedAction: 'actualizó una tarjeta de cobro',
      expectedEntity: 'Tarjeta',
    },
    {
      action: 'INVESTMENT_CAPITAL_WITHDRAWN',
      entityType: 'InvestorInvestment',
      expectedAction: 'retiró capital de una inversión',
      expectedEntity: 'Inversión',
    },
    {
      action: 'INVESTMENT_UPDATED',
      entityType: 'InvestorInvestment',
      expectedAction: 'actualizó una inversión',
      expectedEntity: 'Inversión',
    },
    {
      action: 'INVESTMENT_WITHDRAWAL_SCHEDULED',
      entityType: 'InvestorInvestment',
      expectedAction: 'programó un retiro de inversión',
      expectedEntity: 'Inversión',
    },
    {
      action: 'INVESTMENT_WITHDRAWAL_SCHEDULE_CANCELLED',
      entityType: 'InvestorInvestment',
      expectedAction: 'canceló un retiro programado',
      expectedEntity: 'Inversión',
    },
    {
      action: 'INVESTOR_DELETED',
      entityType: 'Investor',
      expectedAction: 'eliminó un inversionista',
      expectedEntity: 'Investor',
    },
    {
      action: 'PAYMENT_UPDATED',
      entityType: 'Payment',
      expectedAction: 'editó un pago',
      expectedEntity: 'Pago',
    },
    {
      action: 'PAYROLL_CHANGE_DELIVERED',
      entityType: 'PayrollEntry',
      expectedAction: 'entregó un cambio de nómina',
      expectedEntity: 'Nómina',
    },
    {
      action: 'PAYROLL_CLIENT_SKIPPED',
      entityType: 'PayrollRun',
      expectedAction: 'omitió un cliente en nómina',
      expectedEntity: 'Nómina',
    },
    {
      action: 'PAYROLL_CLIENT_UNSKIPPED',
      entityType: 'PayrollRun',
      expectedAction: 'revirtió una omisión en nómina',
      expectedEntity: 'Nómina',
    },
    {
      action: 'PAYROLL_ENTRY_CREATED',
      entityType: 'PayrollEntry',
      expectedAction: 'registró un cobro de nómina',
      expectedEntity: 'Nómina',
    },
    {
      action: 'PORTFOLIO_ASSIGNMENTS_UPDATED',
      entityType: 'User',
      expectedAction: 'actualizó las carteras asignadas',
      expectedEntity: 'Usuario',
    },
  ];

  for (const item of cases) {
    const row = toDashboardAuditRow({
      id: `audit-${item.action}`,
      userId: 'user-1',
      action: item.action,
      entityType: item.entityType,
      entityId: '1',
      createdAt: '2026-07-20T12:00:00.000Z',
      user: { id: 'user-1', name: 'María Pérez' },
    });

    assert.equal(row.action, item.expectedAction, item.action);
    assert.equal(row.entity, item.expectedEntity, item.entityType);
  }
});
