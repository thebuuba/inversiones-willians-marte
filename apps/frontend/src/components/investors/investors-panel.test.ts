import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('./investors-panel.tsx', import.meta.url), 'utf8');

test('investor account cards use accessible links and allow the complete grid to scroll', () => {
  assert.match(source, /href={`\/inversionistas\/\$\{investor.id\}`}/);
  assert.match(source, /Ver estado de cuenta/);
  assert.doesNotMatch(source, /md:overflow-hidden/);
  assert.doesNotMatch(source, /router.push/);
});

test('primary header actions and filters use pill radii while KPI summary uses card radius', () => {
  assert.match(source, /href="\/inversionistas\/nuevo"[\s\S]{0,300}?rounded-full/);
  assert.match(source, /aria-label="Filtrar inversionistas"[\s\S]{0,300}?rounded-full/);
  assert.match(source, /aria-label="Resumen de inversionistas"[\s\S]{0,300}?rounded-panel/);
});

test('links investor payments and withdrawals to the dedicated pagar screen without legacy routes or F9', () => {
  assert.doesNotMatch(source, /\/inversionistas\/pago/);
  assert.doesNotMatch(source, /\bF9\b/);
  assert.doesNotMatch(source, /<InvestorPaymentDialog/);
  assert.match(
    source,
    /\/inversionistas\/\$\{row\.investor\.id\}\/pagar\?investmentId=\$\{targetInv\.id\}&from=inversionistas/,
  );
  assert.match(
    source,
    /\/inversionistas\/\$\{row\.investor\.id\}\/pagar\?from=inversionistas/,
  );
  assert.match(
    source,
    /\/inversionistas\/\$\{row\.investor\.id\}\/pagar\?investmentId=\$\{row\.investmentId\}&mode=withdrawal&from=inversionistas/,
  );
  assert.match(
    source,
    /\/inversionistas\/\$\{row\.investor\.id\}\/pagar\?investmentId=[\s\S]*?aria-label=\{`Pagar intereses de \$\{row\.investor\.name\}`\}[\s\S]*?>\s*Pagar\s*<\/Link>/,
  );
  assert.match(
    source,
    /\/inversionistas\/\$\{row\.investor\.id\}\/pagar\?investmentId=\$\{row\.investmentId\}&mode=withdrawal&from=inversionistas[\s\S]*?>\s*Entregar\s*<\/Link>/,
  );
});
