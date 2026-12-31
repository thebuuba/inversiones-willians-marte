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

test('clients panel KPI summary cards are read-only and non-clickable', () => {
  const sectionMatch = /<section[^>]*aria-label="Resumen de clientes"[\s\S]*?<\/section>/.exec(
    panelSource,
  );
  assert.ok(sectionMatch, 'Resumen de clientes section exists');

  const kpiSection = sectionMatch[0];
  assert.doesNotMatch(kpiSection, /<button\b/);
  assert.doesNotMatch(kpiSection, /\bonClick\b/);
  assert.doesNotMatch(kpiSection, /\baria-pressed\b/);
  assert.doesNotMatch(kpiSection, /hover:-translate-y/);
  assert.doesNotMatch(kpiSection, /ring-primary\/40/);
});

test('clients panel search bar uses single rounded focus ring and wider pill layout', () => {
  const searchMatch = /<div([^>]*)>\s*<Search[\s\S]*?<input[^>]*aria-label="Buscar clientes"([^>]*)>/.exec(
    panelSource,
  );
  assert.ok(searchMatch, 'search bar wrapper and input exist');

  const wrapperAttrs = searchMatch[1];
  const inputAttrs = searchMatch[2];

  assert.match(wrapperAttrs, /\bflex-1\b/, 'search wrapper stretches with flex-1');
  assert.match(wrapperAttrs, /\bmax-w-xl\b/, 'search wrapper uses max-w-xl');
  assert.doesNotMatch(wrapperAttrs, /\bmax-w-sm\b/, 'search wrapper no longer uses max-w-sm');
  assert.match(inputAttrs, /\boutline-none\b/, 'inner search input uses outline-none');
  assert.doesNotMatch(
    inputAttrs,
    /\bfocus-visible:outline-2\b/,
    'inner search input does not draw a rectangular focus-visible:outline-2 box',
  );
});

test('clients panel list always renders a bottom divider line on the last row', () => {
  const listMatch = /<ul\b[^>]*className="([^"]*)"/.exec(panelSource);
  assert.ok(listMatch, 'clients <ul> exists with a className attribute');

  const className = listMatch[1];
  assert.match(className, /\bdivide-y\b/, 'clients <ul> uses divide-y');
  assert.match(className, /\bdivide-border-soft\b/, 'clients <ul> uses divide-border-soft');
  assert.match(
    className,
    /\bborder-b\s+border-border-soft\b/,
    'clients <ul> includes border-b border-border-soft for the last row',
  );
});

test('clients panel desktop table header renders 5 main columns plus # with right-aligned Balance', () => {
  const headerMatch =
    /<div className="hidden shrink-0 items-center gap-4 border-b border-border-soft bg-surface-subtle\/40 px-5 py-2\.5 text-xs font-semibold uppercase tracking-wider text-text-muted md:grid md:grid-cols-\[[^\]]+\]">([\s\S]*?)<\/div>/.exec(
      panelSource,
    );
  assert.ok(headerMatch, 'desktop table header exists');

  const headerContent = headerMatch[1];
  for (const label of ['#', 'Cliente', 'Contacto', 'Estado', 'Balance', 'Préstamos']) {
    assert.ok(
      headerContent.includes(`>${label}</span>`),
      `desktop table header includes ${label}`,
    );
  }
  assert.match(
    headerContent,
    /<span className="text-right">Balance<\/span>/,
    'Balance header is right-aligned',
  );
});

test('clients panel includes Importar Excel, Exportar Excel, and subtle Bloqueado pill for blacklisted clients', () => {
  assert.match(panelSource, /Importar Excel/);
  assert.match(panelSource, /Exportar Excel/);
  assert.match(panelSource, /ClientsImportModal/);
  assert.match(panelSource, /downloadWorkbookXlsx/);
  assert.match(panelSource, /client\.blacklisted/);
  assert.match(panelSource, />\s*Bloqueado\s*</);
});

test('clients panel derives status from collectionStatus and renders loanStatusBreakdown mix without days >= 15 heuristic', () => {
  assert.doesNotMatch(panelSource, /days\s*>=\s*15/);
  assert.match(panelSource, /collectionStatus/);
  assert.match(panelSource, /loanStatusBreakdown/);
  assert.match(panelSource, /group\/mix/);
  assert.match(panelSource, /mixTooltipText/);
});
