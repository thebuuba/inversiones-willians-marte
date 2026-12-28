import 'reflect-metadata';
import { createServer, type RequestListener } from 'node:http';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter, NestExpressApplication } from '@nestjs/platform-express';
import { createPgPool, runWithDatabaseScope, type PrismaClient } from '@inversiones/database';
import { configureNestApplication } from './bootstrap';
import { parseCorsOrigins } from './config/cors-origins';
import { runWithR2Bucket } from './common/storage/file-storage.service';
import {
  applyWorkerEnvironment,
  CloudflareWorkerEnv,
  resolveWorkerDatabaseUrl,
} from './cloudflare/worker-env';

const NEST_PORT = 3000;
let bootstrapPromise: Promise<void> | undefined;

export type HandleAsNodeRequest = (port: number, request: Request) => Promise<Response>;

async function bootstrapWorker(env: CloudflareWorkerEnv) {
  applyWorkerEnvironment(env);
  const { AppModule } = await import('./app.module.js');

  const adapter = new ExpressAdapter();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, adapter, {
    abortOnError: false,
    bodyParser: false,
  });
  configureNestApplication(app);
  await app.init();

  const server = createServer(adapter.getInstance<RequestListener>());
  server.listen(NEST_PORT);
}

async function ensureWorkerStarted(env: CloudflareWorkerEnv) {
  if (!bootstrapPromise) {
    bootstrapPromise = bootstrapWorker(env).catch((error) => {
      bootstrapPromise = undefined;
      throw error;
    });
  }
  await bootstrapPromise;
}

const zeroWasmClient = new Proxy({} as PrismaClient, {
  get(_target, property) {
    throw new Error(
      `Zero-WASM Worker blocked Prisma ORM call: prisma.${String(property)}. Migrate this query to pg.Pool.`,
    );
  },
});

async function cleanupRequestDatabase(
  pool: ReturnType<typeof createPgPool> | undefined,
  ctx?: { waitUntil?: (promise: Promise<unknown>) => void },
) {
  if (!pool) return;
  const disconnect = Promise.resolve()
    .then(async () => {
      await pool.end().catch(() => undefined);
    })
    .catch(() => undefined);
  if (ctx?.waitUntil) {
    try {
      ctx.waitUntil(disconnect);
    } catch {
      await disconnect;
    }
  } else {
    await disconnect;
  }
}

export function createWorkerHandler(handleAsNodeRequest: HandleAsNodeRequest) {
  return {
    async scheduled(
      _controller: unknown,
      env: CloudflareWorkerEnv,
      ctx?: { waitUntil?: (promise: Promise<unknown>) => void },
    ): Promise<void> {
      let pool: ReturnType<typeof createPgPool> | undefined;
      try {
        await ensureWorkerStarted(env);
        pool = createPgPool(resolveWorkerDatabaseUrl(env));
        await pool.query('SELECT 1');
      } catch (error) {
        console.error('Worker keep-warm failed', error);
      } finally {
        await cleanupRequestDatabase(pool, ctx);
      }
    },
    async fetch(
      request: Request,
      env: CloudflareWorkerEnv,
      ctx?: { waitUntil?: (promise: Promise<unknown>) => void },
    ): Promise<Response> {
      let pool: ReturnType<typeof createPgPool> | undefined;
      const getPool = () => (pool ??= createPgPool(resolveWorkerDatabaseUrl(env)));
      try {
        await ensureWorkerStarted(env);
        const response = await runWithR2Bucket(env.DOCUMENTS_BUCKET, () =>
          runWithDatabaseScope({ pool: getPool, client: zeroWasmClient }, () =>
            handleAsNodeRequest(NEST_PORT, request),
          ),
        );
        const headers = new Headers(response.headers);
        headers.set('X-IWM-Engine', 'pg-zero-wasm');
        return new Response(response.body, {
          status: response.status,
          statusText: response.statusText,
          headers,
        });
      } catch (error) {
        console.error('Worker request failed', error);
        const headers: Record<string, string> = {
          'Cache-Control': 'no-store',
          'X-IWM-Worker-Error': '1',
        };
        const origin = request.headers.get('origin');
        if (origin && parseCorsOrigins(env.FRONTEND_URL).includes(origin)) {
          headers['Access-Control-Allow-Origin'] = origin;
          headers['Access-Control-Allow-Credentials'] = 'true';
          headers['Vary'] = 'Origin';
        }
        return Response.json(
          { statusCode: 503, message: 'Service temporarily unavailable' },
          { status: 503, headers },
        );
      } finally {
        await cleanupRequestDatabase(pool, ctx);
      }
    },
  };
}
