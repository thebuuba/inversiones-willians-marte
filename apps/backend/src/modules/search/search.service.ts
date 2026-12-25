import { Injectable } from '@nestjs/common';
import { prisma, type Prisma } from '@inversiones/database';
import type { GlobalSearchResult, GlobalSearchRole } from '@inversiones/shared';
import {
  clientWhereVisible,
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

@Injectable()
export class SearchService {
  async search(scope: PortfolioScope, query: string): Promise<GlobalSearchResult[]> {
    const trimmed = query.trim();
    const loanNumber = loanNumberFrom(trimmed);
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
        clientTokenSql
          ? prisma.$queryRaw<Array<{ id: number }>>`
              SELECT c.id
              FROM clients c
              WHERE c.active = TRUE AND ${clientTokenSql}
            `
          : Promise.resolve(null),
        investorTokenSql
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
      prisma.client.findMany({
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
      }),
      prisma.loan.findMany({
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
      }),
      prisma.investor.findMany({
        where: investorMatchWhere,
        select: { id: true, name: true, code: true, cedula: true, phone: true },
        orderBy: { createdAt: 'desc' },
        take: RESULT_LIMIT,
      }),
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
      clientIds.length
        ? prisma.investor.findMany({
            where: { cedula: { in: clientIds } },
            select: { cedula: true },
          })
        : [],
      investorIds.length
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
