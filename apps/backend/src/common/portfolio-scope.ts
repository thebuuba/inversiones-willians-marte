import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { hasPgPool, Prisma, prisma } from '@inversiones/database';
import {
  hasPermission,
  LEGACY_PERMISSION_MAP,
  resolveUserPermissions,
  type PermissionKey,
  type UserPermissions,
  type UserRole,
} from '@inversiones/shared';

export type ScopeUser = {
  id: string;
  role: UserRole;
  portfolioIds?: string[];
  permissions?: Record<string, boolean> | null;
};

export function hasUserPermission(
  user: ScopeUser,
  permission: PermissionKey | keyof UserPermissions,
): boolean {
  const key =
    permission in LEGACY_PERMISSION_MAP
      ? LEGACY_PERMISSION_MAP[permission as keyof typeof LEGACY_PERMISSION_MAP]
      : (permission as PermissionKey);
  return hasPermission(resolveUserPermissions(user.role, user.permissions), key, user.role);
}

export interface PortfolioScope {
  userId: string;
  isAdmin: boolean;
  // Legacy callers may omit this flag; resolved request scopes always include it.
  unrestricted?: boolean;
  canViewInvestors?: boolean;
  canViewAudit?: boolean;
  portfolioIds: string[];
}

export async function resolvePortfolioScope(
  user: ScopeUser,
): Promise<PortfolioScope & { unrestricted: boolean }> {
  const isAdmin = user.role === 'ADMIN';
  const unrestricted = isAdmin || hasUserPermission(user, 'scope.allPortfolios');
  if (unrestricted) return { userId: user.id, isAdmin, unrestricted, portfolioIds: [] };

  if (user.portfolioIds !== undefined) {
    return { userId: user.id, isAdmin: false, unrestricted, portfolioIds: [...user.portfolioIds] };
  }

  if (typeof hasPgPool === 'function' && hasPgPool()) {
    const assignments = await prisma.$queryRaw<Array<{ portfolioId: string }>>`
      SELECT portfolio_id AS "portfolioId"
      FROM user_portfolios
      WHERE user_id = ${user.id}
    `;
    return {
      userId: user.id,
      isAdmin: false,
      unrestricted,
      portfolioIds: assignments.map((assignment) => assignment.portfolioId),
    };
  }

  const assignments = await prisma.userPortfolio.findMany({
    where: { userId: user.id },
    select: { portfolioId: true },
  });

  return {
    userId: user.id,
    isAdmin: false,
    unrestricted,
    portfolioIds: assignments.map((assignment) => assignment.portfolioId),
  };
}

export function loanScopeSql(scope: PortfolioScope, alias: 'l' | 'l2' = 'l'): Prisma.Sql {
  if (scope.isAdmin || scope.unrestricted) return Prisma.sql`TRUE`;
  if (alias === 'l2') {
    return scope.portfolioIds.length > 0
      ? Prisma.sql`(l2.portfolio_id IN (${Prisma.join(scope.portfolioIds)}) OR l2.created_by = ${scope.userId})`
      : Prisma.sql`l2.created_by = ${scope.userId}`;
  }
  return scope.portfolioIds.length > 0
    ? Prisma.sql`(l.portfolio_id IN (${Prisma.join(scope.portfolioIds)}) OR l.created_by = ${scope.userId})`
    : Prisma.sql`l.created_by = ${scope.userId}`;
}

export function clientScopeSql(scope: PortfolioScope, alias: 'c' = 'c'): Prisma.Sql {
  void alias;
  if (scope.isAdmin || scope.unrestricted) return Prisma.sql`TRUE`;
  return scope.portfolioIds.length > 0
    ? Prisma.sql`(c.created_by = ${scope.userId} OR EXISTS (
      SELECT 1 FROM loans scope_l
      WHERE scope_l.client_id = c.id
        AND scope_l.portfolio_id IN (${Prisma.join(scope.portfolioIds)})
    ))`
    : Prisma.sql`c.created_by = ${scope.userId}`;
}

export function loanWhereVisible(scope: PortfolioScope) {
  if (scope.isAdmin || scope.unrestricted) return undefined;
  return {
    OR: [{ portfolioId: { in: scope.portfolioIds } }, { createdById: scope.userId }],
  };
}

export function clientWhereVisible(scope: PortfolioScope) {
  if (scope.isAdmin || scope.unrestricted) return undefined;
  return {
    OR: [
      { loans: { some: { portfolioId: { in: scope.portfolioIds } } } },
      { createdById: scope.userId },
    ],
  };
}

function isVisibleLoan(
  loan: { portfolioId: string | null; createdById: string },
  scope: PortfolioScope,
) {
  if (scope.isAdmin || scope.unrestricted) return true;
  if (loan.createdById === scope.userId) return true;
  return loan.portfolioId !== null && scope.portfolioIds.includes(loan.portfolioId);
}

export async function assertLoanAccess(scope: PortfolioScope, loanId: string): Promise<void> {
  if (scope.isAdmin || scope.unrestricted) return;
  if (typeof hasPgPool === 'function' && hasPgPool()) {
    const rows = await prisma.$queryRaw<
      Array<{ id: string; portfolioId: string | null; createdById: string }>
    >`
      SELECT id, portfolio_id AS "portfolioId", created_by AS "createdById"
      FROM loans
      WHERE id = ${loanId}
      LIMIT 1
    `;
    const loan = rows[0];
    if (!loan) throw new NotFoundException('Loan not found');
    if (!isVisibleLoan(loan, scope)) throw new ForbiddenException('You cannot access this loan');
    return;
  }
  const loan = await prisma.loan.findUnique({
    where: { id: loanId },
    select: { id: true, portfolioId: true, createdById: true },
  });
  if (!loan) throw new NotFoundException('Loan not found');
  if (!isVisibleLoan(loan, scope)) throw new ForbiddenException('You cannot access this loan');
}

export async function assertClientAccess(scope: PortfolioScope, clientId: number): Promise<void> {
  if (scope.isAdmin || scope.unrestricted) return;
  if (typeof hasPgPool === 'function' && hasPgPool()) {
    const rows = await prisma.$queryRaw<
      Array<{ id: number; createdById: string; hasLoan: boolean }>
    >`
      SELECT c.id,
             c.created_by AS "createdById",
             ${
               scope.portfolioIds.length > 0
                 ? Prisma.sql`EXISTS (
                     SELECT 1 FROM loans l
                     WHERE l.client_id = c.id
                       AND l.portfolio_id IN (${Prisma.join(scope.portfolioIds)})
                   )`
                 : Prisma.sql`FALSE`
             } AS "hasLoan"
      FROM clients c
      WHERE c.id = ${clientId}
      LIMIT 1
    `;
    const client = rows[0];
    if (!client) throw new NotFoundException('Client not found');
    if (client.createdById === scope.userId) return;
    if (client.hasLoan) return;
    throw new ForbiddenException('You cannot access this client');
  }
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: {
      id: true,
      createdById: true,
      loans: {
        where: { portfolioId: { in: scope.portfolioIds } },
        take: 1,
        select: { id: true },
      },
    },
  });
  if (!client) throw new NotFoundException('Client not found');

  if (client.createdById === scope.userId) return;
  if (client.loans.length > 0) return;
  throw new ForbiddenException('You cannot access this client');
}
