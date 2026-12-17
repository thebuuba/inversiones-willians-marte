import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const desktopDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function createIco(images) {
  const header = Buffer.alloc(6 + images.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, png }, index) => {
    const entry = 6 + index * 16;
    header[entry] = size === 256 ? 0 : size;
    header[entry + 1] = size === 256 ? 0 : size;
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(png.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...images.map(({ png }) => png)]);
}

export function createIcns(images) {
  const chunks = images.map(({ type, png }) => {
    const header = Buffer.alloc(8);
    header.write(type, 0, 4, 'ascii');
    header.writeUInt32BE(8 + png.length, 4);
    return Buffer.concat([header, png]);
  });
  const header = Buffer.alloc(8);
  header.write('icns', 0, 4, 'ascii');
  header.writeUInt32BE(8 + chunks.reduce((size, chunk) => size + chunk.length, 0), 4);
  return Buffer.concat([header, ...chunks]);
}

export async function main() {
  const backendRequire = createRequire(join(desktopDir, '../backend/package.json'));
  const sharp = backendRequire('sharp');
  const source = join(desktopDir, '../frontend/public/icons/icon-512.png');
  const destination = join(desktopDir, 'src-tauri/icons');
  await mkdir(destination, { recursive: true });
  const pngs = new Map();
  for (const [size, name] of [[32, '32x32.png'], [128, '128x128.png'], [256, '128x128@2x.png'], [512, 'icon.png']]) {
    const png = await sharp(source).resize(size, size).png().toBuffer();
    pngs.set(size, png);
    await writeFile(join(destination, name), png);
  }
  await writeFile(join(destination, 'icon.ico'), createIco([32, 128, 256].map((size) => ({ size, png: pngs.get(size) }))));
  await writeFile(join(destination, 'icon.icns'), createIcns([[128, 'ic07'], [256, 'ic08'], [512, 'ic09']].map(([size, type]) => ({ type, png: pngs.get(size) }))));
  console.log('Desktop icons generated');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
