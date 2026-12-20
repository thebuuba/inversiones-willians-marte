import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { prisma, runWithPrismaClient, type PrismaClient } from './index';
import {
  computeMigrationsFingerprint,
  runPrismaMigrations,
  type MigrationSqlClient,
} from './migrations';

test('creates a scoped Prisma client only when the proxy is accessed', () => {
  let calls = 0;
  const fakeClient = { user: {} } as unknown as PrismaClient;
  const factory = () => {
    calls++;
    return fakeClient;
  };
  assert.equal(
    runWithPrismaClient(factory, () => 42),
    42,
  );
  assert.equal(calls, 0);
  runWithPrismaClient(factory, () => assert.equal(prisma.user, fakeClient.user));
  assert.equal(calls, 1);
  runWithPrismaClient(fakeClient, () => assert.equal(prisma.user, fakeClient.user));
  assert.equal(calls, 1);
});

class FakeMigrationClient implements MigrationSqlClient {
  readonly queries: Array<{ sql: string; params?: unknown[] }> = [];
  readonly appliedRows: Array<{ migration_name: string }>;
  connectCalled = false;
  endCalled = false;

  constructor(
    existingMigrations: string[] = [],
    private readonly failOn?: string,
  ) {
    this.appliedRows = existingMigrations.map((migration_name) => ({ migration_name }));
  }

  async connect() {
    this.connectCalled = true;
  }

  async end() {
    this.endCalled = true;
  }

  async query(sql: string, params?: unknown[]) {
    this.queries.push({ sql, params });

    if (sql.includes('SELECT migration_name')) {
      return { rows: [...this.appliedRows] };
    }
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
      return { rows: [] };
    }
    if (sql.trimStart().startsWith('CREATE TABLE IF NOT EXISTS "_prisma_migrations"')) {
      return { rows: [] };
    }
    if (sql.includes('INSERT INTO "_prisma_migrations"')) {
      this.appliedRows.push({ migration_name: String(params?.[2]) });
      return { rows: [] };
    }
    if (this.failOn && sql.includes(this.failOn)) {
      throw new Error(`fallo simulado: ${this.failOn}`);
    }
    return { rows: [] };
  }
}

async function createMigrationsDir(migrations: Record<string, string | null>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'iwm-migrations-'));
  for (const [name, contents] of Object.entries(migrations)) {
    const migrationDir = join(dir, name);
    await mkdir(migrationDir, { recursive: true });
    if (contents !== null) {
      await writeFile(join(migrationDir, 'migration.sql'), contents, 'utf8');
    }
  }
  return dir;
}

function sha256(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

test('bundle migrations run in order without a migrations directory and match directory fingerprints', async () => {
  const migrationsDir = await createMigrationsDir({ second: 'SECOND SQL', first: 'FIRST SQL' });
  const migrationsBundlePath = join(migrationsDir, 'migrations.json');
  const entries = [
    { name: 'second', sql: 'SECOND SQL', checksum: sha256('SECOND SQL') },
    { name: 'first', sql: 'FIRST SQL', checksum: sha256('FIRST SQL') },
  ];
  await writeFile(migrationsBundlePath, JSON.stringify(entries));
  const client = new FakeMigrationClient(['first']);
  try {
    const fromDirectory = await computeMigrationsFingerprint({ migrationsDir });
    assert.equal(await computeMigrationsFingerprint({ migrationsBundlePath }), fromDirectory);
    assert.deepEqual(
      await runPrismaMigrations({
        connectionString: 'postgresql://localhost/test',
        migrationsBundlePath,
        clientFactory: () => client,
      }),
      { applied: ['second'], skipped: 1, total: 2 },
    );
    assert.equal(
      client.queries.some(({ sql }) => sql === 'FIRST SQL'),
      false,
    );
    await writeFile(
      migrationsBundlePath,
      JSON.stringify([
        entries[0],
        { name: 'first', sql: 'CHANGED SQL', checksum: sha256('CHANGED SQL') },
      ]),
    );
    assert.notEqual(await computeMigrationsFingerprint({ migrationsBundlePath }), fromDirectory);
  } finally {
    await rm(migrationsDir, { recursive: true, force: true });
  }
});

test('rejects invalid bundles before opening a database connection', async () => {
  const migrationsDir = await createMigrationsDir({});
  const migrationsBundlePath = join(migrationsDir, 'migrations.json');
  const client = new FakeMigrationClient();
  try {
    for (const contents of [
      null,
      [{ name: 'first', sql: 'SQL', checksum: 'invalid' }],
      [
        { name: 'first', sql: 'SQL', checksum: sha256('SQL') },
        { name: 'first', sql: 'SQL', checksum: sha256('SQL') },
      ],
    ]) {
      await writeFile(migrationsBundlePath, JSON.stringify(contents));
      await assert.rejects(
        runPrismaMigrations({
          connectionString: 'postgresql://localhost/test',
          migrationsBundlePath,
          clientFactory: () => client,
        }),
        /Invalid migrations bundle/,
      );
    }
    assert.equal(client.connectCalled, false);
  } finally {
    await rm(migrationsDir, { recursive: true, force: true });
  }
});

test('runs pending migrations lexicographically with sha256 checksums', async () => {
  const migrationsDir = await createMigrationsDir({
    '20260102000000_second': 'SECOND SQL',
    '20260101000000_first': 'FIRST SQL',
    '20260103000000_empty': null,
  });
  const client = new FakeMigrationClient();

  try {
    const result = await runPrismaMigrations({
      connectionString: 'postgresql://localhost:5432/test',
      migrationsDir,
      clientFactory: () => client,
    });

    assert.deepEqual(result, {
      applied: ['20260101000000_first', '20260102000000_second'],
      skipped: 0,
      total: 2,
    });
    assert.equal(client.connectCalled, true);
    assert.equal(client.endCalled, true);

    const sequence = client.queries
      .map(({ sql }): string | null => {
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return sql;
        if (sql === 'FIRST SQL' || sql === 'SECOND SQL') return sql;
        if (sql.includes('INSERT INTO "_prisma_migrations"')) return 'INSERT';
        return null;
      })
      .filter((step): step is string => step !== null);

    assert.deepEqual(sequence, [
      'BEGIN',
      'FIRST SQL',
      'INSERT',
      'COMMIT',
      'BEGIN',
      'SECOND SQL',
      'INSERT',
      'COMMIT',
    ]);

    const inserts = client.queries.filter(({ sql }) =>
      sql.includes('INSERT INTO "_prisma_migrations"'),
    );
    assert.equal(inserts.length, 2);
    assert.match(String(inserts[0].params?.[0]), /^[0-9a-f-]{36}$/);
    assert.equal(inserts[0].params?.[1], sha256('FIRST SQL'));
    assert.equal(inserts[0].params?.[2], '20260101000000_first');
    assert.equal(inserts[1].params?.[1], sha256('SECOND SQL'));
    assert.equal(inserts[1].params?.[2], '20260102000000_second');
  } finally {
    await rm(migrationsDir, { recursive: true, force: true });
  }
});

test('skips already applied migrations idempotently', async () => {
  const migrationsDir = await createMigrationsDir({
    '20260101000000_first': 'FIRST SQL',
    '20260102000000_second': 'SECOND SQL',
  });
  const client = new FakeMigrationClient(['20260101000000_first']);

  try {
    const result = await runPrismaMigrations({
      connectionString: 'postgresql://localhost:5432/test',
      migrationsDir,
      clientFactory: () => client,
    });

    assert.deepEqual(result, {
      applied: ['20260102000000_second'],
      skipped: 1,
      total: 2,
    });
    assert.equal(
      client.queries.some(({ sql }) => sql === 'FIRST SQL'),
      false,
    );
    const inserts = client.queries.filter(({ sql }) =>
      sql.includes('INSERT INTO "_prisma_migrations"'),
    );
    assert.equal(inserts.length, 1);
    assert.equal(inserts[0].params?.[2], '20260102000000_second');
  } finally {
    await rm(migrationsDir, { recursive: true, force: true });
  }
});

test('rolls back the failed migration and reports its name', async () => {
  const migrationsDir = await createMigrationsDir({
    '20260101000000_ok': 'SELECT ok_sql',
    '20260102000000_broken': 'SELECT broken_sql',
  });
  const client = new FakeMigrationClient([], 'broken_sql');

  try {
    await assert.rejects(
      () =>
        runPrismaMigrations({
          connectionString: 'postgresql://localhost:5432/test',
          migrationsDir,
          clientFactory: () => client,
        }),
      /20260102000000_broken/,
    );

    const sequence = client.queries
      .map(({ sql }): string | null => {
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return sql;
        if (sql === 'SELECT ok_sql' || sql === 'SELECT broken_sql') return sql;
        if (sql.includes('INSERT INTO "_prisma_migrations"')) return 'INSERT';
        return null;
      })
      .filter((step): step is string => step !== null);

    assert.deepEqual(sequence, [
      'BEGIN',
      'SELECT ok_sql',
      'INSERT',
      'COMMIT',
      'BEGIN',
      'SELECT broken_sql',
      'ROLLBACK',
    ]);
    assert.equal(client.endCalled, true);
    assert.deepEqual(
      client.appliedRows.map((row) => row.migration_name),
      ['20260101000000_ok'],
    );
  } finally {
    await rm(migrationsDir, { recursive: true, force: true });
  }
});
