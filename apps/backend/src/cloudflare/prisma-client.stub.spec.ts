import {
  Decimal,
  Prisma,
  PrismaClient,
  PrismaClientKnownRequestError,
  PrismaPg,
  empty,
  join,
  raw,
  sql,
} from './prisma-client.stub';

describe('Cloudflare zero-WASM prisma-client stub', () => {
  it('builds parameterized PostgreSQL queries with nested sql, join, empty, and raw', () => {
    const ids = ['a', 'b', 'c'];
    const filter = sql`AND status = ${'ACTIVE'}`;
    const col = raw('l.created_at');
    const query = sql`SELECT id FROM loans l WHERE id IN (${join(ids)}) ${filter} ${empty} ORDER BY ${col} DESC LIMIT ${20}`;

    expect(query.text).toBe(
      'SELECT id FROM loans l WHERE id IN ($1,$2,$3) AND status = $4  ORDER BY l.created_at DESC LIMIT $5',
    );
    expect(query.values).toEqual(['a', 'b', 'c', 'ACTIVE', 20]);
  });

  it('supports join with custom separator, prefix, and suffix', () => {
    const query = join([1, 2], ' OR ', '(', ')');
    expect(query.text).toBe('($1 OR $2)');
    expect(query.values).toEqual([1, 2]);
  });

  it('provides Prisma-compatible Decimal conversions and detection', () => {
    const value = new Decimal('14900.50');
    expect(Decimal.isDecimal(value)).toBe(true);
    expect(Prisma.Decimal.isDecimal(value)).toBe(true);
    expect(Decimal.isDecimal(14900.5)).toBe(false);
    expect(value.toNumber()).toBe(14900.5);
    expect(Number(value)).toBe(14900.5);
    expect(String(value)).toBe('14900.50');
    expect(value.toFixed(2)).toBe('14900.50');
    expect(JSON.stringify({ amount: value })).toBe('{"amount":"14900.50"}');
  });

  it('supports PrismaClientKnownRequestError instanceof checks', () => {
    const err = new PrismaClientKnownRequestError('Unique failed', { code: 'P2002' });
    expect(err instanceof Prisma.PrismaClientKnownRequestError).toBe(true);
    expect(err.code).toBe('P2002');
  });

  it('fails closed if PrismaClient or PrismaPg is instantiated in the Worker', () => {
    expect(() => new PrismaClient()).toThrow(/disabled in Cloudflare Workers/);
    expect(() => new PrismaPg()).toThrow(/disabled in Cloudflare Workers/);
  });
});
