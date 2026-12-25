import { AsyncLocalStorage } from 'node:async_hooks';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

type ScopedPrisma = PrismaClient | (() => PrismaClient);
const requestPrisma = new AsyncLocalStorage<ScopedPrisma>();
const globalForPrisma = globalThis as unknown as { nodePrisma: PrismaClient | undefined };

export function allowsSelfSignedCertificate(connectionString: string) {
  return new URL(connectionString).searchParams.get('sslmode') === 'no-verify';
}

function resolvePoolMax(): number {
  const configured = Number(process.env.DATABASE_POOL_MAX);
  if (Number.isInteger(configured) && configured >= 1 && configured <= 25) {
    return configured;
  }
  return process.env.CLOUDFLARE_WORKER === 'true' ? 2 : 10;
}

export function createPrismaClient(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error('DATABASE_URL is required');
  const isWorker = process.env.CLOUDFLARE_WORKER === 'true';

  const adapter = new PrismaPg(
    {
      connectionString,
      max: resolvePoolMax(),
      connectionTimeoutMillis: isWorker ? 8_000 : 10_000,
      idleTimeoutMillis: isWorker ? 5_000 : 30_000,
      ssl: allowsSelfSignedCertificate(connectionString) ? { rejectUnauthorized: false } : undefined,
    },
    {
      onPoolError: () => undefined,
      onConnectionError: () => undefined,
    },
  );

  return new PrismaClient({
    adapter,
    log: ['error', 'warn'],
  });
}

function getPrismaClient() {
  const scopedClient = requestPrisma.getStore();
  if (scopedClient !== undefined) {
    return typeof scopedClient === 'function' ? scopedClient() : scopedClient;
  }

  if (process.env.CLOUDFLARE_WORKER === 'true') {
    throw new Error('Prisma cannot be accessed outside request scope in Cloudflare Workers');
  }

  globalForPrisma.nodePrisma ??= createPrismaClient();
  return globalForPrisma.nodePrisma;
}

export function runWithPrismaClient<T>(
  client: PrismaClient | (() => PrismaClient),
  callback: () => T,
): T {
  return requestPrisma.run(client, callback);
}

export async function disconnectPrismaClient() {
  const client = globalForPrisma.nodePrisma;
  globalForPrisma.nodePrisma = undefined;
  if (client) await client.$disconnect();
}

export const prisma = new Proxy({} as PrismaClient, {
  get(_target, property) {
    const client = getPrismaClient();
    const value = Reflect.get(client, property, client) as unknown;
    return typeof value === 'function' ? value.bind(client) : value;
  },
});

export * from '@prisma/client';
export * from './migrations';
