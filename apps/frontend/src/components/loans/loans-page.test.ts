import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const files = ['loans-page.tsx', 'loan-quick-drawer.tsx', 'loan-cockpit-ui.tsx'] as const;
const sources = files.map((file) => {
  const bytes = readFileSync(new URL(`./${file}`, import.meta.url));
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
});
const [page, drawer, ui] = sources;

test('loans header uses open Polymet canvas typography and working pill actions', () => {
  assert.doesNotMatch(page, /<main\b/);
  assert.doesNotMatch(page, /iwm-client-hero-gradient|LoansHero|LoanHealthStrip/);
  assert.match(page, /min-h-screen w-full min-w-0 space-y-6 bg-page px-4 pb-10 pt-2/);
  assert.match(page, /<h1[^>]*>Préstamos<\/h1>/);
  assert.match(page, /rounded-full bg-primary px-4 text-sm font-bold text-text-inverse shadow-action/);
  assert.match(page, /rounded-full border border-primary-border bg-primary-soft px-4 text-sm font-semibold text-primary/);
  assert.match(page, /rounded-full border border-border-soft bg-card px-3\.5 text-sm font-semibold text-text-secondary shadow-soft/);
  for (const route of ['/prestamos/nuevo', '/prestamos/cobrar', '/simulador']) {
    assert.ok(page.includes(`href="${route}"`), `Missing action route: ${route}`);
  }
  assert.match(page, /onClick=\{exportLoans\} disabled=\{exporting\}/);
});

test('summary strip renders four non-clickable Polymet KPI cards with ScaledMoney and safe error marks', () => {
  const summary = page.slice(page.indexOf('function LoanSummary('), page.indexOf('function RichLoanRow('));
  assert.match(summary, /aria-label="Resumen de préstamos"/);
  assert.match(summary, /grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4/);
  assert.match(summary, /rounded-panel bg-card p-4 shadow-card dark:ring-1 dark:ring-white\/5/);
  assert.match(summary, /size-11 shrink-0 items-center justify-center rounded-full/);
  assert.match(summary, /<ScaledMoney value=\{summary\.principal\}/);
  assert.match(summary, /<ScaledMoney value=\{summary\.balance\}/);
  assert.match(summary, /summary\?\.active \?\? '—'/);
  assert.match(summary, /summary\?\.risk \?\? '—'/);
  assert.match(summary, /de \$\{summary\.total\} totales/);
  assert.match(summary, /summary\.riskShare\.toFixed\(1\)/);
  assert.doesNotMatch(summary, /<button|<Link|\?\? 0|\|\| 0/);
});

test('directory card keeps Polymet toolbar, segmented status filters with counts, and footer Excel export', () => {
  const content = page.slice(page.indexOf('export function LoansPage()'));
  const summaryIdx = content.indexOf('<LoanSummary');
  const tableIdx = content.indexOf('<section aria-label="Lista de préstamos"');
  assert.ok(summaryIdx >= 0 && summaryIdx < tableIdx);
  assert.match(page, /rounded-panel bg-card shadow-card overflow-hidden dark:ring-1 dark:ring-white\/5/);
  const toolbar = content.slice(tableIdx, content.indexOf('hidden xl:grid', tableIdx));
  for (const control of ['Buscar préstamos', 'Limpiar búsqueda', 'Filtrar por estado', 'Ordenar préstamos']) {
    assert.ok(toolbar.includes(control), `Missing toolbar control: ${control}`);
  }
  assert.match(toolbar, /rounded-full bg-surface-subtle p-1/);
  assert.match(toolbar, /selectedStatus === status \? 'bg-card text-text-primary shadow-soft'/);
  assert.match(toolbar, /summary\.loading \|\| summary\.error \|\| !summary\.data \? '—'/);
  assert.ok(content.indexOf('Importar Excel') >= 0);
  assert.ok(content.indexOf('Exportar Excel') > content.indexOf('Mostrando {rows.length} de {total} préstamos'));
});

test('desktop column header and rich rows share the five-column grid, ScaledMoney, and Polymet dot badges', () => {
  const columns = 'xl:grid-cols-[minmax(0,1.65fr)_minmax(125px,0.85fr)_minmax(125px,0.85fr)_minmax(140px,0.95fr)_auto]';
  assert.equal(page.split(columns).length - 1, 2);
  const header = page.slice(page.indexOf('<div className="hidden xl:grid'), page.indexOf('{error ? ('));
  assert.ok(header.includes(`hidden xl:grid ${columns}`));
  const labels = ['Préstamo y cliente', 'Avance', 'Próximo pago', 'Balance', 'Estado y acciones'];
  assert.equal(header.match(/<span/g)?.length, 5);
  let previousIndex = -1;
  for (const label of labels) {
    const index = header.indexOf(`>${label}</span>`);
    assert.ok(index > previousIndex, `Missing or misplaced column: ${label}`);
    previousIndex = index;
  }
  assert.match(header, /w-52 text-right/);

  const row = page.slice(page.indexOf('function RichLoanRow('), page.indexOf('function normalizeStatusFilter('));
  assert.ok(row.indexOf('#{formatLoanCode(loan.loanNumber)}') < row.indexOf('{loanInitials(name)}'));
  assert.match(row, /<ScaledMoney value=\{Number\(loan\.balance\)\} decimals=\{2\}/);
  assert.match(row, /Capital <ScaledMoney value=\{Number\(loan\.principal\)\} decimals=\{0\}/);
  assert.match(row, /<RepaymentProgress/);
  assert.match(row, /formatShortDate\(loan\.nextPaymentDate\)/);
  assert.match(row, /Cobro próximo/);
  assert.match(row, /<CreditCard/);
  assert.match(row, /<LoanStatusBadge loan=\{loan\}/);
  assert.match(row, /href=\{`\/prestamos\/cobrar\?loanId=\$\{encodeURIComponent\(loan\.id\)\}`\}/);
  assert.match(row, /<Eye[^>]*\/>\s*Vista rápida/);
  assert.match(row, /onPreview\(loan, event\.currentTarget\)/);
  assert.match(row, /title="Vista rápida"/);

  assert.match(ui, /getLoanStatusBadgeClass\(label\)/);
  assert.doesNotMatch(ui, /size-1\.5 shrink-0 rounded-full|getLoanStatusDotClass/);
  assert.match(ui, /<progress/);
});

test('loan row navigates to loan detail from row click and client name link, excluding controls', () => {
  const row = page.slice(page.indexOf('function RichLoanRow('), page.indexOf('function normalizeStatusFilter('));
  assert.match(row, /onNavigate: \(loanId: string\) => void;/);
  assert.match(row, /cursor-pointer/);
  assert.match(
    row,
    /onClick=\{\(event\) => \{\s*if \(\(event\.target as HTMLElement\)\.closest\('a, button'\)\) return;\s*if \(window\.getSelection\(\)\?\.toString\(\)\) return;\s*onNavigate\(loan\.id\);\s*\}\}/,
  );
  assert.match(
    row,
    /<Link\s+href=\{`\/prestamos\/\$\{encodeURIComponent\(loan\.id\)\}`\}\s+aria-label=\{`Abrir préstamo #\$\{formatLoanCode\(loan\.loanNumber\)\} de \$\{name\}`\}/,
  );
  assert.doesNotMatch(row, /Vista rápida de \$\{name\}/);
  assert.match(row, /href=\{`\/prestamos\/cobrar\?loanId=\$\{encodeURIComponent\(loan\.id\)\}`\}/);
  assert.match(row, /onClick=\{\(event\) => onPreview\(loan, event\.currentTarget\)\}/);
  assert.match(
    page,
    /onNavigate=\{\(loanId\) => router\.push\(`\/prestamos\/\$\{encodeURIComponent\(loanId\)\}`\)\}/,
  );
});

test('route files use kpi-directory Polymet skeleton', () => {
  const routePage = readFileSync(new URL('../../app/prestamos/page.tsx', import.meta.url), 'utf8');
  const routeLoading = readFileSync(new URL('../../app/prestamos/loading.tsx', import.meta.url), 'utf8');
  assert.match(routePage, /variant="kpi-directory"/);
  assert.match(routeLoading, /variant="kpi-directory"/);
});

test('quick view is a centered, bounded floating modal with reduced motion support', () => {
  for (const token of [
    'fixed left-1/2 top-1/2', '-translate-x-1/2', '-translate-y-1/2',
    'w-[calc(100%-2rem)]', 'max-w-lg', 'max-h-[90vh]', 'rounded-[20px]',
    'overflow-hidden', 'border-border-soft bg-card', 'shadow-modal outline-none',
    'bg-slate-950/45 backdrop-blur-xs', 'iwm-client-hero-gradient',
    'rounded-2xl bg-surface-subtle',
  ]) {
    assert.ok(drawer.includes(token), `Missing modal token: ${token}`);
  }
  assert.match(drawer, /initial=\{reducedMotion \? false : \{ opacity: 0, scale: 0\.96 \}\}/);
  assert.match(drawer, /animate=\{\{ opacity: 1, scale: 1 \}\}/);
  assert.match(drawer, /duration: reducedMotion \? 0 : 0\.22/);
  assert.doesNotMatch(drawer, /inset-y-0|right-0/);
});

test('quick view preserves accessible dialog, return focus, collection and contact links', () => {
  for (const component of ['Root', 'Portal', 'Overlay', 'Content', 'Title', 'Description', 'Close']) {
    assert.ok(drawer.includes(`<Dialog.${component}`));
  }
  assert.match(drawer, /event\.preventDefault\(\);\s*returnFocus\?\.focus\(\)/);
  assert.match(drawer, /if \(!open\) onClose\(\)/);
  assert.ok(drawer.includes('`loan:${loan.id}`'));
  assert.match(drawer, /getLoanDueBreakdown\(\s*detail\.data\.schedule,\s*today,\s*detail\.data\.lateFees \?\? \[\],\s*detail\.data\.graceDays \?\? DEFAULT_PENDING_GRACE_DAYS/);
  assert.ok(drawer.includes('href={`tel:${phone}`}'));
  assert.ok(drawer.includes('href={`https://wa.me/${whatsapp}`}'));
  assert.ok(drawer.includes('/prestamos/cobrar?loanId=${encodeURIComponent(loan.id)}'));
  assert.match(drawer, /Registrar cobro/);
  assert.match(drawer, /Abrir detalle completo/);
  assert.match(drawer, /rounded-full bg-primary[^"\n]*text-text-inverse/);
});

test('list preserves cache keys, debounce, sorting, pagination, export and quick view integration', () => {
  assert.ok(page.includes('`loans:${searchKey}:${sortParam}:${page}`'));
  assert.ok(page.includes("'loans:cockpit-summary:v1'"));
  assert.match(page, /clearTimeout\(searchTimer\.current\)/);
  assert.match(page, /setSearch\(value\);\s*setPage\(0\);\s*\}, 300\)/);
  assert.match(page, /page \* PAGE_SIZE,\s*sortParam/);
  assert.match(page, /setSort\(event\.target\.value\);\s*setPage\(0\)/);
  assert.match(page, /while \(offset < expected\)/);
  assert.match(page, /downloadWorkbookXlsx\(/);
  assert.match(page, /<LoansImportModal/);
  assert.match(page, /onClick=\{\(\) => setPage\(\(value\) => value - 1\)\}/);
  assert.match(page, /onClick=\{\(\) => setPage\(\(value\) => value \+ 1\)\}/);
  assert.match(page, /returnFocus=\{previewTrigger\}/);
  assert.match(page, /const statusFilters = \['Todos', \.\.\.portfolioStatuses\.map/);
  for (const [label, value] of [
    ['Al día', 'CURRENT'], ['Próximos', 'UPCOMING'], ['Pendientes', 'PENDING'],
    ['Atrasados', 'LATE'], ['Vencidos', 'EXPIRED'], ['Pagados', 'PAID'],
  ]) {
    assert.ok(page.includes(`if (status === '${label}') return '${value}';`));
  }
  assert.match(page, /function handleStatusChange\(value: string\) \{\s*setSelectedStatus\(value\);\s*setPage\(0\)/);
  for (const source of [page, drawer]) {
    assert.match(source, /import \{ formatShortDate \} from '@\/lib\/date-format'/);
    assert.match(source, /formatShortDate\(loan\.nextPaymentDate\)/);
    assert.doesNotMatch(source, /toLocaleDateString/);
  }
});

test('loading, empty and retry states remain visible without hiding failures as zero', () => {
  assert.match(page, /aria-label="Cargando resumen"/);
  assert.match(page, /aria-label="Cargando préstamos"/);
  assert.match(page, /No hay préstamos para estos filtros/);
  for (const handler of ['summary.retry', 'exportLoans', 'retry']) {
    assert.ok(page.includes(`onClick={${handler}}`));
  }
  assert.match(page, /summary=\{summary\.error \? null : summary\.data\}/);
  assert.match(drawer, /detail\.loading \?/);
  assert.match(drawer, /detail\.error \?/);
  assert.match(drawer, /onClick=\{detail\.retry\}/);
  assert.match(drawer, /Sin saldo por cobrar/);
});

test('payment day filter wires options, initial param, cache key, both getLoans calls and reset', () => {
  const apiSource = readFileSync(new URL('../../lib/api/loans.ts', import.meta.url), 'utf8');
  assert.ok(page.includes('const paymentDayOptions = Array.from({ length: 31 }, (_, i) => i + 1);'));
  assert.match(page, /parsePaymentDayParam\(searchParams\.get\('paymentDay'\)\)/);
  assert.ok(page.includes('const searchKey = `${search}|${selectedStatus}|${paymentDay}`;'));
  assert.ok(page.includes('const paymentDayParam = paymentDay ? Number(paymentDay) : undefined;'));
  assert.match(page, /aria-label="Filtrar por día de pago"/);
  assert.ok(page.includes('<option value="">Día de pago: Todos</option>'));
  assert.ok(page.includes('{paymentDayOptions.map((day) => ('));
  assert.ok(page.includes('<option key={day} value={String(day)}>Día {day}</option>'));
  assert.match(page, /function handlePaymentDayChange\(value: string\) \{\s*setPaymentDay\(value\);\s*setPage\(0\)/);
  assert.equal(page.match(/sortParam,\s*paymentDayParam,/g)?.length, 2);
  assert.match(page, /handleStatusChange\('Todos'\);\s*setPaymentDay\(''\);\s*\}\}/);
  assert.match(apiSource, /sort\?: 'recent' \| 'oldest' \| 'amount_desc' \| 'amount_asc',\s*paymentDay\?: number,/);
  assert.match(apiSource, /params\.paymentDay = String\(paymentDay\)/);
});

test('components use clean UTF-8 and exclude legacy colors and disruptive alerts', () => {
  for (const [index, source] of sources.entries()) {
    assert.doesNotMatch(source, /#[\da-f]{3,8}\b/i, files[index]);
    assert.doesNotMatch(source, /bg-black|bg-text-primary|bg-surface-muted-ui|iwm-cash-card-gradient|\balert\s*\(/, files[index]);
    assert.doesNotMatch(source, /\uFFFD|\u00C3[\u0080-\u00BF]|\u00C2[\u0080-\u00BF]|\u00E2\u20AC|Pr\?st|r\?pida|Distribuci\?n|aqu\?/, files[index]);
  }
});
