import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const files = [
  'cash-bento.tsx',
  'cash-hero-card.tsx',
  'cash-weekly-flow.tsx',
  'cash-movement-ledger.tsx',
  'cash-closing-summary.tsx',
  'movement-modal.tsx',
] as const;

const sources = Object.fromEntries(
  files.map((file) => {
    const bytes = readFileSync(new URL(`./${file}`, import.meta.url));
    return [file, new TextDecoder('utf-8', { fatal: true }).decode(bytes)];
  }),
);

for (const file of files) {
  test(`${file}: uses Luminous Polymet tokens and clean UTF-8`, () => {
    const source = sources[file];
    assert.doesNotMatch(source, /\bbg-(?:text-primary|black|surface-muted-ui)\b/);
    assert.doesNotMatch(source, /\biwm-cash-card-gradient\b/);
    assert.doesNotMatch(source, /#[\da-f]{3,8}\b/i);
    assert.doesNotMatch(source, /\balert\s*\(/);
    assert.doesNotMatch(source, /\uFFFD|\u00C3[\u0080-\u00BF]|\u00C2[\u0080-\u00BF]|\u00E2\u20AC/);
    assert.match(source, /rounded-full/);
  });
}

test('bento panels, skeletons and tags use the approved surfaces', () => {
  const source = sources['cash-bento.tsx'];
  assert.match(
    source,
    /rounded-panel border border-border-soft\/70 bg-card shadow-card dark:ring-1 dark:ring-white\/5/,
  );
  assert.match(source, /animate-pulse rounded-xl bg-surface-subtle/);
  for (const tint of ['emerald-500/12', 'amber-400/20', 'sky-500/12', 'violet-500/12']) {
    assert.ok(source.includes(`bg-${tint}`), `Missing tag tint ${tint}`);
  }
});

test('cash hero is a full gradient panel with frosted stats and pill actions', () => {
  const source = sources['cash-hero-card.tsx'];
  assert.match(
    source,
    /<section className="iwm-collection-hero-gradient [^"]*rounded-panel [^"]*xl:col-span-7/,
  );
  assert.match(source, />\s*Caja\s*<\/h1>/);
  assert.match(source, /capitalize text-white\/80/);
  assert.match(source, /rounded-2xl border border-white\/15 bg-white\/12/);
  assert.match(source, /grid-cols-3 gap-2\.5 border-t border-white\/15 pt-5/);
  assert.match(source, /rounded-full bg-white [^"]*font-bold text-primary [^"]*hover:bg-white\/90/);
  assert.match(source, /text-white tabular-nums/);
});

test('weekly flow keeps cached interactive bars and teal selection pills', () => {
  const source = sources['cash-weekly-flow.tsx'];
  assert.match(source, /<BarChart/);
  assert.match(source, /`cash-week:\$\{weekStart\}`/);
  assert.match(source, /fill="var\(--color-primary\)"/);
  assert.match(source, /fill="var\(--color-chart-outflow\)"/);
  assert.match(source, /onClick=\{\(\) => onSelectDate\(day.date\)\}/);
  assert.match(source, /rounded-full px-1 py-1\.5/);
  assert.match(source, /bg-primary text-text-inverse shadow-action/);
});

test('ledger filters, controls and direction icons use Polymet pills', () => {
  const source = sources['cash-movement-ledger.tsx'];
  assert.match(source, /bg-primary text-text-inverse shadow-action/);
  assert.match(source, /rounded-full bg-surface-subtle/);
  assert.match(source, /bg-emerald-500\/12 text-state-success/);
  assert.match(source, /bg-amber-400\/20 text-amber-800 dark:text-amber-300/);
  assert.match(source, /bg-surface-subtle text-text-secondary/);
});

test('widget headers and payment methods have circular medallions', () => {
  for (const file of [
    'cash-weekly-flow.tsx',
    'cash-movement-ledger.tsx',
    'cash-closing-summary.tsx',
  ]) {
    assert.match(sources[file], /h-10 w-10 [^"]*rounded-full bg-primary-soft text-primary/);
  }
  assert.match(
    sources['cash-closing-summary.tsx'],
    /h-8 w-8 [^"]*rounded-full bg-primary-soft text-primary/,
  );
  assert.match(sources['cash-closing-summary.tsx'], /Pre-cierre/);
});

test('deletion and movement dialogs share the centered Polymet shell', () => {
  for (const file of ['cash-movement-ledger.tsx', 'movement-modal.tsx']) {
    assert.match(sources[file], /fixed inset-0 [^"]*items-center justify-center/);
    assert.match(sources[file], /bg-slate-950\/45 backdrop-blur-xs/);
    assert.match(sources[file], /rounded-\[20px\] [^"]*bg-card [^"]*shadow-modal/);
  }
  const modal = sources['movement-modal.tsx'];
  assert.match(modal, /<header className="iwm-collection-hero-gradient/);
  assert.match(
    modal,
    /rounded-full border border-white\/15 bg-white\/15 text-white backdrop-blur-xs/,
  );
  assert.match(modal, /rounded-full border-0 bg-surface-subtle/);
  assert.match(modal, /rounded-full bg-primary-soft [^"]*tabular-nums/);
});

test('primary submit, retry, empty-state and print actions use teal pills', () => {
  for (const file of [
    'cash-movement-ledger.tsx',
    'cash-closing-summary.tsx',
    'movement-modal.tsx',
  ]) {
    const source = sources[file];
    const actions = [...source.matchAll(/<button\s+className="([^"]*\bbg-primary(?=\s)[^"]*)"/g)];
    assert.ok(actions.length > 0, `Missing primary action in ${file}`);
    for (const [, classes] of actions) {
      for (const token of [
        'rounded-full',
        'text-text-inverse',
        'shadow-action',
        'hover:bg-primary-hover',
      ]) {
        assert.ok(classes.split(/\s+/).includes(token), `${file}: missing ${token}`);
      }
    }
  }
});
