import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const desktopDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Apple macOS Big Sur / Sonoma / Sequoia HIG app icon grid:
// 824x824 squircle centered inside a 1024x1024 transparent canvas (100px padding per side).
export const MACOS_ICON_CANVAS = 1024;
export const MACOS_ICON_BODY = 824;
export const MACOS_ICON_PADDING = (MACOS_ICON_CANVAS - MACOS_ICON_BODY) / 2;
export const MACOS_ICON_RADIUS = 185;

export function buildMacOsIconSvg(sourceSvg) {
  const innerMatch = /<svg[^>]*>([\s\S]*?)<\/svg>/i.exec(sourceSvg);
  if (!innerMatch) {
    throw new Error('Invalid source SVG for desktop icon generation');
  }
  const scale = MACOS_ICON_BODY / 512;
  const inner = innerMatch[1].trim();
  return `<svg width="${MACOS_ICON_CANVAS}" height="${MACOS_ICON_CANVAS}" viewBox="0 0 ${MACOS_ICON_CANVAS} ${MACOS_ICON_CANVAS}" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <clipPath id="macos-squircle">
      <rect x="${MACOS_ICON_PADDING}" y="${MACOS_ICON_PADDING}" width="${MACOS_ICON_BODY}" height="${MACOS_ICON_BODY}" rx="${MACOS_ICON_RADIUS}" />
    </clipPath>
    <filter id="macos-dock-shadow" x="40" y="40" width="944" height="960" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
      <feDropShadow dx="0" dy="12" stdDeviation="16" flood-color="#000000" flood-opacity="0.22" />
    </filter>
  </defs>
  <g filter="url(#macos-dock-shadow)">
    <g clip-path="url(#macos-squircle)">
      <g transform="translate(${MACOS_ICON_PADDING} ${MACOS_ICON_PADDING}) scale(${scale})">
        ${inner}
      </g>
    </g>
    <rect x="${MACOS_ICON_PADDING + 1}" y="${MACOS_ICON_PADDING + 1}" width="${MACOS_ICON_BODY - 2}" height="${MACOS_ICON_BODY - 2}" rx="${MACOS_ICON_RADIUS - 1}" stroke="white" stroke-opacity="0.16" stroke-width="2" />
  </g>
</svg>
`;
}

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
  const sourceSvgPath = join(desktopDir, '../frontend/public/icons/icon.svg');
  const sourceSvg = await readFile(sourceSvgPath, 'utf8');
  const macOsSvgBuffer = Buffer.from(buildMacOsIconSvg(sourceSvg), 'utf8');
  const fullBleedSvgBuffer = Buffer.from(sourceSvg, 'utf8');
  const destination = join(desktopDir, 'src-tauri/icons');
  await mkdir(destination, { recursive: true });

  const macPngs = new Map();
  for (const [size, name] of [
    [32, '32x32.png'],
    [128, '128x128.png'],
    [256, '128x128@2x.png'],
    [512, 'icon.png'],
    [1024, null],
  ]) {
    const png = await sharp(macOsSvgBuffer, { density: 288 })
      .resize(size, size)
      .png()
      .toBuffer();
    macPngs.set(size, png);
    if (name) {
      await writeFile(join(destination, name), png);
    }
  }

  const winPngs = [];
  for (const size of [32, 128, 256]) {
    const png = await sharp(fullBleedSvgBuffer, { density: 288 })
      .resize(size, size)
      .png()
      .toBuffer();
    winPngs.push({ size, png });
  }

  await writeFile(join(destination, 'icon.ico'), createIco(winPngs));
  await writeFile(
    join(destination, 'icon.icns'),
    createIcns(
      [
        [128, 'ic07'],
        [256, 'ic08'],
        [512, 'ic09'],
        [1024, 'ic10'],
      ].map(([size, type]) => ({ type, png: macPngs.get(size) })),
    ),
  );
  console.log('Desktop icons generated');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
