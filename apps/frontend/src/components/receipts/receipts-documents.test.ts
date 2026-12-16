import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const pages = [
  new URL('./manual-receipts-page.tsx', import.meta.url),
  new URL('../../app/documentos/page.tsx', import.meta.url),
  new URL('../documents/document-capture-page.tsx', import.meta.url),
];

for (const path of pages) {
  test(`${path.pathname.split('/').slice(-2).join('/')} follows Luminous Polymet rules`, () => {
    const bytes = readFileSync(path);
    const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);

    assert.match(source, /iwm-client-hero-gradient/);
    assert.match(source, /rounded-panel/);
    const buttons = [...source.matchAll(/<button\b[\s\S]*?<\/button>/g)];
    assert.ok(buttons.length > 0);
    for (const [button] of buttons) assert.match(button, /rounded-full/);
    assert.doesNotMatch(source, /#[\da-f]{3,8}\b/i);
    assert.doesNotMatch(source, /\bbg-(?:black|text-primary|surface-muted-ui)\b/);
    assert.doesNotMatch(source, /\balert\s*\(/);
    assert.doesNotMatch(source, /\uFFFD|\u00C3[\u0080-\u00BF]|\u00C2[\u0080-\u00BF]|\u00E2\u20AC/);
  });
}

test('receipt editor retains draft, templates, settings and print integration', () => {
  const source = readFileSync(pages[0], 'utf8');
  for (const feature of [
    'iwm:manual-receipt-draft', 'localStorage.getItem', 'localStorage.setItem',
    'getSettings()', 'amountToSpanishWords(amount)',
    'buildReceiptPrintDocument(receipt, template, amountWords)',
    "value: 'pos'", "value: 'vertical'", "value: 'horizontal'",
    'onClick={resetReceipt}', 'onClick={printReceipt}',
  ]) assert.ok(source.includes(feature), feature);
});

test('document library retains document actions and filters', () => {
  const source = readFileSync(pages[1], 'utf8');
  for (const feature of [
    'getDocuments()', 'createDocument(fd)', 'deleteDocument(pendingDelete.id)',
    'downloadDocument(doc.id, doc.name)', 'setQuery(e.target.value)',
    'setSelectedCategory(cat)', 'formatFileSize(', 'confirmDelete()',
    'Reintentar', 'Aún no hay documentos cargados',
  ]) assert.ok(source.includes(feature), feature);
  for (const label of ['Total archivos', 'Imágenes', 'PDFs/Docs', 'Categorías activas']) {
    assert.ok(source.includes(label), label);
  }
  assert.match(source, /bg-slate-950\/45/);
  assert.match(source, /backdrop-blur-xs/);
});

test('mobile capture uses correctly accented Spanish', () => {
  const source = readFileSync(pages[2], 'utf8');
  for (const word of ['está', 'límite', 'tardó', 'página', 'móvil']) {
    assert.ok(source.includes(word), word);
  }
});
