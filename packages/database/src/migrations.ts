import { createHash, randomUUID } from 'node:crypto';
import { access, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Client } from 'pg';
import { allowsSelfSignedCertificate } from './index';

export interface MigrationSqlClient {
  connect(): Promise<void>;
  end(): Promise<void>;
  query(sql: string, params?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
}

export interface RunPrismaMigrationsOptions {
  connectionString: string;
  migrationsDir?: string;
  migrationsBundlePath?: string;
  clientFactory?: (connectionString: string) => MigrationSqlClient;
  logger?: (msg: string) => void;
}

export interface RunPrismaMigrationsResult {
  applied: string[];
  skipped: number;
  total: number;
}

const CREATE_MIGRATIONS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
  "id" VARCHAR(36) NOT NULL,
  "checksum" VARCHAR(64) NOT NULL,
  "finished_at" TIMESTAMPTZ,
  "migration_name" VARCHAR(255) NOT NULL,
  "logs" TEXT,
  "rolled_back_at" TIMESTAMPTZ,
  "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "applied_steps_count" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "_prisma_migrations_pkey" PRIMARY KEY ("id")
)`;

function defaultClientFactory(connectionString: string): MigrationSqlClient {
  const ssl = allowsSelfSignedCertificate(connectionString)
    ? { rejectUnauthorized: false }
    : undefined;
  const client = new Client({ connectionString, ssl });
  return client as unknown as MigrationSqlClient;
}

function checksumOf(contents: Buffer) {
  return createHash('sha256').update(contents).digest('hex');
}

function isMissingFileError(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as NodeJS.ErrnoException).code === 'ENOENT'
  );
}

async function listMigrations(migrationsDir: string) {
  const entries = await readdir(migrationsDir, { withFileTypes: true });
  const names: string[] = [];

  await Promise.all(
    entries
      .filter((entry) => entry.isDirectory())
      .map(async (entry) => {
        const migrationName = entry.name;
        try {
          await access(join(migrationsDir, migrationName, 'migration.sql'));
          names.push(migrationName);
        } catch (error) {
          if (!isMissingFileError(error)) throw error;
        }
      }),
  );

  return names.sort();
}

interface BundledMigration {
  name: string;
  sql: string;
  checksum: string;
}

type MigrationSource = Pick<RunPrismaMigrationsOptions, 'migrationsDir' | 'migrationsBundlePath'>;

async function readBundle(path: string): Promise<BundledMigration[]> {
  const parsed: unknown = JSON.parse(await readFile(path, 'utf8'));
  if (!Array.isArray(parsed)) throw new Error('Invalid migrations bundle');
  const names = new Set<string>();
  const migrations = parsed.map((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null)
      throw new Error('Invalid migrations bundle entry');
    const { name, sql, checksum } = entry as Partial<BundledMigration>;
    if (
      typeof name !== 'string' ||
      !name ||
      typeof sql !== 'string' ||
      typeof checksum !== 'string' ||
      checksum !== checksumOf(Buffer.from(sql)) ||
      names.has(name)
    ) {
      throw new Error('Invalid migrations bundle entry or checksum');
    }
    names.add(name);
    return { name, sql, checksum };
  });
  return migrations.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

export async function computeMigrationsFingerprint(options: MigrationSource): Promise<string> {
  let migrations: Array<{ name: string; checksum: string }>;
  if (options.migrationsBundlePath) {
    migrations = await readBundle(options.migrationsBundlePath);
  } else {
    if (!options.migrationsDir) throw new Error('A migrations directory or bundle is required');
    const dir = options.migrationsDir;
    migrations = await Promise.all(
      (await listMigrations(dir)).map(async (name) => ({
        name,
        checksum: checksumOf(await readFile(join(dir, name, 'migration.sql'))),
      })),
    );
  }
  return createHash('sha256')
    .update(JSON.stringify(migrations.map(({ name, checksum }) => [name, checksum])))
    .digest('hex');
}

export async function runPrismaMigrations(
  options: RunPrismaMigrationsOptions,
): Promise<RunPrismaMigrationsResult> {
  const { connectionString, migrationsDir, logger } = options;
  const bundle = options.migrationsBundlePath
    ? await readBundle(options.migrationsBundlePath)
    : undefined;
  if (!bundle && !migrationsDir) throw new Error('A migrations directory or bundle is required');
  const client = (options.clientFactory ?? defaultClientFactory)(connectionString);
  const applied: string[] = [];

  try {
    await client.connect();
    await client.query(CREATE_MIGRATIONS_TABLE_SQL);

    const existing = await client.query(
      'SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL',
    );
    const appliedNames = new Set(existing.rows.map((row) => String(row.migration_name)));
    const migrations = bundle
      ? bundle.map(({ name }) => name)
      : await listMigrations(migrationsDir!);
    const bundledByName = new Map(bundle?.map((migration) => [migration.name, migration]));

    let skipped = 0;

    for (const migrationName of migrations) {
      if (appliedNames.has(migrationName)) {
        skipped += 1;
        logger?.(`Skipping already applied migration ${migrationName}`);
        continue;
      }

      const bundled = bundledByName.get(migrationName);
      const migrationContents = bundled
        ? Buffer.from(bundled.sql)
        : await readFile(join(migrationsDir!, migrationName, 'migration.sql'));
      const checksum = bundled?.checksum ?? checksumOf(migrationContents);

      await client.query('BEGIN');
      try {
        await client.query(migrationContents.toString('utf8'));
        await client.query(
          `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count")
           VALUES ($1, $2, now(), $3, 1)`,
          [randomUUID(), checksum, migrationName],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`Migration "${migrationName}" failed: ${message}`, { cause: error });
      }

      applied.push(migrationName);
      logger?.(`Applied migration ${migrationName}`);
    }

    return { applied, skipped, total: migrations.length };
  } finally {
    await client.end();
  }
}
