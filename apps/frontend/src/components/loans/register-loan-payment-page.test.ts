import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  buildPaymentAllocationPreview,
  computeReducedInstallmentPreview,
  getLoanPaymentSummary,
  getOutstandingScheduledAmount,
} from './loan-payment.helpers.ts';

const pageSource = readFileSync(
  new URL('./register-loan-payment-page.tsx', import.meta.url),
  'utf8',
);
const pickerSource = readFileSync(new URL('./loan-payment-picker.tsx', import.meta.url), 'utf8');
const loansApiSource = readFileSync(new URL('../../lib/api/loans.ts', import.meta.url), 'utf8');
const modalsSource = readFileSync(new URL('./loan-payment-modals.tsx', import.meta.url), 'utf8');
const payoffAssistantSource = readFileSync(
  new URL('./loan-payoff-assistant-card.tsx', import.meta.url),
  'utf8',
);
const source = [pageSource, pickerSource, modalsSource, payoffAssistantSource].join('\n');

test('warns about recent loan payments and requires confirmation before applying another', () => {
  assert.match(source, /findRecentPayment\(loan\.payments, \{ targetDate: paymentDate \}\)/);
  assert.match(source, /\[loan\.payments, paymentDate\]/);
  assert.match(
    source,
    /<RecentPaymentBanner\s+match=\{loanOpen \? recentPayment : null\}\s+currentAmount=\{amountNumber\}/,
  );
  assert.match(
    source,
    /if \(!canSubmit \|\| inFlight\.current\) return;\s*if \(recentPayment\) \{\s*setConfirmDuplicateOpen\(true\);\s*return;/,
  );
  assert.match(
    source,
    /async function executePayment\(\)[\s\S]*?setConfirmDuplicateOpen\(false\)[\s\S]*?await createPayment\(/,
  );
  assert.match(
    source,
    /<RecentPaymentConfirmModal\s+open=\{confirmDuplicateOpen\}\s+match=\{recentPayment\}/,
  );
  assert.match(source, /onCancel=\{\(\) => setConfirmDuplicateOpen\(false\)\}/);
  assert.match(source, /onConfirm=\{\(\) => void executePayment\(\)\}/);
});

test('collection page uses luminous Polymet surfaces and clean UTF-8', () => {
  assert.match(source, /iwm-collection-hero-gradient/);
  assert.match(source, /rounded-panel/);
  assert.doesNotMatch(source, /bg-text-primary|bg-black|alert\s*\(/);
  assert.doesNotMatch(source, /#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})\b/i);
  assert.doesNotMatch(source, /\uFFFD|\u00C3[\u00A1\u00A9\u00AD\u00B3\u00BA\u00B1]|\u00E2\u20AC/);
});

test('collection page offers the five office payment methods and three application modes', () => {
  for (const label of [
    'Efectivo',
    'Depósito bancario',
    'Tarjeta de crédito',
    'Cheque',
    'Otro',
    'Automático',
    'Cuota de capital e interés',
    'Reducir monto de cuotas',
  ]) {
    assert.ok(source.includes(label), label);
  }
  assert.doesNotMatch(source, /gubernamental/i);
  for (const mode of ['AUTOMATIC', 'INSTALLMENT', 'REDUCE_INSTALLMENT']) {
    assert.ok(source.includes(mode), mode);
  }
});

test('collection page defaults the payment method from the selected portfolio', () => {
  assert.match(loansApiSource, /defaultPaymentMethod\?: string \| null;/);
  assert.match(
    pageSource,
    /import \{ inferDefaultPaymentMethodForPortfolio \} from '@inversiones\/shared';/,
  );
  assert.match(
    pageSource,
    /useState<string>\(\(\) =>\s*inferDefaultPaymentMethodForPortfolio\(initialLoan\.portfolio\),?\s*\)/,
  );
  assert.match(
    pageSource,
    /const portfolioDefaultMethod = inferDefaultPaymentMethodForPortfolio\(loan\.portfolio\);/,
  );
  assert.match(pageSource, /portfolioDefaultMethod !== 'Efectivo' && loan\.portfolio\?\.name/);
  assert.match(pageSource, /Por defecto · \{loan\.portfolio\.name\}/);
});

test('collection page keeps advanced payment options collapsed until needed', () => {
  assert.match(pageSource, /const \[advancedOpen, setAdvancedOpen\] = useState\(false\)/);
  assert.match(pageSource, /aria-expanded=\{advancedOpen\}/);
  assert.match(pageSource, /aria-controls="payment-options"/);
  assert.match(pageSource, /\{advancedOpen && \(/);
  assert.match(pageSource, /function changeMode[\s\S]*?setAdvancedOpen\(true\)/);
  assert.match(
    pageSource,
    /function changeDiscountAmount[\s\S]*?parseCurrencyInput\(value\) > 0[\s\S]*?setAdvancedOpen\(true\)/,
  );
  assert.match(pageSource, /async function settleLoan[\s\S]*?setAdvancedOpen\(true\)/);
  assert.match(pageSource, /setAdvancedOpen\(true\);[\s\S]*?Solo interés hoy/);
});

test('collection status renders upcoming loans distinctly', () => {
  assert.match(pickerSource, /loan\.collectionStatus === 'UPCOMING'/);
  assert.match(
    pickerSource,
    /label: 'Próximo', className: loanStatusVisuals\.UPCOMING\.badgeClassName/,
  );
});

test('collection page integrates mora editing, the five actions and both receipt modals', () => {
  for (const label of [
    'Pencil',
    'Editar mora',
    'Procesar pago',
    'Acuerdo de pago',
    'Saldar',
    'Ver cuotas',
    'Ver recibos',
    'LoanPaymentReceiptModal',
    'EditPaymentReceiptModal',
  ]) {
    assert.ok(source.includes(label), label);
  }
  assert.match(source, /getPayoffQuote/);
  assert.match(source, /@radix-ui\/react-dialog/);
  assert.match(source, /lateFeeOverride/);
  assert.match(source, /interestAmount/);
  assert.match(source, /principalAmount/);
});

test('collection layout places loan summary with monthly rate on the left and actions in a separate right card', () => {
  assert.match(source, /formatMonthlyInterestRate\(loan\.interestRate, loan\.paymentFreq\)/);
  assert.match(source, /\{monthlyRateLabel\} mensual/);
  assert.doesNotMatch(source, /Panel de cobro/);
  assert.match(source, /aria-label="Acciones de cobro"/);
  const summaryIndex = source.indexOf('Resumen del préstamo');
  const formIndex = source.indexOf('<form onSubmit={handleSubmit}');
  const actionsIndex = source.indexOf('aria-label="Acciones de cobro"');
  assert.ok(
    summaryIndex > 0 && formIndex > summaryIndex,
    'Resumen del préstamo must render left of the payment form',
  );
  assert.ok(actionsIndex > formIndex, 'Actions card must render below the form inputs card');
});

test('summary exposes penalty and other allocations without changing the legacy enumerable shape', () => {
  const summary = getLoanPaymentSummary(
    [],
    [
      {
        allocations: [
          { scheduleId: 's1', type: 'PRINCIPAL', amount: 500 },
          { scheduleId: 's1', type: 'INTEREST', amount: 80 },
          { scheduleId: 's1', type: 'PENALTY', amount: 20 },
          { scheduleId: 's1', type: 'FEE', amount: '5.25' },
        ],
      },
    ],
    [],
    1000,
    '2026-12-16',
  );
  assert.equal(summary.otherPaid, 25.25);
  assert.equal(summary.capitalPaid, 500);
  assert.equal(summary.interestPaid, 80);
  assert.equal(Object.keys(summary).includes('otherPaid'), false);
});

test('collection page provides a single contextual back navigation to nómina, cartera, and préstamo', () => {
  assert.match(pageSource, /searchParams\.get\('from'\)/);
  assert.match(pageSource, /searchParams\.get\('portfolioId'\)/);
  assert.match(pageSource, /from === 'nomina'/);
  assert.match(pageSource, /from === 'cartera'/);
  assert.match(
    pageSource,
    /const backLink = isFromPayroll[\s\S]*?href: '\/nomina'[\s\S]*?label: 'Volver a nómina'/,
  );
  assert.match(
    pageSource,
    /isFromPortfolio && returnPortfolioId[\s\S]*?href: `\/carteras\/\$\{encodeURIComponent\(returnPortfolioId\)\}`[\s\S]*?label: 'Volver a cartera'/,
  );
  assert.match(pageSource, /label: 'Volver al préstamo'/);
  assert.match(
    pageSource,
    /<Link\s+href=\{backLink\.href\}\s+aria-label=\{backLink\.label\}\s+title=\{backLink\.label\}/,
  );
  assert.doesNotMatch(pageSource, /href="\/nomina"/);
  assert.doesNotMatch(pageSource, /aria-label="Navegación del cobro"/);
  assert.match(
    pageSource,
    /isFromPayroll \|\| isFromPortfolio \? \(\s*<Link\s+href=\{loanDetailHref\}/,
  );
  assert.match(pageSource, /loanDetailParams\.set\('from', from\)/);
});

test('reduced installments preview distributes the remaining debt and includes mora in the total', () => {
  assert.deepEqual(
    computeReducedInstallmentPreview({
      capitalOutstanding: 10000,
      interestOutstanding: 1200,
      remainingInstallments: 4,
      capitalToApply: 2000,
      interestToApply: 200,
      moraToApply: 75,
    }),
    { totalToPay: 2275, newCapitalOutstanding: 8000, estimatedNewInstallment: 2250 },
  );
  assert.deepEqual(
    computeReducedInstallmentPreview({
      capitalOutstanding: 100,
      interestOutstanding: 10,
      remainingInstallments: 0,
      capitalToApply: 100,
      interestToApply: 10,
      moraToApply: 0,
    }),
    { totalToPay: 110, newCapitalOutstanding: 0, estimatedNewInstallment: 0 },
  );
  assert.deepEqual(
    computeReducedInstallmentPreview({
      capitalOutstanding: 100,
      interestOutstanding: 10,
      remainingInstallments: 2,
      capitalToApply: -10,
      interestToApply: Number.NaN,
      moraToApply: -5,
    }),
    { totalToPay: 0, newCapitalOutstanding: 100, estimatedNewInstallment: 55 },
  );
});

test('collection page lets user decide whether payment counts in Caja', () => {
  assert.match(source, /const \[affectsBalance, setAffectsBalance\] = useState\(true\)/);
  assert.match(source, /<CountInCashToggle/);
  assert.match(source, /direction="in"/);
  assert.match(source, /checked=\{affectsBalance\}/);
  assert.match(source, /await createPayment\(\{[\s\S]*?affectsBalance,/);
  assert.match(source, /async function refreshLoan\(\)[\s\S]*?setAffectsBalance\(true\)/);
});

test('Total a pagar shows only currently due debt and stays blank when al día', () => {
  assert.match(pageSource, /getLoanDueBreakdown/);
  assert.doesNotMatch(pageSource, /pendingLoanDebt/);
  assert.match(pageSource, /initialDue > 0 \? moneyInput\(initialDue\) : ''/);
  assert.match(pageSource, /nextDue > 0 \? moneyInput\(nextDue\) : ''/);
  assert.match(pageSource, /Al día · Sin deuda pendiente ni atrasada/);
  assert.match(pageSource, /Atrasado: \{fmt\(dueBreakdown\.overdueAmount\)\}/);
  assert.match(pageSource, /Pendiente: \{fmt\(dueBreakdown\.pendingAmount\)\}/);
  assert.match(pageSource, /dueBreakdown\.upcomingAmount > 0/);
  assert.match(pageSource, /Al día \+ Próximo/);
  assert.match(
    pageSource,
    /placeholder=\{dueBreakdown\.totalDueNow === 0 \? 'Sin monto vencido' : '0\.00'\}/,
  );
  assert.match(pageSource, /id="payment-amount"[\s\S]*?amountNumber > 0 && 'iwm-debt-blink'/);
  assert.doesNotMatch(pageSource, /<p aria-live="polite" className="text-2xl/);
  assert.match(pageSource, /<span className="sr-only" aria-live="polite">/);
});

test('mora edits adjust the amount by the mora delta instead of only when amount equals total debt', () => {
  assert.match(
    pageSource,
    /function updateMora\(value: number \| null, inputValue\?: string\)[\s\S]*?const previousMoraCents = cents\(effectiveMora\);[\s\S]*?const nextMora = Math\.max\(0, value \?\? originalMora\);[\s\S]*?const nextMoraCents = cents\(nextMora\);[\s\S]*?const deltaCents = nextMoraCents - previousMoraCents;/,
  );
  assert.match(pageSource, /const maxAllowedCents = cents\(outstandingWithoutFees\) \+ nextMoraCents;/);
  assert.match(pageSource, /currentAmountCents \+ deltaCents/);
  assert.doesNotMatch(pageSource, /=== cents\(totalPendingDebt\)/);
  assert.doesNotMatch(
    pageSource,
    /function updateMora[\s\S]*?setAmount\(moneyInput\(outstandingWithoutFees \+ \(value \?\? originalMora\)\)\)/,
  );
});

test('payment allocation preview collects unpaid late fees on already-PAID schedules', () => {
  const rows = buildPaymentAllocationPreview(
    [
      {
        id: 'paid',
        dueDate: '2026-01-01',
        amount: 100,
        interestPart: 20,
        paidAmount: 100,
        status: 'PAID',
      },
      {
        id: 'cancelled',
        dueDate: '2025-12-01',
        amount: 100,
        interestPart: 20,
        paidAmount: 0,
        status: 'CANCELLED',
      },
    ],
    [],
    25,
    [
      { scheduleId: 'paid', amount: 40, paidAmount: 10, paid: false },
      { scheduleId: 'cancelled', amount: 90, paid: false },
    ],
  );
  assert.deepEqual(rows, [
    {
      scheduleId: 'paid',
      dueDate: '2026-01-01',
      applied: 25,
      interest: 0,
      principal: 0,
      penalty: 25,
    },
  ]);
});

test('collection page progressively discloses summary breakdown, mora and GPS options', () => {
  assert.match(pageSource, /const \[detailsOpen, setDetailsOpen\] = useState\(false\)/);
  assert.match(pageSource, /aria-expanded=\{detailsOpen\}/);
  assert.match(pageSource, /aria-controls="loan-summary-breakdown"/);
  assert.match(pageSource, /Ver desglose completo/);
  assert.match(pageSource, /Ocultar desglose completo/);
  assert.match(pageSource, /\{detailsOpen && \(/);
  assert.match(pageSource, /<dl[\s\S]{0,80}id="loan-summary-breakdown"/);

  assert.match(
    pageSource,
    /const hasMora = originalMora > 0 \|\| effectiveMora > 0 \|\| lateFeeOverride !== null \|\| moraEditing;/,
  );
  assert.match(
    pageSource,
    /\{hasMora && \([\s\S]{0,200}aria-label="Ajuste de mora"/,
  );
  assert.match(pageSource, /\{!hasMora && \(/);
  assert.match(pageSource, /Agregar \/ editar mora/);
  assert.match(pageSource, /onClick=\{\(\) => setMoraEditing\(true\)\}/);

  const optionsIndex = pageSource.indexOf('id="payment-options"');
  const dateSectionIndex = pageSource.indexOf('aria-label="Fecha, Caja y GPS"');
  assert.ok(optionsIndex > 0, 'payment options panel must exist');
  assert.ok(
    pageSource.indexOf('Ubicación GPS', optionsIndex) > optionsIndex &&
      pageSource.indexOf('onClick={handleToggleGps}', optionsIndex) > optionsIndex,
    'GPS control must live inside #payment-options',
  );
  assert.ok(dateSectionIndex > 0, 'date section must exist');
  assert.doesNotMatch(
    pageSource.slice(dateSectionIndex, optionsIndex),
    /handleToggleGps/,
    'date section must no longer contain the GPS toggle',
  );
  assert.match(pageSource, /gpsEnabled && gpsStatus === 'ready' \? ' · GPS activo' : ''/);
});

test('outstanding scheduled amount includes unpaid late fees on already-PAID schedules', () => {
  assert.equal(
    getOutstandingScheduledAmount(
      [
        {
          id: 'paid',
          dueDate: '2026-01-01',
          amount: 100,
          interestPart: 20,
          paidAmount: 100,
          status: 'PAID',
        },
        {
          id: 'cancelled',
          dueDate: '2025-12-01',
          amount: 100,
          interestPart: 20,
          paidAmount: 0,
          status: 'CANCELLED',
        },
        {
          id: 'pending',
          dueDate: '2026-02-01',
          amount: 50,
          interestPart: 10,
          paidAmount: 0,
          status: 'PENDING',
        },
      ],
      [
        { scheduleId: 'paid', amount: 40, paidAmount: 10, paid: false },
        { scheduleId: 'cancelled', amount: 90, paid: false },
        { scheduleId: 'pending', amount: 20, paid: false },
      ],
    ),
    50 + 30 + 20,
  );
});
