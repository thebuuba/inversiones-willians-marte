import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('./client-loans-tab.tsx', import.meta.url), 'utf8');
const detailSource = readFileSync(new URL('./client-detail-page.tsx', import.meta.url), 'utf8');
const loanCard = source.match(/function LoanCard\([\s\S]*?(?=\n(?:export )?function )/)?.[0];
assert.ok(loanCard, 'LoanCard must exist');
const compactCard = loanCard.replace(/\s+/g, '');
const loansTab = source.slice(source.indexOf('export function ClientLoansTab('));

test('opens a client loan card with one click or Enter without hijacking card actions', () => {
  assert.ok(
    compactCard.includes(
      `onClick={(event)=>{if((event.targetasHTMLElement).closest('a,button,[role="menuitem"]'))return;router.push(\`/prestamos/\${loan.id}\`);`,
    ),
  );
  assert.ok(
    compactCard.includes(
      "onKeyDown={(event)=>{if(event.key!=='Enter'||event.target!==event.currentTarget)return;router.push(`/prestamos/${loan.id}`);",
    ),
  );
  assert.match(loanCard, /\brole\s*=\s*["']link["']/);
  assert.match(loanCard, /\btabIndex\s*=\s*\{\s*0\s*\}/);
  assert.doesNotMatch(loanCard, /\bonDoubleClick\s*=/);
});

test('renders Polymet floating loan cards with left accent bar and hatched progress bar', () => {
  assert.match(loansTab, /<ul className="space-y-3">/);
  assert.match(loanCard, /rounded-panel border border-border-soft\/60/);
  assert.match(loanCard, /shadow-card transition-all duration-200 hover:-translate-y-0\.5/);
  assert.match(loanCard, /absolute inset-y-0 left-0 w-1\.5 transition-all duration-200 group-hover:w-2\.5/);
  assert.match(loanCard, /repeating-linear-gradient\(45deg, rgba\(255,255,255,0\.18\) 0 2px, transparent 2px 7px\)/);
  assert.match(loanCard, /Plazo abierto · \{loanTypeLabel\}/);
  assert.match(loanCard, /bg-action-primary text-action-foreground/);
  assert.match(loanCard, /<ArrowUpRight/);
});

test('renders Polymet filter pills defaulting to Activos when active loans exist', () => {
  assert.match(
    loansTab,
    /const \[filter, setFilter\] = useState<LoanFilter>\(\(\) =>\s*partitionClientLoans\(loans\)\.activeLoans\.length > 0 \? 'active' : 'all',?\s*\);/,
  );
  assert.match(loansTab, /aria-pressed=\{filter === 'active'\}/);
  assert.match(loansTab, /aria-pressed=\{filter === 'settled'\}/);
  assert.match(loansTab, /aria-pressed=\{filter === 'all'\}/);
  assert.match(loansTab, /border-text-primary bg-text-primary text-card/);
  assert.match(loansTab, /border-border-soft bg-card text-text-secondary hover:text-text-primary/);
  assert.match(loansTab, />[\s\n]*Activos\{activeVisibleLoans\.length > 0 \? ` \(\$\{activeVisibleLoans\.length\}\)` : ''\}/);
  assert.match(loansTab, />[\s\n]*Saldados\{settledVisibleLoans\.length > 0 \? ` \(\$\{settledVisibleLoans\.length\}\)` : ''\}/);
  assert.match(loansTab, /Todos \(\{loans\.length\}\)/);
});

test('renders bottom dashed Nuevo préstamo CTA when user can create loans', () => {
  assert.match(loansTab, /\{canCreateLoan && \(\s*<Link\s+href=\{`\/prestamos\/nuevo\?cliente=\$\{clientId\}`\}/);
  assert.match(loansTab, /border-2 border-dashed border-action-primary\/40/);
  assert.match(loansTab, /<span>Nuevo préstamo<\/span>/);
});

test('hides General portfolio pills behind the portfolio visual guard with truncation guard', () => {
  const pills = loanCard.match(/<PortfolioColorPill\b/g) ?? [];
  const guardedPills =
    loanCard.match(
      /\{\s*!portfolioVisual\.isGeneral\s*(?:&&|\?)\s*\(?\s*<PortfolioColorPill\b[^>]*\bvisual\s*=\s*\{\s*portfolioVisual\s*\}[^>]*\/\s*>\s*\)?\s*(?::\s*null\s*)?\}/g,
    ) ?? [];
  assert.ok(pills.length > 0, 'Loan cards must retain portfolio pills for non-General portfolios');
  assert.equal(
    guardedPills.length,
    pills.length,
    'Every portfolio pill must be guarded by !portfolioVisual.isGeneral',
  );
  const pill = source.match(/function PortfolioColorPill\([\s\S]*?(?=\nfunction )/)?.[0];
  assert.ok(pill, 'PortfolioColorPill must exist');
  assert.match(pill, /min-w-0 max-w-full overflow-hidden/);
  assert.match(pill, /title=\{visual\.name\}/);
});

test('preserves all real loan data fields, overdue indicator, upcoming info, Cobrar, and InstallmentPreview', () => {
  assert.match(
    loanCard,
    /const\s+loanDateLabel\s*=\s*loan\.startDate\s*\?\s*scheduleDate\(loan\.startDate\)\s*:\s*'—'/,
  );
  assert.match(
    loanCard,
    /const\s+loanFrequencyLabel\s*=\s*getLoanFrequencyLabel\(loan\.paymentFreq\)/,
  );
  assert.match(
    loanCard,
    /const\s+loanTypeLabel\s*=\s*getLoanTypeLabel\(\s*loan\.interestType,\s*Number\(loan\.interestRate\s*\?\?\s*0\)\s*\)/,
  );
  assert.match(
    loanCard,
    /\{formatMonthlyInterestRate\(loan\.interestRate,\s*loan\.paymentFreq\)\}/,
  );
  assert.match(loanCard, /const\s+installmentsDisplay\s*=\s*getLoanInstallmentsDisplay\(loan\)/);
  assert.match(loanCard, /installmentsDisplay\.label/);
  assert.match(loanCard, /installmentsDisplay\.overdueCount\s*>\s*0/);
  assert.match(loanCard, /-\{installmentsDisplay\.overdueCount\}/);
  assert.match(loanCard, /<ScaledMoney\s+value=\{Number\(loan\.principal \|\| 0\)\}/);
  assert.match(loanCard, /<ScaledMoney\s+value=\{balanceNum\}/);
  assert.match(loanCard, /upcomingInfo/);
  assert.match(
    loanCard,
    /<Link\s+href=\{`\/prestamos\/cobrar\?loanId=\$\{encodeURIComponent\(loan\.id\)\}`\}[^>]*>\s*Cobrar\s*<\/Link>/,
  );
  assert.doesNotMatch(source, /QuickCollectLoanModal/);
  assert.match(loanCard, /<InstallmentPreview loan=\{loan\} portfolioVisual=\{portfolioVisual\} \/>/);
});

test('uses a Radix delete confirmation dialog instead of window.confirm', () => {
  assert.doesNotMatch(source, /window\.confirm/);
  assert.match(source, /import \* as Dialog from '@radix-ui\/react-dialog'/);
  assert.match(loansTab, /<Dialog\.Root/);
  assert.match(loansTab, /Eliminar préstamo #\{loanToDelete\?\.loanNumber\}/);
  assert.match(loanCard, /onRequestDelete\(loan\)/);
});

test('limits the loan options menu to Editar préstamo and Eliminar when permitted', () => {
  assert.doesNotMatch(loanCard, /Abrir detalle/);
  assert.doesNotMatch(loanCard, /Cobro avanzado/);
  assert.match(loanCard, /Editar préstamo/);
  assert.match(loanCard, /Eliminar/);
  assert.match(loanCard, /canEditLoan \|\| canDeleteLoan/);
  assert.match(loanCard, /canEditLoan && canDeleteLoan/);
});

test('stretches the loans operational card vertically and preserves hero layout contract', () => {
  const hero = detailSource.slice(
    detailSource.indexOf('<header aria-label="Resumen del cliente"'),
    detailSource.indexOf('</header>'),
  );
  assert.match(hero, /rounded-panel bg-card/);
  assert.doesNotMatch(hero, /iwm-liquidity-gradient|bg-white\/8/);
  assert.doesNotMatch(hero, /Saldo pendiente|Total pagado/);
  assert.doesNotMatch(hero, /iwm-client-hero-gradient/);
  assert.doesNotMatch(hero, /sm:max-w-xl/);
  assert.doesNotMatch(hero, />Cartera<|>Puntualidad<|primaryPortfolio|punctualityMeta/);
  assert.doesNotMatch(hero, /Registrar cobro/);
  const statusBadge = detailSource.match(
    /function StatusBadge\([\s\S]*?(?=\n(?:export )?function )/,
  )?.[0];
  assert.ok(statusBadge, 'StatusBadge must exist');
  assert.doesNotMatch(statusBadge, /rounded-full.*bg-emerald-200|size-1\.5|gap-1\.5/);
  assert.doesNotMatch(hero, /préstamo activo|préstamos activos/);
  assert.doesNotMatch(loanCard, /Registrar cobro/);
  assert.match(
    detailSource,
    /<section[^>]+aria-label="Expediente del cliente"[^>]+className=(?:"[^"]*\bflex-1\b[^"]*"|\{[^}]*\bflex-1\b[^}]*\})/,
  );
});
