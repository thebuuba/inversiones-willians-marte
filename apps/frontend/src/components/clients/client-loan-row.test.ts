import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('./client-loans-tab.tsx', import.meta.url), 'utf8');
const detailSource = readFileSync(new URL('./client-detail-page.tsx', import.meta.url), 'utf8');
const loanRow = source.match(/function LoanTableRow\([\s\S]*?(?=\n(?:export )?function )/)?.[0];
assert.ok(loanRow, 'LoanTableRow must exist');
const compactRow = loanRow.replace(/\s+/g, '');

test('opens a client loan row with one click or Enter without hijacking row actions', () => {
  assert.ok(compactRow.includes(`onClick={(event)=>{if((event.targetasHTMLElement).closest('a,button,[role="menuitem"]'))return;router.push(\`/prestamos/\${loan.id}\`);`));
  assert.ok(compactRow.includes("onKeyDown={(event)=>{if(event.key!=='Enter'||event.target!==event.currentTarget)return;router.push(`/prestamos/${loan.id}`);"));
  assert.match(loanRow, /\brole\s*=\s*["']link["']/);
  assert.match(loanRow, /\btabIndex\s*=\s*\{\s*0\s*\}/);
  assert.doesNotMatch(loanRow, /\bonDoubleClick\s*=/);
});

test('keeps loan rows free of a left accent border', () => {
  assert.doesNotMatch(loanRow, /border-l-4|borderLeftWidth/);
});

test('uses the 10-column priority header with Fecha, right-aligned Saldo and Capital, centered Cuotas, separate Frecuencia, and pill truncation guard', () => {
  const loansTab = source.slice(source.indexOf('function ClientLoansTab('));
  const header = loansTab.match(/<div\b[^>]*className\s*=\s*\{\s*`[^`]*\$\{\s*LOAN_TABLE_GRID\s*\}[^`]*`\s*\}[^>]*>([\s\S]*?)<\/div>/)?.[1];
  assert.ok(header, 'Loan table header must exist');
  const columns = [...header.matchAll(/<span\b[^>]*>([^<]*)<\/span>/g)]
    .map((match) => match[1].replace(/\s+/g, ' ').trim());
  assert.deepEqual(columns, [
    'Préstamo',
    'Fecha',
    'Estado',
    'Saldo',
    'Cuotas',
    'Capital',
    'Tasa',
    'Frecuencia',
    'Tipo',
    'Acciones',
  ]);
  assert.ok(!columns.includes('Inicio'), 'Inicio column must be removed');
  assert.match(header, /<span\b[^>]*className="[^"]*\btext-right\b[^"]*"[^>]*>\s*Saldo\s*<\/span>/);
  assert.match(header, /<span\b[^>]*className="[^"]*\btext-center\b[^"]*"[^>]*>\s*Cuotas\s*<\/span>/);
  assert.match(header, /<span\b[^>]*className="[^"]*\btext-right\b[^"]*"[^>]*>\s*Capital\s*<\/span>/);
  assert.match(header, /<span\b[^>]*className="[^"]*\blg:pl-2\b[^"]*"[^>]*>\s*Tasa\s*<\/span>/);
  assert.match(loansTab, /<div className="flex flex-1 flex-col overflow-x-auto">\s*<div className="flex min-h-full flex-1 flex-col lg:min-w-\[1060px\]">/);
  for (const mobileLabel of ['Fecha', 'Estado', 'Saldo', 'Cuotas', 'Capital', 'Tasa', 'Frecuencia', 'Tipo']) {
    assert.match(loanRow, new RegExp(`<span\\b[^>]*>\\s*${mobileLabel}\\s*</span>`));
  }
  assert.match(loanRow, /const\s+loanDateLabel\s*=\s*loan\.startDate\s*\?\s*scheduleDate\(loan\.startDate\)\s*:\s*'—'/);
  assert.doesNotMatch(loanRow, /<span\b[^>]*>\s*Inicio\s*<\/span>/);
  const pill = source.match(/function PortfolioColorPill\([\s\S]*?(?=\nfunction )/)?.[0];
  assert.ok(pill, 'PortfolioColorPill must exist');
  assert.match(pill, /min-w-0 max-w-full overflow-hidden/);
  assert.match(pill, /title=\{visual\.name\}/);
});

test('omits progress bars from loan rows', () => {
  assert.doesNotMatch(loanRow, /<progress\b|<Progress\w*\b|role\s*=\s*["']progressbar["']|width\s*:\s*`\$\{\s*progressPct\s*\}%`/);
});

test('omits overdue installment subtext from loan rows', () => {
  assert.doesNotMatch(loanRow, /\bvencidas?\b/i);
});

test('hides General portfolio pills behind the portfolio visual guard', () => {
  const pills = loanRow.match(/<PortfolioColorPill\b/g) ?? [];
  const guardedPills = loanRow.match(/\{\s*!portfolioVisual\.isGeneral\s*(?:&&|\?)\s*\(?\s*<PortfolioColorPill\b[^>]*\bvisual\s*=\s*\{\s*portfolioVisual\s*\}[^>]*\/\s*>\s*\)?\s*(?::\s*null\s*)?\}/g) ?? [];
  assert.ok(pills.length > 0, 'Loan rows must retain portfolio pills for non-General portfolios');
  assert.equal(guardedPills.length, pills.length, 'Every portfolio pill must be guarded by !portfolioVisual.isGeneral');
});

test('tints each full-width loan row edge-to-edge according to its portfolio color and uses single-line typography', () => {
  const rowClasses = loanRow.match(/return\s*\(\s*<div\s+className\s*=\s*\{\s*`([^`]*)`/)?.[1];
  assert.ok(rowClasses, 'The main loan row container must exist');
  assert.match(rowClasses, /\bw-full\b/);
  assert.match(rowClasses, /\bborder-b\b/);
  assert.match(rowClasses, /:\s*['"]border-border-soft bg-card['"]/);
  assert.doesNotMatch(rowClasses, /\brounded-2xl\b/);

  const loansTab = source.match(/function ClientLoansTab\([\s\S]*?(?=\nfunction |$)/)?.[0];
  assert.ok(loansTab, 'ClientLoansTab must exist');
  assert.doesNotMatch(loansTab, /\bspace-y-2\.5\b|\bp-3\b/);
  assert.doesNotMatch(loansTab, /p-3\s+sm:p-4/);

  assert.match(loanRow, /\bpy-2\b/);
  assert.doesNotMatch(loanRow, /\bpy-3\.5\b/);
  assert.match(loanRow, /\bh-7\b/);
  assert.match(loanRow, /\bsize-7\b/);
  const statusBadge = source.match(/function LoanStatusBadge\([\s\S]*?(?=\n\n|\nfunction |\ntype )/)?.[0];
  assert.ok(statusBadge, 'LoanStatusBadge must exist');
  assert.match(statusBadge, /\bmin-h-6\b/);
  assert.match(loanRow, /hover:bg-surface-subtle\/50/);
  assert.match(loanRow, /getLoanPortfolioBarColors\(portfolioVisual\)/);
  assert.match(loanRow, /backgroundColor:\s*barColors\.backgroundColor/);
  assert.match(loanRow, /borderColor:\s*barColors\.borderColor/);
  assert.match(loanRow, /<span\b[^>]*className\s*=\s*\{\s*`[^`]*\btext-sm\b[^`]*`\s*\}[^>]*>\s*#\{loan\.loanNumber\}/);
  assert.match(loanRow, /<ScaledMoney\b[^>]*value=\{Number\(loan\.principal\s*\|\|\s*0\)\}[^>]*className="[^"]*\bwhitespace-nowrap\b[^"]*\btext-sm\b[^"]*"/);
  assert.match(
    loanRow,
    /\{formatMonthlyInterestRate\(loan\.interestRate,\s*loan\.paymentFreq\)\}/,
  );
  assert.doesNotMatch(loanRow, /·\s*Mensual|PAYMENT_FREQUENCY_LABELS/);
  assert.match(loanRow, /const\s+installmentsDisplay\s*=\s*getLoanInstallmentsDisplay\(loan\)/);
  assert.match(loanRow, /<span>\{installmentsDisplay\.label\}<\/span>/);
  assert.match(loanRow, /installmentsDisplay\.overdueCount\s*>\s*0/);
  assert.match(loanRow, /-\{installmentsDisplay\.overdueCount\}/);
  assert.match(loansTab, /partitionClientLoans\(loans\)/);
  assert.doesNotMatch(loansTab, /selectedPortfolio|portfolioGroups|activePortfolioFilter/);
  assert.match(loanRow, /const\s+isSettled\s*=\s*isSettledClientLoan\(loan\)/);
  assert.match(
    loanRow,
    /const\s+barColors\s*=\s*isSettled\s*\?\s*null\s*:\s*getLoanPortfolioBarColors\(portfolioVisual\)/,
  );
  assert.match(rowClasses, /border-border-soft bg-surface-subtle\/90/);
  assert.match(loanRow, /isSettled\s*\?\s*'text-text-secondary'/);
  assert.match(loansTab, /const\s+\[showSettledLoans,\s*setShowSettledLoans\]\s*=\s*useState\(false\)/);
  assert.match(loansTab, /Mostrar saldados \(\$\{settledVisibleLoans\.length\}\)/);
  assert.match(loansTab, /Ocultar saldados \(\$\{settledVisibleLoans\.length\}\)/);
  assert.match(loansTab, /Sin préstamos activos/);
  assert.match(
    loansTab,
    /settledVisibleLoans\.length > 0 \?\s*\(\s*<div className="mt-auto border-t border-border-soft">/,
  );
  assert.match(loanRow, /collectible\s*&&\s*balanceNum\s*>\s*0/);
  assert.match(loanRow, /<ScaledMoney\b[^>]*value=\{balanceNum\}[^>]*className="[^"]*\bwhitespace-nowrap\b[^"]*\btext-sm\b[^"]*"/);
  assert.match(loanRow, />\s*Saldado\s*<\/span>/);
  assert.doesNotMatch(loanRow, /<p\b/);
});

test('stretches the loans operational card vertically and omits Cartera, Puntualidad, redundant hero CTA, StatusBadge dot, and tabs counter', () => {
  const hero = detailSource.slice(
    detailSource.indexOf('<header aria-label="Resumen del cliente"'),
    detailSource.indexOf('</header>'),
  );
  assert.match(hero, /grid-cols-1/);
  assert.match(hero, /sm:grid-cols-2/);
  assert.match(hero, /xl:grid-cols-12/);
  assert.match(hero, /rounded-panel bg-card/);
  assert.doesNotMatch(hero, /iwm-liquidity-gradient|bg-white\/8/);
  assert.match(hero, /Saldo pendiente/);
  assert.match(hero, /Total pagado/);
  assert.doesNotMatch(hero, /iwm-client-hero-gradient/);
  assert.doesNotMatch(hero, /sm:max-w-xl/);
  assert.doesNotMatch(hero, />Cartera<|>Puntualidad<|primaryPortfolio|punctualityMeta/);
  assert.doesNotMatch(hero, /Registrar cobro/);
  const statusBadge = detailSource.match(/function StatusBadge\([\s\S]*?(?=\n(?:export )?function )/)?.[0];
  assert.ok(statusBadge, 'StatusBadge must exist');
  assert.doesNotMatch(statusBadge, /rounded-full.*bg-emerald-200|size-1\.5|gap-1\.5/);
  assert.doesNotMatch(hero, /préstamo activo|préstamos activos/);
  assert.doesNotMatch(loanRow, /Registrar cobro/);
  assert.match(
    detailSource,
    /<section[^>]+aria-label="Expediente del cliente"[^>]+className=\{[^}]*\bflex-1\b[^}]*\brounded-panel\b/,
  );
});

test('shows loan frequency and type labels in separate single-line columns with breathing room after Capital', () => {
  assert.match(
    source,
    /import\s*\{[^}]*\bgetLoanFrequencyLabel\b[^}]*\}\s*from\s*['"]@\/lib\/loan-type['"]/,
  );
  assert.match(
    source,
    /import\s*\{[^}]*\bgetLoanTypeLabel\b[^}]*\}\s*from\s*['"]@\/lib\/loan-type['"]/,
  );
  assert.match(
    loanRow,
    /const\s+loanFrequencyLabel\s*=\s*getLoanFrequencyLabel\(loan\.paymentFreq\)/,
  );
  assert.match(
    loanRow,
    /<span className="block truncate whitespace-nowrap text-xs font-medium text-text-secondary">\s*\{loanFrequencyLabel\}\s*<\/span>/,
  );
  assert.match(
    loanRow,
    /const\s+loanTypeLabel\s*=\s*getLoanTypeLabel\(\s*loan\.interestType,\s*Number\(loan\.interestRate\s*\?\?\s*0\)\s*\)/,
  );
  assert.match(
    loanRow,
    /<span className="block truncate whitespace-nowrap text-xs font-medium text-text-secondary">\s*\{loanTypeLabel\}\s*<\/span>/,
  );
  const loansTab = source.slice(source.indexOf('function ClientLoansTab('));
  assert.match(
    loansTab,
    /<span\b[^>]*className="[^"]*\blg:pl-2\b[^"]*"[^>]*>\s*Tasa\s*<\/span>/,
  );
  assert.match(
    loanRow,
    /className="flex items-center justify-between gap-2 lg:block lg:pl-2"/,
  );
});
