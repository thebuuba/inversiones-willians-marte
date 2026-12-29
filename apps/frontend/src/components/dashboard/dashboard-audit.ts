import type { AuditEntry } from '@/lib/api/dashboard';

const actionLabels: Record<string, string> = {
  CARD_PIN_REVEALED: 'consultó el PIN de una tarjeta',
  CARD_PIN_REVEAL_FAILED: 'falló al consultar el PIN de una tarjeta',
  CARD_PIN_UPDATED: 'actualizó el PIN de una tarjeta',
  CARD_PIN_VAULT_UPDATED: 'actualizó el PIN maestro de tarjetas',
  CASH_MOVEMENT_CREATED: 'registró un movimiento de caja',
  CASH_MOVEMENT_DELETED: 'eliminó un movimiento de caja',
  CASH_SESSION_CLOSED: 'cerró la sesión de caja',
  CASH_SESSION_OPENED: 'abrió la sesión de caja',
  CASH_TRANSFER_CREATED: 'registró una transferencia entre cuentas',
  CLIENT_CARD_CREATED: 'agregó una tarjeta de cobro',
  CLIENT_CARD_REMOVED: 'eliminó una tarjeta de cobro',
  CLIENT_CARD_UPDATED: 'actualizó una tarjeta de cobro',
  CLIENT_CREATED: 'creó un cliente',
  CLIENT_DELETED: 'eliminó un cliente',
  CLIENT_UPDATED: 'actualizó un cliente',
  COLLECTION_INTERACTION_CREATED: 'registró una gestión de cobro',
  DOCUMENT_DELETED: 'eliminó un documento',
  DOCUMENT_RENAMED: 'renombró un documento',
  INVESTMENT_CAPITAL_ADDED: 'agregó capital a una inversión',
  INVESTMENT_CAPITAL_WITHDRAWN: 'retiró capital de una inversión',
  INVESTMENT_CREATED: 'creó una inversión',
  INVESTMENT_UPDATED: 'actualizó una inversión',
  INVESTMENT_WITHDRAWAL_SCHEDULED: 'programó un retiro de inversión',
  INVESTMENT_WITHDRAWAL_SCHEDULE_CANCELLED: 'canceló un retiro programado',
  INVESTOR_CREATED: 'creó un inversionista',
  INVESTOR_DELETED: 'eliminó un inversionista',
  INVESTOR_PAYMENT_CREATED: 'registró un pago a inversionista',
  INVESTOR_UPDATED: 'actualizó un inversionista',
  LOAN_CAPITAL_ADDED: 'agregó capital a un préstamo',
  LOAN_CREATED: 'creó un préstamo',
  LOAN_DELETED: 'eliminó un préstamo',
  LOAN_PRODUCT_DELETED: 'desactivó un producto de préstamo',
  LOAN_REQUEST_APPROVED: 'aprobó una solicitud de préstamo',
  LOAN_REQUEST_CREATED: 'creó una solicitud de préstamo',
  LOAN_REQUEST_REJECTED: 'rechazó una solicitud de préstamo',
  LOAN_REQUEST_UPDATED: 'actualizó una solicitud de préstamo',
  LOAN_STATUS_CHANGED: 'cambió el estado de un préstamo',
  LOAN_UPDATED: 'actualizó un préstamo',
  LOAN_WRITE_OFF_RESTORED: 'restauró un préstamo castigado',
  LOAN_WRITTEN_OFF: 'castigó un préstamo incobrable',
  NOTE_CREATED: 'agregó una nota',
  NOTE_DELETED: 'eliminó una nota',
  NOTE_UPDATED: 'actualizó una nota',
  PAYMENT_CREATED: 'registró un pago',
  PAYMENT_PROMISE_UPDATED: 'actualizó una promesa de pago',
  PAYMENT_UPDATED: 'editó un pago',
  PAYMENT_VOIDED: 'anuló un pago',
  PAYROLL_CHANGE_DELIVERED: 'entregó un cambio de nómina',
  PAYROLL_CLIENT_SKIPPED: 'omitió un cliente en nómina',
  PAYROLL_CLIENT_UNSKIPPED: 'revirtió una omisión en nómina',
  PAYROLL_ENTRY_CREATED: 'registró un cobro de nómina',
  PORTFOLIO_ASSIGNMENTS_UPDATED: 'actualizó las carteras asignadas',
  PORTFOLIO_CREATED: 'creó una cartera',
  PORTFOLIO_DELETED: 'eliminó una cartera',
  PORTFOLIO_UPDATED: 'actualizó una cartera',
  ROLE_TEMPLATE_UPDATED: 'actualizó la plantilla de un rol',
  SETTINGS_UPDATED: 'actualizó la configuración del sistema',
  TASK_DELETED: 'eliminó una tarea',
  USER_ACTIVE_TOGGLED: 'cambió el acceso de un usuario',
  USER_CREATED: 'creó un usuario',
  USER_PERMISSIONS_UPDATED: 'actualizó los permisos de un usuario',
  USER_ROLE_CHANGED: 'cambió el rol de un usuario',
  USER_UPDATED: 'actualizó un usuario',
};

const entityLabels: Record<string, string> = {
  CashMovement: 'Caja',
  CashSession: 'Caja',
  CashTransfer: 'Transferencia',
  Client: 'Cliente',
  ClientCard: 'Tarjeta',
  CollectionInteraction: 'Cobro',
  Document: 'Documento',
  InvestorInvestment: 'Inversión',
  InvestorPayment: 'Pago a inversionista',
  Loan: 'Préstamo',
  LoanProduct: 'Producto',
  LoanRequest: 'Solicitud',
  Note: 'Nota',
  Payment: 'Pago',
  PayrollEntry: 'Nómina',
  PayrollRun: 'Nómina',
  Portfolio: 'Cartera',
  SystemSettings: 'Configuración',
  Task: 'Tarea',
  User: 'Usuario',
};

export type AuditTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export type AuditIconKind =
  | 'payment'
  | 'payment_void'
  | 'loan'
  | 'loan_write_off'
  | 'client_create'
  | 'client_edit'
  | 'client_delete'
  | 'card'
  | 'pin'
  | 'investor'
  | 'investor_withdrawal'
  | 'investor_schedule'
  | 'cash_in'
  | 'cash_out'
  | 'cash_transfer'
  | 'cash_session'
  | 'collection'
  | 'request_approve'
  | 'request_reject'
  | 'request'
  | 'payroll'
  | 'portfolio'
  | 'document'
  | 'user_create'
  | 'user_role'
  | 'user_edit'
  | 'task'
  | 'note'
  | 'settings'
  | 'delete'
  | 'activity';

export interface DashboardAuditRow {
  id: string;
  actor: string;
  action: string;
  actionCode: string;
  entity: string;
  reference: string;
  loanHref?: string;
  createdAt: string;
  tone: AuditTone;
  iconKind: AuditIconKind;
}

export function resolveAuditIconKind(action: string, entityType?: string): AuditIconKind {
  const act = action.toUpperCase();
  const entity = (entityType ?? '').toLowerCase();

  if (act.includes('PIN')) return 'pin';
  if (act.includes('CLIENT_CARD') || entity === 'clientcard') return 'card';

  if (act === 'PAYMENT_VOIDED' || (act.includes('PAYMENT') && act.includes('VOID'))) {
    return 'payment_void';
  }
  if (act.includes('PAYROLL') || entity.startsWith('payroll')) return 'payroll';
  if (act.includes('INVESTOR_PAYMENT') || entity === 'investorpayment') return 'investor';
  if (act.includes('PAYMENT_PROMISE')) return 'collection';
  if (act.includes('PAYMENT') || entity === 'payment') {
    return act.includes('DELETE') || act.includes('REMOV') ? 'delete' : 'payment';
  }

  if (act.includes('COLLECTION') || entity === 'collectioninteraction') return 'collection';

  if (act === 'LOAN_REQUEST_APPROVED' || (act.includes('LOAN_REQUEST') && act.includes('APPROV'))) {
    return 'request_approve';
  }
  if (act === 'LOAN_REQUEST_REJECTED' || (act.includes('LOAN_REQUEST') && act.includes('REJECT'))) {
    return 'request_reject';
  }
  if (act.includes('LOAN_REQUEST') || entity === 'loanrequest') {
    return act.includes('DELETE') || act.includes('REMOV') ? 'delete' : 'request';
  }

  if (act.includes('WRITTEN_OFF') || act.includes('WRITE_OFF')) {
    return act.includes('RESTORED') ? 'loan' : 'loan_write_off';
  }
  if (act.includes('LOAN') || entity === 'loan' || entity === 'loanproduct') {
    return act.includes('DELETE') || act.includes('REMOV') ? 'delete' : 'loan';
  }

  if (act.includes('CLIENT') || entity === 'client') {
    if (act.includes('CREATE')) return 'client_create';
    if (act.includes('DELETE') || act.includes('REMOV')) return 'client_delete';
    return 'client_edit';
  }

  if (act.includes('WITHDRAWAL_SCHEDULE')) return 'investor_schedule';
  if (act.includes('WITHDRAWN') || act.includes('WITHDRAW')) return 'investor_withdrawal';
  if (act.includes('INVEST') || entity.startsWith('investor')) {
    return act.includes('DELETE') || act.includes('REMOV') ? 'delete' : 'investor';
  }

  if (act.includes('CASH_TRANSFER') || entity === 'cashtransfer') return 'cash_transfer';
  if (act.includes('CASH_SESSION') || entity === 'cashsession') return 'cash_session';
  if (act.includes('CASH') || entity === 'cashmovement') {
    if (act.includes('DELETE') || act.includes('REMOV')) return 'delete';
    if (act.includes('OUT') || act.includes('EXPENSE')) return 'cash_out';
    return 'cash_in';
  }

  if (act.includes('PORTFOLIO') || entity === 'portfolio') {
    return act.includes('DELETE') || act.includes('REMOV') ? 'delete' : 'portfolio';
  }

  if (act.includes('DOCUMENT') || entity === 'document') {
    return act.includes('DELETE') || act.includes('REMOV') ? 'delete' : 'document';
  }

  if (
    act.includes('ROLE_TEMPLATE') ||
    act.includes('USER_ROLE') ||
    act.includes('PERMISSIONS') ||
    act.includes('USER_ACTIVE_TOGGLED')
  ) {
    return 'user_role';
  }
  if (act.includes('USER') || entity === 'user') {
    if (act.includes('CREATE')) return 'user_create';
    if (act.includes('DELETE') || act.includes('REMOV')) return 'delete';
    return 'user_edit';
  }

  if (act.includes('SETTINGS') || entity === 'systemsettings') return 'settings';
  if (act.includes('TASK') || entity === 'task') {
    return act.includes('DELETE') || act.includes('REMOV') ? 'delete' : 'task';
  }
  if (act.includes('NOTE') || entity === 'note') {
    return act.includes('DELETE') || act.includes('REMOV') ? 'delete' : 'note';
  }

  if (act.includes('DELETE') || act.includes('REMOV')) return 'delete';

  return 'activity';
}

export function resolveCashMovementIconKind(movement: {
  sourceType?: string;
  type: 'IN' | 'OUT';
  category?: string;
  transferGroupId?: string | null;
}): AuditIconKind {
  if (movement.transferGroupId) return 'cash_transfer';

  const source = (movement.sourceType ?? '').toUpperCase();
  const category = (movement.category ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (source === 'PAYMENT') return 'payment';
  if (source === 'LOAN' || source === 'LOAN_CAPITAL') return 'loan';
  if (source === 'INVESTOR_PAYMENT') return 'investor';
  if (source === 'INVESTMENT' || source === 'INVESTMENT_CAPITAL') {
    return movement.type === 'IN' ? 'investor' : 'investor_withdrawal';
  }
  if (category.includes('nomina') || category.includes('cambio')) {
    return 'payroll';
  }
  return movement.type === 'IN' ? 'cash_in' : 'cash_out';
}

export function toDashboardAuditRow(entry: AuditEntry): DashboardAuditRow {
  const values = asRecord(entry.newValues);
  const entity = entityLabels[entry.entityType] ?? humanize(entry.entityType);

  return {
    id: entry.id,
    actor: entry.user?.name?.trim() || 'Sistema',
    action: actionLabels[entry.action] ?? humanize(entry.action).toLowerCase(),
    actionCode: entry.action,
    entity,
    reference: entry.loanNumber != null
      ? `Préstamo #${entry.loanNumber}`
      : referenceFor(entity, values),
    loanHref: entry.loanId && entry.loanNumber != null ? `/prestamos/${entry.loanId}` : undefined,
    createdAt: entry.createdAt,
    tone: toneFor(entry.action),
    iconKind: resolveAuditIconKind(entry.action, entry.entityType),
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function referenceFor(entity: string, values: Record<string, unknown>): string {
  if (values.loanNumber != null) return `Préstamo #${values.loanNumber}`;
  if (typeof values.code === 'string' && values.code.trim()) return values.code;
  if (typeof values.name === 'string' && values.name.trim()) return values.name;
  if (typeof values.person === 'string' && values.person.trim()) return values.person;
  return entity;
}

function toneFor(action: string): AuditTone {
  if (
    action.includes('DELETED') ||
    action.includes('REJECTED') ||
    action.includes('VOIDED') ||
    action.includes('WRITTEN_OFF') ||
    action.includes('FAILED') ||
    action.includes('REMOVED')
  ) {
    return 'danger';
  }
  if (action.includes('CANCELLED')) return 'warning';
  if (
    action.includes('PAYMENT') ||
    action.includes('CREATED') ||
    action.includes('CAPITAL_ADDED') ||
    action.includes('APPROVED') ||
    action.includes('RESTORED')
  ) {
    return 'success';
  }
  if (
    action.includes('UPDATED') ||
    action.includes('CHANGED') ||
    action.includes('TOGGLED') ||
    action.includes('RENAMED')
  ) {
    return 'info';
  }
  return 'neutral';
}

function humanize(value: string): string {
  return value
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .trim()
    .toLocaleLowerCase('es-DO')
    .replace(/^./, (letter) => letter.toLocaleUpperCase('es-DO'));
}
