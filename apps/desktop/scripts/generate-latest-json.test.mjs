import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { buildLatestManifest } from './generate-latest-json.mjs';

const files = [
  'Inversiones-Willians-Marte-Windows-x64.exe',
  'Inversiones-Willians-Marte-macOS-Apple-Silicon.app.tar.gz',
  'Inversiones-Willians-Marte-macOS-Intel.app.tar.gz',
];
const script = fileURLToPath(new URL('./generate-latest-json.mjs', import.meta.url));
function fixture(t, names = files) {
  const assetsDir = mkdtempSync(join(tmpdir(), 'iwm-latest-'));
  t.after(() => rmSync(assetsDir, { recursive: true, force: true }));
  for (const filename of names) {
    writeFileSync(join(assetsDir, filename), 'installer');
    writeFileSync(join(assetsDir, `${filename}.sig`), '  signed-artifact\r\n');
  }
  return { version: '0.1.7', tag: 'desktop-v0.1.7', repo: 'thebuuba/inversiones-willians-marte', notes: ' Release notes \n', pubDate: '2026-12-20T12:00:00Z', assetsDir };
}

test('builds all three Tauri v2 platforms with exact updater names and trimmed signatures', (t) => {
  const options = fixture(t);
  const manifest = buildLatestManifest({ ...options, requireAll: true });
  assert.deepEqual(Object.keys(manifest.platforms), ['windows-x86_64', 'darwin-aarch64', 'darwin-x86_64']);
  assert.equal(manifest.version, '0.1.7');
  assert.equal(manifest.notes, 'Release notes');
  assert.equal(manifest.pub_date, '2026-12-20T12:00:00.000Z');
  Object.values(manifest.platforms).forEach((platform, index) => {
    assert.equal(platform.signature, 'signed-artifact');
    assert.equal(platform.url, `https://github.com/${options.repo}/releases/download/${options.tag}/${files[index]}`);
  });
});

test('allows a partial release unless all platforms are required', (t) => {
  const options = fixture(t, [files[1]]);
  assert.deepEqual(Object.keys(buildLatestManifest(options).platforms), ['darwin-aarch64']);
  assert.throws(() => buildLatestManifest({ ...options, requireAll: true }), /Missing signed updater artifact/);
});

test('rejects an empty release directory', (t) => {
  assert.throws(() => buildLatestManifest(fixture(t, [])), /At least one signed updater platform/);
});

test('rejects either half of a missing artifact/signature pair even with other valid platforms', (t) => {
  const options = fixture(t);
  rmSync(join(options.assetsDir, `${files[0]}.sig`));
  assert.throws(() => buildLatestManifest(options), /must both exist/);
  writeFileSync(join(options.assetsDir, `${files[0]}.sig`), 'signature');
  rmSync(join(options.assetsDir, files[0]));
  assert.throws(() => buildLatestManifest(options), /must both exist/);
});

test('rejects empty signature and empty updater binary', (t) => {
  const options = fixture(t);
  writeFileSync(join(options.assetsDir, `${files[0]}.sig`), ' \r\n');
  assert.throws(() => buildLatestManifest(options), /Empty updater signature/);
  writeFileSync(join(options.assetsDir, `${files[0]}.sig`), 'signature');
  writeFileSync(join(options.assetsDir, files[0]), '');
  assert.throws(() => buildLatestManifest(options), /Invalid updater artifact/);
});

test('validates release metadata and supports semver prereleases and URL-encoded tags', (t) => {
  const options = fixture(t);
  for (const version of ['', 'v1.2.3', '01.2.3', '1.2', '1.2.3-01']) assert.throws(() => buildLatestManifest({ ...options, version }), /semver/);
  for (const repo of ['', '../repo', 'owner/repo/other', 'owner/repo?x']) assert.throws(() => buildLatestManifest({ ...options, repo }), /Repository/);
  for (const tag of ['', ' ', 'tag\nvalue']) assert.throws(() => buildLatestManifest({ ...options, tag }), /release tag/);
  for (const pubDate of ['bad', '2026-12-20', '2026-12-20T12:00:00']) assert.throws(() => buildLatestManifest({ ...options, pubDate }), /publication date/);
  assert.throws(() => buildLatestManifest({ ...options, notes: 123 }), /notes must be text/);
  const manifest = buildLatestManifest({ ...options, version: '1.2.3-beta.1+build.2', tag: 'desktop/v1.2.3-beta.1' });
  assert.match(manifest.platforms['windows-x86_64'].url, /desktop%2Fv1\.2\.3-beta\.1/);
});

test('CLI writes a complete manifest including supplied notes', (t) => {
  const options = fixture(t);
  const out = join(options.assetsDir, 'latest.json');
  const result = spawnSync(process.execPath, [script, '--version', options.version, '--tag', options.tag, '--repo', options.repo, '--assets-dir', options.assetsDir, '--out', out, '--notes', 'First line\nSecond line', '--require-all'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const manifest = JSON.parse(readFileSync(out, 'utf8'));
  assert.equal(manifest.notes, 'First line\nSecond line');
  assert.equal(Object.keys(manifest.platforms).length, 3);
  assert.ok(!Number.isNaN(Date.parse(manifest.pub_date)));
});

test('CLI rejects missing, duplicate, and unknown options and incomplete releases', (t) => {
  const options = fixture(t, [files[0]]);
  for (const args of [[], ['--unknown'], ['--out'], ['--out', '--require-all'], ['--out', 'a', '--out', 'b'], ['--require-all', '--require-all']]) {
    const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.ok(result.stderr.trim());
  }
  const out = join(options.assetsDir, 'latest.json');
  const result = spawnSync(process.execPath, [script, '--version', options.version, '--tag', options.tag, '--repo', options.repo, '--assets-dir', options.assetsDir, '--out', out, '--require-all'], { encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Missing signed updater artifact/);
});
