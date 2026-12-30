import assert from 'node:assert/strict';
import test from 'node:test';
import type { ClientDetail } from '@inversiones/shared';
import type { Payment } from '@/lib/api/payments';
import { extractPaperSpec } from '@/lib/print-document';
import {
  buildClientStatementLetterHtml,
  buildClientStatementReceiptHtml,
  summarizeClientStatement,
  type ClientStatementData,
} from './client-statement.helpers.ts';

type Loan = ClientDetail['loans'][number];
const issuedAt = new Date('2026-06-15T16:30:00Z');

function loan(overrides: Partial<Loan> = {}): Loan {
  return {
    id: 'active', loanNumber: 101, clientId: 7, productId: 'product',
    principal: 1000, totalAmount: 1200, balance: 800, interestRate: 20,
    interestType: 'FIXED', paymentFreq: 'MONTHLY', term: 4,
    startDate: '2026-04-01', endDate: '2026-08-01', status: 'ACTIVE',
    schedule: [
      { dueDate: '2026-05-01', status: 'PAID', amount: 300, paidAmount: 300 },
      { dueDate: '2026-06-01', status: 'PARTIAL', amount: 300, paidAmount: 100 },
      { dueDate: '2026-06-18', status: 'PENDING', amount: 300 },
      { dueDate: '2026-07-01', status: 'PENDING', amount: 300 },
      { dueDate: '2026-04-01', status: 'CANCELLED', amount: 999 },
    ],
    ...overrides,
  };
}

function payment(overrides: Partial<Payment> = {}): Payment {
  return {
    id: 'payment-1', loanId: 'active', clientId: 7, amount: 100,
    paymentDate: '2026-06-10T12:00:00Z', createdAt: '2026-06-10T12:00:00Z',
    paymentMethod: 'CASH', reference: 'REF-OLDER', notes: 'Abono registrado',
    ...overrides,
  };
}

function fixture(): ClientStatementData {
  return {
    client: {
      id: 7, firstName: 'Ana', lastName: 'Marte', identification: '00112345678',
      phone: '8095551234', address: 'Calle Central 10', city: 'Santo Domingo',
      active: true, createdById: 'user', createdAt: '2025-01-10T12:00:00Z',
      updatedAt: '2026-06-10T12:00:00Z',
      loans: [loan(), loan({ id: 'settled', loanNumber: 202, status: 'PAID', principal: 500,
        totalAmount: 600, balance: 0, notes: 'NOTA-SALDADO', schedule: [
          { dueDate: '2025-01-01', status: 'PAID', amount: 600, paidAmount: 600 },
        ] })],
    },
    company: { name: 'Inversiones IWM', taxId: '131123456', phone: '809-555-0100', address: 'Avenida Principal 4' },
    payments: [
      payment(),
      payment({ id: 'payment-settled', loanId: 'settled', amount: 600, reference: 'REF-SETTLED' }),
      payment({ id: 'payment-new', amount: 300, paymentDate: '2026-06-14T12:00:00Z', paymentMethod: 'BANK_TRANSFER', reference: 'REF-NEWEST' }),
      payment({ id: 'foreign', loanId: 'another-client-loan', amount: 9999, reference: 'REF-FOREIGN' }),
    ],
    options: { issuedAt },
  };
}

const builders = [buildClientStatementLetterHtml, buildClientStatementReceiptHtml];

test('summarizes active loans, remaining overdue amount, next due and included payments', () => {
  assert.deepEqual(summarizeClientStatement(fixture()), {
    includedLoansCount: 1, activeLoansCount: 1, settledLoansCount: 0,
    totalPrincipal: 1000, totalContract: 1200, totalPaid: 400, totalBalance: 800,
    recoveryPct: 33.33, overdueInstallmentsCount: 1, overdueAmount: 200,
    nextDueDate: '2026-06-18', nextDueAmount: 300,
    includedPaymentsCount: 2, includedPaymentsTotal: 400, overallStatus: 'CON_ATRASO',
  });
});

test('includes settled loans explicitly and defaults to including a settled-only history', () => {
  const data = fixture();
  data.options!.includeSettled = true;
  const summary = summarizeClientStatement(data);
  assert.equal(summary.includedLoansCount, 2);
  assert.equal(summary.activeLoansCount, 1);
  assert.equal(summary.settledLoansCount, 1);
  assert.equal(summary.totalPrincipal, 1500);
  assert.equal(summary.totalContract, 1800);
  assert.equal(summary.totalPaid, 1000);
  assert.equal(summary.totalBalance, 800);
  assert.equal(summary.recoveryPct, 55.56);
  assert.equal(summary.includedPaymentsTotal, 1000);
  assert.equal(summary.includedPaymentsCount, 3);
  data.client.loans = [data.client.loans[1]];
  delete data.options!.includeSettled;
  assert.equal(summarizeClientStatement(data).overallStatus, 'SALDADO');
  assert.equal(summarizeClientStatement(data).includedLoansCount, 1);
  data.options!.includeSettled = false;
  assert.equal(summarizeClientStatement(data).overallStatus, 'SIN_PRESTAMOS');
  assert.equal(summarizeClientStatement(data).includedPaymentsCount, 0);
});

test('handles empty loans, missing schedules and zero contract without NaN', () => {
  const data = fixture();
  data.client.loans = [];
  assert.deepEqual(summarizeClientStatement(data), {
    includedLoansCount: 0, activeLoansCount: 0, settledLoansCount: 0,
    totalPrincipal: 0, totalContract: 0, totalPaid: 0, totalBalance: 0,
    recoveryPct: 0, overdueInstallmentsCount: 0, overdueAmount: 0,
    nextDueDate: null, nextDueAmount: 0, includedPaymentsCount: 0,
    includedPaymentsTotal: 0, overallStatus: 'SIN_PRESTAMOS',
  });
  for (const build of builders) {
    assert.match(build(data), /Sin préstamos incluidos\./);
    assert.match(build(data), /Sin pagos registrados\./);
  }
  data.client.loans = [loan({ totalAmount: 0, balance: 0, schedule: undefined })];
  assert.equal(summarizeClientStatement(data).recoveryPct, 0);
  assert.equal(summarizeClientStatement(data).overallStatus, 'SALDADO');
});

test('uses Santo Domingo day at UTC midnight, includes today, and honors explicit OVERDUE', () => {
  const data = fixture();
  data.options!.issuedAt = new Date('2026-06-16T02:00:00Z'); // June 15, 10 pm in Santo Domingo.
  data.client.loans = [loan({ schedule: [
    { dueDate: '2026-06-15T00:00:00Z', status: 'PENDING', amount: 10 },
    { dueDate: '2026-06-14', status: 'PARTIAL', amount: 20, paidAmount: 5 },
    { dueDate: '2026-07-01', status: 'OVERDUE', amount: 30, paidAmount: 10 },
    { dueDate: '2026-06-01', status: 'PAID', amount: 100 },
    { dueDate: '2026-06-01', status: 'CANCELLED', amount: 100 },
  ] })];
  const summary = summarizeClientStatement(data);
  assert.equal(summary.overdueInstallmentsCount, 2);
  assert.equal(summary.overdueAmount, 35);
  assert.equal(summary.nextDueDate, '2026-06-15T00:00:00Z');
  assert.equal(summary.nextDueAmount, 10);
  for (const build of builders) {
    const html = build(data);
    assert.match(html, /15\/06\/2026/);
    assert.match(html, /10:00/);
    assert.doesNotMatch(html, /16\/06\/2026/);
  }
});

test('selects earliest non-overdue installment across active loans even when another loan is overdue', () => {
  const data = fixture();
  data.client.loans.push(loan({ id: 'second', loanNumber: 303, schedule: [
    { dueDate: '2026-06-16', status: 'PARTIAL', amount: 125.75, paidAmount: 25.25 },
  ] }));
  assert.equal(summarizeClientStatement(data).nextDueDate, '2026-06-16');
  assert.equal(summarizeClientStatement(data).nextDueAmount, 100.5);
});

test('clamps overpaid rows and negative paid totals, and sums fractional money cleanly', () => {
  const data = fixture();
  data.client.loans = [loan({ principal: 0.1, totalAmount: 0.2, balance: 0.3, schedule: [
    { dueDate: '2026-06-01', status: 'PARTIAL', amount: 10, paidAmount: 20 },
  ] }), loan({ id: 'second', principal: 0.2, totalAmount: 0.1, balance: 0.1, schedule: [] })];
  data.payments = [payment({ amount: 0.1 }), payment({ id: 'two', amount: 0.2 })];
  const summary = summarizeClientStatement(data);
  assert.equal(summary.totalPrincipal, 0.3);
  assert.equal(summary.totalContract, 0.3);
  assert.equal(summary.totalPaid, 0);
  assert.equal(summary.totalBalance, 0.4);
  assert.equal(summary.overdueAmount, 0);
  assert.equal(summary.includedPaymentsTotal, 0.3);
});

test('letter renders company/client details, four KPIs, tables, signatures and print-safe styles', () => {
  const html = buildClientStatementLetterHtml(fixture());
  for (const label of ['Inversiones IWM', '131123456', '809-555-0100', 'Avenida Principal 4',
    'Ana Marte', '001-1234567-8', '(809) 555-1234', 'Calle Central 10', 'Santo Domingo',
    'Cliente desde', 'Saldo pendiente', 'Capital prestado', 'Total pagado', 'Atraso vencido',
    'Detalle de préstamos', 'Condiciones', 'Cuotas pendientes y vencidas', 'Vencida',
    'Historial de pagos', 'Referencia / Nota', 'Emitido por', 'Recibido conforme']) {
    assert.ok(html.includes(label), label);
  }
  assert.equal((html.match(/class="kpi(?:\s[^"]*)?"/g) ?? []).length, 4);
  assert.match(html, /@page\s*\{\s*size:\s*letter portrait;\s*margin:\s*12mm/);
  assert.match(html, /@media print\s*\{\s*\.table-shell\s*\{\s*overflow:\s*visible/);
  assert.match(html, /print-color-adjust:\s*exact/);
  assert.match(html, /<tfoot>/);
  assert.match(html, /\+RD\$300\.00/);
  assert.deepEqual(extractPaperSpec(html), {
    kind: 'document', widthMm: 215.9, heightMm: 279.4, orientation: 'portrait',
  });
});

test('receipt uses real 80mm paper detection and crisp black-and-white content', () => {
  const html = buildClientStatementReceiptHtml(fixture());
  assert.match(html, /@page\s*\{\s*size:\s*80mm auto;\s*margin:\s*0/);
  assert.match(html, /class="receipt"/);
  assert.match(html, /\.receipt\s*\{\s*width:\s*72mm/);
  assert.match(html, /background:\s*#ffffff/);
  assert.match(html, /color:\s*#000000/);
  assert.match(html, /1px dashed #000/);
  assert.match(html, /1\.5px solid #000/);
  assert.deepEqual(extractPaperSpec(html), { kind: 'receipt', widthMm: 80, heightMm: null, orientation: 'portrait' });
  for (const label of ['Ana Marte', '001-1234567-8', '(809) 555-1234', 'CON ATRASO',
    'Préstamo #101', 'TOTAL VENCIDO', 'SALDO PENDIENTE', '*VENCIDA', 'Historial de pagos',
    'REF-NEWEST', 'Transferencia', 'Documento informativo al corte', 'Firma del cliente',
    'Gracias por su preferencia']) assert.ok(html.includes(label), label);
});

test('both builders honor settled and payment toggles, filter foreign loans and sort payments newest first', () => {
  for (const build of builders) {
    const data = fixture();
    const original = structuredClone(data);
    const html = build(data);
    assert.ok(html.indexOf('REF-NEWEST') < html.indexOf('REF-OLDER'));
    assert.doesNotMatch(html, /REF-SETTLED|REF-FOREIGN|NOTA-SALDADO/);
    assert.deepEqual(data, original);
    data.options!.includeSettled = true;
    assert.match(build(data), /REF-SETTLED/);
    assert.match(build(data), /NOTA-SALDADO/);
    data.options!.includeSettled = false;
    assert.doesNotMatch(build(data), /NOTA-SALDADO/);
    data.options!.includePayments = false;
    assert.doesNotMatch(build(data), /Historial de pagos|REF-NEWEST|REF-OLDER/);
    assert.equal(summarizeClientStatement(data).includedPaymentsTotal, 400);
    data.options!.includePayments = true;
    assert.match(build(data), /Historial de pagos/);
  }
});

test('does not mutate frozen loan, schedule or payment arrays', () => {
  const data = fixture();
  for (const item of data.client.loans) {
    item.schedule?.forEach(Object.freeze);
    Object.freeze(item.schedule);
    Object.freeze(item);
  }
  Object.freeze(data.client.loans);
  data.payments.forEach(Object.freeze);
  Object.freeze(data.payments);
  for (const build of builders) assert.doesNotThrow(() => build(data));
  assert.doesNotThrow(() => summarizeClientStatement(data));
});

test('renders Spanish loan statuses and upcoming KPI with an inclusive five-day window', () => {
  for (const [overrides, status] of [
    [{ status: 'PAID', balance: 0, schedule: [] }, 'Saldado'],
    [{ endDate: '2026-06-14', schedule: [] }, 'Vencido'],
    [{ schedule: [{ dueDate: '2026-06-14', amount: 10, status: 'PENDING' }] }, 'Atrasado'],
    [{ schedule: [{ dueDate: '2026-06-20', amount: 10, status: 'PENDING' }] }, 'Próximo'],
    [{ schedule: [{ dueDate: '2026-06-21', amount: 10, status: 'PENDING' }] }, 'A tiempo'],
  ] as Array<[Partial<Loan>, string]>) {
    const data = fixture();
    data.client.loans = [loan(overrides)];
    for (const build of builders) assert.ok(build(data).includes(status), status);
  }
  const data = fixture();
  data.client.loans = [loan({ schedule: [{ dueDate: '2026-06-20', amount: 10, status: 'PENDING' }] })];
  assert.equal(summarizeClientStatement(data).overallStatus, 'AL_DIA');
  assert.match(buildClientStatementLetterHtml(data), /Próximo vencimiento/);
  assert.match(buildClientStatementReceiptHtml(data), /AL DÍA/);
});

test('formats payment methods in Spanish and negative currency before the RD prefix', () => {
  for (const [method, expected] of Object.entries({ CASH: 'Efectivo', TRANSFER: 'Transferencia',
    BANK_TRANSFER: 'Transferencia', CARD: 'Tarjeta', CHEQUE: 'Cheque', UNKNOWN: 'Efectivo' })) {
    const data = fixture();
    data.payments = [payment({ paymentMethod: method, amount: -12.75 })];
    data.client.loans = [loan({ balance: -25.5, schedule: [] })];
    for (const build of builders) {
      const html = build(data);
      assert.ok(html.includes(expected));
      assert.match(html, /−RD\$12\.75/);
      assert.match(html, /−RD\$25\.50/);
      assert.doesNotMatch(html, /RD\$-|\+−RD/);
    }
  }
});

test('letter caps future installments at 16 while always retaining every overdue row', () => {
  const data = fixture();
  data.client.loans = [loan({ schedule: Array.from({ length: 20 }, (_, i) => ({
    dueDate: `2026-07-${String(i + 1).padStart(2, '0')}`, status: 'PENDING', amount: 10,
  })) })];
  const html = buildClientStatementLetterHtml(data);
  assert.match(html, /\.\.\.y 4 cuotas futuras adicionales/);
  assert.match(html, /16\/07\/2026/);
  assert.doesNotMatch(html, /17\/07\/2026/);
  data.client.loans[0].schedule = Array.from({ length: 18 }, (_, i) => ({
    dueDate: `2026-05-${String(i + 1).padStart(2, '0')}`, status: 'OVERDUE', amount: 10,
  }));
  data.client.loans[0].schedule.push({ dueDate: '2026-07-01', status: 'PENDING', amount: 10 });
  const overdueHtml = buildClientStatementLetterHtml(data);
  assert.equal((overdueHtml.match(/>Vencida<\/span>/g) ?? []).length, 18);
  assert.match(overdueHtml, /\.\.\.y 1 cuotas futuras adicionales/);
});

test('receipt limits urgency list to 8 and payment history to 15 with complete totals', () => {
  const data = fixture();
  data.client.loans = [loan({ schedule: Array.from({ length: 10 }, (_, i) => ({
    dueDate: `2026-06-${String(i + 1).padStart(2, '0')}`, status: 'OVERDUE', amount: 10,
  })) })];
  data.payments = Array.from({ length: 17 }, (_, i) => payment({
    id: `p-${i}`, amount: 10, reference: `PAYMENT-REF-${String(i + 1).padStart(2, '0')}`,
    paymentDate: `2026-05-${String(i + 1).padStart(2, '0')}T12:00:00Z`,
  }));
  const html = buildClientStatementReceiptHtml(data);
  assert.equal((html.match(/class="installment"/g) ?? []).length, 8);
  assert.equal((html.match(/class="payment"/g) ?? []).length, 15);
  assert.match(html, /\.\.\.y 2 cuotas adicionales/);
  assert.match(html, /\.\.\.y 2 pagos adicionales incluidos en el total/);
  assert.match(html, /PAYMENT-REF-17/);
  assert.doesNotMatch(html, /PAYMENT-REF-01|PAYMENT-REF-02/);
  assert.match(html, /RD\$170\.00/);
  assert.equal(summarizeClientStatement(data).overdueAmount, 100);
});

test('both documents escape every company/client field, loan notes and payment reference/notes', () => {
  // Field-specific markers ensure omission cannot masquerade as safe escaping.
  const payload = (field: string) => `${field}<script>alert("x")</script><img src="x">&"`;
  const escaped = (field: string) => `${field}&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;&lt;img src=&quot;x&quot;&gt;&amp;&quot;`;
  const data = fixture();
  data.company = { name: payload('company'), taxId: payload('tax'), phone: payload('company-phone'), address: payload('company-address') };
  Object.assign(data.client, {
    firstName: payload('first'), lastName: payload('last'), identification: payload('cedula'),
    phone: payload('phone'), address: payload('address'), city: payload('city'),
  });
  data.client.loans[0].notes = payload('loan-note');
  data.payments = [payment({ reference: payload('reference'), notes: payload('payment-note'), paymentMethod: payload('method') })];
  for (const build of builders) {
    const html = build(data);
    for (const field of ['company', 'tax', 'company-phone', 'company-address', 'first', 'last',
      'cedula', 'phone', 'address', 'city', 'loan-note', 'reference', 'payment-note']) {
      assert.ok(html.includes(escaped(field)), `${build.name}: ${field}`);
    }
    assert.doesNotMatch(html, /<script|<img|alert\("x"\)/i);
    assert.ok(html.includes('Efectivo')); // Unknown methods are normalized, never emitted raw.
    assert.doesNotMatch(html, /method&lt;script/);
  }
});
