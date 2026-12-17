import test from 'node:test';
import assert from 'node:assert/strict';
import { NODE_VERSION, POSTGRES_VERSION, detectHostTargetTriple, getPlatformAssets, parseSha256, parseStageArgs } from './stage-runtime.mjs';
import { createIco, createIcns } from './generate-icons.mjs';

const triples = [
  ['x86_64-pc-windows-msvc', 'win32', 'x64', 'win-x64', 'zip', 'node.exe'],
  ['aarch64-apple-darwin', 'darwin', 'arm64', 'darwin-arm64', 'tar.gz', 'bin/node'],
  ['x86_64-apple-darwin', 'darwin', 'x64', 'darwin-x64', 'tar.gz', 'bin/node'],
];
for (const [triple, platform, arch, nodePlatform, extension, binary] of triples) {
  test(`resolves checksummed assets for ${triple}`, () => {
    assert.equal(detectHostTargetTriple(platform, arch), triple);
    const assets = getPlatformAssets(triple);
    assert.equal(assets.node.url, `https://nodejs.org/dist/v24.16.0/node-v24.16.0-${nodePlatform}.${extension}`);
    assert.equal(assets.node.checksumUrl, 'https://nodejs.org/dist/v24.16.0/SHASUMS256.txt');
    assert.equal(assets.node.binaryPath, `node-v24.16.0-${nodePlatform}/${binary}`);
    assert.equal(assets.node.destination, `iwm-node-${triple}${platform === 'win32' ? '.exe' : ''}`);
    assert.equal(assets.postgres.url, `https://github.com/theseus-rs/postgresql-binaries/releases/download/17.12.0/postgresql-17.12.0-${triple}.${extension}`);
    assert.equal(assets.postgres.checksumUrl, `${assets.postgres.url}.sha256`);
    assert.equal(parseStageArgs(['--target', triple]).target, triple);
  });
}

test('version defaults and overrides are explicit and safe', () => {
  assert.equal(NODE_VERSION, '24.16.0'); assert.equal(POSTGRES_VERSION, '17.12.0');
  const assets = getPlatformAssets(triples[0][0], { node: '24.17.0', postgres: '17.13.0' });
  assert.match(assets.node.url, /v24\.17\.0/); assert.match(assets.postgres.url, /17\.13\.0/);
  assert.throws(() => getPlatformAssets(triples[0][0], { node: '../bad' }), /Invalid runtime version/);
});

test('rejects unsupported platforms and triples', () => {
  for (const [platform, arch] of [['linux', 'x64'], ['win32', 'arm64'], ['darwin', 'riscv64']]) assert.throws(() => detectHostTargetTriple(platform, arch), /Unsupported host/);
  assert.throws(() => getPlatformAssets('x86_64-unknown-linux-gnu'), /Unsupported target/);
});

test('CLI defaults do not evaluate host detection, so target override works on Linux CI', () => {
  assert.deepEqual(parseStageArgs([]), { target: undefined, skipBuilds: false, skipDownloads: false });
  assert.deepEqual(parseStageArgs(['--skip-downloads', '--target', triples[1][0], '--skip-builds']), { target: triples[1][0], skipBuilds: true, skipDownloads: true });
  for (const argv of [['--target'], ['--target', '--skip-builds'], ['--target', 'invalid'], ['--unknown'], ['positional']]) assert.throws(() => parseStageArgs(argv));
});

test('SHA-256 parser selects exact filenames from Node manifests', () => {
  const hash = 'ab'.repeat(32);
  const other = 'cd'.repeat(32);
  assert.equal(parseSha256(`${other}  other.zip\r\n${hash}  node.zip\r\n`, 'node.zip'), hash);
  assert.equal(parseSha256(`${hash.toUpperCase()} *node.zip`, 'node.zip'), hash);
  assert.equal(parseSha256(`${hash}  ./node.zip`, 'node.zip'), hash);
  assert.throws(() => parseSha256(`${hash} node.zip.bad`, 'node.zip'), /No SHA-256/);
});

test('SHA-256 parser accepts Postgres raw and BSD checksums, rejects malformed input', () => {
  const hash = 'ef'.repeat(32);
  assert.equal(parseSha256(` ${hash}\n`, 'postgres.zip'), hash);
  assert.equal(parseSha256(`SHA256 (postgres.zip) = ${hash}`, 'postgres.zip'), hash);
  for (const data of ['', 'abcd', 'x'.repeat(64), `${hash} other.zip`, `SHA256 (other.zip) = ${hash}`]) assert.throws(() => parseSha256(data, 'postgres.zip'), /No SHA-256/);
});

test('ICO offsets and sizes preserve each embedded PNG, including the 256px sentinel', () => {
  const images = [32, 128, 256].map((size) => ({ size, png: Buffer.from(`PNG-${size}`) }));
  const ico = createIco(images);
  assert.equal(ico.readUInt16LE(0), 0); assert.equal(ico.readUInt16LE(2), 1); assert.equal(ico.readUInt16LE(4), 3);
  let offset = 54;
  for (const [index, image] of images.entries()) {
    const entry = 6 + index * 16;
    assert.equal(ico[entry], image.size % 256); assert.equal(ico[entry + 1], image.size % 256);
    assert.equal(ico.readUInt16LE(entry + 6), 32);
    assert.equal(ico.readUInt32LE(entry + 8), image.png.length);
    assert.equal(ico.readUInt32LE(entry + 12), offset);
    assert.deepEqual(ico.subarray(offset, offset + image.png.length), image.png);
    offset += image.png.length;
  }
  assert.equal(offset, ico.length);
});

test('ICNS uses big-endian container and chunk lengths with Apple PNG type identifiers', () => {
  const images = ['ic07', 'ic08', 'ic09'].map((type) => ({ type, png: Buffer.from(type + '-PNG') }));
  const icns = createIcns(images);
  assert.equal(icns.toString('ascii', 0, 4), 'icns'); assert.equal(icns.readUInt32BE(4), icns.length);
  let offset = 8;
  for (const image of images) {
    assert.equal(icns.toString('ascii', offset, offset + 4), image.type);
    assert.equal(icns.readUInt32BE(offset + 4), image.png.length + 8);
    assert.deepEqual(icns.subarray(offset + 8, offset + 8 + image.png.length), image.png);
    offset += 8 + image.png.length;
  }
  assert.equal(offset, icns.length);
});
