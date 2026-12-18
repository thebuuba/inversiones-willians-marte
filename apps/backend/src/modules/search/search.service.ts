import { Injectable } from '@nestjs/common';
import { prisma } from '@inversiones/database';
import type { GlobalSearchResult, GlobalSearchRole } from '@inversiones/shared';
import {
  clientWhereVisible,
  loanWhereVisible,
  type PortfolioScope,
} from '../../common/portfolio-scope';

const RESULT_LIMIT = 5;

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
    const loanNumber = loanNumberFrom(query);
    const personSearch = [
      { firstName: { contains: query, mode: 'insensitive' as const } },
      { lastName: { contains: query, mode: 'insensitive' as const } },
      { identification: { contains: query } },
      { phone: { contains: query } },
      { cards: { some: { active: true, last4: { contains: query } } } },
    ];
    const loanScopeWhere = loanWhereVisible(scope);
    const clientScopeWhere = clientWhereVisible(scope);

    const [clients, loans, investors] = await Promise.all([
      prisma.client.findMany({
        where: {
          active: true,
          AND: [...(clientScopeWhere ? [clientScopeWhere] : []), { OR: personSearch }],
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          identification: true,
          phone: true,
          cards: { where: { active: true }, select: { bank: true, last4: true } },
          _count: { select: { loans: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: RESULT_LIMIT,
      }),
      prisma.loan.findMany({
        where: {
          AND: [
            ...(loanScopeWhere ? [loanScopeWhere] : []),
            {
              OR: [
                ...(loanNumber === undefined ? [] : [{ loanNumber }]),
                { client: { OR: personSearch } },
              ],
            },
          ],
        },
        select: {
          id: true,
          loanNumber: true,
          status: true,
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
        take: RESULT_LIMIT,
      }),
      prisma.investor.findMany({
        where: {
          OR: [
            { name: { contains: query, mode: 'insensitive' } },
            { code: { contains: query, mode: 'insensitive' } },
            { cedula: { contains: query } },
            { phone: { contains: query } },
          ],
        },
        select: { id: true, name: true, code: true, cedula: true, phone: true },
        orderBy: { createdAt: 'desc' },
        take: RESULT_LIMIT,
      }),
    ]);

    const clientIds = clients.flatMap((client) =>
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
      ...loans.map((loan) => ({
        id: `loan:${loan.id}`,
        kind: 'LOAN' as const,
        title: `Préstamo #${loan.loanNumber}`,
        description: `${loan.client.firstName} ${loan.client.lastName} · ${loan.status}${describeCards(loan.client.cards)}`,
        href: `/prestamos/${loan.id}`,
        roles: ['LOAN'] as GlobalSearchRole[],
      })),
      ...clients.map((client) => ({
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
