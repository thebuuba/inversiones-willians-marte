import assert from 'node:assert/strict';
import test from 'node:test';
import {
  resolveAuditIconKind,
  resolveCashMovementIconKind,
  toDashboardAuditRow,
} from './dashboard-audit.ts';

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
  assert.equal(row.actionCode, 'PAYMENT_CREATED');
  assert.equal(row.reference, 'Préstamo #12');
  assert.equal(row.loanHref, '/prestamos/loan-1');
  assert.equal(row.tone, 'success');
  assert.equal(row.iconKind, 'payment');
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
  assert.equal(row.actionCode, 'CUSTOM_ACTION');
  assert.equal(row.reference, 'Custom entity');
  assert.equal(row.tone, 'neutral');
  assert.equal(row.iconKind, 'activity');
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

test('translates newer audit actions and assigns danger/warning tones properly', () => {
  const cases = [
    { action: 'USER_UPDATED', entityType: 'User', expectedAction: 'actualizó un usuario', expectedEntity: 'Usuario', expectedTone: 'info' },
    { action: 'USER_ROLE_CHANGED', entityType: 'User', expectedAction: 'cambió el rol de un usuario', expectedEntity: 'Usuario', expectedTone: 'info' },
    { action: 'USER_PERMISSIONS_UPDATED', entityType: 'User', expectedAction: 'actualizó los permisos de un usuario', expectedEntity: 'Usuario', expectedTone: 'info' },
    { action: 'ROLE_TEMPLATE_UPDATED', entityType: 'User', expectedAction: 'actualizó la plantilla de un rol', expectedEntity: 'Usuario', expectedTone: 'info' },
    { action: 'CLIENT_CREATED', entityType: 'Client', expectedAction: 'creó un cliente', expectedEntity: 'Cliente', expectedTone: 'success' },
    { action: 'INVESTOR_CREATED', entityType: 'Investor', expectedAction: 'creó un inversionista', expectedEntity: 'Investor', expectedTone: 'success' },
    { action: 'INVESTOR_UPDATED', entityType: 'Investor', expectedAction: 'actualizó un inversionista', expectedEntity: 'Investor', expectedTone: 'info' },
    { action: 'PORTFOLIO_CREATED', entityType: 'Portfolio', expectedAction: 'creó una cartera', expectedEntity: 'Cartera', expectedTone: 'success' },
    { action: 'PORTFOLIO_UPDATED', entityType: 'Portfolio', expectedAction: 'actualizó una cartera', expectedEntity: 'Cartera', expectedTone: 'info' },
    { action: 'PAYMENT_VOIDED', entityType: 'Payment', expectedAction: 'anuló un pago', expectedEntity: 'Pago', expectedTone: 'danger' },
    { action: 'LOAN_DELETED', entityType: 'Loan', expectedAction: 'eliminó un préstamo', expectedEntity: 'Préstamo', expectedTone: 'danger' },
    { action: 'LOAN_WRITTEN_OFF', entityType: 'Loan', expectedAction: 'castigó un préstamo incobrable', expectedEntity: 'Préstamo', expectedTone: 'danger' },
    { action: 'LOAN_WRITE_OFF_RESTORED', entityType: 'Loan', expectedAction: 'restauró un préstamo castigado', expectedEntity: 'Préstamo', expectedTone: 'success' },
    { action: 'LOAN_REQUEST_APPROVED', entityType: 'LoanRequest', expectedAction: 'aprobó una solicitud de préstamo', expectedEntity: 'Solicitud', expectedTone: 'success' },
    { action: 'LOAN_REQUEST_REJECTED', entityType: 'LoanRequest', expectedAction: 'rechazó una solicitud de préstamo', expectedEntity: 'Solicitud', expectedTone: 'danger' },
    { action: 'CASH_SESSION_OPENED', entityType: 'CashSession', expectedAction: 'abrió la sesión de caja', expectedEntity: 'Caja', expectedTone: 'neutral' },
    { action: 'CASH_SESSION_CLOSED', entityType: 'CashSession', expectedAction: 'cerró la sesión de caja', expectedEntity: 'Caja', expectedTone: 'neutral' },
    { action: 'CASH_TRANSFER_CREATED', entityType: 'CashTransfer', expectedAction: 'registró una transferencia entre cuentas', expectedEntity: 'Transferencia', expectedTone: 'success' },
    { action: 'SETTINGS_UPDATED', entityType: 'SystemSettings', expectedAction: 'actualizó la configuración del sistema', expectedEntity: 'Configuración', expectedTone: 'info' },
    { action: 'CARD_PIN_REVEAL_FAILED', entityType: 'ClientCard', expectedAction: 'falló al consultar el PIN de una tarjeta', expectedEntity: 'Tarjeta', expectedTone: 'danger' },
    { action: 'CLIENT_CARD_REMOVED', entityType: 'ClientCard', expectedAction: 'eliminó una tarjeta de cobro', expectedEntity: 'Tarjeta', expectedTone: 'danger' },
    { action: 'INVESTMENT_WITHDRAWAL_SCHEDULE_CANCELLED', entityType: 'InvestorInvestment', expectedAction: 'canceló un retiro programado', expectedEntity: 'Inversión', expectedTone: 'warning' },
  ] as const;

  for (const item of cases) {
    const row = toDashboardAuditRow({
      id: `audit-new-${item.action}`,
      userId: 'user-1',
      action: item.action,
      entityType: item.entityType,
      entityId: '1',
      createdAt: '2026-07-20T12:00:00.000Z',
      user: { id: 'user-1', name: 'Carlos Gómez' },
    });

    assert.equal(row.action, item.expectedAction, item.action);
    assert.equal(row.entity, item.expectedEntity, item.entityType);
    assert.equal(row.tone, item.expectedTone, item.action);
    assert.equal(row.actionCode, item.action);
  }
});

test('resolves matching icon kinds for audit actions across all domains', () => {
  const cases = [
    ['PAYMENT_CREATED', 'Payment', 'payment'],
    ['PAYMENT_VOIDED', 'Payment', 'payment_void'],
    ['PAYMENT_PROMISE_UPDATED', 'Payment', 'collection'],
    ['COLLECTION_INTERACTION_CREATED', 'CollectionInteraction', 'collection'],
    ['LOAN_CREATED', 'Loan', 'loan'],
    ['LOAN_CAPITAL_ADDED', 'Loan', 'loan'],
    ['LOAN_WRITTEN_OFF', 'Loan', 'loan_write_off'],
    ['LOAN_WRITE_OFF_RESTORED', 'Loan', 'loan'],
    ['LOAN_DELETED', 'Loan', 'delete'],
    ['LOAN_REQUEST_CREATED', 'LoanRequest', 'request'],
    ['LOAN_REQUEST_APPROVED', 'LoanRequest', 'request_approve'],
    ['LOAN_REQUEST_REJECTED', 'LoanRequest', 'request_reject'],
    ['CLIENT_CREATED', 'Client', 'client_create'],
    ['CLIENT_UPDATED', 'Client', 'client_edit'],
    ['CLIENT_DELETED', 'Client', 'client_delete'],
    ['CLIENT_CARD_CREATED', 'ClientCard', 'card'],
    ['CLIENT_CARD_UPDATED', 'ClientCard', 'card'],
    ['CARD_PIN_REVEALED', 'ClientCard', 'pin'],
    ['CARD_PIN_VAULT_UPDATED', 'SystemSettings', 'pin'],
    ['INVESTOR_CREATED', 'Investor', 'investor'],
    ['INVESTOR_PAYMENT_CREATED', 'InvestorPayment', 'investor'],
    ['INVESTMENT_CAPITAL_ADDED', 'InvestorInvestment', 'investor'],
    ['INVESTMENT_CAPITAL_WITHDRAWN', 'InvestorInvestment', 'investor_withdrawal'],
    ['INVESTMENT_WITHDRAWAL_SCHEDULED', 'InvestorInvestment', 'investor_schedule'],
    ['INVESTMENT_WITHDRAWAL_SCHEDULE_CANCELLED', 'InvestorInvestment', 'investor_schedule'],
    ['INVESTOR_DELETED', 'Investor', 'delete'],
    ['CASH_MOVEMENT_CREATED', 'CashMovement', 'cash_in'],
    ['CASH_MOVEMENT_DELETED', 'CashMovement', 'delete'],
    ['CASH_TRANSFER_CREATED', 'CashTransfer', 'cash_transfer'],
    ['CASH_SESSION_OPENED', 'CashSession', 'cash_session'],
    ['CASH_SESSION_CLOSED', 'CashSession', 'cash_session'],
    ['PAYROLL_ENTRY_CREATED', 'PayrollEntry', 'payroll'],
    ['PAYROLL_CHANGE_DELIVERED', 'PayrollEntry', 'payroll'],
    ['PORTFOLIO_CREATED', 'Portfolio', 'portfolio'],
    ['PORTFOLIO_ASSIGNMENTS_UPDATED', 'User', 'portfolio'],
    ['PORTFOLIO_DELETED', 'Portfolio', 'delete'],
    ['DOCUMENT_RENAMED', 'Document', 'document'],
    ['DOCUMENT_DELETED', 'Document', 'delete'],
    ['USER_CREATED', 'User', 'user_create'],
    ['USER_UPDATED', 'User', 'user_edit'],
    ['USER_ROLE_CHANGED', 'User', 'user_role'],
    ['USER_PERMISSIONS_UPDATED', 'User', 'user_role'],
    ['USER_ACTIVE_TOGGLED', 'User', 'user_role'],
    ['ROLE_TEMPLATE_UPDATED', 'User', 'user_role'],
    ['TASK_DELETED', 'Task', 'delete'],
    ['NOTE_CREATED', 'Note', 'note'],
    ['NOTE_DELETED', 'Note', 'delete'],
    ['SETTINGS_UPDATED', 'SystemSettings', 'settings'],
    ['UNKNOWN_THING', 'Unknown', 'activity'],
  ] as const;

  for (const [action, entityType, expected] of cases) {
    assert.equal(resolveAuditIconKind(action, entityType), expected, `${action} (${entityType})`);
  }
});

test('resolves matching icon kinds for cash ledger movements', () => {
  assert.equal(resolveCashMovementIconKind({ sourceType: 'PAYMENT', type: 'IN' }), 'payment');
  assert.equal(resolveCashMovementIconKind({ sourceType: 'LOAN', type: 'OUT' }), 'loan');
  assert.equal(resolveCashMovementIconKind({ sourceType: 'LOAN_CAPITAL', type: 'OUT' }), 'loan');
  assert.equal(resolveCashMovementIconKind({ sourceType: 'INVESTOR_PAYMENT', type: 'OUT' }), 'investor');
  assert.equal(resolveCashMovementIconKind({ sourceType: 'INVESTMENT', type: 'IN' }), 'investor');
  assert.equal(resolveCashMovementIconKind({ sourceType: 'INVESTMENT_CAPITAL', type: 'IN' }), 'investor');
  assert.equal(resolveCashMovementIconKind({ sourceType: 'INVESTMENT', type: 'OUT' }), 'investor_withdrawal');
  assert.equal(resolveCashMovementIconKind({ sourceType: 'INVESTMENT_CAPITAL', type: 'OUT' }), 'investor_withdrawal');
  assert.equal(resolveCashMovementIconKind({ sourceType: 'MANUAL', type: 'OUT', transferGroupId: 'grp-1' }), 'cash_transfer');
  assert.equal(resolveCashMovementIconKind({ sourceType: 'MANUAL', type: 'IN', transferGroupId: 'grp-1' }), 'cash_transfer');
  assert.equal(resolveCashMovementIconKind({ sourceType: 'MANUAL', type: 'IN', category: 'Cobro nómina' }), 'payroll');
  assert.equal(resolveCashMovementIconKind({ sourceType: 'MANUAL', type: 'OUT', category: 'Cambio nómina' }), 'payroll');
  assert.equal(resolveCashMovementIconKind({ sourceType: 'MANUAL', type: 'IN', category: 'Ingreso vario' }), 'cash_in');
  assert.equal(resolveCashMovementIconKind({ sourceType: 'MANUAL', type: 'OUT', category: 'Gasto operativo' }), 'cash_out');
});
