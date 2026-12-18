import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { resolveLauncherConfig, resolveServerPaths, waitForHttp } from './desktop-launcher.mjs';

const env = {
  DATABASE_URL: 'postgresql://iwm:secret@127.0.0.1:49150/iwm_local', JWT_SECRET: 'test-secret',
  UPLOADS_DIR: './uploads', IWM_DATA_DIR: './data', IWM_RESOURCES_DIR: './resources', API_PORT: '49151', WEB_PORT: '49152',
};

test('builds local URLs and normalizes paths without changing input', () => {
  const input = { ...env };
  const config = resolveLauncherConfig(input);
  assert.equal(config.apiUrl, 'http://127.0.0.1:49151/api/v1');
  assert.equal(config.webUrl, 'http://127.0.0.1:49152');
  assert.equal(config.apiPort, 49151);
  assert.equal(config.jwtSecret, env.JWT_SECRET);
  assert.equal(config.uploadsDir, resolve('uploads'));
  assert.equal(config.dataDir, resolve('data'));
  assert.deepEqual(input, env);
  assert.equal(resolveLauncherConfig({ ...env, FRONTEND_URL: 'http://127.0.0.1:49152/' }).webUrl, config.webUrl);
});

for (const key of ['DATABASE_URL', 'JWT_SECRET', 'UPLOADS_DIR', 'IWM_DATA_DIR', 'IWM_RESOURCES_DIR', 'API_PORT', 'WEB_PORT']) {
  test(`requires ${key} with a useful error`, () => {
    const input = { ...env }; delete input[key];
    assert.throws(() => resolveLauncherConfig(input), new RegExp(`${key} is required`));
    assert.throws(() => resolveLauncherConfig({ ...env, [key]: ' ' }), new RegExp(key));
  });
}

test('rejects invalid ports, collisions, database URLs and foreign frontend origins', () => {
  for (const port of ['0', '65536', '12.5', '-2', '123abc', ' 123', 'NaN']) {
    for (const key of ['API_PORT', 'WEB_PORT']) assert.throws(() => resolveLauncherConfig({ ...env, [key]: port }), new RegExp(key));
  }
  assert.throws(() => resolveLauncherConfig({ ...env, WEB_PORT: env.API_PORT }), /different/);
  for (const url of ['invalid', 'https://example.com']) assert.throws(() => resolveLauncherConfig({ ...env, DATABASE_URL: url }), /DATABASE_URL/);
  assert.throws(() => resolveLauncherConfig({ ...env, FRONTEND_URL: 'https://example.com' }), /FRONTEND_URL/);
  assert.equal(resolveLauncherConfig({ ...env, API_PORT: '1', WEB_PORT: '65535' }).webPort, 65535);
});

test('resolves staged monorepo paths, flat frontend fallback and dev migrations', async () => {
  const root = await mkdtemp(join(tmpdir(), 'iwm-launcher-'));
  try {
    const flat = resolveServerPaths(root);
    assert.equal(flat.backendEntry, join(root, 'backend/dist/main.js'));
    assert.equal(flat.databaseModulePath, join(root, 'backend/node_modules/@inversiones/database/dist/index.js'));
    assert.equal(flat.frontendEntry, join(root, 'frontend/server.js'));
    assert.match(flat.migrationsDir.replaceAll('\\', '/'), /packages\/database\/prisma\/migrations$/);
    await mkdir(join(root, 'frontend/apps/frontend'), { recursive: true });
    await writeFile(join(root, 'frontend/apps/frontend/server.js'), '');
    await mkdir(join(root, 'backend/prisma/migrations'), { recursive: true });
    await mkdir(join(root, 'backend/dist'), { recursive: true });
    await writeFile(join(root, 'backend/dist/migrations-runner.cjs'), '');
    const staged = resolveServerPaths(root);
    assert.equal(staged.databaseModulePath, join(root, 'backend/dist/migrations-runner.cjs'));
    assert.equal(staged.frontendEntry, join(root, 'frontend/apps/frontend/server.js'));
    assert.equal(staged.migrationsDir, join(root, 'backend/prisma/migrations'));
    assert.equal(resolveLauncherConfig(env, root).backendDir, join(root, 'backend'));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('readiness retries errors and enforces the backend HTTP 200 contract', async () => {
  let requests = 0;
  const server = createServer((_req, res) => { res.statusCode = ++requests === 1 ? 503 : 200; res.end(); });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  try {
    await waitForHttp(`http://127.0.0.1:${server.address().port}`, (code) => code === 200, new AbortController().signal, 3000);
    assert.equal(requests, 2);
  } finally { await new Promise((done) => server.close(done)); }
});

test('readiness fails immediately on child abort and honors timeout', async () => {
  const controller = new AbortController();
  controller.abort(new Error('Backend exited'));
  await assert.rejects(waitForHttp('http://127.0.0.1:1', () => true, controller.signal), /Backend exited/);
  await assert.rejects(waitForHttp('http://127.0.0.1:1', () => true, new AbortController().signal, 20), /Timeout/);
});

for (const shutdownMode of process.platform === 'win32' ? ['unexpected exit'] : ['SIGTERM', 'unexpected exit']) {
test(`launcher runs migrations, reaches ready and terminates both servers on ${shutdownMode}`, { timeout: 15000 }, async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'iwm-lifecycle-'));
  const pids = [];
  let child;
  t.after(async () => {
    if (child?.exitCode === null && child?.signalCode === null) child.kill('SIGKILL');
    for (const pid of pids) { try { process.kill(pid, 'SIGKILL'); } catch {} }
    await rm(root, { recursive: true, force: true });
  });
  async function freePort() {
    const server = createServer();
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    const port = server.address().port;
    await new Promise((done) => server.close(done));
    return String(port);
  }
  const apiPort = await freePort();
  let webPort = await freePort();
  while (webPort === apiPort) webPort = await freePort();
  await mkdir(join(root, 'backend/node_modules/@inversiones/database/dist'), { recursive: true });
  await mkdir(join(root, 'backend/dist'), { recursive: true });
  await mkdir(join(root, 'frontend/apps/frontend'), { recursive: true });
  await writeFile(join(root, 'backend/node_modules/@inversiones/database/dist/index.js'),
    'exports.runPrismaMigrations = async () => ({ applied: ["fixture"], skipped: 0, total: 1 });');
  const serverCode = `require('node:http').createServer((req,res) => res.end('ok')).listen(Number(process.env.PORT), '127.0.0.1'); console.log(JSON.stringify({event:'fixture_server',pid:process.pid}));`;
  await writeFile(join(root, 'backend/dist/main.js'), serverCode);
  await writeFile(join(root, 'frontend/apps/frontend/server.js'), serverCode);
  const events = [];
  let pending = '';
  let stderr = '';
  child = spawn(process.execPath, [fileURLToPath(new URL('./desktop-launcher.mjs', import.meta.url))], {
    env: { ...process.env, ...env, IWM_RESOURCES_DIR: root, API_PORT: apiPort, WEB_PORT: webPort },
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  child.stdout.on('data', (chunk) => {
    pending += chunk;
    const lines = pending.split('\n'); pending = lines.pop();
    for (const line of lines) {
      const event = JSON.parse(line); events.push(event);
      if (event.event === 'fixture_server') pids.push(event.pid);
    }
  });
  const exited = new Promise((done, reject) => { child.once('error', reject); child.once('exit', (code, signal) => done({ code, signal })); });
  const deadline = Date.now() + 7000;
  while (!events.some((event) => event.event === 'ready') && Date.now() < deadline && child.exitCode === null) await delay(25);
  assert.ok(events.some((event) => event.event === 'migrations_done' && event.total === 1), stderr);
  assert.deepEqual(events.find((event) => event.event === 'ready'), { event: 'ready', apiUrl: `http://127.0.0.1:${apiPort}/api/v1`, webUrl: `http://127.0.0.1:${webPort}` });
  assert.equal(pids.length, 2);
  // Windows SIGTERM force-terminates the receiver; the native Job Object owns
  // Windows teardown. Unix delivers the signal to the launcher's handler.
  if (shutdownMode === 'SIGTERM') {
    child.kill('SIGTERM');
    assert.equal((await exited).code, 0);
  } else {
    // Exercise the same supervisor shutdown via an unexpected child exit.
    process.kill(pids[1], 'SIGKILL');
    assert.equal((await exited).code, 1);
  }
  for (const pid of pids) assert.throws(() => process.kill(pid, 0), /ESRCH/);
});
}
