import assert from 'node:assert/strict';
import test from 'node:test';
import type { ClientDetail } from '@inversiones/shared';
import {
  buildClientProfileGroups,
  formatClientCedula,
  formatClientPhone,
  formatFileSizeCompact,
  getClientPrimaryPortfolio,
  getLoanBalanceCaption,
  getLoanInstallmentsDisplay,
  getLoanBalanceSubtitle,
  getLoanPortfolioBarColors,
  getLoanPortfolioVisual,
  isRenewalEligible,
  isSettledClientLoan,
  partitionClientLoans,
  sortClientLoansChronologically,
} from './client-detail.helpers.ts';

test('identifies only PAID client loans as settled', () => {
  assert.equal(isSettledClientLoan({ status: 'PAID' }), true);
  for (const status of ['ACTIVE', 'OVERDUE', 'RESTRUCTURED', 'WRITTEN_OFF']) {
    assert.equal(isSettledClientLoan({ status }), false, status);
  }
});

test('sorts client loans chronologically with the newest loan last without mutating input', () => {
  const loans = [
    { id: 'loan-3', loanNumber: 3, startDate: '2026-03-01' },
    { id: 'loan-2b', loanNumber: 2, startDate: '2026-02-15' },
    { id: 'loan-1', loanNumber: 1, startDate: '2026-01-01' },
    { id: 'loan-2a', loanNumber: 2, startDate: '2026-02-01' },
  ] as const;

  const sorted = sortClientLoansChronologically(loans);

  assert.deepEqual(
    sorted.map((loan) => loan.id),
    ['loan-1', 'loan-2a', 'loan-2b', 'loan-3'],
  );
  assert.deepEqual(
    loans.map((loan) => loan.id),
    ['loan-3', 'loan-2b', 'loan-1', 'loan-2a'],
  );
  assert.notEqual(sorted, loans);
});

test('uses the loan id as the final chronological sort tie-breaker', () => {
  const sorted = sortClientLoansChronologically([
    { id: 'loan-b', loanNumber: 4, startDate: '2026-04-01' },
    { id: 'loan-a', loanNumber: 4, startDate: '2026-04-01' },
  ]);

  assert.deepEqual(
    sorted.map((loan) => loan.id),
    ['loan-a', 'loan-b'],
  );
});

test('partitions active and settled client loans chronologically without mutating input', () => {
  const loans = Object.freeze([
    { id: 'loan-5', loanNumber: 5, status: 'PAID', startDate: '2026-05-01' },
    { id: 'loan-2', loanNumber: 2, status: 'ACTIVE', startDate: '2026-02-01' },
    { id: 'loan-4', loanNumber: 4, status: 'WRITTEN_OFF', startDate: '2026-04-01' },
    { id: 'loan-1', loanNumber: 1, status: 'PAID', startDate: '2026-01-01' },
    { id: 'loan-3', loanNumber: 3, status: 'OVERDUE', startDate: '2026-03-01' },
  ]);

  const partitioned = partitionClientLoans(loans);

  assert.deepEqual(
    partitioned.activeLoans.map((loan) => loan.id),
    ['loan-2', 'loan-3', 'loan-4'],
  );
  assert.deepEqual(
    partitioned.settledLoans.map((loan) => loan.id),
    ['loan-1', 'loan-5'],
  );
  assert.deepEqual(
    loans.map((loan) => loan.id),
    ['loan-5', 'loan-2', 'loan-4', 'loan-1', 'loan-3'],
  );
});

test('displays paid installments for a finite loan', () => {
  assert.deepEqual(
    getLoanInstallmentsDisplay(
      {
        interestType: 'FIXED',
        term: 6,
        status: 'ACTIVE',
        balance: 4000,
        schedule: [
          { dueDate: '2026-01-15', status: 'PAID' },
          { dueDate: '2026-02-15', status: 'PAID' },
          { dueDate: '2026-05-15', status: 'PENDING' },
        ],
      },
      new Date(2026, 3, 15, 12),
    ),
    { paid: 2, totalLabel: '6', label: '2/6', isIndefinite: false, overdueCount: 0 },
  );
});

test('displays indefinite loans with an x total and no overdue installments when current', () => {
  const now = new Date(2026, 3, 15, 12);

  assert.deepEqual(
    getLoanInstallmentsDisplay(
      {
        interestType: 'INDEFINITE',
        term: 0,
        status: 'ACTIVE',
        balance: 5000,
        paymentFreq: 'MONTHLY',
        schedule: [{ dueDate: '2026-05-15', status: 'PENDING' }],
      },
      now,
    ),
    { paid: 0, totalLabel: 'x', label: '0/x', isIndefinite: true, overdueCount: 0 },
  );

  assert.deepEqual(
    getLoanInstallmentsDisplay(
      {
        interestType: 'INDEFINITE',
        term: 0,
        status: 'ACTIVE',
        balance: 5000,
        schedule: [{ dueDate: '2026-03-15', status: 'PAID' }],
      },
      now,
    ),
    { paid: 1, totalLabel: 'x', label: '1/x', isIndefinite: true, overdueCount: 0 },
  );
});

test('counts three elapsed monthly cycles for an indefinite loan three months past due', () => {
  const display = getLoanInstallmentsDisplay(
    {
      interestType: 'INDEFINITE',
      term: 0,
      status: 'ACTIVE',
      balance: 5000,
      paymentFreq: 'MONTHLY',
      schedule: [{ dueDate: '2026-01-15', status: 'PENDING' }],
    },
    new Date(2026, 3, 15, 12),
  );

  assert.equal(display.overdueCount, 3);
});

test('counts three elapsed biweekly cycles for an indefinite loan 35 days past due', () => {
  const display = getLoanInstallmentsDisplay(
    {
      interestType: 'INDEFINITE',
      term: 0,
      status: 'ACTIVE',
      balance: 5000,
      paymentFreq: 'BIWEEKLY',
      schedule: [{ dueDate: '2026-03-11', status: 'PENDING' }],
    },
    new Date(2026, 3, 15, 12),
  );

  assert.equal(display.overdueCount, 3);
});

test('does not report overdue installments for a settled indefinite loan', () => {
  const display = getLoanInstallmentsDisplay(
    {
      interestType: 'INDEFINITE',
      term: 0,
      status: 'PAID',
      balance: 0,
      paymentFreq: 'MONTHLY',
      schedule: [{ dueDate: '2025-01-15', status: 'OVERDUE' }],
    },
    new Date(2026, 3, 15, 12),
  );

  assert.deepEqual(display, {
    paid: 0,
    totalLabel: 'x',
    label: '0/x',
    isIndefinite: true,
    overdueCount: 0,
  });
});

test('formats cedula values', () => {
  assert.equal(formatClientCedula('00112345678'), '001-1234567-8');
  assert.equal(formatClientCedula('001-1234567-8'), '001-1234567-8');
  assert.equal(formatClientCedula(null), '—');
});

test('formats phone values', () => {
  assert.equal(formatClientPhone('8095551111'), '(809) 555-1111');
  assert.equal(formatClientPhone('18095551111'), '+1 (809) 555-1111');
  assert.equal(formatClientPhone(''), '—');
  assert.equal(formatClientPhone(null), '—');
});

test('formats compact file sizes', () => {
  assert.equal(formatFileSizeCompact(2048), '2 KB');
  assert.equal(formatFileSizeCompact(1024 * 1024 * 1.5), '1.5 MB');
  assert.equal(formatFileSizeCompact(0), '');
  assert.equal(formatFileSizeCompact(null), '');
});

test('determines renewal eligibility', () => {
  assert.equal(
    isRenewalEligible({ isOpen: true, isLate: false, progressPct: 40, punctualityScore: 80 }),
    true,
  );
  assert.equal(
    isRenewalEligible({ isOpen: true, isLate: true, progressPct: 60, punctualityScore: 90 }),
    false,
  );
  assert.equal(
    isRenewalEligible({ isOpen: true, isLate: false, progressPct: 39, punctualityScore: 90 }),
    false,
  );
  assert.equal(
    isRenewalEligible({ isOpen: true, isLate: false, progressPct: 60, punctualityScore: 79 }),
    false,
  );
  assert.equal(
    isRenewalEligible({ isOpen: true, isLate: false, progressPct: 60, punctualityScore: null }),
    false,
  );
});

test('resolves the client primary portfolio', () => {
  assert.equal(
    getClientPrimaryPortfolio([
      { status: 'PAID', balance: 0, portfolio: { name: 'Cartera Antigua' } },
      { status: 'ACTIVE', balance: 5000, portfolio: { name: 'Cartera Vigente' } },
    ]),
    'Cartera Vigente',
  );
  assert.equal(
    getClientPrimaryPortfolio([
      { status: 'PAID', balance: 0, portfolio: { name: 'Cartera Antigua' } },
      { status: 'ACTIVE', balance: 5000, portfolio: { name: '   ' } },
    ]),
    'Cartera Antigua',
  );
  assert.equal(
    getClientPrimaryPortfolio([
      { status: 'ACTIVE', balance: 5000, portfolio: { name: '   ' } },
      { status: 'PAID', balance: 0, portfolio: null },
    ]),
    'General',
  );
  assert.equal(getClientPrimaryPortfolio([]), 'General');
});

test('resolves distinct portfolio visual accents using saved color or fallback', () => {
  assert.deepEqual(getLoanPortfolioVisual(null), {
    key: 'general',
    name: 'General',
    accentHex: null,
    isGeneral: true,
  });

  assert.deepEqual(
    getLoanPortfolioVisual({ id: 'p-1', name: 'Regalía 2026', color: '#9a5508' }),
    {
      key: 'p-1',
      name: 'Regalía 2026',
      accentHex: '#9A5508',
      isGeneral: false,
    },
  );

  const regaliaFallback = getLoanPortfolioVisual({ id: 'p-2', name: 'Regalía Diciembre' });
  const sueldoFallback = getLoanPortfolioVisual({ id: 'p-3', name: 'Sueldo 14' });
  assert.equal(regaliaFallback.isGeneral, false);
  assert.equal(sueldoFallback.isGeneral, false);
  assert.notEqual(regaliaFallback.accentHex, sueldoFallback.accentHex);
});

test('returns no portfolio bar colors for General or invalid hex strings', () => {
  const general = getLoanPortfolioVisual(null);
  assert.equal(getLoanPortfolioBarColors(general), null);

  for (const accentHex of ['', '#12', '#1234', '#12345', '#1234567', '#12345678', '#ggg', '9a5508', 'red']) {
    assert.equal(getLoanPortfolioBarColors({ ...general, accentHex }), null, accentHex);
  }
});

test('uses the saved portfolio color for translucent bar colors without mutating the visual', () => {
  const visual = Object.freeze({
    key: 'regalia',
    name: 'Regalía Diciembre',
    accentHex: '#9a5508',
    isGeneral: false,
  });
  const expected = {
    backgroundColor: '#9A55081A',
    borderColor: '#9A55084D',
    accentColor: '#9A5508',
  };

  assert.deepEqual(getLoanPortfolioBarColors(visual), expected);
  assert.deepEqual(getLoanPortfolioBarColors(visual), expected);
  assert.equal(visual.accentHex, '#9a5508');
});

test('expands short hex colors for portfolio bars', () => {
  assert.deepEqual(
    getLoanPortfolioBarColors({ key: 'short', name: 'Short', accentHex: '#0af', isGeneral: false }),
    {
      backgroundColor: '#00AAFF1A',
      borderColor: '#00AAFF4D',
      accentColor: '#00AAFF',
    },
  );
});

test('produces distinct bar colors for different portfolios', () => {
  const regalia = getLoanPortfolioBarColors(
    getLoanPortfolioVisual({ id: 'regalia', name: 'Regalía Diciembre' }),
  );
  const sueldo = getLoanPortfolioBarColors(
    getLoanPortfolioVisual({ id: 'sueldo', name: 'Sueldo 14' }),
  );

  assert.ok(regalia);
  assert.ok(sueldo);
  assert.notEqual(regalia.backgroundColor, sueldo.backgroundColor);
  assert.notEqual(regalia.borderColor, sueldo.borderColor);
  assert.notEqual(regalia.accentColor, sueldo.accentColor);
});

test('resolves loan balance subtitle without misleading reference amount', () => {
  assert.deepEqual(
    getLoanBalanceSubtitle({ principal: 100000, totalAmount: 150000, balance: 96400 }),
    { label: 'Saldo de', referenceAmount: 150000 },
  );
  assert.deepEqual(
    getLoanBalanceSubtitle({ principal: 12000, totalAmount: 800, balance: 12000 }),
    { label: 'Capital', referenceAmount: 12000 },
  );
  assert.deepEqual(
    getLoanBalanceSubtitle({ principal: 0, totalAmount: 0, balance: 5000 }),
    { label: 'Saldo actual', referenceAmount: 5000 },
  );
});

test('resolves loan balance caption without redundant labels', () => {
  assert.deepEqual(
    getLoanBalanceCaption({ principal: 100000, totalAmount: 150000, balance: 96400 }),
    { label: 'de', referenceAmount: 150000 },
  );
  assert.equal(
    getLoanBalanceCaption({ principal: 12000, totalAmount: 800, balance: 12000 }),
    null,
  );
  assert.deepEqual(
    getLoanBalanceCaption({ principal: 12000, totalAmount: 800, balance: 8500 }),
    { label: 'Capital', referenceAmount: 12000 },
  );
});

function baseClient(overrides: Partial<ClientDetail> = {}): ClientDetail {
  return {
    id: 1,
    createdById: 'user-1',
    active: true,
    createdAt: '2025-01-15T00:00:00.000Z',
    updatedAt: '2025-01-15T00:00:00.000Z',
    firstName: 'Ana',
    lastName: 'Díaz',
    loans: [],
    ...overrides,
  };
}

test('builds only base profile groups when optional fields are empty', () => {
  const groups = buildClientProfileGroups(baseClient());
  assert.equal(groups.length, 2);
  assert.deepEqual(
    groups.map((group) => group.title),
    ['Identificación y contacto', 'Datos personales'],
  );
  assert.equal(groups[0].items.find((item) => item.label === 'Cédula')?.value, '—');
  assert.equal(groups[0].items.find((item) => item.label === 'Cliente desde')?.value, '15 de enero de 2025');
});

test('builds all four profile groups with work and guarantor fields', () => {
  const groups = buildClientProfileGroups(
    baseClient({
      identification: '00112345678',
      phone: '8095551111',
      incomeType: 'Salario',
      occupation: 'Docente',
      workplace: 'Escuela',
      monthlyIncome: 45000,
      workTenure: '3 años',
      guarantorName: 'Luis Díaz',
      guarantorRelation: 'Hermano',
      guarantorPhone: '18095552222',
      guarantorIdentification: '40212345678',
      referenceName: 'Rosa Pérez',
      referencePhone: '8095553333',
    }),
  );

  assert.equal(groups.length, 4);
  assert.deepEqual(
    groups.map((group) => group.title),
    ['Identificación y contacto', 'Datos personales', 'Información laboral', 'Garante y referencia'],
  );
  assert.equal(groups[0].items.find((item) => item.label === 'Cédula')?.value, '001-1234567-8');
  assert.equal(groups[0].items.find((item) => item.label === 'Teléfono')?.value, '(809) 555-1111');
  assert.equal(groups[2].items.find((item) => item.label === 'Ingreso mensual')?.value, 'RD$ 45,000');
  assert.equal(
    groups[3].items.find((item) => item.label === 'Teléfono garante')?.value,
    '+1 (809) 555-2222',
  );
});

test('adds Control de crédito profile group when creditLimit or blacklisted is set', () => {
  const groups = buildClientProfileGroups(
    baseClient({
      creditLimit: 80000,
      blacklisted: true,
      blacklistReason: 'Incumplimiento previo',
    }),
  );

  const creditGroup = groups.find((group) => group.title === 'Control de crédito');
  assert.ok(creditGroup, 'Control de crédito group should exist');
  assert.equal(
    creditGroup.items.find((item) => item.label === 'Límite de crédito')?.value,
    'RD$ 80,000',
  );
  assert.equal(
    creditGroup.items.find((item) => item.label === 'Lista negra')?.value,
    'Bloqueado en lista negra',
  );
  assert.equal(
    creditGroup.items.find((item) => item.label === 'Motivo de bloqueo')?.value,
    'Incumplimiento previo',
  );
});
