import { Injectable } from '@nestjs/common';
import { hasPgPool, Prisma, prisma } from '@inversiones/database';
import {
  hasPermission,
  resolveUserPermissions,
  type GlobalSearchResult,
  type GlobalSearchRole,
} from '@inversiones/shared';
import {
  clientScopeSql,
  clientWhereVisible,
  loanScopeSql,
  loanWhereVisible,
  type PortfolioScope,
} from '../../common/portfolio-scope';
import {
  buildClientTokenSearchSql,
  buildInvestorTokenSearchSql,
  buildPrismaClientTokenSearchWhere,
  scoreClientSearchMatch,
} from '../../common/text/search-tokens';

const RESULT_LIMIT = 8;
const CANDIDATE_LIMIT = 40;

function createdAtMs(value: Date | string): number {
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

function describeCards(cards?: Array<{ bank: string; last4: string }>): string {
  return (cards ?? []).map((card) => ` · ${card.bank} · •••• ${card.last4}`).join('');
}

function loanNumberFrom(query: string): number | undefined {
  const match = query.match(
    /^(?:pr[eé]stamo\s*#?\s*|pr[e]?[-#\s]*|rd[-#\s]*|p[-#\s]*|#\s*)?(\d+)$/i,
  );
  const value = match ? Number(match[1]) : NaN;
  return Number.isInteger(value) && value >= 1 && value <= 2_147_483_647 ? value : undefined;
}

function appendRole(roles: GlobalSearchRole[], role: GlobalSearchRole, condition: boolean) {
  return condition ? [...roles, role] : roles;
}

type SearchPermissionUser = {
  role?: string | null;
  permissions?: Record<string, boolean> | null;
};

@Injectable()
export class SearchService {
  async search(
    scope: PortfolioScope,
    query: string,
    user?: SearchPermissionUser,
  ): Promise<GlobalSearchResult[]> {
    const trimmed = query.trim();
    const loanNumber = loanNumberFrom(trimmed);
    const effectivePermissions = user
      ? resolveUserPermissions(user.role, user.permissions ?? undefined)
      : undefined;
    const permissionRole = user?.role ?? (scope.isAdmin ? 'ADMIN' : undefined);
    const canViewClients = hasPermission(effectivePermissions, 'clients.view', permissionRole);
    const canViewLoans = hasPermission(effectivePermissions, 'loans.view', permissionRole);
    const canViewInvestors = hasPermission(effectivePermissions, 'investors.view', permissionRole);

    if (!canViewClients && !canViewLoans && !canViewInvestors) return [];

    if (typeof hasPgPool === 'function' && hasPgPool()) {
      const clientTokenSql = trimmed
        ? buildClientTokenSearchSql(trimmed, { includeId: true })
        : null;
      const investorTokenSql = trimmed ? buildInvestorTokenSearchSql(trimmed) : null;
      const loanMatchSql =
        loanNumber !== undefined
          ? clientTokenSql
            ? Prisma.sql`(l.loan_number = ${loanNumber} OR ${clientTokenSql})`
            : Prisma.sql`l.loan_number = ${loanNumber}`
          : (clientTokenSql ?? Prisma.sql`TRUE`);

      const [clientRows, loanRows, investorRows] = await Promise.all([
        canViewClients
          ? prisma.$queryRaw<
              Array<{
                id: number;
                firstName: string;
                lastName: string;
                identification: string | null;
                phone: string | null;
                createdAt: Date;
                loanCount: number;
                cards: Array<{ bank: string; last4: string }> | null;
              }>
            >(Prisma.sql`
          SELECT c.id,
                 c.first_name AS "firstName",
                 c.last_name AS "lastName",
                 c.identification,
                 c.phone,
                 c.created_at AS "createdAt",
                 (SELECT COUNT(*)::int FROM loans lc WHERE lc.client_id = c.id) AS "loanCount",
                 COALESCE(
                   (SELECT json_agg(json_build_object('bank', cc.bank, 'last4', cc.last4))
                    FROM client_cards cc
                    WHERE cc.client_id = c.id AND cc.active = TRUE),
                   '[]'::json
                 ) AS cards
          FROM clients c
          WHERE c.active = TRUE
            AND ${scope.isAdmin ? Prisma.sql`TRUE` : clientScopeSql(scope, 'c')}
            AND ${clientTokenSql ?? Prisma.sql`TRUE`}
          ORDER BY c.created_at DESC
          LIMIT ${trimmed ? CANDIDATE_LIMIT : RESULT_LIMIT}
        `)
          : Promise.resolve([]),
        canViewLoans
          ? prisma.$queryRaw<
              Array<{
                id: string;
                loanNumber: number;
                status: string;
                createdAt: Date;
                clientFirstName: string;
                clientLastName: string;
                clientIdentification: string | null;
                clientCards: Array<{ bank: string; last4: string }> | null;
              }>
            >(Prisma.sql`
          SELECT l.id,
                 l.loan_number AS "loanNumber",
                 l.status,
                 l.created_at AS "createdAt",
                 c.first_name AS "clientFirstName",
                 c.last_name AS "clientLastName",
                 c.identification AS "clientIdentification",
                 COALESCE(
                   (SELECT json_agg(json_build_object('bank', cc.bank, 'last4', cc.last4))
                    FROM client_cards cc
                    WHERE cc.client_id = c.id AND cc.active = TRUE),
                   '[]'::json
                 ) AS "clientCards"
          FROM loans l
          JOIN clients c ON c.id = l.client_id
          WHERE ${scope.isAdmin ? Prisma.sql`TRUE` : loanScopeSql(scope, 'l')}
            AND ${loanMatchSql}
          ORDER BY l.created_at DESC
          LIMIT ${trimmed ? CANDIDATE_LIMIT : RESULT_LIMIT}
        `)
          : Promise.resolve([]),
        canViewInvestors
          ? prisma.$queryRaw<
              Array<{
                id: string;
                name: string;
                code: string;
                cedula: string | null;
                phone: string | null;
              }>
            >(Prisma.sql`
              SELECT i.id, i.name, i.code, i.cedula, i.phone
              FROM investors i
              WHERE ${investorTokenSql ?? Prisma.sql`TRUE`}
              ORDER BY i.created_at DESC
              LIMIT ${RESULT_LIMIT}
            `)
          : Promise.resolve([]),
      ]);

      const clients = clientRows.map((row) => ({
        id: Number(row.id),
        firstName: row.firstName,
        lastName: row.lastName,
        identification: row.identification,
        phone: row.phone,
        createdAt: row.createdAt,
        cards: Array.isArray(row.cards) ? row.cards : [],
        _count: { loans: Number(row.loanCount ?? 0) },
      }));
      const loans = loanRows.map((row) => ({
        id: row.id,
        loanNumber: Number(row.loanNumber),
        status: row.status,
        createdAt: row.createdAt,
        client: {
          firstName: row.clientFirstName,
          lastName: row.clientLastName,
          identification: row.clientIdentification,
          cards: Array.isArray(row.clientCards) ? row.clientCards : [],
        },
      }));
      const investors = investorRows;

      const rankedClients = trimmed
        ? [...clients]
            .sort(
              (a, b) =>
                scoreClientSearchMatch(b, trimmed) - scoreClientSearchMatch(a, trimmed) ||
                createdAtMs(b.createdAt) - createdAtMs(a.createdAt),
            )
            .slice(0, RESULT_LIMIT)
        : clients;
      const rankedLoans = trimmed
        ? [...loans]
            .sort((a, b) => {
              const aExactLoan = loanNumber !== undefined && a.loanNumber === loanNumber ? 1 : 0;
              const bExactLoan = loanNumber !== undefined && b.loanNumber === loanNumber ? 1 : 0;
              return (
                bExactLoan - aExactLoan ||
                scoreClientSearchMatch(b.client, trimmed) -
                  scoreClientSearchMatch(a.client, trimmed) ||
                createdAtMs(b.createdAt) - createdAtMs(a.createdAt)
              );
            })
            .slice(0, RESULT_LIMIT)
        : loans;

      const clientIds = rankedClients.flatMap((client) =>
        client.identification ? [client.identification] : [],
      );
      const investorIds = investors.flatMap((investor) =>
        investor.cedula ? [investor.cedula] : [],
      );
      const [matchingInvestors, matchingBorrowers] = await Promise.all([
        canViewClients && canViewInvestors && clientIds.length
          ? prisma.$queryRaw<Array<{ cedula: string | null }>>(Prisma.sql`
              SELECT cedula FROM investors WHERE cedula IN (${Prisma.join(clientIds)})
            `)
          : Promise.resolve([]),
        canViewClients && canViewInvestors && investorIds.length
          ? prisma.$queryRaw<Array<{ identification: string | null }>>(Prisma.sql`
              SELECT c.identification
              FROM clients c
              WHERE c.identification IN (${Prisma.join(investorIds)})
                AND EXISTS (SELECT 1 FROM loans l WHERE l.client_id = c.id)
            `)
          : Promise.resolve([]),
      ]);
      const investorCedulas = new Set(
        matchingInvestors.flatMap(({ cedula }) => (cedula ? [cedula] : [])),
      );
      const borrowerCedulas = new Set(
        matchingBorrowers.flatMap(({ identification }) => (identification ? [identification] : [])),
      );

      return [
        ...rankedLoans.map((loan) => ({
          id: `loan:${loan.id}`,
          kind: 'LOAN' as const,
          title: `Préstamo #${loan.loanNumber}`,
          description: `${loan.client.firstName} ${loan.client.lastName} · ${loan.status}${describeCards(loan.client.cards)}`,
          href: `/prestamos/${loan.id}`,
          roles: ['LOAN'] as GlobalSearchRole[],
        })),
        ...rankedClients.map((client) => ({
          id: `client:${client.id}`,
          kind: 'CLIENT' as const,
          title: `${client.firstName} ${client.lastName}`,
          description:
            (client.identification ?? client.phone ?? 'Cliente registrado') +
            describeCards(client.cards),
          href: `/clientes/${client.id}`,
          roles: appendRole(
            appendRole(['CLIENT'], 'BORROWER', client._count.loans > 0),
            'INVESTOR',
            Boolean(client.identification && investorCedulas.has(client.identification)),
          ),
        })),
        ...investors.map((investor) => ({
          id: `investor:${investor.id}`,
          kind: 'INVESTOR' as const,
          title: investor.name,
          description: `#${investor.code.replace(/^INV-0*/i, '')}${investor.cedula ? ` · ${investor.cedula}` : ''}`,
          href: `/inversionistas/${investor.id}`,
          roles: appendRole(
            ['INVESTOR'],
            'BORROWER',
            Boolean(investor.cedula && borrowerCedulas.has(investor.cedula)),
          ),
        })),
      ];
    }

    const loanScopeWhere = loanWhereVisible(scope);
    const clientScopeWhere = clientWhereVisible(scope);

    let clientMatchWhere: Prisma.ClientWhereInput = buildPrismaClientTokenSearchWhere(trimmed, {
      includeId: false,
    });
    let investorMatchWhere: Prisma.InvestorWhereInput = {
      OR: [
        { name: { contains: trimmed, mode: 'insensitive' } },
        { code: { contains: trimmed, mode: 'insensitive' } },
        { cedula: { contains: trimmed } },
        { phone: { contains: trimmed } },
      ],
    };

    if (trimmed && typeof prisma.$queryRaw === 'function') {
      const clientTokenSql = buildClientTokenSearchSql(trimmed, { includeId: true });
      const investorTokenSql = buildInvestorTokenSearchSql(trimmed);
      const [matchedClients, matchedInvestors] = await Promise.all([
        canViewClients && clientTokenSql
          ? prisma.$queryRaw<Array<{ id: number }>>`
              SELECT c.id
              FROM clients c
              WHERE c.active = TRUE AND ${clientTokenSql}
            `
          : Promise.resolve(null),
        canViewInvestors && investorTokenSql
          ? prisma.$queryRaw<Array<{ id: string }>>`
              SELECT i.id
              FROM investors i
              WHERE ${investorTokenSql}
            `
          : Promise.resolve(null),
      ]);
      if (Array.isArray(matchedClients)) {
        clientMatchWhere = { id: { in: matchedClients.map((row) => row.id) } };
      }
      if (Array.isArray(matchedInvestors)) {
        investorMatchWhere = { id: { in: matchedInvestors.map((row) => row.id) } };
      }
    }

    const [clients, loans, investors] = await Promise.all([
      canViewClients
        ? prisma.client.findMany({
            where: {
              active: true,
              AND: [...(clientScopeWhere ? [clientScopeWhere] : []), clientMatchWhere],
            },
            select: {
              id: true,
              firstName: true,
              lastName: true,
              identification: true,
              phone: true,
              createdAt: true,
              cards: { where: { active: true }, select: { bank: true, last4: true } },
              _count: { select: { loans: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: trimmed ? CANDIDATE_LIMIT : RESULT_LIMIT,
          })
        : Promise.resolve([]),
      canViewLoans
        ? prisma.loan.findMany({
            where: {
              AND: [
                ...(loanScopeWhere ? [loanScopeWhere] : []),
                {
                  OR: [
                    ...(loanNumber === undefined ? [] : [{ loanNumber }]),
                    { client: clientMatchWhere },
                  ],
                },
              ],
            },
            select: {
              id: true,
              loanNumber: true,
              status: true,
              createdAt: true,
              client: {
                select: {
                  firstName: true,
                  lastName: true,
                  identification: true,
                  cards: { where: { active: true }, select: { bank: true, last4: true } },
                },
              },
            },
            orderBy: { createdAt: 'desc' },
            take: trimmed ? CANDIDATE_LIMIT : RESULT_LIMIT,
          })
        : Promise.resolve([]),
      canViewInvestors
        ? prisma.investor.findMany({
            where: investorMatchWhere,
            select: { id: true, name: true, code: true, cedula: true, phone: true },
            orderBy: { createdAt: 'desc' },
            take: RESULT_LIMIT,
          })
        : Promise.resolve([]),
    ]);

    const rankedClients = trimmed
      ? [...clients]
          .sort(
            (a, b) =>
              scoreClientSearchMatch(b, trimmed) - scoreClientSearchMatch(a, trimmed) ||
              createdAtMs(b.createdAt) - createdAtMs(a.createdAt),
          )
          .slice(0, RESULT_LIMIT)
      : clients;
    const rankedLoans = trimmed
      ? [...loans]
          .sort((a, b) => {
            const aExactLoan = loanNumber !== undefined && a.loanNumber === loanNumber ? 1 : 0;
            const bExactLoan = loanNumber !== undefined && b.loanNumber === loanNumber ? 1 : 0;
            return (
              bExactLoan - aExactLoan ||
              scoreClientSearchMatch(b.client, trimmed) -
                scoreClientSearchMatch(a.client, trimmed) ||
              createdAtMs(b.createdAt) - createdAtMs(a.createdAt)
            );
          })
          .slice(0, RESULT_LIMIT)
      : loans;

    const clientIds = rankedClients.flatMap((client) =>
      client.identification ? [client.identification] : [],
    );
    const investorIds = investors.flatMap((investor) => (investor.cedula ? [investor.cedula] : []));
    const [matchingInvestors, matchingBorrowers] = await Promise.all([
      canViewClients && canViewInvestors && clientIds.length
        ? prisma.investor.findMany({
            where: { cedula: { in: clientIds } },
            select: { cedula: true },
          })
        : [],
      canViewClients && canViewInvestors && investorIds.length
        ? prisma.client.findMany({
            where: { identification: { in: investorIds }, loans: { some: {} } },
            select: { identification: true },
          })
        : [],
    ]);
    const investorCedulas = new Set(
      matchingInvestors.flatMap(({ cedula }) => (cedula ? [cedula] : [])),
    );
    const borrowerCedulas = new Set(
      matchingBorrowers.flatMap(({ identification }) => (identification ? [identification] : [])),
    );

    return [
      ...rankedLoans.map((loan) => ({
        id: `loan:${loan.id}`,
        kind: 'LOAN' as const,
        title: `Préstamo #${loan.loanNumber}`,
        description: `${loan.client.firstName} ${loan.client.lastName} · ${loan.status}${describeCards(loan.client.cards)}`,
        href: `/prestamos/${loan.id}`,
        roles: ['LOAN'] as GlobalSearchRole[],
      })),
      ...rankedClients.map((client) => ({
        id: `client:${client.id}`,
        kind: 'CLIENT' as const,
        title: `${client.firstName} ${client.lastName}`,
        description:
          (client.identification ?? client.phone ?? 'Cliente registrado') +
          describeCards(client.cards),
        href: `/clientes/${client.id}`,
        roles: appendRole(
          appendRole(['CLIENT'], 'BORROWER', client._count.loans > 0),
          'INVESTOR',
          Boolean(client.identification && investorCedulas.has(client.identification)),
        ),
      })),
      ...investors.map((investor) => ({
        id: `investor:${investor.id}`,
        kind: 'INVESTOR' as const,
        title: investor.name,
        description: `#${investor.code.replace(/^INV-0*/i, '')}${investor.cedula ? ` · ${investor.cedula}` : ''}`,
        href: `/inversionistas/${investor.id}`,
        roles: appendRole(
          ['INVESTOR'],
          'BORROWER',
          Boolean(investor.cedula && borrowerCedulas.has(investor.cedula)),
        ),
      })),
    ];
  }
}
