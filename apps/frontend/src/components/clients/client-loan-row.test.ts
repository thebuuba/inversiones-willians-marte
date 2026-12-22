import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('./client-detail-page.tsx', import.meta.url), 'utf8');
const loanRow = source.match(/function LoanTableRow\([\s\S]*?(?=\nfunction )/)?.[0];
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

test('uses the 8-column priority header with right-aligned Saldo and Capital, centered Cuotas, and pill truncation guard', () => {
  const loansTab = source.slice(source.indexOf('function ClientLoansTab('));
  const header = loansTab.match(/<div\b[^>]*className\s*=\s*\{\s*`[^`]*\$\{\s*LOAN_TABLE_GRID\s*\}[^`]*`\s*\}[^>]*>([\s\S]*?)<\/div>/)?.[1];
  assert.ok(header, 'Loan table header must exist');
  const columns = [...header.matchAll(/<span\b[^>]*>([^<]*)<\/span>/g)]
    .map((match) => match[1].replace(/\s+/g, ' ').trim());
  assert.deepEqual(columns, [
    'Préstamo',
    'Estado',
    'Saldo',
    'Cuotas',
    'Capital',
    'Tasa',
    'Tipo',
    'Acciones',
  ]);
  assert.ok(!columns.includes('Inicio'), 'Inicio column must be removed');
  assert.match(header, /<span\b[^>]*className="[^"]*\btext-right\b[^"]*"[^>]*>\s*Saldo\s*<\/span>/);
  assert.match(header, /<span\b[^>]*className="[^"]*\btext-center\b[^"]*"[^>]*>\s*Cuotas\s*<\/span>/);
  assert.match(header, /<span\b[^>]*className="[^"]*\btext-right\b[^"]*"[^>]*>\s*Capital\s*<\/span>/);
  assert.match(header, /<span\b[^>]*className="[^"]*\blg:pl-2\b[^"]*"[^>]*>\s*Tasa\s*<\/span>/);
  assert.match(loansTab, /<div className="flex-1 overflow-x-auto">\s*<div className="lg:min-w-\[920px\]">/);
  for (const mobileLabel of ['Estado', 'Saldo', 'Cuotas', 'Capital', 'Tasa', 'Tipo']) {
    assert.match(loanRow, new RegExp(`<span\\b[^>]*>\\s*${mobileLabel}\\s*</span>`));
  }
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

  assert.match(loanRow, /\bpy-3\.5\b/);
  assert.match(loanRow, /hover:bg-surface-subtle\/50/);
  assert.match(loanRow, /getLoanPortfolioBarColors\(portfolioVisual\)/);
  assert.match(loanRow, /backgroundColor:\s*barColors\.backgroundColor/);
  assert.match(loanRow, /borderColor:\s*barColors\.borderColor/);
  assert.match(loanRow, /<span\b[^>]*className\s*=\s*\{\s*`[^`]*\btext-sm\b[^`]*`\s*\}[^>]*>\s*#\{loan\.loanNumber\}/);
  assert.match(loanRow, /<ScaledMoney\b[^>]*value=\{Number\(loan\.principal\s*\|\|\s*0\)\}[^>]*className="[^"]*\bwhitespace-nowrap\b[^"]*\btext-sm\b[^"]*"/);
  assert.match(
    loanRow,
    /\{formatMonthlyInterestRate\(loan\.interestRate,\s*loan\.paymentFreq\)\}\s*·\s*\{frequencyLabel\}/,
  );
  assert.match(loanRow, /<span\b[^>]*className="[^"]*\bwhitespace-nowrap\b[^"]*\btext-sm\b[^"]*"[^>]*>\s*\{paidInstallments\}\/\{loan\.term\}/);
  assert.match(loanRow, /collectible\s*&&\s*balanceNum\s*>\s*0/);
  assert.match(loanRow, /<ScaledMoney\b[^>]*value=\{balanceNum\}[^>]*className="[^"]*\bwhitespace-nowrap\b[^"]*\btext-sm\b[^"]*"/);
  assert.match(loanRow, />\s*Saldado\s*<\/span>/);
  assert.doesNotMatch(loanRow, /<p\b/);
});

test('stretches the loans operational card vertically and omits Cartera, Puntualidad, redundant hero CTA, StatusBadge dot, and tabs counter', () => {
  const hero = source.slice(
    source.indexOf('<header className="iwm-client-hero-gradient'),
    source.indexOf('</header>'),
  );
  assert.match(hero, /Saldo pendiente/);
  assert.match(hero, /Total pagado/);
  assert.doesNotMatch(hero, />Cartera<|>Puntualidad<|primaryPortfolio|punctualityMeta/);
  assert.doesNotMatch(hero, /Registrar cobro/);
  const statusBadge = source.match(/function StatusBadge\([\s\S]*?(?=\nfunction )/)?.[0];
  assert.ok(statusBadge, 'StatusBadge must exist');
  assert.doesNotMatch(statusBadge, /rounded-full.*bg-emerald-200|size-1\.5|gap-1\.5/);
  assert.doesNotMatch(source, /préstamo activo|préstamos activos/);
  assert.doesNotMatch(loanRow, /Registrar cobro/);
  assert.match(
    source,
    /<section\s+aria-label="Expediente del cliente"\s+className="[^"]*\bflex-1\b[^"]*\brounded-panel\b/,
  );
});

test('shows loan type label in a single-line column with breathing room after Capital', () => {
  assert.match(
    source,
    /import\s*\{[^}]*\bgetLoanTypeLabel\b[^}]*\}\s*from\s*['"]@\/lib\/loan-type['"]/,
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
