import assert from 'node:assert/strict';
import test from 'node:test';
import { allowsSelfSignedCertificate, prisma, runWithPrismaClient } from './index';

test('allows self-signed certificates only when explicitly requested', () => {
  assert.equal(allowsSelfSignedCertificate('postgresql://localhost/db?sslmode=no-verify'), true);
  assert.equal(allowsSelfSignedCertificate('postgresql://localhost/db?sslmode=require'), false);
  assert.equal(allowsSelfSignedCertificate('postgresql://localhost/db'), false);
});

test('forbids unscoped global prisma access in Cloudflare Workers while allowing request-scoped access', () => {
  const previous = process.env.CLOUDFLARE_WORKER;
  process.env.CLOUDFLARE_WORKER = 'true';
  try {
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
