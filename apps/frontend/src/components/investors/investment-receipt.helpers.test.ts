import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildInvestmentReceiptWhatsAppUrl,
  formatReceiptCedula,
  formatReceiptDate,
  formatReceiptTerm,
} from './investment-receipt.helpers';

test('formats dates without UTC off-by-one shifting', () => {
  assert.equal(formatReceiptDate('2027-01-15'), '15/01/2027');
  assert.equal(formatReceiptDate('2027-01-15T00:00:00.000Z'), '15/01/2027');
  assert.equal(formatReceiptDate('2027-01-15T18:00:00.000Z', { dateOnly: true }), '15/01/2027');
  assert.equal(formatReceiptDate(), '—');
});

test('formats Dominican cedulas with separators', () => {
  assert.equal(formatReceiptCedula('06182920282'), '061-8292028-2');
  assert.equal(formatReceiptCedula(''), '—');
  assert.equal(formatReceiptCedula(null), '—');
});

test('formats investment terms as readable Spanish labels', () => {
  assert.equal(formatReceiptTerm('12m'), '12 meses');
  assert.equal(formatReceiptTerm('6m'), '6 meses');
  assert.equal(formatReceiptTerm('indefinido'), 'Indefinido');
  assert.equal(formatReceiptTerm(undefined), 'Indefinido');
});

test('builds WhatsApp links with DR country prefix and rejects missing phones', () => {
  const url = buildInvestmentReceiptWhatsAppUrl({
    phone: '809-555-1234',
    investorName: 'Ana Pérez',
    investmentCode: 'INV-001',
    capitalFormatted: 'RD$ 100,000.00',
    rate: 2.5,
    monthlyReturnFormatted: 'RD$ 2,500.00',
    startDateLabel: '15/01/2027',
    termLabel: '12 meses',
  });

  assert.ok(url);
  assert.ok(url!.startsWith('https://wa.me/18095551234?text='));
  const decoded = decodeURIComponent(url!.split('?text=')[1]);
  assert.match(decoded, /Ana Pérez/);
  assert.match(decoded, /INV-001/);

  assert.equal(
    buildInvestmentReceiptWhatsAppUrl({
      phone: undefined,
      investorName: 'Ana Pérez',
      investmentCode: 'INV-001',
      capitalFormatted: 'RD$ 100,000.00',
      rate: 2.5,
      monthlyReturnFormatted: 'RD$ 2,500.00',
      startDateLabel: '15/01/2027',
      termLabel: '12 meses',
    }),
    null,
  );
});
