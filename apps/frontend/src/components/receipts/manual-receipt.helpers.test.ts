import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildReceiptPrintDocument,
  escapeReceiptHtml,
  formatReceiptAmount,
  parseReceiptAmount,
  type ManualReceiptData,
} from './manual-receipt.helpers.ts';

const receipt: ManualReceiptData = {
  receiptNumber: 'MAN-001', issueDate: '2026-08-01', recipientName: 'María', recipientId: '',
  amount: '1,250.50', concept: 'Abono', paymentMethod: 'Efectivo', reference: '', notes: '',
  issuedBy: 'Oficina', companyName: 'IWM', companyTaxId: '', companyPhone: '', companyAddress: '',
};

test('parses and formats Dominican peso amounts', () => {
  assert.equal(parseReceiptAmount('RD$ 1,250.50'), 1250.5);
  assert.match(formatReceiptAmount('1250.50'), /1,250\.50/);
});

test('escapes manual content before building a printable document', () => {
  assert.equal(escapeReceiptHtml('<script>'), '&lt;script&gt;');
  const html = buildReceiptPrintDocument({ ...receipt, concept: '<img src=x onerror=alert(1)>' }, 'vertical', 'mil pesos');
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

test('uses the selected paper orientation', () => {
  assert.match(buildReceiptPrintDocument(receipt, 'pos', 'mil pesos'), /size: 80mm auto/);
  assert.match(buildReceiptPrintDocument(receipt, 'vertical', 'mil pesos'), /size: letter portrait/);
  assert.match(buildReceiptPrintDocument(receipt, 'horizontal', 'mil pesos'), /size: letter landscape/);
});

test('prints POS receipts with normal black text and bold emphasis and no dithering fills', () => {
  const html = buildReceiptPrintDocument(receipt, 'pos', 'mil pesos');
  assert.match(html, /font-family: 'Arial', Helvetica, sans-serif/);
  assert.match(html, /font-size: 13px; font-weight: 400/);
  assert.match(html, /color: #000000; background: #ffffff/);
  assert.match(html, /width: 72mm; box-sizing: border-box/);
  assert.match(html, /text-rendering: geometricPrecision/);
  assert.match(html, /-webkit-font-smoothing: none/);
  assert.match(html, /font-variant-numeric: tabular-nums/);
  assert.match(html, /h[12] \{[^}]*font-weight: 800/);
  assert.match(html, /\.amount \{[^}]*border: 2px solid #000000; background: #ffffff/);
  assert.match(html, /\.amount strong \{[^}]*font-size: 21px; font-weight: 800/);
  assert.match(html, /\.row \{[^}]*border-bottom: 1\.5px dashed #000000/);
  assert.match(html, /\.row \.person \{ font-weight: 700/);
  assert.match(html, /\.amount small \{[^}]*font-weight: 400/);
  assert.match(html, /footer \{[^}]*font-weight: 400/);
  assert.doesNotMatch(html, /font-weight: 600/);
  assert.doesNotMatch(html, /Courier New|#edf7f1|#5d6d64|#d8e1dc|#17231d/i);
  assert.doesNotMatch(html, /#(?!000000\b|ffffff\b)[0-9a-f]{6}\b/i);
});

for (const template of ['vertical', 'horizontal'] as const) {
  test(`prints ${template} letter receipts with crisp typography and structural accents`, () => {
    const html = buildReceiptPrintDocument(receipt, template, 'mil pesos');
    assert.match(html, /font-family: 'Arial', Helvetica, sans-serif/);
    assert.match(html, /font-size: 14px; font-weight: 400/);
    assert.match(html, /color: #000000; background: #ffffff/);
    assert.match(html, /\.row span \{ color: #000000; font-weight: 400/);
    assert.match(html, /\.row strong \{[^}]*color: #000000; font-weight: 400/);
    assert.match(html, /border-bottom: 3px solid #000000/);
    assert.match(html, /\.amount \{[^}]*border: 2px solid #000000/);
    assert.match(html, /box-sizing: border-box/);
    assert.match(html, /text-rendering: geometricPrecision/);
    assert.match(html, /\.row \.person \{ font-weight: 700/);
    assert.match(html, /\.amount small \{[^}]*font-weight: 400/);
    assert.match(html, /footer \{[^}]*font-weight: 400/);
    assert.doesNotMatch(html, /font-weight: 600/);
    assert.doesNotMatch(html, /Courier New|#edf7f1|#5d6d64|#d8e1dc/i);
  });
}
