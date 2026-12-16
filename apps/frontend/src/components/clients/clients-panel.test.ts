import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const panelSource = readFileSync(
  new URL('./clients-panel.tsx', import.meta.url),
  'utf8',
);

test('clients panel removes punctuality ring, legacy labels and risk copy', () => {
  assert.doesNotMatch(panelSource, /PunctualityRing/);
  assert.doesNotMatch(panelSource, /Cliente #/);
  assert.doesNotMatch(panelSource, /Excelente|Riesgo/);
});

test('clients panel renders #id before the profile avatar inside each row', () => {
  const mapIndex = panelSource.indexOf('clients.map');
  assert.ok(mapIndex >= 0, 'clients list is rendered with clients.map');

  const rowSource = panelSource.slice(mapIndex);
  const idMatch = /#\{client\.id\}|#\$\{client\.id\}/.exec(rowSource);
  assert.ok(idMatch, 'row renders # followed by client.id');

  const avatarMatch = /client\.photo|getInitials\(client\)/.exec(rowSource);
  assert.ok(avatarMatch, 'row renders the profile avatar');

  assert.ok(
    idMatch.index < avatarMatch.index,
    '#{client.id} appears before the profile avatar in the row',
  );
});

test('clients panel renders the Préstamos column and activeLoans counter in the row', () => {
  assert.match(panelSource, /Préstamos/);
  assert.match(panelSource, />\s*\{client\.activeLoans\}\s*</);
});

test('clients panel follows Polymet Fintech color rules', () => {
  assert.doesNotMatch(panelSource, /#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})\b/i);
  assert.doesNotMatch(panelSource, /bg-text-primary/);
});

test('clients panel adapts pageSize to viewport height using calculateClientPageSize and 64px desktop rows', () => {
  assert.match(
    panelSource,
    /import\s*\{[^}]*\bcalculateClientPageSize\b[^}]*\}\s*from\s*['"][^'"]*clients-pagination['"]/,
    'clients panel imports calculateClientPageSize',
  );
  assert.match(
    panelSource,
    /\bcalculateClientPageSize\s*\(/,
    'clients panel calls calculateClientPageSize',
  );
  assert.match(panelSource, /\bResizeObserver\b/, 'clients panel uses ResizeObserver');
  assert.match(panelSource, /\bmd:h-16\b/, 'desktop rows use md:h-16 matching CLIENT_ROW_HEIGHT = 64');
  assert.doesNotMatch(
    panelSource,
    /\bconst\s+pageSize\s*=\s*12\b/,
    'clients panel does not hardcode pageSize to 12',
  );
});

test('clients panel source is clean UTF-8 without alert()', () => {
  assert.doesNotMatch(
    panelSource,
    /\uFFFD|\u00C3[\u00A1\u00A9\u00AD\u00B3\u00BA\u00B1]|\u00E2\u20AC|alert\(/,
  );
});
