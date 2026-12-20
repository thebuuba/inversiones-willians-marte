import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureNestApplication } from './bootstrap';
import { computeMigrationsFingerprint, runPrismaMigrations } from '@inversiones/database';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createConnection } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { configureDesktopSpa, prepareDesktopRouting } from './desktop/desktop-spa';

async function waitForPostgres(connectionString: string) {
  const url = new URL(connectionString);
  const deadline = Date.now() + 25_000;
  do {
    const ready = await new Promise<boolean>((resolve) => {
      const socket = createConnection({ host: url.hostname, port: Number(url.port || 5432) });
      const finish = (open: boolean) => {
        socket.destroy();
        resolve(open);
      };
      socket.setTimeout(500);
      socket.once('connect', () => finish(true));
      socket.once('error', () => finish(false));
      socket.once('timeout', () => finish(false));
    });
    if (ready) return;
    await delay(50);
  } while (Date.now() < deadline);
  throw new Error('PostgreSQL did not become ready within 25 seconds');
}

async function migrateDesktopDatabase() {
  const connectionString = process.env.DATABASE_URL;
  const dataDir = process.env.IWM_DATA_DIR;
  if (!connectionString || !dataDir)
    throw new Error('Desktop requires DATABASE_URL and IWM_DATA_DIR');
  const migrationsDir = process.env.IWM_MIGRATIONS_DIR;
  const migrationsBundlePath = process.env.IWM_MIGRATIONS_BUNDLE;
  const fingerprint =
    process.env.IWM_BUNDLE_KEY ||
    (await computeMigrationsFingerprint({ migrationsDir, migrationsBundlePath }));
  const marker = join(dataDir, '.migrations-applied.json');
  try {
    const applied: unknown = JSON.parse(await readFile(marker, 'utf8'));
    if (
      typeof applied === 'object' &&
      applied !== null &&
      'fingerprint' in applied &&
      applied.fingerprint === fingerprint
    )
      return;
  } catch (error) {
    // A missing or damaged marker must trigger a real migration check.
    if (!(error instanceof SyntaxError) && (error as NodeJS.ErrnoException).code !== 'ENOENT')
      throw error;
  }
  const deadline = Date.now() + 25_000;
  await waitForPostgres(connectionString);
  for (;;) {
    try {
      await runPrismaMigrations({ connectionString, migrationsDir, migrationsBundlePath });
      break;
    } catch (error) {
      // On a fresh install the postmaster accepts TCP before Rust's createdb
      // completes, or while crash recovery is finishing. Wrapped migration SQL
      // errors have no top-level code and must fail boot rather than retry.
      if (
        !['3D000', '57P03'].includes((error as { code?: string }).code ?? '') ||
        Date.now() >= deadline
      )
        throw error;
      await delay(50);
    }
  }
  await mkdir(dataDir, { recursive: true });
  const temporaryMarker = `${marker}.${process.pid}.tmp`;
  await writeFile(temporaryMarker, JSON.stringify({ fingerprint }));
  await rename(temporaryMarker, marker);
}

type SharpDocumentProcessorModule = {
  configureSharpDocumentImageProcessor: () => void;
};

async function configureDocumentImageProcessorSafely() {
  try {
    const processor =
      (await import('./modules/documents/node-sharp-document-processor.js')) as SharpDocumentProcessorModule;
    processor.configureSharpDocumentImageProcessor();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    Logger.warn(
      `Sharp document image processor unavailable, storing originals only: ${message}`,
      'Bootstrap',
    );
  }
}

async function bootstrap() {
  const desktop = process.env.IWM_DESKTOP === 'true';
  if (desktop) {
    await migrateDesktopDatabase();
    // Marker hits skip SQL entirely; still wait for the parallel PostgreSQL
    // process before module initialization reads its sync configuration.
    await waitForPostgres(process.env.DATABASE_URL!);
  } else await configureDocumentImageProcessorSafely();

  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
  configureNestApplication(app);
  app.enableShutdownHooks();

  const server = app.getHttpServer();
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  const host =
    process.env.HOST?.trim() || (process.env.IWM_DESKTOP === 'true' ? '127.0.0.1' : undefined);
  const port = process.env.PORT !== undefined ? Number(process.env.PORT) : 3000;
  if (desktop) {
    prepareDesktopRouting(app);
    await app.init();
    configureDesktopSpa(app, { spaDir: process.env.IWM_SPA_DIR, port });
  }
  if (host) await app.listen(port, host);
  else await app.listen(port);

  const address = server.address();
  const boundPort = typeof address === 'object' && address !== null ? address.port : port;
  const boundAddress =
    typeof address === 'object' && address !== null ? address.address : (host ?? 'localhost');
  const boundHost =
    boundAddress === '::' || boundAddress === '0.0.0.0' ? 'localhost' : boundAddress;
  Logger.log(`Server running on http://${boundHost}:${boundPort}`, 'Bootstrap');
}
void bootstrap().catch((error: unknown) => {
  Logger.error(error instanceof Error ? error.stack : String(error), 'Bootstrap');
  process.exitCode = 1;
});
