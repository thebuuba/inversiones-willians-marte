import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCashClosingPrintDocument,
  buildManualCashMovementDate,
  filterCashMovements,
  getCashWeekDates,
  shiftCashLedgerDate,
  summarizeCashByMethod,
  summarizeFilteredCashMovements,
} from './cash-ledger.helpers';
import type { CashLedgerMovement } from '@/lib/api/cash';

const movements: CashLedgerMovement[] = [
  {
    id: '1',
    type: 'IN',
    person: 'Ana Pérez',
    code: 'PAG-1',
    description: 'Pago semanal',
    amount: 1000,
    movementDate: '2026-07-13T14:00:00.000Z',
    category: 'Pago de préstamo',
    affectsBalance: true,
    sourceType: 'PAYMENT',
    registeredBy: 'Nata',
  },
  {
    id: '2',
    type: 'OUT',
    person: 'Luis Díaz',
    code: 'PRE-2',
    description: 'Desembolso',
    amount: 5000,
    movementDate: '2026-07-13T15:00:00.000Z',
    category: 'Desembolso',
    affectsBalance: false,
    sourceType: 'LOAN',
    registeredBy: 'Nata',
  },
];

test('filters the daily ledger by direction, category and person', () => {
  assert.deepEqual(filterCashMovements(movements, 'in', 'ana', 'Pago de préstamo'), [movements[0]]);
  assert.deepEqual(filterCashMovements(movements, 'out', '', ''), []);
  assert.deepEqual(filterCashMovements(movements, 'external', '', ''), [movements[1]]);
});

test('uses noon in Santo Domingo when entering a historical movement', () => {
  assert.equal(
    buildManualCashMovementDate('2026-07-12', new Date('2026-07-13T18:00:00.000Z')),
    '2026-07-12T16:00:00.000Z',
  );
});

test('moves between cash ledger days across month boundaries', () => {
  assert.equal(shiftCashLedgerDate('2026-07-31', 1), '2026-08-01');
  assert.equal(shiftCashLedgerDate('2026-08-01', -1), '2026-07-31');
});

test('returns Monday through Sunday for a cash week across year boundaries', () => {
  const dates = [
    '2025-12-29',
    '2025-12-30',
    '2025-12-31',
    '2026-01-01',
    '2026-01-02',
    '2026-01-03',
    '2026-01-04',
  ];
  assert.deepEqual(getCashWeekDates('2026-01-04'), dates);
  assert.deepEqual(getCashWeekDates('2025-12-29'), dates);
});

test('prints the complete daily closing without operational codes or times', () => {
  const html = buildCashClosingPrintDocument(
    {
      date: '2026-07-13',
      movements,
      totals: { openingBalance: 0, income: 1000, expense: 0, balance: 1000 },
    },
    'IWM <Central>',
  );

  assert.match(html, /CUADRE DEL DÍA/);
  assert.match(html, /IWM &lt;Central&gt;/);
  assert.match(html, /Ana Pérez/);
  assert.doesNotMatch(html, /PAG-1/);
  assert.doesNotMatch(html, /14:00/);
});

function movement(
  id: string,
  type: CashLedgerMovement['type'],
  amount: number,
  paymentMethod?: string | null,
  affectsBalance = true,
): CashLedgerMovement {
  return {
    id,
    type,
    person: 'Cliente',
    code: `MOV-${id}`,
    description: 'Movimiento de prueba',
    amount,
    movementDate: '2026-07-13T14:00:00.000Z',
    category: 'Caja',
    paymentMethod,
    affectsBalance,
    sourceType: 'MANUAL',
    registeredBy: 'Nata',
  };
}

test('summarizes balance-affecting movements by payment method with defaults and ordering', () => {
  const result = summarizeCashByMethod([
    movement('1', 'IN', 100, ' Transferencia '),
    movement('2', 'OUT', 40, 'Transferencia'),
    movement('3', 'IN', 80, 'Cheque'),
    movement('4', 'OUT', 30, 'Cheque'),
    movement('5', 'OUT', 100, 'Tarjeta'),
    movement('6', 'IN', 600, ''),
    movement('7', 'OUT', 50, null),
    movement('8', 'OUT', 20, '   '),
    movement('9', 'IN', 1000, 'Efectivo'),
    movement('10', 'IN', 500, 'Transferencia', false),
    movement('11', 'OUT', 900, 'Cheque', false),
  ]);

  assert.deepEqual(result, [
    { method: 'Efectivo', income: 1600, expense: 70, net: 1530, count: 4 },
    { method: 'Tarjeta', income: 0, expense: 100, net: -100, count: 1 },
    { method: 'Transferencia', income: 100, expense: 40, net: 60, count: 2 },
    { method: 'Cheque', income: 80, expense: 30, net: 50, count: 2 },
  ]);
});

test('sorts non-cash methods by absolute net descending then alphabetically', () => {
  const result = summarizeCashByMethod([
    movement('1', 'IN', 100, 'Zelle'),
    movement('2', 'IN', 100, 'Transferencia'),
    movement('3', 'IN', 50, 'Cheque'),
    movement('4', 'OUT', 200, 'Tarjeta'),
    movement('5', 'IN', 10, 'Efectivo'),
    movement('6', 'OUT', 200, 'Bono'),
  ]);

  assert.deepEqual(
    result.map((row) => row.method),
    ['Efectivo', 'Bono', 'Tarjeta', 'Transferencia', 'Zelle', 'Cheque'],
  );
  assert.deepEqual(result.find((row) => row.method === 'Bono'), {
    method: 'Bono',
    income: 0,
    expense: 200,
    net: -200,
    count: 1,
  });
});

test('returns an empty breakdown when no balance-affecting movements exist', () => {
  assert.deepEqual(summarizeCashByMethod([]), []);
  assert.deepEqual(
    summarizeCashByMethod([movement('1', 'IN', 500, 'Efectivo', false)]),
    [],
  );
});

test('summarizes filtered movements including external count', () => {
  const result = summarizeFilteredCashMovements([
    movement('1', 'IN', 1000, 'Efectivo'),
    movement('2', 'OUT', 250, 'Transferencia'),
    movement('3', 'IN', 2000, 'Efectivo'),
    movement('4', 'IN', 500, 'Efectivo', false),
    movement('5', 'OUT', 750, 'Cheque', false),
  ]);

  assert.deepEqual(result, {
    count: 5,
    income: 3000,
    expense: 250,
    net: 2750,
    externalCount: 2,
  });
});

test('summarizes empty or external-only filtered movements without altering visible count', () => {
  assert.deepEqual(summarizeFilteredCashMovements([]), {
    count: 0,
    income: 0,
    expense: 0,
    net: 0,
    externalCount: 0,
  });
  assert.deepEqual(
    summarizeFilteredCashMovements([
      movement('1', 'IN', 500, 'Efectivo', false),
      movement('2', 'OUT', 300, 'Transferencia', false),
    ]),
    { count: 2, income: 0, expense: 0, net: 0, externalCount: 2 },
  );
});

const printLedger = {
  date: '2026-12-30',
  movements: [],
  totals: { openingBalance: 200, income: 1000, expense: 300, balance: 900 },
};

test('prints a numbered two-column Entradas/Salidas office ledger with Apertura and Total cuadrado', () => {
  const entries = [
    { ...movement('late', 'IN', 700), person: 'Última entrada', description: 'Movimiento manual de caja', movementDate: '2026-12-30T18:00:00Z' },
    { ...movement('out', 'OUT', 300), person: 'Salida de oficina', description: 'Pago de luz', movementDate: '2026-12-30T15:00:00Z' },
    { ...movement('early', 'IN', 300), person: 'primera entrada', description: 'Movimiento manual de caja', movementDate: '2026-12-30T12:00:00Z' },
  ];
  const html = buildCashClosingPrintDocument({ ...printLedger, movements: entries }, 'IWM');
  const tableSection = html.split('<section class="movements">')[1].split('</section>')[0];

  assert.match(html, /Apertura<\/span>\s*<strong>RD\$200/);
  assert.doesNotMatch(html, /Saldo disponible|Entradas de efectivo|Salidas de efectivo|Arqueo de efectivo|Categoría|Movimiento manual de caja/);
  assert.match(tableSection, /Pago de luz/);
  assert.match(tableSection, /<th scope="col" class="col-in"><span class="th-dot in"><\/span>Entradas<\/th>/);
  assert.match(tableSection, /<th scope="col" class="col-out"><span class="th-dot out"><\/span>Salidas<\/th>/);
  assert.match(tableSection, /<td class="num-cell">01<\/td>/);
  assert.match(tableSection, /<td class="num-cell">02<\/td>/);
  assert.match(tableSection, /<td class="num-cell">03<\/td>/);
  assert.match(tableSection, /<td class="amount col-in income">RD\$300<\/td>\s*<td class="amount col-out empty-col">—<\/td>/);
  assert.match(tableSection, /<td class="amount col-in empty-col">—<\/td>\s*<td class="amount col-out expense">RD\$300<\/td>/);
  assert.match(tableSection, /<td class="amount col-in income">RD\$700<\/td>\s*<td class="amount col-out empty-col">—<\/td>/);
  assert.match(tableSection, /Totales del día/);
  assert.ok(tableSection.indexOf('Primera entrada') < tableSection.indexOf('Salida de oficina'));
  assert.ok(tableSection.indexOf('Salida de oficina') < tableSection.indexOf('Última entrada'));
  assert.match(html, /Total cuadrado/);
  assert.match(html, /class="closing-total-amount income">RD\$900/);
  assert.match(html, /Miércoles, 30 de diciembre de 2026/);
  assert.doesNotMatch(html, /MOV-|18:00|15:00|12:00/);
  assert.equal(entries[0].id, 'late');
});

test('keeps external movements in their matching column with a muted amount and Externo badge', () => {
  const html = buildCashClosingPrintDocument({
    ...printLedger,
    movements: [
      movement('in', 'IN', 1000),
      { ...movement('external-out', 'OUT', 5000, null, false), person: 'Externo saliente' },
      { ...movement('external-in', 'IN', 8000, null, false), person: 'Externo entrante' },
    ],
  }, 'IWM');

  assert.doesNotMatch(html, /Movimientos externos \(no afectan el cuadre\)/);
  assert.match(html, /class="pill warning external-tag">Externo<\/span>/);
  assert.match(html, /<td class="amount col-out muted">RD\$5,000<\/td>/);
  assert.match(html, /<td class="amount col-in muted">RD\$8,000<\/td>/);
  assert.match(html, /<td class="amount col-in income">RD\$1,000<\/td>/);
});

test('omits reconciliation details without reconciliation and shows empty row when there are no movements', () => {
  for (const reconciliation of [undefined, null]) {
    const html = buildCashClosingPrintDocument(printLedger, 'IWM', reconciliation);
    assert.doesNotMatch(html, /Cierre \(sistema\)|Cuadrada|Faltante|Sobrante/);
    assert.match(html, /Sin movimientos registrados\./);
    assert.match(html, /Total cuadrado/);
    assert.match(html, /RD\$900/);
  }
});

test('prints Total cuadrado with counted balance, reconciliation meta, and positive bills descending', () => {
  const html = buildCashClosingPrintDocument(printLedger, 'IWM', {
    expectedBalance: 900,
    countedBalance: 890,
    difference: -10,
    denominations: { '10': 4, '25': 2, '50': 0, '100': 3, '200': -1, '500': 1, '1000': 2, '2000': 1 },
    notes: ' Conteo verificado. ',
  });
  const closingSection = html.split('<section class="closing-total')[1].split('<footer>')[0];

  assert.match(closingSection, /Total cuadrado/);
  assert.match(closingSection, /class="closing-total-amount expense">RD\$890/);
  assert.match(closingSection, /Cierre \(sistema\):\s*<strong>RD\$900/);
  assert.match(closingSection, /Hay \(contado\):\s*<strong>RD\$890/);
  assert.match(closingSection, /Diferencia:\s*<strong class="expense">−RD\$10/);
  assert.match(closingSection, /class="pill on-dark expense">Faltante/);
  assert.match(closingSection, /Billete/);
  assert.match(closingSection, /Cant\./);
  assert.match(closingSection, /Subtotal/);
  assert.match(closingSection, /<td>RD\$1,000<\/td><td>2<\/td><td class="amount">RD\$2,000/);
  const denominations = [...closingSection.matchAll(/<tr><td>(.*?)<\/td>/g)].map((match) => match[1]);
  assert.deepEqual(denominations, ['RD$2,000', 'RD$1,000', 'RD$500', 'RD$100', 'RD$25', 'RD$10']);
  assert.match(closingSection, /Observaciones:<\/strong> Conteo verificado\./);
});

test('prints balanced and surplus statuses and hides empty optional count details', () => {
  for (const [difference, status, color] of [[0, 'Cuadrada', 'income'], [25, 'Sobrante', 'warning']] as const) {
    const html = buildCashClosingPrintDocument(printLedger, 'IWM', {
      expectedBalance: 900, countedBalance: 900 + difference, difference,
      denominations: { '2000': 0, '100': -1 }, notes: '   ',
    });
    assert.match(html, new RegExp(`class="pill ${color}">${status}</span>`));
    assert.match(html, new RegExp(`class="pill on-dark ${color}">${status}</span>`));
    assert.doesNotMatch(html, /<table class="denominations">|Observaciones:/);
  }
  const html = buildCashClosingPrintDocument({
    ...printLedger, totals: { openingBalance: 100, income: 0, expense: 300, balance: -200 },
  }, 'IWM');
  assert.match(html, /class="closing-total expense"/);
  assert.match(html, /class="closing-total-amount expense">−RD\$200/);
});

test('prints fractional cents with two decimals instead of rounding to zero', () => {
  const html = buildCashClosingPrintDocument(printLedger, 'IWM', {
    expectedBalance: 900,
    countedBalance: 900.4,
    difference: 0.4,
  });
  const closingSection = html.split('<section class="closing-total')[1].split('<footer>')[0];

  assert.match(closingSection, /Diferencia:\s*<strong class="warning">RD\$0\.40/);
  assert.match(closingSection, /class="closing-total-amount income">RD\$900\.40/);
  assert.match(closingSection, /class="pill on-dark warning">Sobrante<\/span>/);
});

test('lets long ledgers paginate cleanly when printed', () => {
  const html = buildCashClosingPrintDocument(printLedger, 'IWM');
  assert.match(html, /@media print\s*\{\s*\.ledger-shell\s*\{\s*overflow:\s*visible;\s*border-radius:\s*0;\s*\}\s*\}/);
});

test('escapes reconciliation notes and every dynamic movement label', () => {
  const html = buildCashClosingPrintDocument({
    ...printLedger,
    movements: [{ ...movement('escape', 'IN', 10), person: '<img src=x>', description: '<script>bad()</script>', category: 'Caja & oficina' }],
  }, 'IWM <Central>', {
    expectedBalance: 10, countedBalance: 10, difference: 0,
    notes: '<script>alert("arqueo")</script> & contado',
    denominations: { '<img src=x>': 1 },
  });
  assert.match(html, /Observaciones:<\/strong> &lt;script&gt;alert\(&quot;arqueo&quot;\)&lt;\/script&gt; &amp; contado/);
  assert.match(html, /&lt;img src=x&gt;/);
  assert.match(html, /&lt;script&gt;bad\(\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>|<img/);
});
