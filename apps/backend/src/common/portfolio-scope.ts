import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma, prisma } from '@inversiones/database';
import { resolveUserPermissions, type UserPermissions, type UserRole } from '@inversiones/shared';

export type ScopeUser = {
  id: string;
  role: UserRole;
  portfolioIds?: string[];
  permissions?: Record<string, boolean> | null;
};

export function hasUserPermission(user: ScopeUser, permission: keyof UserPermissions): boolean {
  if (user.role === 'ADMIN') return true;
  return resolveUserPermissions(user.role, user.permissions ?? undefined)[permission];
}

export interface PortfolioScope {
  userId: string;
  isAdmin: boolean;
  portfolioIds: string[];
}

export async function resolvePortfolioScope(user: ScopeUser): Promise<PortfolioScope> {
  if (user.role === 'ADMIN') {
    return { userId: user.id, isAdmin: true, portfolioIds: [] };
  }

  if (user.portfolioIds !== undefined) {
    return { userId: user.id, isAdmin: false, portfolioIds: [...user.portfolioIds] };
  }

  const assignments = await prisma.userPortfolio.findMany({
    where: { userId: user.id },
    select: { portfolioId: true },
  });

  return {
    userId: user.id,
    isAdmin: false,
    portfolioIds: assignments.map((assignment) => assignment.portfolioId),
  };
}

export function loanScopeSql(scope: PortfolioScope, alias: 'l' | 'l2' = 'l'): Prisma.Sql {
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
  return scope.portfolioIds.length > 0
    ? Prisma.sql`(c.created_by = ${scope.userId} OR EXISTS (
      SELECT 1 FROM loans scope_l
      WHERE scope_l.client_id = c.id
        AND scope_l.portfolio_id IN (${Prisma.join(scope.portfolioIds)})
    ))`
    : Prisma.sql`c.created_by = ${scope.userId}`;
}

export function loanWhereVisible(scope: PortfolioScope) {
  if (scope.isAdmin) return undefined;
  return {
    OR: [{ portfolioId: { in: scope.portfolioIds } }, { createdById: scope.userId }],
  };
}

export function clientWhereVisible(scope: PortfolioScope) {
  if (scope.isAdmin) return undefined;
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
  if (scope.isAdmin) return true;
  if (loan.createdById === scope.userId) return true;
  return loan.portfolioId !== null && scope.portfolioIds.includes(loan.portfolioId);
}

export async function assertLoanAccess(scope: PortfolioScope, loanId: string): Promise<void> {
  if (scope.isAdmin) return;
  const loan = await prisma.loan.findUnique({
    where: { id: loanId },
    select: { id: true, portfolioId: true, createdById: true },
  });
  if (!loan) throw new NotFoundException('Loan not found');
  if (!isVisibleLoan(loan, scope)) throw new ForbiddenException('You cannot access this loan');
}

export async function assertClientAccess(scope: PortfolioScope, clientId: number): Promise<void> {
  if (scope.isAdmin) return;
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
