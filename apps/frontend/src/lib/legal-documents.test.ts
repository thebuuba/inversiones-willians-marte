import assert from 'node:assert/strict';
import test from 'node:test';
import {
  amountToSpanishWords,
  buildAccountStatementHtml,
  buildLoanContractHtml,
  buildPayoffLetterHtml,
  buildPromissoryNoteHtml,
  escapeHtml,
  formatLegalDate,
} from './legal-documents.ts';

const COMPANY = {
  name: 'Inversiones Willians Marte S.R.L.',
  taxId: '1-31-12345-6',
  address: 'Av. Winston Churchill 100, Santo Domingo',
  phone: '809-555-0101',
  email: 'info@iwm.do',
};

const BORROWER = {
  name: 'Juan Pérez',
  identification: '001-1391820-4',
  address: 'Calle El Sol 12, Santiago',
  phone: '809-555-0202',
};

test('amountToSpanishWords formats Dominican pesos in uppercase with cents', () => {
  assert.equal(
    amountToSpanishWords(15500.5),
    'QUINCE MIL QUINIENTOS PESOS DOMINICANOS CON 50/100',
  );
  assert.equal(amountToSpanishWords(0), 'CERO PESOS DOMINICANOS CON 00/100');
  assert.equal(amountToSpanishWords(1), 'UN PESO DOMINICANO CON 00/100');
  assert.equal(amountToSpanishWords(21.5), 'VEINTIÚN PESOS DOMINICANOS CON 50/100');
  assert.equal(amountToSpanishWords(100), 'CIEN PESOS DOMINICANOS CON 00/100');
  assert.equal(amountToSpanishWords(1000), 'MIL PESOS DOMINICANOS CON 00/100');
  assert.equal(amountToSpanishWords(21000), 'VEINTIÚN MIL PESOS DOMINICANOS CON 00/100');
  assert.equal(
    amountToSpanishWords(1_250_001.09),
    'UN MILLÓN DOSCIENTOS CINCUENTA MIL UN PESOS DOMINICANOS CON 09/100',
  );
});

test('escapeHtml escapes all XSS-sensitive characters', () => {
  assert.equal(
    escapeHtml(`<script>alert("x")</script> & 'quote'`),
    '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;quote&#39;',
  );
  assert.equal(escapeHtml(null), '');
});

test('formatLegalDate renders Dominican Spanish long dates without timezone drift', () => {
  assert.equal(formatLegalDate('2026-12-15'), '15 de diciembre de 2026');
  assert.equal(formatLegalDate('2026-01-05T23:30:00.000Z'), '05 de enero de 2026');
  assert.equal(formatLegalDate(null), '____');
});

test('buildLoanContractHtml renders formal contract with every required section', () => {
  const html = buildLoanContractHtml({
    company: COMPANY,
    loanNumber: 48,
    date: '2026-12-15',
    borrower: BORROWER,
    guarantor: {
      name: 'María Gómez',
      identification: '402-2345678-9',
      phone: '809-555-0303',
      relation: 'Hermana',
    },
    collaterals: [
      {
        type: 'VEHICLE',
        description: 'Toyota Corolla 2019',
        serialOrPlate: 'A123456',
        estimatedValue: 850000,
      },
    ],
    principal: 15500.5,
    closingFeeAmount: 500,
    interestRate: 12,
    interestType: 'FLAT',
    paymentFrequency: 'MONTHLY',
    term: 6,
    installmentAmount: 3000,
    firstDueDate: '2027-01-15',
    notes: 'Pago puntual los días 15.',
  });

  assert.match(html, /<!DOCTYPE html>/);
  assert.match(html, /@page\s*\{[^}]*size:\s*letter;/);
  assert.match(html, /Inversiones Willians Marte S\.R\.L\./);
  assert.match(html, /RNC:\s*1-31-12345-6/);
  assert.match(html, /Av\. Winston Churchill 100/);
  assert.match(html, /809-555-0101/);
  assert.match(html, /Contrato de Préstamo/i);
  assert.match(html, /#48/);
  assert.match(html, /Juan Pérez/);
  assert.match(html, /001-1391820-4/);
  assert.match(html, /Calle El Sol 12, Santiago/);
  assert.match(html, /María Gómez/);
  assert.match(html, /402-2345678-9/);
  assert.match(html, /Toyota Corolla 2019/);
  assert.match(html, /A123456/);
  assert.match(html, /QUINCE MIL QUINIENTOS PESOS DOMINICANOS CON 50\/100/);
  assert.match(html, /Comisión de cierre/);
  assert.match(html, /RD\$\s*500\.00/);
  assert.match(html, /Monto neto desembolsado/);
  assert.match(html, /RD\$\s*15,000\.50/);
  assert.match(html, /12%/);
  assert.match(html, /Mensual/);
  assert.match(html, /15 de enero de 2027/);
  assert.match(html, /EL DEUDOR/);
  assert.match(html, /EL GARANTE/);
  assert.match(html, /REPRESENTANTE LEGAL/);
});

test('buildLoanContractHtml omits fee section when there is no closing fee', () => {
  const html = buildLoanContractHtml({
    company: COMPANY,
    loanNumber: 7,
    borrower: BORROWER,
    principal: 10000,
    interestRate: 10,
    term: 4,
    installmentAmount: 2500,
    firstDueDate: '2027-02-01',
  });
  assert.doesNotMatch(html, /Comisión de cierre/);
  assert.doesNotMatch(html, /Monto neto desembolsado/);
  assert.match(html, /EL GARANTE/);
});

test('legal document generators escape every dynamic string against XSS', () => {
  const malicious = {
    name: '<script>alert("xss")</script>',
    identification: '"><img src=x onerror=alert(1)>',
    address: '<b>Dirección</b>',
    phone: '809-000-0000',
  };
  const contract = buildLoanContractHtml({
    company: { ...COMPANY, name: '<svg onload=alert(1)>' },
    loanNumber: '<b>99</b>',
    borrower: malicious,
    notes: '<iframe src="evil"></iframe>',
    principal: 5000,
    interestRate: 5,
    term: 1,
    installmentAmount: 5250,
    firstDueDate: '2027-01-01',
  });
  assert.doesNotMatch(contract, /<script/i);
  assert.doesNotMatch(contract, /<img/i);
  assert.doesNotMatch(contract, /<svg/i);
  assert.doesNotMatch(contract, /<iframe/i);
  assert.match(contract, /&lt;script&gt;alert\(&quot;xss&quot;\)&lt;\/script&gt;/);

  const promissory = buildPromissoryNoteHtml({
    company: COMPANY,
    loanNumber: 1,
    amount: 1000,
    borrower: malicious,
    guarantor: malicious,
  });
  assert.doesNotMatch(promissory, /<script/i);
  assert.doesNotMatch(promissory, /<img/i);
  assert.match(promissory, /&lt;img src=x onerror=alert\(1\)&gt;/);

  const payoff = buildPayoffLetterHtml({
    company: COMPANY,
    loanNumber: 1,
    clientName: malicious.name,
    clientIdentification: malicious.identification,
    originalPrincipal: 1000,
    totalPaid: 1000,
    settlementDate: '2026-12-20',
  });
  assert.doesNotMatch(payoff, /<script/i);
  assert.doesNotMatch(payoff, /<img/i);
});

test('buildPromissoryNoteHtml renders amount in words, solidary guarantor and domicile', () => {
  const html = buildPromissoryNoteHtml({
    company: COMPANY,
    loanNumber: 91,
    date: '2026-12-15',
    amount: 15500.5,
    borrower: BORROWER,
    guarantor: {
      name: 'Pedro López',
      identification: '001-0000000-0',
      address: 'Santo Domingo Este',
      phone: '829-555-0404',
      relation: 'Padre',
    },
    maturityDate: '2027-06-15',
    firstDueDate: '2027-01-15',
    installments: 6,
    installmentAmount: 3000,
    interestRate: 12,
    paymentFrequency: 'MONTHLY',
    domicile: 'Santo Domingo, Distrito Nacional',
  });

  assert.match(html, /PAGAR[EÉ] Notarial \/ Simple/i);
  assert.match(html, /RD\$\s*15,500\.50/);
  assert.match(html, /QUINCE MIL QUINIENTOS PESOS DOMINICANOS CON 50\/100/);
  assert.match(html, /fiador solidario/i);
  assert.match(html, /Pedro López/);
  assert.match(html, /renunciando expresamente a los beneficios de excusión/i);
  assert.match(html, /Santo Domingo, Distrito Nacional/);
  assert.match(html, /15 de junio de 2027/);
  assert.match(html, /EL DEUDOR/);
  assert.match(html, /EL GARANTE SOLIDARIO/);
  assert.match(html, /EL ACREEDOR/);
  assert.match(html, /@page\s*\{[^}]*size:\s*letter;/);
});

test('buildPayoffLetterHtml certifies zero balance and lists settlement data', () => {
  const html = buildPayoffLetterHtml({
    company: COMPANY,
    loanNumber: 48,
    clientName: 'Ana Martínez',
    clientIdentification: '001-1391820-4',
    settlementDate: '2026-12-20',
    originalPrincipal: 25000,
    totalPaid: 27500,
    lastPaymentDate: '2026-12-19',
    issuedBy: 'Willians Marte',
  });

  assert.match(html, /Carta de Saldo \/ Finiquito/i);
  assert.match(html, /#48/);
  assert.match(html, /Ana Martínez/);
  assert.match(html, /RD\$\s*0\.00/);
  assert.match(html, /RD\$\s*25,000\.00/);
  assert.match(html, /RD\$\s*27,500\.00/);
  assert.match(html, /20 de diciembre de 2026/);
  assert.match(html, /19\/12\/2026/);
  assert.match(html, /Willians Marte/);
  assert.match(html, /Inversiones Willians Marte S\.R\.L\./);
  assert.match(html, /@page\s*\{[^}]*size:\s*letter;/);
});

test('buildAccountStatementHtml renders summary, schedule and payment history', () => {
  const html = buildAccountStatementHtml({
    company: COMPANY,
    loanNumber: 48,
    clientName: 'Ana Martínez',
    clientIdentification: '001-1391820-4',
    generatedAt: '2026-12-20',
    loan: {
      principal: 10000,
      balance: 4000,
      interestRate: 10,
      interestType: 'FLAT',
      paymentFrequency: 'MONTHLY',
      term: 4,
      startDate: '2026-09-01',
      status: 'ACTIVE',
      nextDueDate: '2027-01-01',
    },
    schedule: [
      {
        dueDate: '2026-10-01',
        amount: 2500,
        principalPart: 2000,
        interestPart: 500,
        status: 'PAID',
        paidAmount: 2500,
        paidDate: '2026-10-01',
      },
      {
        dueDate: '2026-11-01',
        amount: 2500,
        principalPart: 2000,
        interestPart: 500,
        status: 'PAID',
        paidAmount: 2500,
      },
      {
        dueDate: '2026-12-01',
        amount: 2500,
        principalPart: 2000,
        interestPart: 500,
        status: 'OVERDUE',
        paidAmount: 0,
      },
      {
        dueDate: '2027-01-01',
        amount: 2500,
        principalPart: 2000,
        interestPart: 500,
        status: 'PENDING',
      },
    ],
    payments: [
      {
        receiptNumber: 12,
        paymentDate: '2026-10-01',
        amount: 2500,
        paymentMethod: 'Efectivo',
        reference: 'REF-1',
        receivedBy: { name: 'Carlos Pérez' },
      },
      {
        receiptNumber: 13,
        paymentDate: '2026-11-01',
        amount: 2500,
        discountAmount: 100,
        paymentMethod: 'Transferencia',
      },
    ],
  });

  assert.match(html, /Estado de Cuenta del Préstamo/i);
  assert.match(html, /#48/);
  assert.match(html, /Ana Martínez/);
  assert.match(html, /RD\$\s*4,000\.00/);
  assert.match(html, /RD\$\s*5,000\.00/);
  assert.match(html, /RD\$\s*2,500\.00/);
  assert.match(html, /Calendario de Cuotas/i);
  assert.match(html, /01\/12\/2026/);
  assert.match(html, /01\/10\/2026/);
  assert.match(html, /Historial de Pagos/i);
  assert.match(html, /Efectivo/);
  assert.match(html, /Transferencia/);
  assert.match(html, /Carlos Pérez/);
  assert.match(html, /Atrasada/);
  assert.match(html, /Pendiente/);
  assert.match(html, /@page\s*\{[^}]*size:\s*letter;/);
});

test('buildAccountStatementHtml handles empty schedule and payments safely', () => {
  const html = buildAccountStatementHtml({
    company: COMPANY,
    loanNumber: 2,
    clientName: 'Cliente',
    loan: {
      principal: 1000,
      balance: 0,
      interestRate: 0,
      term: 1,
    },
    schedule: [],
    payments: [],
  });
  assert.match(html, /No hay cuotas registradas/);
  assert.match(html, /No se registran pagos/);
  assert.match(html, /RD\$\s*0\.00/);
});
