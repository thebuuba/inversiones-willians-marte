import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { chmod, cp, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { spawn } from 'node:child_process';

export const NODE_VERSION = '24.16.0';
export const POSTGRES_VERSION = '17.12.0';
const desktopDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoDir = resolve(desktopDir, '../..');
const cacheDir = join(desktopDir, '.cache');
const resourcesDir = join(desktopDir, 'src-tauri/resources');
const targets = {
  'x86_64-pc-windows-msvc': { nodePlatform: 'win-x64', extension: 'zip', executable: 'node.exe' },
  'aarch64-apple-darwin': { nodePlatform: 'darwin-arm64', extension: 'tar.gz', executable: 'bin/node' },
  'x86_64-apple-darwin': { nodePlatform: 'darwin-x64', extension: 'tar.gz', executable: 'bin/node' },
};

export function detectHostTargetTriple(platform = process.platform, arch = process.arch) {
  const triple = { 'win32-x64': 'x86_64-pc-windows-msvc', 'darwin-arm64': 'aarch64-apple-darwin', 'darwin-x64': 'x86_64-apple-darwin' }[`${platform}-${arch}`];
  if (!triple) throw new Error(`Unsupported host: ${platform}/${arch}; use --target <triple>`);
  return triple;
}

export function getPlatformAssets(targetTriple, versions = {}) {
  const target = targets[targetTriple];
  if (!target) throw new Error(`Unsupported target: ${targetTriple}`);
  const nodeVersion = versions.node ?? versions.nodeVersion ?? versions.NODE_VERSION ?? NODE_VERSION;
  const postgresVersion = versions.postgres ?? versions.postgresVersion ?? versions.POSTGRES_VERSION ?? POSTGRES_VERSION;
  for (const version of [nodeVersion, postgresVersion]) {
    if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Invalid runtime version: ${version}`);
  }
  const nodeRoot = `node-v${nodeVersion}-${target.nodePlatform}`;
  const nodeFile = `${nodeRoot}.${target.extension}`;
  const postgresFile = `postgresql-${postgresVersion}-${targetTriple}.${target.extension}`;
  const postgresUrl = `https://github.com/theseus-rs/postgresql-binaries/releases/download/${postgresVersion}/${postgresFile}`;
  return {
    node: {
      filename: nodeFile,
      url: `https://nodejs.org/dist/v${nodeVersion}/${nodeFile}`,
      checksumUrl: `https://nodejs.org/dist/v${nodeVersion}/SHASUMS256.txt`,
      binaryPath: `${nodeRoot}/${target.executable}`,
      destination: `iwm-node-${targetTriple}${targetTriple.includes('windows') ? '.exe' : ''}`,
    },
    postgres: { filename: postgresFile, url: postgresUrl, checksumUrl: `${postgresUrl}.sha256` },
  };
}

export function parseStageArgs(argv) {
  const options = { target: undefined, skipBuilds: false, skipDownloads: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--skip-builds') options.skipBuilds = true;
    else if (argv[i] === '--skip-downloads') options.skipDownloads = true;
    else if (argv[i] === '--target') {
      const target = argv[++i];
      if (!target || target.startsWith('--')) throw new Error('--target requires a target triple');
      getPlatformAssets(target);
      options.target = target;
    } else throw new Error(`Unknown argument: ${argv[i]}`);
  }
  return options;
}

export function parseSha256(contents, filename) {
  for (const raw of contents.trim().split(/\r?\n/)) {
    const line = raw.trim();
    const gnu = line.match(/^([a-f\d]{64})(?:\s+\*?(.+))?$/i);
    if (gnu && (!gnu[2] || gnu[2].replace(/^\.\//, '') === filename)) return gnu[1].toLowerCase();
    const bsd = line.match(/^SHA256\s*\((.+)\)\s*=\s*([a-f\d]{64})$/i);
    if (bsd && bsd[1] === filename) return bsd[2].toLowerCase();
  }
  throw new Error(`No SHA-256 checksum found for ${filename}`);
}

async function run(command, args, env = {}) {
  const isWinPnpm = process.platform === 'win32' && command === 'pnpm';
  const child = spawn(
    isWinPnpm ? (process.env.ComSpec ?? 'cmd.exe') : command,
    isWinPnpm ? ['/d', '/c', 'pnpm.cmd', ...args] : args,
    { cwd: repoDir, env: { ...process.env, ...env }, stdio: 'inherit', windowsHide: true },
  );
  await new Promise((done, reject) => {
    child.once('error', reject);
    child.once('exit', (code) => code === 0 ? done() : reject(new Error(`${command} failed (${code})`)));
  });
}

async function download(url, destination, skipDownloads) {
  if (existsSync(destination)) return;
  if (skipDownloads) throw new Error(`Missing cached download: ${basename(destination)}`);
  const partial = `${destination}.partial`;
  try {
    console.log(`Downloading ${basename(destination)}`);
    const response = await fetch(url, { signal: AbortSignal.timeout(300_000) });
    if (!response.ok || !response.body) throw new Error(`Download failed: HTTP ${response.status} (${url})`);
    await pipeline(Readable.fromWeb(response.body), createWriteStream(partial));
    await rename(partial, destination);
  } finally { await rm(partial, { force: true }); }
}

async function verifiedArchive(asset, skipDownloads) {
  const archive = join(cacheDir, asset.filename);
  const checksum = join(cacheDir, `${asset.filename}.sha256`);
  await download(asset.checksumUrl, checksum, skipDownloads);
  await download(asset.url, archive, skipDownloads);
  const expected = parseSha256(await readFile(checksum, 'utf8'), asset.filename);
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(archive)) hash.update(chunk);
  if (hash.digest('hex') !== expected) {
    await rm(archive, { force: true });
    throw new Error(`SHA-256 mismatch for ${asset.filename}; cache entry removed, rerun stage`);
  }
  return archive;
}

async function clearDirectory(path, parent) {
  const inside = relative(resolve(parent), resolve(path));
  if (!inside || isAbsolute(inside) || inside === '..' || inside.startsWith(`..${sep}`)) throw new Error('Refusing to remove directory outside staging workspace');
  await rm(path, { recursive: true, force: true });
}

async function extract(archive, destination) {
  await mkdir(destination, { recursive: true });
  if (archive.endsWith('.zip') && process.platform !== 'win32') {
    await run('unzip', ['-q', archive, '-d', destination]);
  } else {
    await run('tar', ['-xf', archive, '-C', destination]);
  }
}

async function findPostgresRoot(directory) {
  const queue = [directory];
  while (queue.length) {
    const current = queue.shift();
    if (existsSync(join(current, 'bin/postgres')) || existsSync(join(current, 'bin/postgres.exe'))) return current;
    for (const entry of await readdir(current, { withFileTypes: true })) if (entry.isDirectory()) queue.push(join(current, entry.name));
  }
  throw new Error('PostgreSQL archive does not contain bin/postgres');
}

async function stageBinaries(target, skipDownloads) {
  const assets = getPlatformAssets(target);
  const nodeArchive = await verifiedArchive(assets.node, skipDownloads);
  const postgresArchive = await verifiedArchive(assets.postgres, skipDownloads);
  const temp = await mkdtemp(join(cacheDir, 'extract-'));
  try {
    await extract(nodeArchive, join(temp, 'node'));
    const binaries = join(desktopDir, 'src-tauri/binaries');
    await mkdir(binaries, { recursive: true });
    const nodeDest = join(binaries, assets.node.destination);
    await cp(join(temp, 'node', assets.node.binaryPath), nodeDest);
    if (!target.includes('windows')) await chmod(nodeDest, 0o755);
    await extract(postgresArchive, join(temp, 'postgres'));
    const postgresRoot = await findPostgresRoot(join(temp, 'postgres'));
    const postgresDest = join(resourcesDir, 'postgres');
    await clearDirectory(postgresDest, resourcesDir);
    await mkdir(postgresDest, { recursive: true });
    // Copy only runtime trees; doc/include/symbols never enter the bundle.
    for (const name of ['bin', 'lib', 'share']) await cp(join(postgresRoot, name), join(postgresDest, name), { recursive: true });
    for (const name of ['doc', 'include', 'symbols']) {
      await clearDirectory(join(postgresDest, 'share', name), postgresDest);
    }
    if (!target.includes('windows')) {
      for (const entry of await readdir(join(postgresDest, 'bin'))) await chmod(join(postgresDest, 'bin', entry), 0o755);
    }
  } finally { await clearDirectory(temp, cacheDir); }
}

/** Bundle dependencies once so Defender need not scan thousands of backend files. */
export async function bundleBackendForDesktop(backendDest) {
  let esbuild;
  try {
    esbuild = createRequire(join(desktopDir, 'package.json'))('esbuild');
  } catch {
    const backendRequire = createRequire(join(repoDir, 'apps/backend/package.json'));
    try {
      esbuild = backendRequire('esbuild');
    } catch {
      // Existing pnpm installs may expose esbuild only through Nest's build tooling.
      esbuild = createRequire(backendRequire.resolve('@nestjs/cli/package.json'))('esbuild');
    }
  }
  const dist = join(backendDest, 'dist');
  await mkdir(dist, { recursive: true });
  const pnpmDir = join(repoDir, 'node_modules/.pnpm');
  const artifacts = ['schema.prisma', 'query_compiler_bg.wasm', 'query_compiler_bg.js'];
  let clientDir;
  for (const entry of (await readdir(pnpmDir)).sort()) {
    if (!entry.startsWith('@prisma+client@')) continue;
    const candidate = join(pnpmDir, entry, 'node_modules/.prisma/client');
    if (artifacts.every((name) => existsSync(join(candidate, name)))) {
      clientDir = candidate;
      break;
    }
  }
  if (!clientDir) throw new Error('Generated Prisma compiler artifacts missing; run pnpm db:generate first');
  const optionalStub = join(repoDir, 'apps/backend/dist/cloudflare/nest-optional.stub.js');
  await esbuild.build({
    absWorkingDir: join(repoDir, 'apps/backend'),
    entryPoints: [join(repoDir, 'apps/backend/dist/main.js')],
    outfile: join(dist, 'main.js'),
    bundle: true, platform: 'node', format: 'cjs', target: 'node24',
    keepNames: true, sourcemap: false,
    alias: {
      '@nestjs/websockets/socket-module': optionalStub,
      '@nestjs/microservices/microservices-module': optionalStub,
      '@nestjs/microservices': optionalStub,
      'class-transformer/storage': 'class-transformer/cjs/storage',
    },
    external: ['sharp', 'pg-native', './query_compiler_bg.js'],
  });
  await esbuild.build({
    entryPoints: [join(repoDir, 'packages/database/dist/migrations.js')],
    outfile: join(dist, 'migrations-runner.cjs'),
    bundle: true, platform: 'node', format: 'cjs', target: 'node24',
    external: ['pg-native', './query_compiler_bg.js'],
  });
  for (const name of artifacts) await cp(join(clientDir, name), join(dist, name));
  await cp(join(repoDir, 'packages/database/prisma/migrations'), join(backendDest, 'prisma/migrations'), { recursive: true });
  for (const name of ['dist/main.js', 'dist/migrations-runner.cjs', ...artifacts.map((name) => `dist/${name}`), 'prisma/migrations']) {
    if (!existsSync(join(backendDest, name))) throw new Error(`Backend bundle missing ${name}`);
  }
  await run(process.execPath, ['--check', join(dist, 'main.js')]);
  await run(process.execPath, ['-e', "if (typeof require(process.env.IWM_DB_ENTRY).runPrismaMigrations !== 'function') throw new Error('Migration runner verification failed');"], {
    IWM_DB_ENTRY: join(dist, 'migrations-runner.cjs'),
  });
}

async function listPackages(nodeModulesDir) {
  if (!existsSync(nodeModulesDir)) return [];
  const found = [];
  for (const entry of await readdir(nodeModulesDir, { withFileTypes: true })) {
    if (entry.name === '.pnpm' || entry.name === '.bin') continue;
    const full = join(nodeModulesDir, entry.name);
    if (entry.name.startsWith('@')) {
      for (const scoped of await readdir(full, { withFileTypes: true })) {
        found.push({ name: `${entry.name}/${scoped.name}`, path: join(full, scoped.name) });
      }
    } else {
      found.push({ name: entry.name, path: full });
    }
  }
  return found;
}

/**
 * Copies Next.js `.next/standalone` into `frontendDest` with a flat, zero-symlink
 * `node_modules/` tree. Plain `cp(..., { dereference: true })` breaks pnpm's sibling
 * resolution (e.g. `next` can no longer find `@swc/helpers`) and duplicates packages.
 */
export async function stageFrontendStandalone(standaloneSrc, frontendDest) {
  await mkdir(frontendDest, { recursive: true });
  await cp(standaloneSrc, frontendDest, {
    recursive: true,
    filter: (src) => basename(src) !== 'node_modules',
  });

  const destNodeModules = join(frontendDest, 'node_modules');
  await mkdir(destNodeModules, { recursive: true });
  const copied = new Set();

  async function copyPackageOnce(name, sourcePath, { skipSymlinks = false } = {}) {
    if (copied.has(name)) return;
    const info = await lstat(sourcePath);
    if (skipSymlinks && info.isSymbolicLink()) return;
    const resolved = await realpath(sourcePath);
    const target = join(destNodeModules, name);
    await mkdir(dirname(target), { recursive: true });
    await cp(resolved, target, {
      recursive: true,
      dereference: true,
      filter: (src) => relative(resolved, src) !== 'node_modules',
    });
    copied.add(name);
  }

  const pnpmDir = join(standaloneSrc, 'node_modules/.pnpm');
  if (existsSync(pnpmDir)) {
    const pnpmEntries = (await readdir(pnpmDir)).sort();
    for (const entry of pnpmEntries) {
      if (entry === 'node_modules') continue;
      for (const pkg of await listPackages(join(pnpmDir, entry, 'node_modules'))) {
        await copyPackageOnce(pkg.name, pkg.path, { skipSymlinks: true });
      }
    }
    for (const pkg of await listPackages(join(pnpmDir, 'node_modules'))) {
      await copyPackageOnce(pkg.name, pkg.path);
    }
  }

  for (const pkg of await listPackages(join(standaloneSrc, 'node_modules'))) {
    await copyPackageOnce(pkg.name, pkg.path);
  }
  for (const pkg of await listPackages(join(standaloneSrc, 'apps/frontend/node_modules'))) {
    await copyPackageOnce(pkg.name, pkg.path);
  }
}

async function allocateFreePort() {
  return await new Promise((done, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => done(port));
    });
  });
}

async function smokeTestFrontend(nodeBinary, frontendApp) {
  await run(
    nodeBinary,
    [
      '-e',
      [
        "const { createRequire } = require('node:module');",
        "const req = createRequire(process.env.IWM_FE_ENTRY);",
        "for (const id of ['next', '@swc/helpers/_/_interop_require_default', 'react', 'react-dom', '@next/env']) req.resolve(id);",
        "console.log('Frontend module resolution verified');",
      ].join(' '),
    ],
    { IWM_FE_ENTRY: join(frontendApp, 'server.js') },
  );

  const port = await allocateFreePort();
  const child = spawn(nodeBinary, [join(frontendApp, 'server.js')], {
    cwd: frontendApp,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      IWM_DESKTOP: 'true',
      NEXT_PUBLIC_DESKTOP: 'true',
      NEXT_PUBLIC_API_URL: '/api/v1',
      INTERNAL_API_URL: 'http://127.0.0.1:9/api/v1',
      HOSTNAME: '127.0.0.1',
      PORT: String(port),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let logs = '';
  child.stdout.on('data', (chunk) => { logs += chunk.toString(); });
  child.stderr.on('data', (chunk) => { logs += chunk.toString(); });

  let lastError = '';
  try {
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) {
        throw new Error(`Frontend smoke test exited early (${child.exitCode}):\n${logs.trim()}`);
      }
      try {
        const res = await fetch(`http://127.0.0.1:${port}/login`, { signal: AbortSignal.timeout(15_000) });
        await res.body?.cancel();
        if (res.status < 500) {
          console.log(`Frontend server smoke test verified (HTTP ${res.status})`);
          return;
        }
        lastError = `HTTP ${res.status}`;
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
      }
      await new Promise((done) => setTimeout(done, 250));
    }
    throw new Error(`Frontend smoke test timed out (${lastError}):\n${logs.trim()}`);
  } finally {
    if (child.exitCode === null) {
      child.kill('SIGTERM');
      await new Promise((done) => {
        const t = setTimeout(() => { child.kill('SIGKILL'); done(); }, 3000);
        child.once('exit', () => { clearTimeout(t); done(); });
      });
    }
  }
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseStageArgs(argv);
  const target = options.target ?? detectHostTargetTriple();
  await mkdir(cacheDir, { recursive: true });
  await mkdir(resourcesDir, { recursive: true });
  await stageBinaries(target, options.skipDownloads);
  const backendDest = join(resourcesDir, 'backend');
  if (!options.skipBuilds) {
    for (const name of ['@inversiones/shared', '@inversiones/database', 'backend']) await run('pnpm', ['--filter', name, 'build']);
  }
  await clearDirectory(backendDest, resourcesDir);
  await bundleBackendForDesktop(backendDest);
  const frontendSource = join(repoDir, 'apps/frontend');
  if (!options.skipBuilds) {
    await run(process.execPath, [join(frontendSource, 'scripts/stage-mediapipe.mjs')]);
    await run('pnpm', ['--filter', '@inversiones/frontend', 'build'], {
      IWM_NEXT_STANDALONE: 'true', IWM_DESKTOP: 'true', NEXT_PUBLIC_API_URL: '/api/v1', NEXT_PUBLIC_DESKTOP: 'true',
    });
  }
  const frontendDest = join(resourcesDir, 'frontend');
  await clearDirectory(frontendDest, resourcesDir);
  await stageFrontendStandalone(join(frontendSource, '.next/standalone'), frontendDest);
  const nested = join(frontendDest, 'apps/frontend');
  // Next's monorepo output nests server.js; also support a flat standalone output.
  const frontendApp = existsSync(join(nested, 'server.js')) ? nested : frontendDest;
  if (!existsSync(join(frontendApp, 'server.js'))) throw new Error('Frontend standalone server.js is missing');
  await cp(join(frontendSource, '.next/static'), join(frontendApp, '.next/static'), { recursive: true });
  await cp(join(frontendSource, 'public'), join(frontendApp, 'public'), { recursive: true });
  const stagedNode = join(desktopDir, 'src-tauri/binaries', getPlatformAssets(target).node.destination);
  if (existsSync(stagedNode) && target === (() => { try { return detectHostTargetTriple(); } catch { return ''; } })()) {
    await smokeTestFrontend(stagedNode, frontendApp);
  }
  await mkdir(join(resourcesDir, 'runtime'), { recursive: true });
  await cp(join(desktopDir, 'runtime/desktop-launcher.mjs'), join(resourcesDir, 'runtime/desktop-launcher.mjs'));

  // Pack postgres, backend, frontend, and runtime into a single compressed archive so Tauri
  // bundles 2 files instead of 15,000+ loose files (smaller installer, faster builds, zero broken symlinks).
  const bundleArchive = join(resourcesDir, 'runtime-bundle.tar.gz');
  const bundleSha = join(resourcesDir, 'runtime-bundle.sha256');
  await rm(bundleArchive, { force: true });
  await rm(bundleSha, { force: true });
  await run('tar', ['-czf', bundleArchive, '-C', resourcesDir, 'postgres', 'backend', 'frontend', 'runtime']);
  const bundleHash = createHash('sha256');
  for await (const chunk of createReadStream(bundleArchive)) bundleHash.update(chunk);
  await writeFile(bundleSha, `${bundleHash.digest('hex')}  runtime-bundle.tar.gz\n`, 'utf8');
  for (const dirName of ['postgres', 'backend', 'frontend', 'runtime']) {
    await clearDirectory(join(resourcesDir, dirName), resourcesDir);
  }
  console.log(`Runtime bundle staged for ${target}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
