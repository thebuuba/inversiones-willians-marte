import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const artifacts = {
  'windows-x86_64': 'Inversiones-Willians-Marte-Windows-x64.exe',
  'darwin-aarch64': 'Inversiones-Willians-Marte-macOS-Apple-Silicon.app.tar.gz',
  'darwin-x86_64': 'Inversiones-Willians-Marte-macOS-Intel.app.tar.gz',
};
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

export function buildLatestManifest({ version, tag, repo, notes = '', pubDate = new Date().toISOString(), assetsDir, requireAll = false }) {
  if (typeof version !== 'string' || !semver.test(version)) throw new Error('A valid semver version is required.');
  if (typeof tag !== 'string' || !tag.trim() || /[\s\x00-\x1f]/.test(tag)) throw new Error('A release tag is required.');
  if (typeof repo !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_.-]+$/.test(repo) || ['.', '..'].includes(repo.split('/')[1])) throw new Error('Repository must be owner/repository.');
  if (typeof assetsDir !== 'string' || !assetsDir || !statSync(assetsDir).isDirectory()) throw new Error('An assets directory is required.');
  if (typeof notes !== 'string') throw new Error('Release notes must be text.');
  if (typeof pubDate !== 'string' || !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(pubDate) || Number.isNaN(Date.parse(pubDate))) throw new Error('A valid RFC 3339 publication date is required.');

  const platforms = {};
  for (const [platform, filename] of Object.entries(artifacts)) {
    const artifact = join(assetsDir, filename);
    const signatureFile = `${artifact}.sig`;
    const hasArtifact = existsSync(artifact);
    const hasSignature = existsSync(signatureFile);
    if (!hasArtifact && !hasSignature) {
      if (requireAll) throw new Error(`Missing signed updater artifact for ${platform}: ${filename}`);
      continue;
    }
    if (!hasArtifact || !hasSignature) throw new Error(`Artifact and signature must both exist: ${filename}`);
    if (!statSync(artifact).isFile() || statSync(artifact).size === 0 || !statSync(signatureFile).isFile()) throw new Error(`Invalid updater artifact or signature: ${filename}`);
    const signature = readFileSync(signatureFile, 'utf8').trim();
    if (!signature) throw new Error(`Empty updater signature: ${filename}.sig`);
    platforms[platform] = {
      signature,
      url: `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}/${filename}`,
    };
  }
  if (Object.keys(platforms).length === 0) throw new Error('At least one signed updater platform is required.');
  return { version, notes: notes.trim(), pub_date: new Date(pubDate).toISOString(), platforms };
}

function main(argv) {
  const options = {};
  const names = { '--version': 'version', '--tag': 'tag', '--repo': 'repo', '--assets-dir': 'assetsDir', '--out': 'out', '--notes': 'notes' };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (flag === '--require-all') {
      if (options.requireAll) throw new Error(`Duplicate option: ${flag}`);
      options.requireAll = true;
      continue;
    }
    const name = names[flag];
    if (!name) throw new Error(`Unknown option: ${flag}`);
    if (Object.hasOwn(options, name)) throw new Error(`Duplicate option: ${flag}`);
    const value = argv[++index];
    if (value === undefined || value.startsWith('--')) throw new Error(`Missing value for ${flag}`);
    options[name] = value;
  }
  if (!options.out) throw new Error('--out is required.');
  const manifest = buildLatestManifest(options);
  writeFileSync(options.out, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(`Generated ${options.out} for ${Object.keys(manifest.platforms).join(', ')}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
