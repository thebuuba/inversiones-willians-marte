import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('./payment-receipt-modal.tsx', import.meta.url), 'utf8');

test('shows payment information instead of the printable receipt after registration', () => {
  assert.match(source, />\s*Información del recibo\s*</);
  assert.match(source, />Pago registrado correctamente</);
  assert.match(source, /<ReceiptDetail label="Monto pagado"/);
  assert.match(source, /aria-hidden="true"\s+style=\{\{\s*position: 'fixed',\s*left: '-10000px'/);
  assert.match(source, />\s*Imprimir recibo\s*<\/button>/);
});

test('keeps the payment information modal inside every screen', () => {
  assert.match(source, /items-start justify-center overflow-y-auto/);
  assert.match(source, /max-h-\[calc\(100dvh-2rem\)\]/);
  assert.match(source, /flex flex-col-reverse gap-3[^"]*sm:flex-row/);
});

test('prints loan payments as one simple receipt without copy-format options', () => {
  assert.doesNotMatch(source, /Formato para imprimir/);
  assert.doesNotMatch(source, /Autocopiante/);
  assert.doesNotMatch(source, /Solo original/);
  assert.doesNotMatch(source, /Solo copia/);
  assert.doesNotMatch(source, /ORIGINAL BLANCO/);
});

test('keeps the investor payment receipt concise and precise', () => {
  assert.match(source, /<strong>Inversionista:<\/strong>/);
  assert.match(source, /<strong>Inversión:<\/strong>/);
  assert.match(source, /<strong>Período:<\/strong>/);
  assert.match(source, /<strong>Método:<\/strong>/);
  assert.match(source, />MONTO PAGADO</);
  assert.match(source, />\s*Firma del inversionista\s*<\/div>/);
  assert.doesNotMatch(source, /amountToSpanishWords/);
  assert.doesNotMatch(source, /<strong>Código:<\/strong>/);
  assert.doesNotMatch(source, /<strong>Referencia:<\/strong>/);
  assert.doesNotMatch(source, /Firma del representante/);
  assert.doesNotMatch(source, /Gracias por su confianza/);
});

const receiptFiles = [
  'payment-receipt-modal.tsx',
  'investment-receipt-modal.tsx',
  'capital-addition-receipt-modal.tsx',
] as const;

for (const filename of receiptFiles) {
  const receiptSource = readFileSync(new URL(`./${filename}`, import.meta.url), 'utf8');

  test(`${filename} exports lossless high-resolution PDFs`, () => {
    assert.doesNotMatch(receiptSource, /Courier New/);
    assert.doesNotMatch(receiptSource, /type:\s*['"]jpeg['"]/);
    assert.match(receiptSource, /image:\s*\{\s*type: 'png' as const,\s*quality: 1\s*\}/);
    assert.match(
      receiptSource,
      /html2canvas:\s*\{\s*scale: 4,\s*useCORS: true,\s*backgroundColor: '#ffffff'\s*\}/,
    );
  });

  test(`${filename} keeps thermal printing within the roll with crisp black text`, () => {
    assert.match(receiptSource, /box-sizing:\s*border-box/);
    assert.match(receiptSource, /boxSizing:\s*'border-box'/);
    assert.match(receiptSource, /width:\s*'72mm'/);
    assert.match(receiptSource, /fontFamily:\s*"'Arial', Helvetica, sans-serif"/);
    assert.match(receiptSource, /fontSize:\s*'13px',\s*fontWeight:\s*600/);
    assert.match(receiptSource, /color:\s*'#000000'/);
    assert.match(receiptSource, /1\.5px dashed #000000/);
    assert.match(receiptSource, /fontVariantNumeric:\s*'tabular-nums'/);
    assert.match(receiptSource, /text-rendering:\s*geometricPrecision/);
    assert.match(receiptSource, /-webkit-font-smoothing:\s*none/);
    assert.match(receiptSource, /\$\{content\.outerHTML\}/);
    assert.doesNotMatch(receiptSource, /fontSize:\s*'(?:[0-9](?:\.\d+)?|10(?:\.\d+)?|11)px'/);
  });
}
