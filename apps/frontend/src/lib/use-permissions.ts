'use client';

import { useCallback, useMemo } from 'react';
import {
  getUserRoleLabel,
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
  resolveUserPermissions,
  USER_ROLE_META,
  USER_ROLES,
  type PermissionKey,
  type UserPermissions,
  type UserRole,
} from '@inversiones/shared';
import { useAuth } from './auth-context';

export interface RoutePermissionRule {
  pattern: string;
  anyOf: readonly PermissionKey[];
}

export const ROUTE_PERMISSION_RULES: readonly RoutePermissionRule[] = [
  { pattern: '/inicio', anyOf: ['dashboard.view', 'reports.viewOperational'] },
  { pattern: '/clientes/nuevo', anyOf: ['clients.create'] },
  { pattern: '/clientes/*/editar', anyOf: ['clients.edit'] },
  { pattern: '/clientes', anyOf: ['clients.view'] },
  { pattern: '/prestamos/nuevo', anyOf: ['loans.create'] },
  { pattern: '/prestamos/cobrar', anyOf: ['payments.create'] },
  { pattern: '/prestamos/*/editar', anyOf: ['loans.edit', 'loans.editConditions'] },
  { pattern: '/prestamos', anyOf: ['loans.view'] },
  { pattern: '/simulador', anyOf: ['loans.view'] },
  { pattern: '/cobranza', anyOf: ['collections.view'] },
  { pattern: '/agenda', anyOf: ['collections.view'] },
  { pattern: '/nomina', anyOf: ['payroll.view'] },
  { pattern: '/solicitudes', anyOf: ['requests.view'] },
  { pattern: '/recibos', anyOf: ['payments.view'] },
  { pattern: '/caja', anyOf: ['cash.view'] },
  { pattern: '/inversionistas/nuevo', anyOf: ['investors.manage'] },
  { pattern: '/inversionistas/*/pagar', anyOf: ['investors.payInterest'] },
  { pattern: '/inversionistas', anyOf: ['investors.view'] },
  { pattern: '/inversiones', anyOf: ['investors.view'] },
  { pattern: '/carteras', anyOf: ['portfolios.view'] },
  { pattern: '/documentos', anyOf: ['documents.view'] },
  { pattern: '/reportes', anyOf: ['reports.viewOperational', 'reports.viewFinancial'] },
  { pattern: '/actividad', anyOf: ['audit.view'] },
  {
    pattern: '/configuracion',
    anyOf: ['users.manage', 'settings.manage', 'backup.manage'],
  },
] as const;

const FIRST_ALLOWED_CANDIDATES: readonly string[] = [
  '/inicio',
  '/clientes',
  '/prestamos',
  '/cobranza',
  '/nomina',
  '/solicitudes',
  '/caja',
  '/inversionistas',
  '/carteras',
  '/recibos',
  '/documentos',
  '/reportes',
  '/actividad',
  '/configuracion',
];

function normalizeRoleValue(role?: string | null): UserRole {
  const normalized = typeof role === 'string' ? role.trim().toUpperCase() : '';
  return USER_ROLES.find((candidate) => candidate === normalized) ?? 'COLLECTOR';
}

function normalizePathname(pathname: string): string {
  const withoutQuery = pathname.split(/[?#]/, 1)[0] ?? '/';
  if (withoutQuery.length > 1 && withoutQuery.endsWith('/')) {
    return withoutQuery.slice(0, -1);
  }
  return withoutQuery || '/';
}

function matchesRoutePattern(pathname: string, pattern: string): boolean {
  if (pattern.includes('*')) {
    const escaped = pattern
      .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '[^/]+');
    return new RegExp(`^${escaped}(?:/.*)?$`).test(pathname);
  }
  return pathname === pattern || pathname.startsWith(`${pattern}/`);
}

export function getRoutePermissionRule(pathname: string): RoutePermissionRule | null {
  const normalized = normalizePathname(pathname);
  for (const rule of ROUTE_PERMISSION_RULES) {
    if (matchesRoutePattern(normalized, rule.pattern)) {
      return rule;
    }
  }
  return null;
}

export function canAccessRoute(
  pathname: string,
  permissions: Partial<UserPermissions> | null | undefined,
  role?: string | null,
): boolean {
  const rule = getRoutePermissionRule(pathname);
  if (!rule) return true;
  return hasAnyPermission(permissions, rule.anyOf, role);
}

export function getFirstAllowedRoute(
  permissions: Partial<UserPermissions> | null | undefined,
  role?: string | null,
): string {
  for (const candidate of FIRST_ALLOWED_CANDIDATES) {
    if (canAccessRoute(candidate, permissions, role)) {
      return candidate;
    }
  }
  return '/inicio';
}

export function usePermissions() {
  const { user } = useAuth();
  const role = normalizeRoleValue(user?.role);
  const isAdmin = role === 'ADMIN';
  const roleLabel = getUserRoleLabel(user?.role);
  const roleMeta = USER_ROLE_META[role];

  const permissions = useMemo(
    () => resolveUserPermissions(user?.role, user?.permissions),
    [user?.role, user?.permissions],
  );

  const can = useCallback(
    (key: PermissionKey): boolean => hasPermission(permissions, key, user?.role),
    [permissions, user?.role],
  );

  const canAny = useCallback(
    (keys: readonly PermissionKey[]): boolean => hasAnyPermission(permissions, keys, user?.role),
    [permissions, user?.role],
  );

  const canAll = useCallback(
    (keys: readonly PermissionKey[]): boolean => hasAllPermissions(permissions, keys, user?.role),
    [permissions, user?.role],
  );

  return {
    role,
    isAdmin,
    roleLabel,
    roleMeta,
    permissions,
    can,
    canAny,
    canAll,
  };
}
