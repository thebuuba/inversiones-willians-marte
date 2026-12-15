import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const DEFAULT_STAGING_API_URL =
  'https://inversiones-willians-marte-api-staging.natanaelpena1202.workers.dev/api/v1';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(scriptDir, '..');

function resolveDefaultApiUrl() {
  try {
    const wranglerPath = path.join(frontendDir, 'wrangler.jsonc');
    const raw = readFileSync(wranglerPath, 'utf8');
    const match = /"INTERNAL_API_URL"\s*:\s*"([^"]+)"/.exec(raw);
    if (match?.[1]) return match[1].trim();
  } catch {
    // Fallback to known staging Worker API URL
  }
  return DEFAULT_STAGING_API_URL;
}

const apiUrl = process.env.NEXT_PUBLIC_API_URL?.trim() || resolveDefaultApiUrl();

const pnpmCmd = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
const result = spawnSync(pnpmCmd, ['exec', 'opennextjs-cloudflare', 'build'], {
  cwd: frontendDir,
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: {
    ...process.env,
    NEXT_PUBLIC_API_URL: apiUrl,
  },
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}

process.exit(result.status ?? 1);
