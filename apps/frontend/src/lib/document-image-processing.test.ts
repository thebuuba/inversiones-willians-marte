import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeHomography,
  computePerspectiveOutputSize,
  detectDocumentCropBox,
  detectDocumentQuad,
  warpPerspectivePixels,
  type DocumentQuad,
} from './document-image-processing.ts';

function image(width: number, height: number, color: [number, number, number]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let offset = 0; offset < data.length; offset += 4) {
    data[offset] = color[0];
    data[offset + 1] = color[1];
    data[offset + 2] = color[2];
    data[offset + 3] = 255;
  }
  return { data, width, height };
}

function drawRect(
  target: ReturnType<typeof image>,
  rect: { left: number; top: number; width: number; height: number },
  color: [number, number, number],
) {
  for (let y = rect.top; y < rect.top + rect.height; y += 1) {
    for (let x = rect.left; x < rect.left + rect.width; x += 1) {
      const offset = (y * target.width + x) * 4;
      target.data[offset] = color[0];
      target.data[offset + 1] = color[1];
      target.data[offset + 2] = color[2];
    }
  }
}

function pointInConvexQuad(px: number, py: number, quad: DocumentQuad): boolean {
  const pts = [quad.topLeft, quad.topRight, quad.bottomRight, quad.bottomLeft];
  for (let i = 0; i < 4; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % 4];
    const cross = (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x);
    if (cross < 0) return false;
  }
  return true;
}

function drawQuad(
  target: ReturnType<typeof image>,
  quad: DocumentQuad,
  color: [number, number, number],
) {
  for (let y = 0; y < target.height; y += 1) {
    for (let x = 0; x < target.width; x += 1) {
      if (!pointInConvexQuad(x, y, quad)) continue;
      const offset = (y * target.width + x) * 4;
      target.data[offset] = color[0];
      target.data[offset + 1] = color[1];
      target.data[offset + 2] = color[2];
    }
  }
}

test('detects a document area in browser pixel data', () => {
  const target = image(240, 160, [42, 47, 43]);
  drawRect(target, { left: 54, top: 36, width: 130, height: 76 }, [238, 238, 230]);
  const crop = detectDocumentCropBox(target);

  assert.ok(crop);
  assert.ok(crop.left >= 45 && crop.left <= 60);
  assert.ok(crop.top >= 27 && crop.top <= 42);
  assert.ok(crop.width >= 125);
  assert.ok(crop.height >= 70);
});

test('does not crop a uniform image', () => {
  assert.equal(detectDocumentCropBox(image(240, 160, [240, 240, 238])), null);
});

test('detects a tilted perspective trapezoid document quad', () => {
  const target = image(320, 240, [48, 40, 34]);
  const expected: DocumentQuad = {
    topLeft: { x: 82, y: 42 },
    topRight: { x: 238, y: 54 },
    bottomRight: { x: 266, y: 196 },
    bottomLeft: { x: 54, y: 186 },
  };
  drawQuad(target, expected, [232, 230, 224]);

  const detected = detectDocumentQuad(target);
  assert.ok(detected);

  const tol = 8;
  assert.ok(Math.abs(detected.topLeft.x - expected.topLeft.x) <= tol);
  assert.ok(Math.abs(detected.topLeft.y - expected.topLeft.y) <= tol);
  assert.ok(Math.abs(detected.topRight.x - expected.topRight.x) <= tol);
  assert.ok(Math.abs(detected.topRight.y - expected.topRight.y) <= tol);
  assert.ok(Math.abs(detected.bottomRight.x - expected.bottomRight.x) <= tol);
  assert.ok(Math.abs(detected.bottomRight.y - expected.bottomRight.y) <= tol);
  assert.ok(Math.abs(detected.bottomLeft.x - expected.bottomLeft.x) <= tol);
  assert.ok(Math.abs(detected.bottomLeft.y - expected.bottomLeft.y) <= tol);
});

test('computes homography and warps a tilted document into a clean flat rectangle', () => {
  const source = image(320, 240, [26, 28, 36]);
  const quad: DocumentQuad = {
    topLeft: { x: 80, y: 40 },
    topRight: { x: 240, y: 50 },
    bottomRight: { x: 268, y: 198 },
    bottomLeft: { x: 52, y: 188 },
  };
  drawQuad(source, quad, [215, 214, 210]);

  const size = computePerspectiveOutputSize(quad, 1800);
  assert.ok(size.width > 120 && size.height > 100);

  const h = computeHomography(size.width, size.height, quad);
  assert.ok(h);
  assert.equal(h.length, 9);

  // Verify corner mapping precision.
  const mapPoint = (u: number, v: number) => {
    const denom = h[6] * u + h[7] * v + h[8];
    return { x: (h[0] * u + h[1] * v + h[2]) / denom, y: (h[3] * u + h[4] * v + h[5]) / denom };
  };
  const tl = mapPoint(0, 0);
  const br = mapPoint(size.width - 1, size.height - 1);
  assert.ok(Math.abs(tl.x - quad.topLeft.x) < 0.01);
  assert.ok(Math.abs(tl.y - quad.topLeft.y) < 0.01);
  assert.ok(Math.abs(br.x - quad.bottomRight.x) < 0.01);
  assert.ok(Math.abs(br.y - quad.bottomRight.y) < 0.01);

  const warped = warpPerspectivePixels(source, quad, size.width, size.height);
  assert.ok(warped);
  assert.equal(warped.width, size.width);
  assert.equal(warped.height, size.height);

  // Interior pixels should be bright document paper, not dark table background.
  const samplePoints = [
    [Math.round(size.width * 0.1), Math.round(size.height * 0.1)],
    [Math.round(size.width * 0.9), Math.round(size.height * 0.1)],
    [Math.round(size.width * 0.5), Math.round(size.height * 0.5)],
    [Math.round(size.width * 0.1), Math.round(size.height * 0.9)],
    [Math.round(size.width * 0.9), Math.round(size.height * 0.9)],
  ];
  for (const [x, y] of samplePoints) {
    const offset = (y * warped.width + x) * 4;
    const r = warped.data[offset];
    const g = warped.data[offset + 1];
    const b = warped.data[offset + 2];
    assert.ok(r > 195 && g > 195 && b > 195, `Expected bright paper at (${x},${y}), got ${r},${g},${b}`);
  }
});

test('rejects uniform and low-contrast images in quad detection', () => {
  assert.equal(detectDocumentQuad(image(300, 200, [242, 242, 238])), null);

  const lowContrast = image(300, 200, [180, 180, 180]);
  drawRect(lowContrast, { left: 60, top: 40, width: 180, height: 120 }, [192, 192, 192]);
  assert.equal(detectDocumentQuad(lowContrast), null);
});
