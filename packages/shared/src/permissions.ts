export const UserRoleEnum = {
  ADMIN: 'ADMIN',
  SECRETARIA: 'SECRETARIA',
  SECRETARIO: 'SECRETARIO',
  COLLECTOR: 'COLLECTOR',
} as const;

export type UserRole = (typeof UserRoleEnum)[keyof typeof UserRoleEnum];
export type EditableUserRole = Exclude<UserRole, 'ADMIN'>;
export const USER_ROLES = ['ADMIN', 'SECRETARIA', 'SECRETARIO', 'COLLECTOR'] as const;
export const EDITABLE_USER_ROLES = ['SECRETARIA', 'SECRETARIO', 'COLLECTOR'] as const;

export const USER_ROLE_META: Record<UserRole, {
  role: UserRole;
  label: string;
  shortLabel: string;
  description: string;
  badgeTone: 'emerald' | 'blue' | 'violet' | 'amber';
}> = {
  ADMIN: { role: 'ADMIN', label: 'Administrador', shortLabel: 'Administrador', description: 'Acceso completo a la administración del sistema.', badgeTone: 'emerald' },
  SECRETARIA: { role: 'SECRETARIA', label: 'Secretaria', shortLabel: 'Secretaria', description: 'Operación de oficina y consulta de todas las carteras.', badgeTone: 'blue' },
  SECRETARIO: { role: 'SECRETARIO', label: 'Secretario', shortLabel: 'Secretario', description: 'Operación de oficina y consulta de todas las carteras.', badgeTone: 'violet' },
  COLLECTOR: { role: 'COLLECTOR', label: 'Cobrador', shortLabel: 'Cobrador', description: 'Cobros y operaciones de las carteras asignadas.', badgeTone: 'amber' },
};

function normalizeRole(role?: string | null): UserRole {
  const normalized = typeof role === 'string' ? role.trim().toUpperCase() : '';
  return USER_ROLES.find((candidate) => candidate === normalized) ?? 'COLLECTOR';
}

export function getUserRoleLabel(role?: string | null): string {
  return USER_ROLE_META[normalizeRole(role)].label;
}

export const PERMISSION_KEYS = [
  'scope.allPortfolios',
  'dashboard.view', 'dashboard.viewInvestorsWidget',
  'clients.view', 'clients.create', 'clients.edit', 'clients.delete', 'clients.revealCardPin',
  'loans.view', 'loans.create', 'loans.edit', 'loans.editConditions', 'loans.addCapital', 'loans.overrideCreditLimit', 'loans.writeOff', 'loans.delete',
  'payments.view', 'payments.create', 'payments.edit', 'payments.waiveLateFees', 'payments.void',
  'collections.view', 'collections.manage', 'collections.deleteTasks',
  'requests.view', 'requests.create', 'requests.approve',
  'payroll.view', 'payroll.operate',
  'cash.view', 'cash.createMovement', 'cash.closeSession', 'cash.manageAccounts', 'cash.deleteMovement',
  'portfolios.view', 'portfolios.manage', 'portfolios.delete',
  'investors.view', 'investors.manage', 'investors.payInterest', 'investors.delete',
  'documents.view', 'documents.upload', 'documents.delete',
  'reports.viewOperational', 'reports.viewFinancial', 'reports.export',
  'audit.view',
  'users.manage', 'settings.manage', 'backup.manage',
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];
export type PermissionActionKind = 'view' | 'create' | 'edit' | 'delete' | 'special';

export interface PermissionDefinition {
  key: PermissionKey;
  label: string;
  description: string;
  actionKind: PermissionActionKind;
  requires?: readonly PermissionKey[];
}

export interface PermissionModule {
  id: string;
  label: string;
  description: string;
  permissions: readonly PermissionDefinition[];
}

export const PERMISSION_MODULES: readonly PermissionModule[] = [
  {
    id: 'scope', label: 'Alcance', description: 'Carteras disponibles para el usuario.',
    permissions: [
      { key: 'scope.allPortfolios', label: 'Todas las carteras', description: 'Acceder a carteras fuera de las asignadas.', actionKind: 'special' },
    ],
  },
  {
    id: 'dashboard', label: 'Inicio', description: 'Panel de indicadores y resumen operativo.',
    permissions: [
      { key: 'dashboard.view', label: 'Ver inicio', description: 'Consultar el panel de inicio.', actionKind: 'view' },
      { key: 'dashboard.viewInvestorsWidget', label: 'Ver indicadores de inversionistas', description: 'Consultar el widget de inversionistas en inicio.', actionKind: 'special', requires: ['dashboard.view'] },
    ],
  },
  {
    id: 'clients', label: 'Clientes', description: 'Expedientes y datos de clientes.',
    permissions: [
      { key: 'clients.view', label: 'Ver clientes', description: 'Consultar expedientes de clientes.', actionKind: 'view' },
      { key: 'clients.create', label: 'Crear clientes', description: 'Registrar nuevos clientes.', actionKind: 'create', requires: ['clients.view'] },
      { key: 'clients.edit', label: 'Modificar clientes', description: 'Actualizar datos de clientes.', actionKind: 'edit', requires: ['clients.view'] },
      { key: 'clients.delete', label: 'Eliminar clientes', description: 'Eliminar expedientes de clientes.', actionKind: 'delete', requires: ['clients.view'] },
      { key: 'clients.revealCardPin', label: 'Revelar PIN de tarjeta', description: 'Consultar el PIN protegido de una tarjeta.', actionKind: 'special', requires: ['clients.view'] },
    ],
  },
  {
    id: 'loans', label: 'Préstamos', description: 'Préstamos, capital y condiciones crediticias.',
    permissions: [
      { key: 'loans.view', label: 'Ver préstamos', description: 'Consultar préstamos y sus detalles.', actionKind: 'view' },
      { key: 'loans.create', label: 'Crear préstamos', description: 'Registrar nuevos préstamos.', actionKind: 'create', requires: ['loans.view'] },
      { key: 'loans.edit', label: 'Modificar préstamos', description: 'Actualizar datos generales de préstamos.', actionKind: 'edit', requires: ['loans.view'] },
      { key: 'loans.editConditions', label: 'Editar condiciones de préstamo', description: 'Cambiar las condiciones financieras de un préstamo.', actionKind: 'special', requires: ['loans.view'] },
      { key: 'loans.addCapital', label: 'Agregar capital', description: 'Ampliar el capital de un préstamo.', actionKind: 'special', requires: ['loans.view'] },
      { key: 'loans.overrideCreditLimit', label: 'Exceder límite de crédito', description: 'Autorizar préstamos sobre el límite de crédito.', actionKind: 'special', requires: ['loans.view'] },
      { key: 'loans.writeOff', label: 'Castigar préstamos incobrables', description: 'Registrar un préstamo como incobrable.', actionKind: 'special', requires: ['loans.view'] },
      { key: 'loans.delete', label: 'Eliminar préstamos', description: 'Eliminar registros de préstamos.', actionKind: 'delete', requires: ['loans.view'] },
    ],
  },
  {
    id: 'payments', label: 'Pagos', description: 'Registro y corrección de cobros.',
    permissions: [
      { key: 'payments.view', label: 'Ver pagos', description: 'Consultar pagos registrados.', actionKind: 'view' },
      { key: 'payments.create', label: 'Crear pagos', description: 'Registrar cobros de préstamos.', actionKind: 'create', requires: ['payments.view'] },
      { key: 'payments.edit', label: 'Modificar pagos', description: 'Corregir datos de pagos.', actionKind: 'edit', requires: ['payments.view'] },
      { key: 'payments.waiveLateFees', label: 'Exonerar moras y descuentos', description: 'Autorizar exoneraciones de mora y descuentos.', actionKind: 'special', requires: ['payments.view'] },
      { key: 'payments.void', label: 'Anular pagos', description: 'Revertir pagos registrados.', actionKind: 'special', requires: ['payments.view'] },
    ],
  },
  {
    id: 'collections', label: 'Cobranza', description: 'Seguimiento y tareas de cobranza.',
    permissions: [
      { key: 'collections.view', label: 'Ver cobranza', description: 'Consultar seguimiento de cobranza.', actionKind: 'view' },
      { key: 'collections.manage', label: 'Gestionar cobranza', description: 'Crear y modificar gestiones de cobranza.', actionKind: 'edit', requires: ['collections.view'] },
      { key: 'collections.deleteTasks', label: 'Eliminar tareas', description: 'Eliminar tareas de cobranza.', actionKind: 'delete', requires: ['collections.view'] },
    ],
  },
  {
    id: 'requests', label: 'Solicitudes', description: 'Solicitudes y decisiones operativas.',
    permissions: [
      { key: 'requests.view', label: 'Ver solicitudes', description: 'Consultar solicitudes registradas.', actionKind: 'view' },
      { key: 'requests.create', label: 'Crear solicitudes', description: 'Registrar nuevas solicitudes.', actionKind: 'create', requires: ['requests.view'] },
      { key: 'requests.approve', label: 'Aprobar solicitudes', description: 'Autorizar solicitudes pendientes.', actionKind: 'special', requires: ['requests.view'] },
    ],
  },
  {
    id: 'payroll', label: 'Nómina', description: 'Consulta y operación de nómina.',
    permissions: [
      { key: 'payroll.view', label: 'Ver nómina', description: 'Consultar la nómina.', actionKind: 'view' },
      { key: 'payroll.operate', label: 'Operar nómina', description: 'Ejecutar operaciones de nómina.', actionKind: 'special', requires: ['payroll.view'] },
    ],
  },
  {
    id: 'cash', label: 'Caja', description: 'Movimientos, cuentas y cierres de caja.',
    permissions: [
      { key: 'cash.view', label: 'Ver caja', description: 'Consultar saldos y movimientos de caja.', actionKind: 'view' },
      { key: 'cash.createMovement', label: 'Crear movimientos', description: 'Registrar movimientos de caja.', actionKind: 'create', requires: ['cash.view'] },
      { key: 'cash.closeSession', label: 'Cerrar caja y arqueo', description: 'Realizar el cierre y arqueo de caja.', actionKind: 'special', requires: ['cash.view'] },
      { key: 'cash.manageAccounts', label: 'Gestionar cuentas', description: 'Administrar las cuentas de caja.', actionKind: 'edit', requires: ['cash.view'] },
      { key: 'cash.deleteMovement', label: 'Eliminar movimientos', description: 'Eliminar movimientos de caja.', actionKind: 'delete', requires: ['cash.view'] },
    ],
  },
  {
    id: 'portfolios', label: 'Carteras', description: 'Organización y asignación de carteras.',
    permissions: [
      { key: 'portfolios.view', label: 'Ver carteras', description: 'Consultar carteras disponibles.', actionKind: 'view' },
      { key: 'portfolios.manage', label: 'Gestionar carteras', description: 'Crear y modificar carteras y asignaciones.', actionKind: 'edit', requires: ['portfolios.view'] },
      { key: 'portfolios.delete', label: 'Eliminar carteras', description: 'Eliminar carteras.', actionKind: 'delete', requires: ['portfolios.view'] },
    ],
  },
  {
    id: 'investors', label: 'Inversionistas', description: 'Inversionistas, inversiones e intereses.',
    permissions: [
      { key: 'investors.view', label: 'Ver inversionistas', description: 'Consultar inversionistas e inversiones.', actionKind: 'view' },
      { key: 'investors.manage', label: 'Gestionar inversionistas', description: 'Registrar y modificar inversionistas e inversiones.', actionKind: 'edit', requires: ['investors.view'] },
      { key: 'investors.payInterest', label: 'Pagar intereses', description: 'Registrar pagos de intereses vencidos.', actionKind: 'special', requires: ['investors.view'] },
      { key: 'investors.delete', label: 'Eliminar inversionistas', description: 'Eliminar registros de inversionistas.', actionKind: 'delete', requires: ['investors.view'] },
    ],
  },
  {
    id: 'documents', label: 'Documentos', description: 'Archivos y documentos de expedientes.',
    permissions: [
      { key: 'documents.view', label: 'Ver documentos', description: 'Consultar documentos disponibles.', actionKind: 'view' },
      { key: 'documents.upload', label: 'Subir documentos', description: 'Adjuntar documentos a expedientes.', actionKind: 'create', requires: ['documents.view'] },
      { key: 'documents.delete', label: 'Eliminar documentos', description: 'Eliminar documentos adjuntos.', actionKind: 'delete', requires: ['documents.view'] },
    ],
  },
  {
    id: 'reports', label: 'Reportes', description: 'Reportes operativos, financieros y exportación.',
    permissions: [
      { key: 'reports.viewOperational', label: 'Ver reportes operativos', description: 'Consultar reportes de la operación.', actionKind: 'view' },
      { key: 'reports.viewFinancial', label: 'Ver reportes financieros', description: 'Consultar reportes financieros consolidados.', actionKind: 'view' },
      { key: 'reports.export', label: 'Exportar reportes', description: 'Descargar reportes operativos.', actionKind: 'special', requires: ['reports.viewOperational'] },
    ],
  },
  {
    id: 'audit', label: 'Auditoría', description: 'Historial de actividad del sistema.',
    permissions: [
      { key: 'audit.view', label: 'Ver auditoría', description: 'Consultar el registro de acciones y cambios.', actionKind: 'view' },
    ],
  },
  {
    id: 'administration', label: 'Administración', description: 'Usuarios, configuración y respaldos.',
    permissions: [
      { key: 'users.manage', label: 'Gestionar usuarios', description: 'Administrar usuarios, roles y permisos.', actionKind: 'special' },
      { key: 'settings.manage', label: 'Gestionar configuración', description: 'Modificar la configuración del sistema.', actionKind: 'special' },
      { key: 'backup.manage', label: 'Gestionar respaldos', description: 'Administrar respaldos del sistema.', actionKind: 'special' },
    ],
  },
];

export const LEGACY_PERMISSION_MAP = {
  canVoidPayments: 'payments.void',
  canEditLoanConditions: 'loans.editConditions',
  canWaiveLateFees: 'payments.waiveLateFees',
  canManageInvestors: 'investors.manage',
  canCloseCash: 'cash.closeSession',
  canExportReports: 'reports.export',
  canWriteOffLoans: 'loans.writeOff',
} as const satisfies Record<string, PermissionKey>;

export type GranularPermissions = Record<PermissionKey, boolean>;
export type LegacyUserPermissions = Record<keyof typeof LEGACY_PERMISSION_MAP, boolean>;
export type UserPermissions = GranularPermissions & LegacyUserPermissions;
export type RolePermissionTemplates = Partial<Record<EditableUserRole, Partial<Record<PermissionKey, boolean>>>>;

export const PERMISSION_LABELS: Record<PermissionKey, string> = Object.fromEntries(
  PERMISSION_MODULES.flatMap((module) => module.permissions.map(({ key, label }) => [key, label])),
) as Record<PermissionKey, string>;

export const USER_PERMISSION_LABELS: Record<keyof LegacyUserPermissions, string> = Object.fromEntries(
  Object.entries(LEGACY_PERMISSION_MAP).map(([legacy, canonical]) => [legacy, PERMISSION_LABELS[canonical]]),
) as Record<keyof LegacyUserPermissions, string>;

function makePermissions(enabled: readonly PermissionKey[]): GranularPermissions {
  const allowed = new Set(enabled);
  return Object.fromEntries(PERMISSION_KEYS.map((key) => [key, allowed.has(key)])) as GranularPermissions;
}

const officePermissions: readonly PermissionKey[] = [
  'scope.allPortfolios', 'dashboard.view',
  'clients.view', 'clients.create', 'clients.edit',
  'loans.view', 'loans.create', 'loans.edit',
  'payments.view', 'payments.create', 'payments.edit',
  'collections.view', 'collections.manage', 'requests.view', 'requests.create',
  'payroll.view', 'payroll.operate', 'cash.view', 'cash.createMovement',
  'portfolios.view', 'documents.view', 'documents.upload',
  'reports.viewOperational', 'reports.export',
];

export const DEFAULT_ROLE_PERMISSIONS: Record<UserRole, Readonly<GranularPermissions>> = Object.freeze({
  ADMIN: Object.freeze(makePermissions(PERMISSION_KEYS)),
  SECRETARIA: Object.freeze(makePermissions(officePermissions)),
  SECRETARIO: Object.freeze(makePermissions(officePermissions)),
  COLLECTOR: Object.freeze(makePermissions([
    'dashboard.view', 'clients.view', 'clients.create', 'loans.view',
    'payments.view', 'payments.create', 'collections.view', 'collections.manage',
    'requests.view', 'requests.create', 'portfolios.view',
    'documents.view', 'documents.upload', 'reports.viewOperational',
  ])),
});

function withLegacyAliases(permissions: GranularPermissions): UserPermissions {
  const aliases = Object.fromEntries(Object.entries(LEGACY_PERMISSION_MAP).map(
    ([legacy, canonical]) => [legacy, permissions[canonical]],
  )) as LegacyUserPermissions;
  return { ...permissions, ...aliases };
}

export const DEFAULT_ADMIN_PERMISSIONS: Readonly<UserPermissions> = Object.freeze(withLegacyAliases({ ...DEFAULT_ROLE_PERMISSIONS.ADMIN }));
export const DEFAULT_COLLECTOR_PERMISSIONS: Readonly<UserPermissions> = Object.freeze(withLegacyAliases({ ...DEFAULT_ROLE_PERMISSIONS.COLLECTOR }));

function isRecord(raw: unknown): raw is Record<string, unknown> {
  return raw !== null && typeof raw === 'object' && !Array.isArray(raw);
}

function ownValue(raw: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(raw, key) ? raw[key] : undefined;
}

export function normalizePermissionOverrides(raw: unknown): Partial<Record<PermissionKey, boolean>> {
  const normalized: Partial<Record<PermissionKey, boolean>> = {};
  if (!isRecord(raw)) return normalized;
  for (const [legacy, canonical] of Object.entries(LEGACY_PERMISSION_MAP)) {
    const value = ownValue(raw, legacy);
    if (typeof value === 'boolean') normalized[canonical] = value;
  }
  // Only valid booleans participate in precedence; malformed entries are ignored.
  for (const key of PERMISSION_KEYS) {
    const value = ownValue(raw, key);
    if (typeof value === 'boolean') normalized[key] = value;
  }
  return normalized;
}

export function resolveRoleTemplatePermissions(role: UserRole, roleTemplates?: unknown): GranularPermissions {
  const normalizedRole = normalizeRole(role);
  if (normalizedRole === 'ADMIN') return { ...DEFAULT_ROLE_PERMISSIONS.ADMIN };
  const template = isRecord(roleTemplates) ? ownValue(roleTemplates, normalizedRole) : undefined;
  return { ...DEFAULT_ROLE_PERMISSIONS[normalizedRole], ...normalizePermissionOverrides(template) };
}

export function resolveUserPermissions(role?: string | null, raw?: unknown, roleTemplates?: unknown): UserPermissions {
  const normalizedRole = normalizeRole(role);
  const template = resolveRoleTemplatePermissions(normalizedRole, roleTemplates);
  return withLegacyAliases(normalizedRole === 'ADMIN' ? template : { ...template, ...normalizePermissionOverrides(raw) });
}

export function hasPermission(permissions: Partial<UserPermissions> | null | undefined, key: PermissionKey, role?: string | null): boolean {
  if (normalizeRole(role) === 'ADMIN') return true;
  return normalizePermissionOverrides(permissions)[key] === true;
}

export function hasAnyPermission(permissions: Partial<UserPermissions> | null | undefined, keys: readonly PermissionKey[], role?: string | null): boolean {
  return keys.some((key) => hasPermission(permissions, key, role));
}

export function hasAllPermissions(permissions: Partial<UserPermissions> | null | undefined, keys: readonly PermissionKey[], role?: string | null): boolean {
  return keys.every((key) => hasPermission(permissions, key, role));
}

export function countActivePermissions(permissions: Partial<UserPermissions> | null | undefined): { active: number; total: number } {
  const normalized = normalizePermissionOverrides(permissions);
  return { active: PERMISSION_KEYS.filter((key) => normalized[key] === true).length, total: PERMISSION_KEYS.length };
}

export function diffPermissionsFromTemplate(role: UserRole, rawOverrides: unknown, roleTemplates?: unknown): {
  isCustomized: boolean;
  customizedKeys: PermissionKey[];
  overrides: Partial<Record<PermissionKey, boolean>>;
} {
  const template = resolveRoleTemplatePermissions(role, roleTemplates);
  const normalized = normalizeRole(role) === 'ADMIN' ? {} : normalizePermissionOverrides(rawOverrides);
  const customizedKeys = PERMISSION_KEYS.filter((key) => normalized[key] !== undefined && normalized[key] !== template[key]);
  const overrides = Object.fromEntries(customizedKeys.map((key) => [key, normalized[key]])) as Partial<Record<PermissionKey, boolean>>;
  return { isCustomized: customizedKeys.length > 0, customizedKeys, overrides };
}

export function applyPermissionDependencies(current: GranularPermissions, key: PermissionKey, value: boolean): GranularPermissions {
  const next = { ...current, [key]: value };
  const definitions = PERMISSION_MODULES.flatMap((module) => module.permissions);
  const pending: PermissionKey[] = [key];
  const visited = new Set<PermissionKey>();
  while (pending.length > 0) {
    const changed = pending.pop()!;
    if (visited.has(changed)) continue;
    visited.add(changed);
    if (value) {
      for (const required of definitions.find((definition) => definition.key === changed)?.requires ?? []) {
        next[required] = true;
        pending.push(required);
      }
    } else {
      for (const definition of definitions) {
        if (definition.requires?.includes(changed)) {
          next[definition.key] = false;
          pending.push(definition.key);
        }
      }
    }
  }
  return next;
}

export function sanitizeRolePermissionTemplates(raw: unknown): Record<EditableUserRole, GranularPermissions> {
  return Object.fromEntries(EDITABLE_USER_ROLES.map(
    (role) => [role, resolveRoleTemplatePermissions(role, raw)],
  )) as Record<EditableUserRole, GranularPermissions>;
}
