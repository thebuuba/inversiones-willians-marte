import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('./new-loan-page.tsx', import.meta.url), 'utf8');

test('request loan prefill carries amount and source without prefilling purpose, then approves after saving and refreshes request caches', () => {
  assert.match(source, /useState\(\(\) => sanitizeInitialLoanAmount\(searchParams\.get\('monto'\)\)\)/);
  assert.match(source, /const \[purpose, setPurpose\] = useState\(''\)/);
  assert.doesNotMatch(source, /searchParams\.get\('proposito'\)/);
  assert.match(source, /const sourceRequestId = searchParams\.get\('solicitud'\)\?\.trim\(\) \|\| null/);
  assert.match(source, /const clientId = searchParams\.get\('cliente'\)/);
  assert.match(source, /getClientBasic\(clientId\)/);
  assert.match(source, /import \{ approveRequest \} from '@\/lib\/api\/requests'/);
  assert.match(source, /import \{[^}]*invalidateClientCache[^}]*\} from '@\/lib\/client-cache'/);
  assert.match(source, /const backHref = sourceRequestId \? '\/solicitudes' : clientId \? `\/clientes\/\$\{clientId\}` : '\/inicio'/);
  assert.match(source, /<Header clientId=\{selectedClient\?\.id \?\? null\} sourceRequestId=\{sourceRequestId\}/);
  const saveFlow = source.slice(source.indexOf('async function handleCreate('));
  assert.match(saveFlow, /const created = await createLoan\([\s\S]*?\}\);\s*if \(sourceRequestId\) \{\s*await approveRequest\(sourceRequestId\)\.catch\(\(\) => undefined\);\s*invalidateClientCache\('requests:all'\);\s*invalidateClientCache\('sidebar-requests-count'\);\s*\}/);
});

test('loan creation resolves a product for the amount, term and amortization', () => {
  assert.match(source, /useState<LoanProductItem\[\]>\(\[\]\)/);
  assert.match(source, /setProducts\(data\)/);
  assert.match(source, /resolveMatchingLoanProduct\(\s*products,\s*parseNumber\(amount\) \|\| 0,/);
  assert.match(source, /productId: resolvedProduct\.id/);
  assert.doesNotMatch(source, /setSelectedProduct\(data\[0\]\)/);
});

test('loan creation exposes backend validation messages', () => {
  assert.match(source, /catch \(error\)\s*\{\s*setSaveError\(formatCreateLoanError\(error\)\)/);
  assert.match(source, /role="alert"/);
});

test('portfolio selection preserves the route parameter and enforces the no-late-fee policy', () => {
  assert.match(source, /useState<string \| null>\(\s*\(\) =>\s*searchParams\.get\('portfolioId'\)/);
  assert.match(source, /useState<PortfolioItem \| null>\(null\)/);
  assert.match(source, /setSelectedPortfolio\(portfolio \?\? null\)/);
  assert.match(source, /isNoLateFeePortfolio\(selectedPortfolio\)/);
  assert.match(
    source,
    /lateFeeEnabled: isNoLateFeePortfolio\(selectedPortfolio\) \? false : lateFeeEnabled/,
  );
  assert.match(source, /Fecha fija · Sin mora/);
  assert.match(source, /mora desactivada automáticamente para esta cartera/);
});

test('saving refreshes portfolio, client detail, loan and cash caches', () => {
  assert.match(source, /invalidateCache\('portfolios:with-loans'\)/);
  assert.match(source, /invalidateCachePrefix\('portfolio:'\)/);
  assert.match(source, /invalidateCachePrefix\('client:'\)/);
  assert.match(source, /invalidateCachePrefix\('clients:'\)/);
  assert.match(source, /invalidateCachePrefix\('loan:'\)/);
  assert.match(source, /invalidateCachePrefix\('cash:'\)/);
});

test('preview uses a luminous gradient with explicitly white money and summary text', () => {
  const preview = source.match(
    /<section\s+className="iwm-client-hero-gradient[\s\S]*?<\/section>/,
  )?.[0];
  assert.ok(preview, 'The luminous preview card must exist');
  assert.match(preview, /<ScaledMoney/);
  assert.match(preview, /text-3xl font-extrabold tracking-tight text-white/);
  assert.match(preview, /prefixClassName="text-white\/75"/);
  assert.match(preview, /font-bold text-white tabular-nums/);
  assert.doesNotMatch(preview, /text-text-primary|text-text-secondary|divide-black/);
});

test('form keeps Polymet pills, replacement actions, financial intelligence and receipt flow', () => {
  assert.match(source, /<PolymetPillGroup/);
  assert.match(source, /xl:grid-cols-\[minmax\(0,1fr\)_360px\]/);
  assert.match(source, /<ReplacementOptions/);
  assert.match(source, /<LoanIntelligenceCard/);
  assert.match(source, /<LoanDisbursementReceiptModal/);
  assert.match(source, /Ver calendario de cuotas/);
});

test('client and portfolio share an equal-width compact row without replacement actions', () => {
  assert.match(
    source,
    /grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2">\s*<ClientSearchCard[^>]*\/>\s*<CarterasCard/,
  );
  const clientCard = source.slice(
    source.indexOf('function ClientSearchCard('),
    source.indexOf('type ReplacementType'),
  );
  assert.match(
    clientCard,
    /flex h-full min-w-0 flex-col justify-center gap-3 rounded-panel bg-card p-4/,
  );
  assert.match(clientCard, /size-10[^"\n]*bg-violet-500\/12/);
  assert.match(clientCard, /Cambiar/);
  assert.match(clientCard, /absolute inset-x-0 top-full/);
  assert.doesNotMatch(clientCard, /ReplacementOptions|Reenganche|Refinanciar|size-12/);
});

test('replacement pills and their inline selection panel live in the financial card header', () => {
  assert.match(source, /<MainInfoCard\s+header=\{\s*<ReplacementOptions/);
  assert.match(
    source,
    /<ReplacementOptions[\s\S]*?Condiciones financieras[\s\S]*?<\/ReplacementOptions>/,
  );
  const replacement = source.slice(
    source.indexOf('function ReplacementOptions('),
    source.indexOf('const amortizationOptions'),
  );
  assert.match(
    replacement,
    /<header[^>]*>[\s\S]*?\{children\}[\s\S]*?\{selectedClient &&[\s\S]*?options\.map[\s\S]*?<\/header>/,
  );
  assert.match(replacement, /rounded-full[^\n]*bg-primary text-text-inverse/);
  assert.match(replacement, /aria-expanded=\{openType === option\.type\}/);
  assert.match(
    replacement,
    /onClick=\{\(\) => \(openType === option\.type \? close\(\) : open\(option\.type\)\)\}/,
  );
  assert.match(replacement, /<section\s+id="replacement-loan-selection"/);
  assert.match(replacement, /onApply\(openType, selectedIds, selectedTotal\)/);
  assert.doesNotMatch(replacement, /ModalShell|aria-haspopup="dialog"/);
});

test('financial intelligence appears only for a ready calculation beside amortization and frequency', () => {
  assert.match(
    source,
    /intelligence=\{\s*loanAdvice !== null\s*&&\s*parseNumber\(amount\) > 0\s*&&\s*calculationReady\s*&&/,
  );
  assert.equal(source.match(/<LoanIntelligenceCard\b/g)?.length, 1);
  const financialCard = source.slice(
    source.indexOf('function MainInfoCard('),
    source.indexOf('function NewLoanStepTwo('),
  );
  assert.equal(financialCard.match(/\{intelligence\}/g)?.length, 1);
  assert.match(
    financialCard,
    /<div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-\[minmax\(0,1fr\)_minmax\(240px,310px\)\]">\s*<div className="space-y-4">[\s\S]*?ariaLabel="Amortización"[\s\S]*?ariaLabel="Frecuencia de pago"[\s\S]*?<\/div>\s*<div className="min-w-0 lg:w-full">\{intelligence\}<\/div>\s*<\/div>\s*<div className="grid grid-cols-1 gap-4 md:grid-cols-2">/,
  );
  assert.match(
    financialCard,
    /\{intelligence\}[\s\S]*?label="Monto a prestar \(RD\$\)"[\s\S]*?label="Monto de cuota \(opcional\)"[\s\S]*?Descripción \/ propósito[\s\S]*?\{children\}/,
  );
  const form = source.slice(source.indexOf('<MainInfoCard'), source.indexOf('</MainInfoCard>'));
  assert.match(form, /<LoanIntelligenceCard/);
  assert.match(form, /onClick=\{funding\.retry\}/);
  assert.match(form, /onClick=\{clientProfile\.retry\}/);

  const condition = source.match(
    /intelligence=\{\s*(loanAdvice !== null\s*&&\s*parseNumber\(amount\) > 0\s*&&\s*calculationReady)\s*&&/,
  )?.[1];
  assert.ok(condition);
  for (const amount of ['', '0', '25000']) {
    for (const calculationReady of [false, true]) {
      for (const loanAdvice of [null, {}]) {
        const visible = runInNewContext(condition, {
          amount,
          calculationReady,
          loanAdvice,
          parseNumber: Number,
        });
        assert.equal(visible, loanAdvice !== null && Number(amount) > 0 && calculationReady);
      }
    }
  }
});

test('quick suggestions use the helper and fill the grid cell after the optional installment', () => {
  assert.match(
    source,
    /import\s*\{[^}]*\bbuildLoanQuickSuggestions\b[^}]*\}\s*from '\.\/new-loan-form\.helpers'/,
  );
  assert.match(
    source,
    /const quickSuggestions = useMemo\(\s*\(\) =>\s*buildLoanQuickSuggestions\(\{\s*principal: parseNumber\(amount\),\s*amortizationType,\s*paymentFrequency,\s*recommendedRate: loanAdvice\?\.recommendedRate,\s*\}\),\s*\[amount, amortizationType, paymentFrequency, loanAdvice\?\.recommendedRate\]/,
  );
  const financialCard = source.slice(
    source.indexOf('function MainInfoCard('),
    source.indexOf('function NewLoanStepTwo('),
  );
  assert.match(financialCard, /quickSuggestions\?: ReactNode/);
  assert.match(
    financialCard,
    /label="Monto de cuota \(opcional\)"[\s\S]*?\/>\s*\{quickSuggestions && \(\s*<div\s+className=\{`flex flex-col justify-end\$\{amortizationType === 'INDEFINITE' \? ' md:col-span-2' : ''\}`\}\s*>\s*\{quickSuggestions\}\s*<\/div>/,
  );
  const form = source.slice(source.indexOf('<MainInfoCard'), source.indexOf('</MainInfoCard>'));
  assert.match(
    form,
    /quickSuggestions=\{\s*quickSuggestions\.length > 0 \? \(\s*<motion\.div[\s\S]*?Sugerencias rápidas[\s\S]*?quickSuggestions\.map\(\(item\) =>/,
  );
  assert.match(form, /onCustomInterestRateChange\(String\(item\.rate\)\)/);
  assert.match(form, /if \(item\.term !== null\) onTermChange\(String\(item\.term\)\)/);
  assert.match(form, /onCustomPaymentChange\(''\)/);
});

test('term and rate presets work from every loan type and payment frequency', () => {
  const handler = source.match(/onApplyPreset=\{(\(preset\) => \{[\s\S]*?\n\s*\})\}/)?.[1];
  assert.ok(handler);
  for (const amortizationType of ['SIMPLE', 'INDEFINITE', 'NO_INTEREST']) {
    for (const frequency of ['MONTHLY', 'FORTNIGHTLY', 'WEEKLY']) {
      const state = {
        amortizationType,
        customInterestRate: '0',
        term: '',
        paymentFrequency: 'MONTHLY',
        customPayment: '5000',
      };
      const applyPreset = runInNewContext(`(${handler})`, {
        onAmortizationTypeChange: (value: string) => {
          state.amortizationType = value;
        },
        onCustomInterestRateChange: (value: string) => {
          state.customInterestRate = value;
        },
        onTermChange: (value: string) => {
          state.term = value;
        },
        onPaymentFrequencyChange: (value: string) => {
          state.paymentFrequency = value;
        },
        onCustomPaymentChange: (value: string) => {
          state.customPayment = value;
        },
      });
      applyPreset({ rate: 3.5, term: 12, frequency });
      assert.deepEqual(state, {
        amortizationType: 'SIMPLE',
        customInterestRate: '3.5',
        term: '12',
        paymentFrequency: frequency,
        customPayment: '',
      });
    }
  }
});

test('loan form avoids black buttons, hardcoded CSS colors, alert() and broken UTF-8', () => {
  assert.doesNotMatch(source, /bg-text-primary|bg-black/);
  assert.doesNotMatch(source, /#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})\b/i);
  assert.doesNotMatch(source, /\balert\s*\(/);
  assert.doesNotMatch(source, /\uFFFD|\u00C3[\u0080-\u00BF]|\u00C2[\u0080-\u00BF]|\u00E2\u20AC/);
  assert.match(source, /Crear préstamo/);
  assert.match(source, /Descripción \/ propósito/);
});

test('optional late-fee and historical sections use dedicated Polymet cards without raw details controls', () => {
  assert.match(
    source,
    /import\s*\{\s*LoanHistoricalSection,\s*LoanLateFeeSection\s*\}\s*from '\.\/loan-optional-sections'/,
  );
  assert.match(source, /<LoanLateFeeSection\b/);
  assert.match(source, /<LoanHistoricalSection\b/);
  assert.doesNotMatch(source, /<details\b|<summary\b|\bSelectInput\b|⌄/);
});

test('payment schedule uses the dedicated Polymet LoanAmortizationCard without legacy floating tab markup', () => {
  assert.match(
    source,
    /import\s*\{\s*LoanAmortizationCard\s*\}\s*from '\.\/loan-amortization-card'/,
  );
  assert.match(source, /<LoanAmortizationCard\b/);
  assert.doesNotMatch(source, /function AmortizationTableCard|bg-surface-muted-ui|-top-3/);
});

test('minimum installment hint rounds up to multiples of 100', () => {
  assert.match(
    source,
    /Math\.ceil\(parseNumber\(amount\) \/ parseNumber\(term\) \/ 100\) \* 100/,
  );
  const expression = source.match(
    /formatCurrency\((Math\.ceil\(parseNumber\(amount\) \/ parseNumber\(term\) \/ 100\) \* 100)\)/,
  )?.[1];
  assert.ok(expression, 'The minimum installment expression must exist');
  for (const [amount, term, expected] of [
    ['100000', '3', 33400],
    ['10000', '3', 3400],
    ['50000', '7', 7200],
  ] as const) {
    assert.equal(
      runInNewContext(expression, { amount, term, parseNumber: Number }),
      expected,
    );
  }
});

test('manual installment automatically solves and populates the monthly interest rate field', () => {
  assert.match(source, /\bsolveMonthlyRateFromCustomPayment\b/);
  assert.match(source, /\bformatSolvedInterestRate\b/);
  assert.match(source, /function syncInterestRateFromCustomPayment\(/);
  assert.match(source, /onCustomPaymentChange=\{handleCustomPaymentChange\}/);
  assert.match(source, /onCustomInterestRateChange=\{handleCustomInterestRateChange\}/);
  assert.doesNotMatch(source, /Calculado automáticamente según la cuota/);
});

test('seasonal portfolios default to indefinite and show editable target-date guidance', () => {
  assert.match(
    source,
    /import\s*\{[^}]*\bgetPortfolioPolicy\b[^}]*\}\s*from '@inversiones\/shared'/,
  );
  assert.match(
    source,
    /import\s*\{[^}]*\bbuildSeasonalPortfolioPlan\b[^}]*\}\s*from '\.\/new-loan-form\.helpers'/,
  );
  assert.match(
    source,
    /const previousPolicy = getPortfolioPolicy\(selectedPortfolio\);\s*const nextPolicy = getPortfolioPolicy\(portfolio\);[\s\S]*?if \(isSeasonal && !wasSeasonal\) \{\s*handleAmortizationTypeChange\('INDEFINITE'\);\s*\}/,
  );
  assert.match(source, /Regalía de diciembre · Sin mora/);
  assert.match(source, /Sueldo 14 \(nov–dic\) · Sin mora/);
  assert.match(
    source,
    /Los préstamos de esta cartera suelen ser Indefinidos\. Si no se salda en la fecha\s+estimada, las cuotas e intereses siguen corriendo normalmente\./,
  );
  assert.match(source, /Hasta \{option\.label\} \(\{option\.termCount\}/);
  assert.match(source, /onAmortizationTypeChange\('SIMPLE'\)/);
  assert.match(source, /onTermChange\(String\(option\.termCount\)\)/);
  assert.match(source, /onCustomPaymentChange\(''\)/);
  assert.match(source, /Usar Indefinido \(recomendado\)/);
});

test('historical section renders before late-fee section in the optional sections container', () => {
  const historicalIndex = source.indexOf('<LoanHistoricalSection');
  const lateFeeIndex = source.indexOf('<LoanLateFeeSection');
  assert.ok(historicalIndex > -1, 'LoanHistoricalSection must exist');
  assert.ok(lateFeeIndex > -1, 'LoanLateFeeSection must exist');
  assert.ok(
    historicalIndex < lateFeeIndex,
    'LoanHistoricalSection must appear before LoanLateFeeSection',
  );
});

test('handleLoanStartDateChange auto-adjusts firstPaymentDate using getNextPaymentIsoDate', () => {
  assert.match(
    source,
    /function handleLoanStartDateChange\(nextStartDate: string\)\s*\{[\s\S]*?setLoanStartDate\(nextStartDate\);[\s\S]*?setFirstPaymentDate\(getNextPaymentIsoDate\(nextStartDate, paymentFrequency\)\);[\s\S]*?firstPaymentAutoSyncedRef\.current = true;/,
  );
  assert.match(source, /onLoanStartDateChange=\{handleLoanStartDateChange\}/);
  assert.match(source, /onFirstPaymentDateChange=\{handleFirstPaymentDateChange\}/);
});

test('Primera cuota DatePickerInput is associated via htmlFor/id instead of wrapped in a label', () => {
  assert.match(
    source,
    /<label\s+htmlFor="loan-first-payment-date"[^>]*>\s*Primera cuota\s*<\/label>\s*<DatePickerInput\s+id="loan-first-payment-date"/,
  );
  assert.doesNotMatch(
    source,
    /<label[^>]*>\s*<span[^>]*>\s*Primera cuota\s*<\/span>\s*<DatePickerInput/,
  );
});
