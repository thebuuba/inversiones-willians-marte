import assert from 'node:assert/strict';
import test from 'node:test';
import type { Pool } from 'pg';
import {
  Prisma,
  allowsSelfSignedCertificate,
  hasPgPool,
  prisma,
  runPgTransaction,
  runWithDatabaseScope,
  runWithPrismaClient,
} from './index';

test('allows self-signed certificates only when explicitly requested', () => {
  assert.equal(allowsSelfSignedCertificate('postgresql://localhost/db?sslmode=no-verify'), true);
  assert.equal(allowsSelfSignedCertificate('postgresql://localhost/db?sslmode=require'), false);
  assert.equal(allowsSelfSignedCertificate('postgresql://localhost/db'), false);
});

test('parses raw pg timestamps without time zone as UTC across process timezones', async () => {
  const previous = process.env.TZ;
  const timestamps: Array<[string, string]> = [
    ['2026-12-30 15:48:00', '2026-12-30T15:48:00.000Z'],
    ['2026-12-30 15:48:00.123456', '2026-12-30T15:48:00.123Z'],
    ['2026-12-30 15:48:00Z', '2026-12-30T15:48:00.000Z'],
    ['2026-12-30 15:48:00-04:00', '2026-12-30T19:48:00.000Z'],
    ['infinity', '+275760-09-13T00:00:00.000Z'],
    ['-infinity', '-271821-04-20T00:00:00.000Z'],
  ];
  const fakePool = {
    query: async (config: {
      types: { getTypeParser: (oid: number, format: 'text') => (value: string) => Date };
    }) => {
      const parse = config.types.getTypeParser(1114, 'text');
      return {
        rows: timestamps.map(([value]) => ({ timestamp: parse(value) })),
        rowCount: timestamps.length,
      };
    },
  } as unknown as Pool;

  try {
    for (const timezone of ['UTC', 'America/Santo_Domingo', 'Asia/Tokyo']) {
      process.env.TZ = timezone;
      const rows = await runWithDatabaseScope(
        {
          pool: fakePool,
          client: () => {
            throw new Error('Prisma WASM should not be instantiated for $queryRaw');
          },
        },
        () => prisma.$queryRaw<Array<{ timestamp: Date }>>`SELECT timestamp FROM demo`,
      );

      assert.equal(rows.length, timestamps.length);
      rows.forEach((row, index) => {
        assert.ok(row.timestamp instanceof Date);
        assert.equal(row.timestamp.toISOString(), timestamps[index]![1], timezone);
      });
    }
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});

test('forbids unscoped global prisma access in Cloudflare Workers while allowing request-scoped access', () => {
  const previous = process.env.CLOUDFLARE_WORKER;
  process.env.CLOUDFLARE_WORKER = 'true';
  try {
    assert.equal(hasPgPool(), false);
    assert.throws(
      () => (prisma as unknown as { user?: unknown }).user,
      /Prisma cannot be used outside request scope|Prisma cannot be accessed outside request scope/,
    );
    const fakeClient = { marker: 'scoped-ok' } as unknown as Parameters<typeof runWithPrismaClient>[0];
    const resolved = runWithPrismaClient(
      () => fakeClient as never,
      () => (prisma as unknown as { marker: string }).marker,
    );
    assert.equal(resolved, 'scoped-ok');
  } finally {
    if (previous === undefined) delete process.env.CLOUDFLARE_WORKER;
    else process.env.CLOUDFLARE_WORKER = previous;
  }
});

test('runPgTransaction executes SERIALIZABLE transactions with retries, rollback, and ambient prisma.$queryRaw routing', async () => {
  const commands: string[] = [];
  let releaseCount = 0;
  let attempts = 0;
  const fakePool = {
    connect: async () => ({
      query: async (arg: string | { text: string }) => {
        const text = typeof arg === 'string' ? arg : arg.text;
        commands.push(text);
        if (text.includes('SELECT ambient') && attempts === 1) {
          throw Object.assign(new Error('serialization failure'), { code: '40001' });
        }
        return { rows: [{ ok: attempts }], rowCount: 1 };
      },
      release: () => {
        releaseCount += 1;
      },
    }),
  } as unknown as Pool;

  const value = await runWithDatabaseScope(
    {
      pool: () => fakePool,
      client: () => {
        throw new Error('Prisma WASM must not be touched');
      },
    },
    async () =>
      runPgTransaction(
        async (tx) => {
          attempts += 1;
          await tx.$executeRaw`UPDATE demo SET x = 1`;
          const rows = await prisma.$queryRaw<Array<{ ok: number }>>`SELECT ambient`;
          return rows[0]?.ok;
        },
        { isolationLevel: 'Serializable' },
      ),
  );

  assert.equal(value, 2);
  assert.equal(attempts, 2);
  assert.equal(releaseCount, 2);
  assert.deepEqual(commands, [
    'BEGIN ISOLATION LEVEL SERIALIZABLE',
    'UPDATE demo SET x = 1',
    'SELECT ambient',
    'ROLLBACK',
    'BEGIN ISOLATION LEVEL SERIALIZABLE',
    'UPDATE demo SET x = 1',
    'SELECT ambient',
    'COMMIT',
  ]);
});

test('executes $queryRaw directly against scoped pg.Pool without instantiating PrismaClient WASM', async () => {
  const previous = process.env.CLOUDFLARE_WORKER;
  process.env.CLOUDFLARE_WORKER = 'true';
  try {
    let prismaInstantiated = false;
    let capturedQuery: { text?: string; values?: unknown[] } | undefined;
    const fakePool = {
      query: async (config: { text: string; values: unknown[] }) => {
        capturedQuery = config;
        return { rows: [{ ok: 1 }], rowCount: 1 };
      },
    } as unknown as Pool;

    const rows = await runWithDatabaseScope(
      {
        pool: () => fakePool,
        client: () => {
          prismaInstantiated = true;
          throw new Error('Prisma WASM should not be instantiated for $queryRaw');
        },
      },
      async () => {
        assert.equal(hasPgPool(), true);
        const dt = new Date('2026-12-27T00:00:00.000Z');
        const dec = new Prisma.Decimal('45.50');
        return prisma.$queryRaw<Array<{ ok: number }>>`SELECT 1 AS ok WHERE d = ${dt} AND a = ${dec}`;
      },
    );

    assert.equal(prismaInstantiated, false);
    assert.deepEqual(rows, [{ ok: 1 }]);
    assert.deepEqual(capturedQuery?.values, ['2026-12-27T00:00:00.000Z', '45.5']);
  } finally {
    if (previous === undefined) delete process.env.CLOUDFLARE_WORKER;
    else process.env.CLOUDFLARE_WORKER = previous;
  }
});

test('runPgTransaction executes SERIALIZABLE transactions with retries, rollback, and ambient prisma.$queryRaw routing', async () => {
  const commands: string[] = [];
  let releaseCount = 0;
  let attempts = 0;
  const fakePool = {
    connect: async () => ({
      query: async (arg: string | { text: string }) => {
        const text = typeof arg === 'string' ? arg : arg.text;
        commands.push(text);
        if (text.includes('SELECT ambient') && attempts === 1) {
          throw Object.assign(new Error('serialization failure'), { code: '40001' });
        }
        return { rows: [{ ok: attempts }], rowCount: 1 };
      },
      release: () => {
        releaseCount += 1;
      },
    }),
  } as unknown as Pool;

  const value = await runWithDatabaseScope(
    {
      pool: () => fakePool,
      client: () => {
        throw new Error('Prisma WASM must not be touched');
      },
    },
    async () =>
      runPgTransaction(
        async (tx) => {
          attempts += 1;
          await tx.$executeRaw`UPDATE demo SET x = 1`;
          const rows = await prisma.$queryRaw<Array<{ ok: number }>>`SELECT ambient`;
          return rows[0]?.ok;
        },
        { isolationLevel: 'Serializable' },
      ),
  );

  assert.equal(value, 2);
  assert.equal(attempts, 2);
  assert.equal(releaseCount, 2);
  assert.deepEqual(commands, [
    'BEGIN ISOLATION LEVEL SERIALIZABLE',
    'UPDATE demo SET x = 1',
    'SELECT ambient',
    'ROLLBACK',
    'BEGIN ISOLATION LEVEL SERIALIZABLE',
    'UPDATE demo SET x = 1',
    'SELECT ambient',
    'COMMIT',
  ]);
});
