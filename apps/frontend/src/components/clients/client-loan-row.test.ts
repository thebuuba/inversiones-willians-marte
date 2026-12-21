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

test('gives Capital, Tasa, Frecuencia and Cuotas dedicated columns without next-payment or balance headers', () => {
  const loansTab = source.slice(source.indexOf('function ClientLoansTab('));
  const header = loansTab.match(/<div\b[^>]*className\s*=\s*\{\s*`[^`]*\$\{\s*LOAN_TABLE_GRID\s*\}[^`]*`\s*\}[^>]*>([\s\S]*?)<\/div>/)?.[1];
  assert.ok(header, 'Loan table header must exist');
  const columns = [...header.matchAll(/<span\b[^>]*>([^<]*)<\/span>/g)]
    .map((match) => match[1].replace(/\s+/g, ' ').trim());
  for (const column of ['Capital', 'Tasa', 'Frecuencia', 'Cuotas']) {
    assert.ok(columns.includes(column), `Header must have a dedicated ${column} column`);
    assert.match(loanRow, new RegExp(`<span\\b[^>]*>\\s*${column}\\s*</span>`));
  }
  for (const column of ['Próximo pago', 'Saldo']) {
    assert.ok(!columns.includes(column), `Header must omit ${column}`);
  }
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

test('tints each full-width loan row edge-to-edge according to its portfolio color and uses larger typography', () => {
  const rowClasses = loanRow.match(/return\s*\(\s*<div\s+className\s*=\s*\{\s*`([^`]*)`/)?.[1];
  assert.ok(rowClasses, 'The main loan row container must exist');
  assert.match(rowClasses, /\bw-full\b/);
  assert.match(rowClasses, /\bborder-b\b/);
  assert.match(rowClasses, /:\s*['"]border-border-soft bg-surface-subtle\/70['"]/);
  assert.doesNotMatch(rowClasses, /\brounded-2xl\b/);

  const loansTab = source.match(/function ClientLoansTab\([\s\S]*?(?=\nfunction |$)/)?.[0];
  assert.ok(loansTab, 'ClientLoansTab must exist');
  assert.doesNotMatch(loansTab, /\bspace-y-2\.5\b|\bp-3\b/);
  assert.doesNotMatch(loansTab, /p-3\s+sm:p-4/);

  assert.match(loanRow, /getLoanPortfolioBarColors\(portfolioVisual\)/);
  assert.match(loanRow, /backgroundColor:\s*barColors\.backgroundColor/);
  assert.match(loanRow, /borderColor:\s*barColors\.borderColor/);
  assert.match(loanRow, /<span\b[^>]*className\s*=\s*\{\s*`[^`]*\btext-base\b[^`]*`\s*\}[^>]*>\s*#\{loan\.loanNumber\}/);
  assert.match(loanRow, /<ScaledMoney\b[^>]*value=\{Number\(loan\.principal\s*\|\|\s*0\)\}[^>]*className="[^"]*\btext-base\b[^"]*"/);
  assert.match(loanRow, /<span\b[^>]*className="[^"]*text-\[15px\][^"]*"[^>]*>\s*\{formatMonthlyInterestRate\(loan\.interestRate,\s*loan\.paymentFreq\)\}/);
  assert.match(loanRow, /<span\b[^>]*className="[^"]*text-\[15px\][^"]*"[^>]*>\s*\{frequencyLabel\}/);
  assert.match(loanRow, /<span\b[^>]*className="[^"]*text-\[15px\][^"]*"[^>]*>\s*\{paidInstallments\}\/\{loan\.term\}/);
});

test('stretches the loans operational card vertically and omits Cartera and Puntualidad from the hero', () => {
  const hero = source.slice(
    source.indexOf('<header className="iwm-client-hero-gradient'),
    source.indexOf('</header>'),
  );
  assert.match(hero, /Saldo pendiente/);
  assert.match(hero, /Total pagado/);
  assert.doesNotMatch(hero, />Cartera<|>Puntualidad<|primaryPortfolio|punctualityMeta/);
  assert.match(
    source,
    /<section\s+aria-label="Expediente del cliente"\s+className="[^"]*\bflex-1\b[^"]*\brounded-panel\b/,
  );
});
