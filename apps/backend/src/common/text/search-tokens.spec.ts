import {
  buildClientTokenSearchSql,
  escapeSqlLikePattern,
  normalizeSearchText,
  parseSafeInt32,
  scoreClientSearchMatch,
  tokenizeSearchQuery,
} from './search-tokens';

describe('search-tokens helpers', () => {
  it('normalizes accents, case, and repeated spaces', () => {
    expect(normalizeSearchText('  José   Peña  Martínez ')).toBe('jose pena martinez');
    expect(normalizeSearchText('DIÓGENES LÓPEZ')).toBe('diogenes lopez');
  });

  it('splits multi-word queries into deduplicated tokens', () => {
    expect(tokenizeSearchQuery('juan bonilla')).toEqual(['juan', 'bonilla']);
    expect(tokenizeSearchQuery('  Juan   Bonilla   juan ')).toEqual(['juan', 'bonilla']);
    expect(tokenizeSearchQuery('   ')).toEqual([]);
  });

  it('bounds safe int32 numeric IDs', () => {
    expect(parseSafeInt32('46')).toBe(46);
    expect(parseSafeInt32('2147483647')).toBe(2_147_483_647);
    expect(parseSafeInt32('0')).toBeNull();
    expect(parseSafeInt32('2147483648')).toBeNull();
    expect(parseSafeInt32('99999999999999999999')).toBeNull();
    expect(parseSafeInt32('Juan')).toBeNull();
  });

  it('escapes SQL LIKE wildcards', () => {
    expect(escapeSqlLikePattern('100%_test\\x')).toBe('100\\%\\_test\\\\x');
  });

  it('builds a multi-token SQL clause that combines tokens with AND', () => {
    const sql = buildClientTokenSearchSql('juan bonilla');
    expect(sql).not.toBeNull();
    const raw = JSON.stringify(sql);
    expect(raw).toContain('%juan%');
    expect(raw).toContain('%bonilla%');
    expect(raw).toContain('translate(lower(COALESCE(');
    expect(raw).toContain('c.address');
    expect(raw).toContain('c.city');
  });

  it('ranks exact names above token-complete names and non-name matches', () => {
    const exact = scoreClientSearchMatch(
      { firstName: 'Juan', lastName: 'Bonilla' },
      'Juan Bonilla',
    );
    const extended = scoreClientSearchMatch(
      { firstName: 'Juan Manuel', lastName: 'Polanco Bonilla' },
      'Juan Bonilla',
    );
    const notesOnly = scoreClientSearchMatch(
      { firstName: 'Maria', lastName: 'Adalgisa', notes: 'Conoce a Juan Bonilla' },
      'Juan Bonilla',
    );

    expect(exact).toBeGreaterThan(extended);
    expect(extended).toBeGreaterThan(notesOnly);
  });
});
