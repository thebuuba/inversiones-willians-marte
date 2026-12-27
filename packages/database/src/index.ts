import { AsyncLocalStorage } from 'node:async_hooks';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '@prisma/client';
import { Pool, types, type TypeOverrides } from 'pg';

type ScopedPrisma = PrismaClient | (() => PrismaClient);
type ScopedPool = Pool | (() => Pool);

const requestPrisma = new AsyncLocalStorage<ScopedPrisma>();
const requestPool = new AsyncLocalStorage<ScopedPool>();
const globalForPrisma = globalThis as unknown as {
  nodePrisma: PrismaClient | undefined;
  nodePool: Pool | undefined;
};

const prismaCompatiblePgTypes = {
  getTypeParser(oid: number, format?: 'text' | 'binary') {
    if (format === 'binary') {
      return types.getTypeParser(oid, 'binary');
    }
    if (oid === 1082) {
      return (value: string) => new Date(`${value}T00:00:00.000Z`);
    }
    if (oid === 20) {
      return (value: string) => BigInt(value);
    }
    if (oid === 1700) {
      return (value: string) => new Prisma.Decimal(value);
    }
    return types.getTypeParser(oid, 'text');
  },
} as unknown as TypeOverrides;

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

export function createPgPool(connectionString = process.env.DATABASE_URL): Pool {
  if (!connectionString) throw new Error('DATABASE_URL is required');
  const isWorker = process.env.CLOUDFLARE_WORKER === 'true';

  const pool = new Pool({
    connectionString,
    max: resolvePoolMax(),
    connectionTimeoutMillis: isWorker ? 8_000 : 10_000,
    idleTimeoutMillis: isWorker ? 5_000 : 30_000,
    ssl: allowsSelfSignedCertificate(connectionString) ? { rejectUnauthorized: false } : undefined,
  });
  pool.on('error', () => undefined);
  return pool;
}

export function createPrismaClient(
  connectionString = process.env.DATABASE_URL,
  existingPool?: Pool,
) {
  if (!connectionString && !existingPool) throw new Error('DATABASE_URL is required');
  const isWorker = process.env.CLOUDFLARE_WORKER === 'true';

  const adapter = existingPool
    ? new PrismaPg(existingPool, {
        disposeExternalPool: false,
        onPoolError: () => undefined,
        onConnectionError: () => undefined,
      })
    : new PrismaPg(
        {
          connectionString: connectionString!,
          max: resolvePoolMax(),
          connectionTimeoutMillis: isWorker ? 8_000 : 10_000,
          idleTimeoutMillis: isWorker ? 5_000 : 30_000,
          ssl: allowsSelfSignedCertificate(connectionString!)
            ? { rejectUnauthorized: false }
            : undefined,
        },
        {
          onPoolError: () => undefined,
          onConnectionError: () => undefined,
        },
      );

  return new PrismaClient({
    adapter,
    log: isWorker ? [] : ['error', 'warn'],
  });
}

function getActivePgPool(): Pool | null {
  const scopedPool = requestPool.getStore();
  if (scopedPool !== undefined) {
    return typeof scopedPool === 'function' ? scopedPool() : scopedPool;
  }

  // If a test explicitly scoped a custom PrismaClient without a pg.Pool, respect that mock.
  if (requestPrisma.getStore() !== undefined) {
    return null;
  }

  if (process.env.CLOUDFLARE_WORKER === 'true') {
    return null;
  }

  if (!process.env.DATABASE_URL) {
    return null;
  }

  globalForPrisma.nodePool ??= createPgPool();
  return globalForPrisma.nodePool;
}

export function hasPgPool(): boolean {
  if (requestPool.getStore() !== undefined) return true;
  if (requestPrisma.getStore() !== undefined) return false;
  if (process.env.CLOUDFLARE_WORKER === 'true') return false;
  return Boolean(process.env.DATABASE_URL);
}

function getPrismaClient() {
  const scopedClient = requestPrisma.getStore();
  if (scopedClient !== undefined) {
    return typeof scopedClient === 'function' ? scopedClient() : scopedClient;
  }

  if (process.env.CLOUDFLARE_WORKER === 'true') {
    throw new Error('Prisma cannot be accessed outside request scope in Cloudflare Workers');
  }

  globalForPrisma.nodePool ??= createPgPool();
  globalForPrisma.nodePrisma ??= createPrismaClient(undefined, globalForPrisma.nodePool);
  return globalForPrisma.nodePrisma;
}

function toPrismaSql(args: unknown[]): Prisma.Sql | null {
  if (args.length === 0) return null;
  const first = args[0];
  if (Array.isArray(first) && 'raw' in first) {
    return Prisma.sql(first as unknown as TemplateStringsArray, ...args.slice(1));
  }
  if (
    typeof first === 'object' &&
    first !== null &&
    'text' in first &&
    'values' in first &&
    typeof (first as { text: unknown }).text === 'string' &&
    Array.isArray((first as { values: unknown }).values)
  ) {
    return first as Prisma.Sql;
  }
  return null;
}

function serializePgParameter(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Prisma.Decimal.isDecimal(value)) return value.toString();
  if (typeof value === 'bigint') return value.toString();
  if (Array.isArray(value)) return value.map(serializePgParameter);
  return value;
}

async function executeDirectPgRaw<T>(
  mode: 'rows' | 'rowCount',
  args: unknown[],
): Promise<T | number> {
  const sqlObj = toPrismaSql(args);
  const pool = sqlObj ? getActivePgPool() : null;
  if (!sqlObj || !pool) {
    const client = getPrismaClient();
    return mode === 'rows'
      ? ((client.$queryRaw as (...a: unknown[]) => Promise<T>)(...args))
      : ((client.$executeRaw as (...a: unknown[]) => Promise<number>)(...args));
  }

  const values = sqlObj.values.map(serializePgParameter);
  const result = await pool.query({
    text: sqlObj.text,
    values,
    types: prismaCompatiblePgTypes,
  });
  return mode === 'rows' ? (result.rows as T) : (result.rowCount ?? 0);
}

export function runWithPrismaClient<T>(
  client: PrismaClient | (() => PrismaClient),
  callback: () => T,
): T {
  return requestPrisma.run(client, callback);
}

export function runWithDatabaseScope<T>(
  scope: {
    pool: Pool | (() => Pool);
    client: PrismaClient | (() => PrismaClient);
  },
  callback: () => T,
): T {
  return requestPool.run(scope.pool, () => requestPrisma.run(scope.client, callback));
}

export async function disconnectPrismaClient() {
  const client = globalForPrisma.nodePrisma;
  const pool = globalForPrisma.nodePool;
  globalForPrisma.nodePrisma = undefined;
  globalForPrisma.nodePool = undefined;
  if (client) await client.$disconnect();
  if (pool) await pool.end();
}

export const prisma = new Proxy({} as PrismaClient, {
  get(_target, property) {
    if (property === '$queryRaw') {
      return <T = unknown>(...args: unknown[]) => executeDirectPgRaw<T>('rows', args);
    }
    if (property === '$executeRaw') {
      return (...args: unknown[]) => executeDirectPgRaw<never>('rowCount', args);
    }
    const client = getPrismaClient();
    const value = Reflect.get(client, property, client) as unknown;
    return typeof value === 'function' ? value.bind(client) : value;
  },
});

export * from '@prisma/client';
export * from './migrations';
