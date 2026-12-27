import 'reflect-metadata';
import { createServer, type RequestListener } from 'node:http';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter, NestExpressApplication } from '@nestjs/platform-express';
import { createPrismaClient, runWithPrismaClient } from '@inversiones/database';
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

export function createWorkerHandler(handleAsNodeRequest: HandleAsNodeRequest) {
  return {
    async scheduled(
      _controller: unknown,
      env: CloudflareWorkerEnv,
      ctx?: { waitUntil?: (promise: Promise<unknown>) => void },
    ): Promise<void> {
      let client: ReturnType<typeof createPrismaClient> | undefined;
      try {
        await ensureWorkerStarted(env);
        client = createPrismaClient(resolveWorkerDatabaseUrl(env));
        await runWithPrismaClient(client, () => client!.$queryRaw`SELECT 1`);
      } catch (error) {
        console.error('Worker keep-warm failed', error);
      } finally {
        if (client) {
          const scheduledClient = client;
          const disconnect = Promise.resolve()
            .then(() => scheduledClient.$disconnect())
            .catch((error: unknown) => console.error('Worker keep-warm cleanup failed', error));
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
      }
    },
    async fetch(
      request: Request,
      env: CloudflareWorkerEnv,
      ctx?: { waitUntil?: (promise: Promise<unknown>) => void },
    ): Promise<Response> {
      let client: ReturnType<typeof createPrismaClient> | undefined;
      const getClient = () => (client ??= createPrismaClient(resolveWorkerDatabaseUrl(env)));
      try {
        await ensureWorkerStarted(env);
        return await runWithR2Bucket(env.DOCUMENTS_BUCKET, () =>
          runWithPrismaClient(getClient, () => handleAsNodeRequest(NEST_PORT, request)),
        );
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
        if (client) {
          // Also absorb synchronous cleanup failures so they cannot replace the response.
          const requestClient = client;
          const disconnect = Promise.resolve()
            .then(() => requestClient.$disconnect())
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
      }
    },
  };
}
