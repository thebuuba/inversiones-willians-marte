import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCsv } from './csv-export.ts';

test('exports UTF-8 BOM and preserves Spanish names, embedded quotes, commas and newlines', () => {
  assert.equal(
    buildCsv(['Cliente', 'Notas'], [['José, Pérez', 'Dijo "mañana"\nLlamar']]),
    '\ufeff"Cliente","Notas"\r\n"José, Pérez","Dijo ""mañana""\nLlamar"',
  );
});

test('preserves numeric financial values and missing next payment dates', () => {
  assert.equal(
    buildCsv(['principal', 'balance', 'nextPaymentDate'], [[12000.5, 0, null]]),
    '\ufeff"principal","balance","nextPaymentDate"\r\n"12000.5","0",""',
  );
});

test('neutralizes spreadsheet formulas in user text, including leading whitespace', () => {
  assert.equal(
    buildCsv(['Cliente'], [['=HYPERLINK("x")'], ['  +SUM(1,2)'], ['@Ana'], ['-Luis']]),
    '\ufeff"Cliente"\r\n"\'=HYPERLINK(""x"")"\r\n"\'  +SUM(1,2)"\r\n"\'@Ana"\r\n"\'-Luis"',
  );
});

test('exports column headers when the active filter has no records', () => {
  assert.equal(buildCsv(['Cliente', 'Saldo'], []), '\ufeff"Cliente","Saldo"');
});
