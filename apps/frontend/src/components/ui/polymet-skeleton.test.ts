import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const skeletonSource = readFileSync(new URL('./polymet-skeleton.tsx', import.meta.url), 'utf8');
const globalsCss = readFileSync(new URL('../../app/globals.css', import.meta.url), 'utf8');
const rootLoading = readFileSync(new URL('../../app/loading.tsx', import.meta.url), 'utf8');
const portfolioLoading = readFileSync(
  new URL('../../app/carteras/[id]/loading.tsx', import.meta.url),
  'utf8',
);

test('globals.css defines silky shimmer animations with reduced-motion fallback', () => {
  assert.match(globalsCss, /@keyframes iwm-shimmer/);
  assert.match(globalsCss, /\.iwm-shimmer\s*\{/);
  assert.match(globalsCss, /\.iwm-shimmer-hero\s*\{/);
  assert.match(globalsCss, /@media \(prefers-reduced-motion: reduce\)/);
});

test('Polymet skeleton primitives use smooth shimmer inside solid cards without legacy blinking boxes', () => {
  assert.match(skeletonSource, /iwm-shimmer/);
  assert.match(skeletonSource, /iwm-shimmer-hero/);
  assert.match(skeletonSource, /rounded-panel/);
  assert.match(skeletonSource, /shadow-card/);
  assert.doesNotMatch(skeletonSource, /animate-pulse|bg-black|bg-text-primary|#[\da-f]{3,8}\b/i);
  assert.doesNotMatch(skeletonSource, /max-w-\[1440px\]/);
});

test('App route loading files use full-bleed Polymet PagePanelSkeleton', () => {
  assert.match(rootLoading, /resolveRouteSkeleton\(pathname\)/);
  assert.match(rootLoading, /<PagePanelSkeleton\b[\s\S]*variant=\{routeSkeleton\.variant\}/);
  assert.doesNotMatch(rootLoading, /max-w-\[1440px\]|animate-pulse/);
  assert.match(portfolioLoading, /<PagePanelSkeleton\b[^>]*variant="detail"/);
});
