import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const repoDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

export function resolveServerPaths(resourcesDir) {
  if (typeof resourcesDir !== 'string' || !resourcesDir.trim()) throw new Error('IWM_RESOURCES_DIR is required');
  const resources = resolve(resourcesDir);
  const backendDir = join(resources, 'backend');
  const frontendDir = join(resources, 'frontend');
  const nestedEntry = join(frontendDir, 'apps/frontend/server.js');
  const bundledMigrations = join(backendDir, 'dist/migrations-runner.cjs');
  const stagedMigrations = join(backendDir, 'prisma/migrations');
  return {
    backendDir,
    backendEntry: join(backendDir, 'dist/main.js'),
    databaseModulePath: existsSync(bundledMigrations) ? bundledMigrations : join(backendDir, 'node_modules/@inversiones/database/dist/index.js'),
    migrationsDir: existsSync(stagedMigrations) ? stagedMigrations : join(repoDir, 'packages/database/prisma/migrations'),
    frontendDir,
    frontendEntry: existsSync(nestedEntry) ? nestedEntry : join(frontendDir, 'server.js'),
  };
}

export function resolveLauncherConfig(env, resourcesDir = env.IWM_RESOURCES_DIR) {
  const required = (key) => {
    if (typeof env[key] !== 'string' || !env[key].trim()) throw new Error(`${key} is required`);
    return env[key];
  };
  const databaseUrl = required('DATABASE_URL');
  let database;
  try { database = new URL(databaseUrl); } catch { throw new Error('DATABASE_URL must be a PostgreSQL URL'); }
  if (!['postgres:', 'postgresql:'].includes(database.protocol)) throw new Error('DATABASE_URL must be a PostgreSQL URL');
  const jwtSecret = required('JWT_SECRET');
  const dataDir = resolve(required('IWM_DATA_DIR'));
  const uploadsDir = resolve(required('UPLOADS_DIR'));
  const port = (key) => {
    const value = required(key);
    if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 65535) throw new Error(`${key} must be an integer between 1 and 65535`);
    return Number(value);
  };
  const apiPort = port('API_PORT');
  const webPort = port('WEB_PORT');
  if (apiPort === webPort) throw new Error('API_PORT and WEB_PORT must be different');
  const apiUrl = `http://127.0.0.1:${apiPort}/api/v1`;
  const webUrl = `http://127.0.0.1:${webPort}`;
  if (env.FRONTEND_URL && env.FRONTEND_URL.replace(/\/$/, '') !== webUrl) throw new Error('FRONTEND_URL must match the local WEB_PORT URL');
  return { databaseUrl, jwtSecret, dataDir, uploadsDir, apiPort, webPort, apiUrl, webUrl, ...resolveServerPaths(resourcesDir) };
}

export async function waitForHttp(url, accepts, signal, timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    signal.throwIfAborted();
    try {
      const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.any([signal, AbortSignal.timeout(Math.min(10_000, Math.max(1, deadline - Date.now())))]) });
      await response.body?.cancel();
      if (accepts(response.status)) return;
    } catch {
      signal.throwIfAborted();
    }
    await delay(250, undefined, { signal });
  }
  throw new Error(`Timeout esperando ${url}`);
}

export async function main() {
  const controller = new AbortController();
  const children = [];
  let stopping = false;
  let shutdownPromise;
  async function stopChild(child) {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
    await new Promise((done) => {
      const timer = setTimeout(() => { child.kill('SIGKILL'); }, 5000);
      child.once('exit', () => { clearTimeout(timer); done(); });
      child.kill('SIGTERM');
    });
  }
  function shutdown(code) {
    if (shutdownPromise) return shutdownPromise;
    stopping = true;
    controller.abort();
    shutdownPromise = (async () => {
      for (const child of [...children].reverse()) await stopChild(child);
      process.exitCode = code;
    })();
    return shutdownPromise;
  }
  const onSignal = () => { void shutdown(0); };
  process.once('SIGTERM', onSignal);
  process.once('SIGINT', onSignal);
  function start(entry, cwd, env, label) {
    controller.signal.throwIfAborted();
    const child = spawn(process.execPath, [entry], { cwd, env, stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true });
    children.push(child);
    child.once('error', () => {
      if (!stopping) { console.error(`${label}: no se pudo iniciar`); void shutdown(1); }
    });
    child.once('exit', () => {
      if (!stopping) { console.error(`${label}: proceso terminado inesperadamente`); void shutdown(1); }
    });
    return child;
  }
  try {
    const config = resolveLauncherConfig(process.env);
    const database = await import(pathToFileURL(config.databaseModulePath).href);
    const runPrismaMigrations = database.runPrismaMigrations ?? database.default?.runPrismaMigrations;
    if (typeof runPrismaMigrations !== 'function') throw new Error('runPrismaMigrations no está disponible');
    const result = await runPrismaMigrations({ connectionString: config.databaseUrl, migrationsDir: config.migrationsDir });
    console.log(JSON.stringify({ event: 'migrations_done', ...result }));
    const commonEnv = { ...process.env, DATABASE_URL: config.databaseUrl, JWT_SECRET: config.jwtSecret, UPLOADS_DIR: config.uploadsDir, IWM_DESKTOP: 'true', NODE_ENV: 'production' };
    start(config.backendEntry, config.backendDir, { ...commonEnv, NODE_PATH: join(config.frontendDir, 'node_modules'), HOST: '127.0.0.1', PORT: String(config.apiPort), FRONTEND_URL: config.webUrl }, 'Backend');
    start(config.frontendEntry, dirname(config.frontendEntry), { ...commonEnv, HOSTNAME: '127.0.0.1', PORT: String(config.webPort), INTERNAL_API_URL: config.apiUrl, NEXT_PUBLIC_API_URL: '/api/v1', NEXT_PUBLIC_DESKTOP: 'true' }, 'Frontend');
    await Promise.all([
      waitForHttp(`${config.apiUrl}/health`, (status) => status === 200, controller.signal),
      waitForHttp(`${config.webUrl}/login`, (status) => status < 500, controller.signal),
    ]);
    controller.signal.throwIfAborted();
    console.log(JSON.stringify({ event: 'ready', apiUrl: config.apiUrl, webUrl: config.webUrl }));
  } catch (error) {
    // Redact any credentials in database errors before writing to sidecar logs.
    const raw = error instanceof Error ? error.message : String(error ?? '');
    let safe = raw.replace(/postgres(?:ql)?:\/\/[^@\s]+@/gi, 'postgresql://***@');
    if (process.env.JWT_SECRET) safe = safe.replaceAll(process.env.JWT_SECRET, '***');
    if (!stopping) { console.error(`No se pudieron iniciar los servicios locales. ${safe}`.trim()); await shutdown(1); }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
