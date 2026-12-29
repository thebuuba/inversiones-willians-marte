import { compressImage, createCompressedImageFile } from './compress-image';

export interface DocumentCropBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface DocumentQuad {
  topLeft: Point2D;
  topRight: Point2D;
  bottomRight: Point2D;
  bottomLeft: Point2D;
}

interface PixelImage {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

interface BackgroundStats {
  color: Rgb;
  luminance: number;
  colorSpread: number;
  lumaSpread: number;
}

export function detectDocumentCropBox(image: PixelImage): DocumentCropBox | null {
  const background = estimateBackground(image);
  const threshold = 55;
  const step = Math.max(1, Math.floor(Math.min(image.width, image.height) / 260));
  let minX = image.width;
  let minY = image.height;
  let maxX = -1;
  let maxY = -1;
  let matches = 0;

  for (let y = 0; y < image.height; y += step) {
    for (let x = 0; x < image.width; x += step) {
      const pixel = readPixel(image, x, y);
      const distance = colorDistance(pixel, background);
      const brightnessDelta = brightness(pixel) - brightness(background);
      if (distance < threshold && brightnessDelta < 45) continue;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
      matches += 1;
    }
  }

  if (matches === 0 || maxX < minX || maxY < minY) return null;
  const sampledPixels = Math.ceil(image.width / step) * Math.ceil(image.height / step);
  const width = maxX - minX + 1;
  const height = maxY - minY + 1;
  const areaRatio = (width * height) / (image.width * image.height);
  if (matches / sampledPixels < 0.05 || areaRatio < 0.12 || areaRatio > 0.96) return null;

  const margin = Math.round(Math.min(image.width, image.height) * 0.025);
  const left = clamp(minX - margin, 0, image.width - 1);
  const top = clamp(minY - margin, 0, image.height - 1);
  const right = clamp(maxX + margin, left + 1, image.width);
  const bottom = clamp(maxY + margin, top + 1, image.height);
  return { left, top, width: right - left, height: bottom - top };
}

export function detectDocumentQuad(image: PixelImage): DocumentQuad | null {
  if (image.width < 24 || image.height < 24) return null;

  const bg = estimateRobustBackground(image);
  const colorThreshold = clamp(42 + bg.colorSpread * 1.35, 38, 76);
  const lumaThreshold = clamp(32 + bg.lumaSpread * 1.15, 28, 62);
  const step = Math.max(1, Math.floor(Math.min(image.width, image.height) / 220));
  const gw = Math.ceil(image.width / step);
  const gh = Math.ceil(image.height / step);
  const rawMask = new Uint8Array(gw * gh);

  let rawMatches = 0;
  for (let gy = 0; gy < gh; gy += 1) {
    const y = Math.min(image.height - 1, gy * step);
    for (let gx = 0; gx < gw; gx += 1) {
      const x = Math.min(image.width - 1, gx * step);
      const pixel = readPixel(image, x, y);
      const dist = colorDistance(pixel, bg.color);
      const lumaDelta = Math.abs(brightness(pixel) - bg.luminance);
      if (dist >= colorThreshold || lumaDelta >= lumaThreshold) {
        rawMask[gy * gw + gx] = 1;
        rawMatches += 1;
      }
    }
  }

  const totalCells = gw * gh;
  if (rawMatches / totalCells < 0.06) return null;

  // Morphological outlier filtering: discard isolated noisy pixels.
  const cleanMask = new Uint8Array(totalCells);
  for (let gy = 0; gy < gh; gy += 1) {
    for (let gx = 0; gx < gw; gx += 1) {
      const idx = gy * gw + gx;
      if (rawMask[idx] === 0) continue;
      let neighbors = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        const ny = gy + dy;
        if (ny < 0 || ny >= gh) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          const nx = gx + dx;
          if (nx < 0 || nx >= gw) continue;
          if (rawMask[ny * gw + nx] === 1) neighbors += 1;
        }
      }
      if (neighbors >= 2) cleanMask[idx] = 1;
    }
  }

  // Keep only the largest 4-connected component so desk clutter doesn't pull corners.
  const visited = new Uint8Array(totalCells);
  let bestLabelCells: number[] = [];
  const queue = new Int32Array(totalCells);

  for (let i = 0; i < totalCells; i += 1) {
    if (cleanMask[i] === 0 || visited[i] === 1) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    visited[i] = 1;
    const cells: number[] = [];

    while (head < tail) {
      const current = queue[head++];
      cells.push(current);
      const cy = Math.floor(current / gw);
      const cx = current - cy * gw;

      if (cx > 0) {
        const next = current - 1;
        if (cleanMask[next] === 1 && visited[next] === 0) {
          visited[next] = 1;
          queue[tail++] = next;
        }
      }
      if (cx + 1 < gw) {
        const next = current + 1;
        if (cleanMask[next] === 1 && visited[next] === 0) {
          visited[next] = 1;
          queue[tail++] = next;
        }
      }
      if (cy > 0) {
        const next = current - gw;
        if (cleanMask[next] === 1 && visited[next] === 0) {
          visited[next] = 1;
          queue[tail++] = next;
        }
      }
      if (cy + 1 < gh) {
        const next = current + gw;
        if (cleanMask[next] === 1 && visited[next] === 0) {
          visited[next] = 1;
          queue[tail++] = next;
        }
      }
    }

    if (cells.length > bestLabelCells.length) {
      bestLabelCells = cells;
    }
  }

  const componentAreaRatio = bestLabelCells.length / totalCells;
  if (bestLabelCells.length < 16 || componentAreaRatio < 0.08 || componentAreaRatio > 0.96) {
    return null;
  }

  const componentMask = new Uint8Array(totalCells);
  for (let i = 0; i < bestLabelCells.length; i += 1) {
    componentMask[bestLabelCells[i]] = 1;
  }

  // Extract boundary points of the dominant document component.
  const boundary: Point2D[] = [];
  for (let i = 0; i < bestLabelCells.length; i += 1) {
    const idx = bestLabelCells[i];
    const gy = Math.floor(idx / gw);
    const gx = idx - gy * gw;
    const isBorder =
      gx === 0 ||
      gy === 0 ||
      gx === gw - 1 ||
      gy === gh - 1 ||
      componentMask[idx - 1] === 0 ||
      componentMask[idx + 1] === 0 ||
      componentMask[idx - gw] === 0 ||
      componentMask[idx + gw] === 0;
    if (isBorder) {
      boundary.push({
        x: Math.min(image.width - 1, gx * step),
        y: Math.min(image.height - 1, gy * step),
      });
    }
  }

  if (boundary.length < 8) return null;

  // Robust inlier filtering for extreme corners (min/max x+y and x-y).
  const bySum = [...boundary].sort((a, b) => a.x + a.y - (b.x + b.y));
  const byDiff = [...boundary].sort((a, b) => a.x - a.y - (b.x - b.y));
  const clusterSize = clamp(Math.round(boundary.length * 0.004), 1, 5);
  const skip = boundary.length > 80 ? 1 : 0;

  const quad: DocumentQuad = {
    topLeft: averagePoints(bySum.slice(skip, skip + clusterSize)),
    bottomRight: averagePoints(
      bySum.slice(Math.max(0, bySum.length - skip - clusterSize), bySum.length - skip),
    ),
    topRight: averagePoints(
      byDiff.slice(Math.max(0, byDiff.length - skip - clusterSize), byDiff.length - skip),
    ),
    bottomLeft: averagePoints(byDiff.slice(skip, skip + clusterSize)),
  };

  if (!isValidDocumentQuad(quad, image.width, image.height, bestLabelCells.length * step * step)) {
    return null;
  }

  return quad;
}

function averagePoints(points: Point2D[]): Point2D {
  if (points.length === 0) return { x: 0, y: 0 };
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < points.length; i += 1) {
    sx += points[i].x;
    sy += points[i].y;
  }
  return { x: sx / points.length, y: sy / points.length };
}

function cross(o: Point2D, a: Point2D, b: Point2D): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

function distanceBetween(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function quadArea(quad: DocumentQuad): number {
  const pts = [quad.topLeft, quad.topRight, quad.bottomRight, quad.bottomLeft];
  let sum = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) * 0.5;
}

function isValidDocumentQuad(
  quad: DocumentQuad,
  imageWidth: number,
  imageHeight: number,
  componentApproxArea: number,
): boolean {
  const pts = [quad.topLeft, quad.topRight, quad.bottomRight, quad.bottomLeft];

  // Must be strictly convex in clockwise image coordinates (y downwards => positive cross).
  let sign = 0;
  for (let i = 0; i < 4; i += 1) {
    const c = cross(pts[i], pts[(i + 1) % 4], pts[(i + 2) % 4]);
    if (Math.abs(c) < 1e-3) return false;
    const currentSign = c > 0 ? 1 : -1;
    if (sign === 0) sign = currentSign;
    else if (sign !== currentSign) return false;
  }

  const area = quadArea(quad);
  const frameArea = imageWidth * imageHeight;
  const areaRatio = area / frameArea;
  if (areaRatio < 0.1 || areaRatio > 0.96) return false;

  // Guard against L-shapes or irregular blobs masquerading as a rectangle.
  if (componentApproxArea / area < 0.55) return false;

  const topWidth = distanceBetween(quad.topLeft, quad.topRight);
  const bottomWidth = distanceBetween(quad.bottomLeft, quad.bottomRight);
  const leftHeight = distanceBetween(quad.topLeft, quad.bottomLeft);
  const rightHeight = distanceBetween(quad.topRight, quad.bottomRight);

  const minEdge = Math.min(imageWidth, imageHeight) * 0.12;
  if (
    topWidth < minEdge ||
    bottomWidth < minEdge ||
    leftHeight < minEdge ||
    rightHeight < minEdge
  ) {
    return false;
  }

  const widthBalance = Math.min(topWidth, bottomWidth) / Math.max(topWidth, bottomWidth);
  const heightBalance = Math.min(leftHeight, rightHeight) / Math.max(leftHeight, rightHeight);
  if (widthBalance < 0.35 || heightBalance < 0.35) return false;

  const avgWidth = (topWidth + bottomWidth) * 0.5;
  const avgHeight = (leftHeight + rightHeight) * 0.5;
  const aspect = avgWidth / avgHeight;
  if (aspect < 0.35 || aspect > 3.2) return false;

  return true;
}

export function computePerspectiveOutputSize(
  quad: DocumentQuad,
  maxDimension = 1800,
): { width: number; height: number } {
  const topWidth = distanceBetween(quad.topLeft, quad.topRight);
  const bottomWidth = distanceBetween(quad.bottomLeft, quad.bottomRight);
  const leftHeight = distanceBetween(quad.topLeft, quad.bottomLeft);
  const rightHeight = distanceBetween(quad.topRight, quad.bottomRight);

  const rawWidth = Math.max(1, (topWidth + bottomWidth) * 0.5);
  const rawHeight = Math.max(1, (leftHeight + rightHeight) * 0.5);
  const scale = Math.min(1, maxDimension / Math.max(rawWidth, rawHeight));

  return {
    width: Math.max(1, Math.round(rawWidth * scale)),
    height: Math.max(1, Math.round(rawHeight * scale)),
  };
}

/**
 * Solves the 8x8 linear system for the projective homography mapping
 * destination flat rectangle `(0, 0) - (dstWidth - 1, dstHeight - 1)`
 * into the source `quad` corners.
 */
export function computeHomography(
  dstWidth: number,
  dstHeight: number,
  quad: DocumentQuad,
): number[] | null {
  if (dstWidth < 2 || dstHeight < 2) return null;

  const maxU = dstWidth - 1;
  const maxV = dstHeight - 1;
  const correspondences: Array<[number, number, number, number]> = [
    [0, 0, quad.topLeft.x, quad.topLeft.y],
    [maxU, 0, quad.topRight.x, quad.topRight.y],
    [maxU, maxV, quad.bottomRight.x, quad.bottomRight.y],
    [0, maxV, quad.bottomLeft.x, quad.bottomLeft.y],
  ];

  // Build augmented matrix 8x9.
  const matrix: number[][] = [];
  for (const [u, v, x, y] of correspondences) {
    matrix.push([u, v, 1, 0, 0, 0, -u * x, -v * x, x]);
    matrix.push([0, 0, 0, u, v, 1, -u * y, -v * y, y]);
  }

  // Gaussian elimination with partial pivoting.
  const n = 8;
  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    let maxAbs = Math.abs(matrix[col][col]);
    for (let row = col + 1; row < n; row += 1) {
      const value = Math.abs(matrix[row][col]);
      if (value > maxAbs) {
        maxAbs = value;
        pivotRow = row;
      }
    }
    if (maxAbs < 1e-10) return null;
    if (pivotRow !== col) {
      const tmp = matrix[col];
      matrix[col] = matrix[pivotRow];
      matrix[pivotRow] = tmp;
    }

    const pivot = matrix[col][col];
    for (let k = col; k <= n; k += 1) {
      matrix[col][k] /= pivot;
    }

    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = matrix[row][col];
      if (factor === 0) continue;
      for (let k = col; k <= n; k += 1) {
        matrix[row][k] -= factor * matrix[col][k];
      }
    }
  }

  const h = matrix.map((row) => row[n]);
  h.push(1);
  if (h.some((value) => !Number.isFinite(value))) return null;
  return h;
}

export function warpPerspectivePixels(
  source: PixelImage,
  quad: DocumentQuad,
  targetWidth: number,
  targetHeight: number,
): PixelImage | null {
  if (targetWidth < 2 || targetHeight < 2 || source.width < 2 || source.height < 2) {
    return null;
  }

  const h = computeHomography(targetWidth, targetHeight, quad);
  if (!h) return null;

  const outData = new Uint8ClampedArray(targetWidth * targetHeight * 4);
  const maxX = source.width - 1;
  const maxY = source.height - 1;
  const srcData = source.data;
  const srcWidth = source.width;

  for (let dy = 0; dy < targetHeight; dy += 1) {
    for (let dx = 0; dx < targetWidth; dx += 1) {
      const denom = h[6] * dx + h[7] * dy + h[8];
      if (Math.abs(denom) < 1e-7) continue;

      const sx = clamp((h[0] * dx + h[1] * dy + h[2]) / denom, 0, maxX);
      const sy = clamp((h[3] * dx + h[4] * dy + h[5]) / denom, 0, maxY);

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const x1 = Math.min(x0 + 1, maxX);
      const y1 = Math.min(y0 + 1, maxY);
      const fx = sx - x0;
      const fy = sy - y0;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const o00 = (y0 * srcWidth + x0) * 4;
      const o10 = (y0 * srcWidth + x1) * 4;
      const o01 = (y1 * srcWidth + x0) * 4;
      const o11 = (y1 * srcWidth + x1) * 4;
      const dstOffset = (dy * targetWidth + dx) * 4;

      outData[dstOffset] =
        srcData[o00] * w00 + srcData[o10] * w10 + srcData[o01] * w01 + srcData[o11] * w11;
      outData[dstOffset + 1] =
        srcData[o00 + 1] * w00 +
        srcData[o10 + 1] * w10 +
        srcData[o01 + 1] * w01 +
        srcData[o11 + 1] * w11;
      outData[dstOffset + 2] =
        srcData[o00 + 2] * w00 +
        srcData[o10 + 2] * w10 +
        srcData[o01 + 2] * w01 +
        srcData[o11 + 2] * w11;
      outData[dstOffset + 3] = 255;
    }
  }

  const warped: PixelImage = { data: outData, width: targetWidth, height: targetHeight };
  enhanceDocumentScanPixels(warped);
  return warped;
}

/**
 * Gentle scan clarity normalization: lifts dim shadows and brightens paper
 * toward clean white while preserving natural color fidelity for photo IDs.
 */
function enhanceDocumentScanPixels(image: PixelImage): void {
  const { data, width, height } = image;
  const totalPixels = width * height;
  if (totalPixels === 0) return;

  const sampleStep = Math.max(1, Math.floor(totalPixels / 12000));
  const histogram = new Uint32Array(256);
  let samples = 0;

  for (let i = 0; i < totalPixels; i += sampleStep) {
    const offset = i * 4;
    const luma = Math.round(
      data[offset] * 0.299 + data[offset + 1] * 0.587 + data[offset + 2] * 0.114,
    );
    histogram[clamp(luma, 0, 255)] += 1;
    samples += 1;
  }

  if (samples === 0) return;

  const pLow = percentileFromHistogram(histogram, samples, 0.02);
  const pHigh = percentileFromHistogram(histogram, samples, 0.96);
  const dynamicRange = pHigh - pLow;

  // Skip images that are nearly uniform or already cleanly exposed.
  if (dynamicRange < 30 || (pHigh >= 246 && pLow <= 24)) return;

  // Soft black/white points blended so cédula portraits and stamps remain natural.
  const blackFloor = Math.min(pLow * 0.45, 22);
  const targetWhite = pHigh >= 150 ? Math.min(250, pHigh + (250 - pHigh) * 0.58) : pHigh;
  const stretchRange = Math.max(40, targetWhite - blackFloor);
  const gain = pHigh >= 150 ? clamp(248 / Math.max(pHigh, 150), 1, 1.38) : 1;
  const blendedGain = 1 + (gain - 1) * 0.5;
  const blend = 0.62;

  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v += 1) {
    const stretched = clamp(((v - blackFloor) / stretchRange) * 255, 0, 255);
    // Gentle midtone lift for dim paper shadows.
    const lifted = Math.pow(stretched / 255, 0.94) * 255 * blendedGain;
    lut[v] = clamp(Math.round(v * (1 - blend) + clamp(lifted, 0, 255) * blend), 0, 255);
  }

  for (let offset = 0; offset < data.length; offset += 4) {
    data[offset] = lut[data[offset]];
    data[offset + 1] = lut[data[offset + 1]];
    data[offset + 2] = lut[data[offset + 2]];
  }
}

function percentileFromHistogram(
  histogram: Uint32Array,
  total: number,
  ratio: number,
): number {
  const target = total * ratio;
  let cumulative = 0;
  for (let i = 0; i < 256; i += 1) {
    cumulative += histogram[i];
    if (cumulative >= target) return i;
  }
  return 255;
}

function estimateBackground(image: PixelImage): Rgb {
  const sampleSize = Math.max(6, Math.floor(Math.min(image.width, image.height) * 0.08));
  const samples: Rgb[] = [];
  const corners = [
    { left: 0, top: 0 },
    { left: image.width - sampleSize, top: 0 },
    { left: 0, top: image.height - sampleSize },
    { left: image.width - sampleSize, top: image.height - sampleSize },
  ];
  for (const corner of corners) {
    for (let y = corner.top; y < corner.top + sampleSize; y += 2) {
      for (let x = corner.left; x < corner.left + sampleSize; x += 2) {
        samples.push(readPixel(image, x, y));
      }
    }
  }
  const total = samples.reduce(
    (sum, sample) => ({ r: sum.r + sample.r, g: sum.g + sample.g, b: sum.b + sample.b }),
    { r: 0, g: 0, b: 0 },
  );
  return {
    r: total.r / samples.length,
    g: total.g / samples.length,
    b: total.b / samples.length,
  };
}

function estimateRobustBackground(image: PixelImage): BackgroundStats {
  const stripX = Math.max(3, Math.floor(image.width * 0.04));
  const stripY = Math.max(3, Math.floor(image.height * 0.04));
  const stepX = Math.max(1, Math.floor(image.width / 80));
  const stepY = Math.max(1, Math.floor(image.height / 80));
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];

  const pushSample = (x: number, y: number) => {
    const px = readPixel(image, x, y);
    rs.push(px.r);
    gs.push(px.g);
    bs.push(px.b);
  };

  for (let x = 0; x < image.width; x += stepX) {
    for (let y = 0; y < stripY; y += 2) {
      pushSample(x, y);
      pushSample(x, image.height - 1 - y);
    }
  }
  for (let y = stripY; y < image.height - stripY; y += stepY) {
    for (let x = 0; x < stripX; x += 2) {
      pushSample(x, y);
      pushSample(image.width - 1 - x, y);
    }
  }

  const color: Rgb = {
    r: median(rs),
    g: median(gs),
    b: median(bs),
  };
  const lum = brightness(color);

  const distances: number[] = [];
  const lumaDeltas: number[] = [];
  for (let i = 0; i < rs.length; i += 1) {
    const px = { r: rs[i], g: gs[i], b: bs[i] };
    distances.push(colorDistance(px, color));
    lumaDeltas.push(Math.abs(brightness(px) - lum));
  }

  return {
    color,
    luminance: lum,
    colorSpread: median(distances),
    lumaSpread: median(lumaDeltas),
  };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) * 0.5 : sorted[mid];
}

function readPixel(image: PixelImage, x: number, y: number): Rgb {
  const offset = (y * image.width + x) * 4;
  return {
    r: image.data[offset] ?? 0,
    g: image.data[offset + 1] ?? 0,
    b: image.data[offset + 2] ?? 0,
  };
}

function colorDistance(a: Rgb, b: Rgb) {
  return Math.sqrt((a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2);
}

function brightness(pixel: Rgb) {
  return pixel.r * 0.299 + pixel.g * 0.587 + pixel.b * 0.114;
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, value));
}

function loadImage(file: File) {
  return new Promise<{ image: HTMLImageElement; url: string }>((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => resolve({ image, url });
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo leer la imagen del documento.'));
    };
    image.src = url;
  });
}

function encodeProcessedCanvas(canvas: HTMLCanvasElement, originalName: string, quality = 0.86) {
  const baseName = originalName.replace(/\.[^/.]+$/, '') || 'documento';
  return new Promise<File>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) return reject(new Error('No se pudo procesar la imagen del documento.'));
        try {
          resolve(createCompressedImageFile(blob, `${baseName}-processed.webp`));
        } catch (error) {
          reject(error);
        }
      },
      'image/webp',
      quality,
    );
  });
}

async function processDocumentImage(
  file: File,
): Promise<{ processedFile?: File; flattened: boolean }> {
  if (!file.type.startsWith('image/')) return { flattened: false };

  const { image, url } = await loadImage(file);
  try {
    const analysisScale = Math.min(1, 900 / Math.max(image.naturalWidth, image.naturalHeight));
    const analysis = document.createElement('canvas');
    analysis.width = Math.max(1, Math.round(image.naturalWidth * analysisScale));
    analysis.height = Math.max(1, Math.round(image.naturalHeight * analysisScale));
    const analysisContext = analysis.getContext('2d', { willReadFrequently: true });
    if (!analysisContext) return { flattened: false };
    analysisContext.drawImage(image, 0, 0, analysis.width, analysis.height);
    const analysisPixels = analysisContext.getImageData(0, 0, analysis.width, analysis.height);

    // 1. Try 4-corner perspective detection & homography flattening first.
    const quad = detectDocumentQuad(analysisPixels);
    if (quad) {
      const workScale = Math.min(1, 2200 / Math.max(image.naturalWidth, image.naturalHeight));
      const workCanvas = document.createElement('canvas');
      workCanvas.width = Math.max(2, Math.round(image.naturalWidth * workScale));
      workCanvas.height = Math.max(2, Math.round(image.naturalHeight * workScale));
      const workContext = workCanvas.getContext('2d', { willReadFrequently: true });
      if (workContext) {
        workContext.drawImage(image, 0, 0, workCanvas.width, workCanvas.height);
        const workPixels = workContext.getImageData(0, 0, workCanvas.width, workCanvas.height);
        const scaleFactor = workScale / analysisScale;
        const scaledQuad: DocumentQuad = {
          topLeft: { x: quad.topLeft.x * scaleFactor, y: quad.topLeft.y * scaleFactor },
          topRight: { x: quad.topRight.x * scaleFactor, y: quad.topRight.y * scaleFactor },
          bottomRight: { x: quad.bottomRight.x * scaleFactor, y: quad.bottomRight.y * scaleFactor },
          bottomLeft: { x: quad.bottomLeft.x * scaleFactor, y: quad.bottomLeft.y * scaleFactor },
        };
        const targetSize = computePerspectiveOutputSize(scaledQuad, 1800);
        const warped = warpPerspectivePixels(
          workPixels,
          scaledQuad,
          targetSize.width,
          targetSize.height,
        );
        if (warped) {
          const output = document.createElement('canvas');
          output.width = warped.width;
          output.height = warped.height;
          const outputContext = output.getContext('2d');
          if (outputContext) {
            const imageData = outputContext.createImageData(warped.width, warped.height);
            imageData.data.set(warped.data);
            outputContext.putImageData(imageData, 0, 0);
            const processedFile = await encodeProcessedCanvas(output, file.name, 0.86);
            return { processedFile, flattened: true };
          }
        }
      }
    }

    // 2. Fall back to rectangular crop box + gentle scan enhancement.
    const detected = detectDocumentCropBox(analysisPixels);
    const source = detected
      ? {
          left: Math.round(detected.left / analysisScale),
          top: Math.round(detected.top / analysisScale),
          width: Math.round(detected.width / analysisScale),
          height: Math.round(detected.height / analysisScale),
        }
      : { left: 0, top: 0, width: image.naturalWidth, height: image.naturalHeight };
    const outputScale = Math.min(1, 1800 / Math.max(source.width, source.height));
    const output = document.createElement('canvas');
    output.width = Math.max(1, Math.round(source.width * outputScale));
    output.height = Math.max(1, Math.round(source.height * outputScale));
    const outputContext = output.getContext('2d', { willReadFrequently: true });
    if (!outputContext) return { flattened: false };
    outputContext.drawImage(
      image,
      source.left,
      source.top,
      source.width,
      source.height,
      0,
      0,
      output.width,
      output.height,
    );
    const outputPixels = outputContext.getImageData(0, 0, output.width, output.height);
    enhanceDocumentScanPixels(outputPixels);
    outputContext.putImageData(outputPixels, 0, 0);
    const processedFile = await encodeProcessedCanvas(output, file.name, 0.86);
    return { processedFile, flattened: Boolean(detected) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function flattenDocumentImage(
  file: File,
): Promise<{ processedFile?: File; previewUrl?: string; flattened: boolean }> {
  const result = await processDocumentImage(file);
  if (!result.processedFile) {
    return { flattened: false };
  }
  const previewUrl = URL.createObjectURL(result.processedFile);
  return {
    processedFile: result.processedFile,
    previewUrl,
    flattened: result.flattened,
  };
}

export async function appendDocumentUploadFiles(
  formData: FormData,
  file: File,
  options?: { skipProcessing?: boolean; preProcessedFile?: File },
) {
  if (!file.type.startsWith('image/')) {
    formData.append('file', file);
    return;
  }

  if (options?.skipProcessing) {
    const original = await compressImage(file, 1800, 0.82);
    formData.append('file', original);
    return;
  }

  if (options?.preProcessedFile) {
    const original = await compressImage(file, 1800, 0.82);
    formData.append('file', original);
    if (options.preProcessedFile.type === 'image/webp') {
      formData.append('processedFile', options.preProcessedFile);
    }
    return;
  }

  const [original, processed] = await Promise.all([
    compressImage(file, 1800, 0.82),
    processDocumentImage(file)
      .then((res) => res.processedFile)
      .catch(() => undefined),
  ]);
  formData.append('file', original);
  if (processed?.type === 'image/webp') formData.append('processedFile', processed);
}
