import { Prisma } from '@inversiones/database';

export const SQL_ACCENT_FROM = 'áéíóúüñàèìòùâêîôûãõç';
export const SQL_ACCENT_TO = 'aeiouunaeiouaeiouaoc';

export function normalizeSearchText(value: string): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export function tokenizeSearchQuery(query: string, maxTokens = 6): string[] {
  const normalized = normalizeSearchText(query).slice(0, 200);
  if (!normalized) return [];
  return Array.from(new Set(normalized.split(' ').filter(Boolean))).slice(0, maxTokens);
}

export function escapeSqlLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export function sqlUnaccentLower(expression: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`translate(lower(COALESCE(${expression}, '')), ${SQL_ACCENT_FROM}, ${SQL_ACCENT_TO})`;
}

export function parseSafeInt32(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= 2_147_483_647 ? parsed : null;
}

export function scoreClientSearchMatch(
  client: {
    firstName?: string | null;
    lastName?: string | null;
    identification?: string | null;
    phone?: string | null;
    altPhone?: string | null;
    notes?: string | null;
  },
  query: string,
): number {
  const normalizedQuery = normalizeSearchText(query);
  const tokens = tokenizeSearchQuery(query);
  const first = normalizeSearchText(client.firstName ?? '');
  const last = normalizeSearchText(client.lastName ?? '');
  const fullName = normalizeSearchText(`${first} ${last}`);

  if (!normalizedQuery) return 0;
  if (fullName === normalizedQuery) return 100;
  if (fullName.startsWith(normalizedQuery)) return 90;
  if (tokens.length > 0 && tokens.every((token) => fullName.includes(token))) {
    let score = 75;
    if (first.startsWith(tokens[0]) || last.startsWith(tokens[0])) score += 10;
    const words = fullName.split(' ');
    if (tokens.every((token) => words.some((word) => word.startsWith(token)))) score += 5;
    return score;
  }

  const queryDigits = normalizedQuery.replace(/\D/g, '');
  const digitFields = [client.identification, client.phone, client.altPhone].map((value) =>
    String(value ?? '').replace(/\D/g, ''),
  );
  if (queryDigits && digitFields.some((value) => value.includes(queryDigits))) return 60;

  return 20;
}

export function buildClientNameRankSql(query: string): Prisma.Sql | null {
  const normalizedQuery = normalizeSearchText(query);
  const tokens = tokenizeSearchQuery(query);
  if (!normalizedQuery || tokens.length === 0) return null;

  const fullName = sqlUnaccentLower(
    Prisma.sql`COALESCE(c.first_name, '') || ' ' || COALESCE(c.last_name, '')`,
  );
  const prefixPattern = `${escapeSqlLikePattern(normalizedQuery)}%`;
  const tokenMatches = tokens.map((token) => {
    const pattern = `%${escapeSqlLikePattern(token)}%`;
    return Prisma.sql`${fullName} LIKE ${pattern}`;
  });

  return Prisma.sql`CASE
    WHEN ${fullName} = ${normalizedQuery} THEN 0
    WHEN ${fullName} LIKE ${prefixPattern} THEN 1
    WHEN ${Prisma.join(tokenMatches, ' AND ')} THEN 2
    ELSE 3
  END`;
}

export function buildClientTokenSearchSql(
  query: string,
  options?: {
    includeId?: boolean;
    extraTokenPredicates?: (token: string, pattern: string) => Prisma.Sql[];
  },
): Prisma.Sql | null {
  const tokens = tokenizeSearchQuery(query);
  if (tokens.length === 0) return null;

  const fullText = Prisma.sql`COALESCE(c.first_name, '') || ' ' || COALESCE(c.last_name, '') || ' ' || COALESCE(c.notes, '') || ' ' || COALESCE(c.email, '') || ' ' || COALESCE(c.address, '') || ' ' || COALESCE(c.city, '')`;
  const unaccentedFullText = sqlUnaccentLower(fullText);

  const tokenClauses = tokens.map((token) => {
    const pattern = `%${escapeSqlLikePattern(token)}%`;
    const digits = token.replace(/\D/g, '');
    const numericId =
      options?.includeId !== false && tokens.length === 1 ? parseSafeInt32(token) : null;

    const branches: Prisma.Sql[] = [
      Prisma.sql`${unaccentedFullText} LIKE ${pattern}`,
      Prisma.sql`lower(COALESCE(c.identification, '')) LIKE ${pattern}`,
      Prisma.sql`lower(COALESCE(c.phone, '')) LIKE ${pattern}`,
      Prisma.sql`lower(COALESCE(c.alt_phone, '')) LIKE ${pattern}`,
      Prisma.sql`EXISTS (SELECT 1 FROM client_cards cc WHERE cc.client_id = c.id AND cc.active = TRUE AND cc.last4 ILIKE ${pattern})`,
    ];

    if (digits.length >= 3) {
      const digitPattern = `%${escapeSqlLikePattern(digits)}%`;
      branches.push(
        Prisma.sql`regexp_replace(COALESCE(c.identification, ''), '[^0-9]', '', 'g') LIKE ${digitPattern}`,
        Prisma.sql`regexp_replace(COALESCE(c.phone, ''), '[^0-9]', '', 'g') LIKE ${digitPattern}`,
        Prisma.sql`regexp_replace(COALESCE(c.alt_phone, ''), '[^0-9]', '', 'g') LIKE ${digitPattern}`,
      );
    }

    if (numericId !== null) {
      branches.push(Prisma.sql`c.id = ${numericId}`);
    }

    if (options?.extraTokenPredicates) {
      branches.push(...options.extraTokenPredicates(token, pattern));
    }

    return Prisma.sql`(${Prisma.join(branches, ' OR ')})`;
  });

  return Prisma.sql`(${Prisma.join(tokenClauses, ' AND ')})`;
}

export function buildInvestorTokenSearchSql(query: string): Prisma.Sql | null {
  const tokens = tokenizeSearchQuery(query);
  if (tokens.length === 0) return null;

  const fullText = Prisma.sql`i.name || ' ' || COALESCE(i.code, '') || ' ' || COALESCE(i.notes, '')`;
  const unaccentedFullText = sqlUnaccentLower(fullText);

  const tokenClauses = tokens.map((token) => {
    const pattern = `%${escapeSqlLikePattern(token)}%`;
    const digits = token.replace(/\D/g, '');
    const branches: Prisma.Sql[] = [
      Prisma.sql`${unaccentedFullText} LIKE ${pattern}`,
      Prisma.sql`lower(COALESCE(i.cedula, '')) LIKE ${pattern}`,
      Prisma.sql`lower(COALESCE(i.phone, '')) LIKE ${pattern}`,
    ];
    if (digits.length >= 3) {
      const digitPattern = `%${escapeSqlLikePattern(digits)}%`;
      branches.push(
        Prisma.sql`regexp_replace(COALESCE(i.cedula, ''), '[^0-9]', '', 'g') LIKE ${digitPattern}`,
        Prisma.sql`regexp_replace(COALESCE(i.phone, ''), '[^0-9]', '', 'g') LIKE ${digitPattern}`,
      );
    }
    return Prisma.sql`(${Prisma.join(branches, ' OR ')})`;
  });

  return Prisma.sql`(${Prisma.join(tokenClauses, ' AND ')})`;
}

export function buildPrismaClientTokenSearchWhere(
  query: string,
  options?: { includeId?: boolean },
): Prisma.ClientWhereInput {
  const rawTokens = query
    .trim()
    .slice(0, 200)
    .split(/\s+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 6);
  if (rawTokens.length === 0) return {};

  const tokenFilters: Prisma.ClientWhereInput[] = rawTokens.map((token) => {
    const numericId =
      options?.includeId !== false && rawTokens.length === 1 ? parseSafeInt32(token) : null;
    return {
      OR: [
        { firstName: { contains: token, mode: 'insensitive' as const } },
        { lastName: { contains: token, mode: 'insensitive' as const } },
        { phone: { contains: token } },
        { altPhone: { contains: token } },
        { identification: { contains: token } },
        { notes: { contains: token, mode: 'insensitive' as const } },
        { cards: { some: { active: true, last4: { contains: token } } } },
        ...(numericId !== null ? [{ id: numericId }] : []),
      ],
    };
  });

  return tokenFilters.length === 1 ? tokenFilters[0] : { AND: tokenFilters };
}
