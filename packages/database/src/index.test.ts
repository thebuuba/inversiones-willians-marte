import assert from 'node:assert/strict';
import test from 'node:test';
import type { Pool } from 'pg';
import {
  Prisma,
  allowsSelfSignedCertificate,
  hasPgPool,
  prisma,
  runWithDatabaseScope,
  runWithPrismaClient,
} from './index';

test('allows self-signed certificates only when explicitly requested', () => {
  assert.equal(allowsSelfSignedCertificate('postgresql://localhost/db?sslmode=no-verify'), true);
  assert.equal(allowsSelfSignedCertificate('postgresql://localhost/db?sslmode=require'), false);
  assert.equal(allowsSelfSignedCertificate('postgresql://localhost/db'), false);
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
