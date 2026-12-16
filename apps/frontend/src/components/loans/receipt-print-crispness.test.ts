import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const paymentSource = readFileSync(new URL('./loan-payment-receipt-modal.tsx', import.meta.url), 'utf8');
const disbursementSource = readFileSync(new URL('./loan-disbursement-receipt-modal.tsx', import.meta.url), 'utf8');
const manualSource = readFileSync(new URL('../receipts/manual-receipt.helpers.ts', import.meta.url), 'utf8');

for (const [name, source] of [
  ['payment', paymentSource],
  ['disbursement', disbursementSource],
  ['manual', manualSource],
] as const) {
  test(`${name} receipt uses bold sans-serif ink and crisp rendering`, () => {
    assert.doesNotMatch(source, /Courier New/i);
    assert.match(source, /'Arial',\s*Helvetica,\s*sans-serif/);
    assert.match(source, /color:\s*['"]?#000000\b/);
    assert.match(source, /background:\s*['"]?#ffffff\b/);
    assert.match(source, /(?:font-weight:\s*|fontWeight:\s*)[6-9]00\b/);
    assert.match(source, /(?:box-sizing:\s*|boxSizing:\s*')border-box/);
    assert.match(source, /text-rendering:\s*geometricPrecision/);
    assert.match(source, /-webkit-font-smoothing:\s*none/);
    assert.match(source, /(?:font-variant-numeric:\s*|fontVariantNumeric:\s*')tabular-nums/);
    assert.doesNotMatch(source, /#edf7f1|#5d6d64|#d8e1dc|#17231d/i);
  });
}

for (const [name, source] of [
  ['payment', paymentSource],
  ['disbursement', disbursementSource],
] as const) {
  test(`${name} PDF export uses lossless PNG at scale four on white`, () => {
    assert.match(source, /image:\s*\{\s*type:\s*'png' as const,\s*quality:\s*1\s*\}/);
    assert.match(source, /html2canvas:\s*\{\s*scale:\s*4,\s*useCORS:\s*true,\s*backgroundColor:\s*'#ffffff'\s*\}/);
    assert.doesNotMatch(source, /jpe?g/i);
  });

  test(`${name} thermal receipt fits inside a 76mm page without shrink-to-fit`, () => {
    assert.match(source, /size:\s*76mm auto/);
    assert.match(source, /width:\s*'?72mm/);
    assert.match(source, /padding:\s*'?3mm 2\.5mm/);
    assert.match(source, /margin:\s*'?0 auto/);
    assert.match(source, /1\.5px dashed #000000/);
    assert.doesNotMatch(source, /1px (?:dashed|solid)/);
    assert.match(source, /-webkit-print-color-adjust:\s*exact/);
    assert.match(source, /print-color-adjust:\s*exact/);
  });
}

test('payment receipt keeps a bold 13px base and a prominent 22px amount', () => {
  assert.match(paymentSource, /font-size:13px;font-weight:600;line-height:1\.42/);
  assert.match(paymentSource, /font-size:22px;font-weight:900/);
});

test('disbursement receipt reinforces amounts, words and signature boxes', () => {
  assert.match(disbursementSource, /fontSize: '13px',\s*fontWeight: 600/);
  assert.match(disbursementSource, /fontSize: '18px', fontWeight: 900/);
  assert.match(disbursementSource, /fontSize: '11\.5px', fontWeight: 700/);
  assert.equal((disbursementSource.match(/border: '1\.5px solid #000000'/g) ?? []).length, 2);
});
