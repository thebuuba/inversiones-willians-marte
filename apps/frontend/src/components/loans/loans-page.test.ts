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
  assert.match(page, /<DropdownMenu\.Root>/);
  assert.match(page, /aria-label="Acciones de préstamos"/);
  assert.match(page, />\s*Acciones\b/);
  assert.match(page, /rounded-full bg-primary px-5 text-sm font-bold text-text-inverse shadow-action/);
  assert.match(page, /rounded-\[20px\] border border-border-soft bg-card p-1\.5 text-text-primary shadow-modal/);
  for (const route of ['/prestamos/nuevo', '/prestamos/cobrar', '/simulador']) {
    assert.ok(page.includes(`href="${route}"`), `Missing action route: ${route}`);
  }
  assert.ok(page.includes('Importar Excel'), 'Missing Importar Excel menu action');
  assert.match(page, /onClick=\{exportLoans\}\s+disabled=\{exporting\}/);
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
  assert.match(summary, /value: summary \? <ScaledMoney value=\{summary\.principal\} \/> : '—'/);
  assert.match(summary, /value: summary \? <ScaledMoney value=\{summary\.balance\} \/> : '—'/);
  assert.doesNotMatch(summary, /<button|<Link|summary\?\.(active|risk|principal|balance)[^;\n]*\?\? 0/);
});

test('directory card keeps Polymet toolbar, segmented status filters with counts, and footer Excel export', () => {
  const content = page.slice(page.indexOf('export function LoansPage()'));
  const summaryIdx = content.indexOf('<LoanSummary');
  const tableIdx = content.indexOf('aria-label="Lista de préstamos"');
  assert.ok(summaryIdx >= 0 && summaryIdx < tableIdx);
  assert.match(page, /overflow-hidden rounded-panel bg-card shadow-card dark:ring-1 dark:ring-white\/5/);
  const toolbar = content.slice(tableIdx, content.indexOf('hidden xl:grid', tableIdx));
  for (const control of ['Buscar préstamos', 'Limpiar búsqueda', 'Filtrar por estado', 'Ordenar préstamos']) {
    assert.ok(toolbar.includes(control), `Missing toolbar control: ${control}`);
  }
  assert.match(toolbar, /rounded-full bg-surface-subtle p-1/);
  assert.match(toolbar, /const selected = selectedStatus === status;/);
  assert.match(toolbar, /'bg-card text-text-primary shadow-soft'/);
  assert.match(content, /if \(summary\.loading \|\| summary\.error \|\| !summary\.data\) return '—';/);
  assert.ok(content.indexOf('Importar Excel') >= 0);
  assert.ok(content.indexOf('Exportar Excel') > content.indexOf('Mostrando {rows.length} de {total} préstamos'));
});

test('desktop column header and rich rows share the five-column grid, ScaledMoney, and Polymet dot badges', () => {
  const columns = 'xl:grid-cols-[minmax(0,1.65fr)_minmax(125px,0.85fr)_minmax(125px,0.85fr)_minmax(140px,0.95fr)_auto]';
  assert.equal(page.split(columns).length - 1, 1);
  assert.match(page, /const desktopGridColumns =\s*'xl:grid-cols-\[minmax\(0,1\.65fr\)_minmax\(125px,0\.85fr\)_minmax\(125px,0\.85fr\)_minmax\(140px,0\.95fr\)_auto\]';/);
  const headerStart = page.indexOf('hidden gap-4 border-b border-border-soft bg-surface-subtle/40');
  assert.ok(headerStart >= 0, 'Missing desktop column header');
  const header = page.slice(headerStart, page.indexOf('{error ? (', headerStart));
  assert.ok(header.includes('xl:grid ${desktopGridColumns}'));
  const labels = ['Préstamo y cliente', 'Avance', 'Próximo pago', 'Balance', 'Estado y acciones'];
  assert.equal(header.match(/<span/g)?.length, 5);
  let previousIndex = -1;
  for (const label of labels) {
    const index = header.indexOf(`>${label}</span>`);
    assert.ok(index > previousIndex, `Missing or misplaced column: ${label}`);
    previousIndex = index;
  }
  assert.match(header, /w-60 text-right/);

  const row = page.slice(page.indexOf('function RichLoanRow('), page.indexOf('function normalizeStatusFilter('));
  assert.ok(row.includes('xl:items-center ${desktopGridColumns}'));
  assert.ok(row.indexOf('#{formatLoanCode(loan.loanNumber)}') < row.indexOf('{loanInitials(name)}'));
  assert.match(row, /<ScaledMoney value=\{Number\(loan\.balance\)\} decimals=\{2\}/);
  assert.match(row, /Capital <ScaledMoney value=\{Number\(loan\.principal\)\} decimals=\{0\}/);
  assert.match(row, /<RepaymentProgress/);
  assert.match(row, /formatShortDate\(loan\.nextPaymentDate\)/);
  assert.match(row, /Cobro próximo/);
  assert.match(row, /<CreditCard/);
  assert.match(row, /<LoanStatusBadge loan=\{loan\}/);
  assert.match(row, /onClick=\{\(\) => onQuickCollect\(loan\.id\)\}/);
  assert.match(row, /aria-label=\{`Cobrar préstamo de \$\{name\}`\}/);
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
  assert.match(row, /onClick=\{\(\) => onQuickCollect\(loan\.id\)\}/);
  assert.match(row, /aria-label=\{`Cobrar préstamo de \$\{name\}`\}/);
  assert.match(row, /onClick=\{\(event\) => onPreview\(loan, event\.currentTarget\)\}/);
  assert.match(
    page,
    /onNavigate=\{\(loanId\) =>\s*router\.push\(`\/prestamos\/\$\{encodeURIComponent\(loanId\)\}`\)\s*\}/,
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
  assert.match(drawer, /onQuickCollect\?: \(loanId: string\) => void;/);
  assert.match(drawer, /onClick=\{\(\) => \{\s*onClose\(\);\s*onQuickCollect\(loan\.id\);\s*\}\}/);
  assert.ok(drawer.includes('Cobro avanzado'));
  assert.match(drawer, /href=\{`\/prestamos\/cobrar\?loanId=\$\{encodeURIComponent\(loan\.id\)\}`\}/);
});

test('search input supports keyboard navigation and escape reset', () => {
  const handler = page.slice(page.indexOf('function handleSearchKeyDown('), page.indexOf('function handleStatusChange('));
  assert.match(page, /onKeyDown=\{handleSearchKeyDown\}/);
  assert.match(handler, /event\.key === 'ArrowDown'/);
  assert.match(handler, /setHighlightedIndex\(\(prev\) => \(prev < 0 \? 0 : \(prev \+ 1\) % rows\.length\)\)/);
  assert.match(handler, /event\.key === 'ArrowUp'/);
  assert.match(handler, /prev < 0 \? rows\.length - 1 : \(prev - 1 \+ rows\.length\) % rows\.length/);
  assert.match(handler, /event\.key === 'Enter'/);
  assert.match(handler, /effectiveHighlightedIndex >= 0\s*\?\s*rows\[effectiveHighlightedIndex\]/);
  assert.match(handler, /rows\.length === 1\s*\?\s*rows\[0\]/);
  assert.match(handler, /router\.push\(`\/prestamos\/\$\{encodeURIComponent\(target\.id\)\}`\)/);
  assert.match(handler, /event\.key === 'Escape'/);
  assert.match(handler, /clearSearchImmediate\(\)/);
  assert.match(page, /effectiveHighlightedIndex =/);
  assert.match(page, /highlighted=\{index === effectiveHighlightedIndex\}/);
});

test('view switcher renders list and card modes with LoanCardTile and accessible pressed state', () => {
  assert.match(page, /const \[viewMode, setViewMode\] = useState<'list' \| 'cards'>\('list'\);/);
  assert.match(page, /role="group"\s*aria-label="Cambiar vista"/);
  assert.match(page, /aria-pressed=\{viewMode === 'list'\}/);
  assert.match(page, /onClick=\{\(\) => setViewMode\('list'\)\}/);
  assert.match(page, /aria-pressed=\{viewMode === 'cards'\}/);
  assert.match(page, /onClick=\{\(\) => setViewMode\('cards'\)\}/);
  assert.ok(page.includes('Lista'));
  assert.ok(page.includes('Tarjetas'));
  assert.match(page, /function LoanCardTile\(/);
  assert.match(page, /viewMode === 'cards' \?/);
  assert.match(page, /<LoanCardTile/);
  assert.match(page, /viewMode === 'list' &&/);
  const card = page.slice(page.indexOf('function LoanCardTile('), page.indexOf('function normalizeStatusFilter('));
  assert.match(card, /<ScaledMoney value=\{Number\(loan\.balance\)\} decimals=\{2\}/);
  assert.match(card, /formatShortDate\(loan\.nextPaymentDate\)/);
  assert.match(card, /<LoanStatusBadge loan=\{loan\}/);
  assert.match(card, /<RepaymentProgress/);
  assert.match(card, /onClick=\{\(\) => onQuickCollect\(loan\.id\)\}/);
  assert.match(card, /aria-label=\{`Abrir detalle del préstamo #\$\{formatLoanCode\(loan\.loanNumber\)\}`\}/);
});

test('smart filters cover risk, portfolio, card, urgent sort, active chips and filtered total', () => {
  assert.ok(page.includes("const statusFilters = ['Todos', 'En mora', ...portfolioStatuses.map((item) => item.filter)];"));
  assert.match(page, /if \(status === 'En mora'\) return 'AT_RISK';/);
  assert.match(page, /function normalizeSort\([\s\S]*?if \(sort === 'Más urgentes'\) return 'urgent';/);
  assert.match(page, /const sortOptions = \['Más recientes', 'Más urgentes', 'Mayor monto', 'Menor monto', 'Más antiguos'\];/);
  assert.match(page, /aria-label="Filtrar por cartera"/);
  assert.ok(page.includes('<option value="">Cartera: Todas</option>'));
  assert.ok(page.includes('<option value="NONE">Sin cartera</option>'));
  assert.match(page, /function handlePortfolioChange\(value: string\) \{\s*setPortfolioId\(value\);\s*setPage\(0\)/);
  assert.match(page, /const portfolioParam = portfolioId \|\| undefined;/);
  assert.match(page, /if \(portfolioId === 'NONE'\) return 'Sin cartera';/);
  assert.match(page, /aria-pressed=\{hasCardOnly\}/);
  assert.match(page, /onClick=\{handleHasCardToggle\}/);
  assert.match(page, /function handleHasCardToggle\(\) \{\s*setHasCardOnly\(\(prev\) => !prev\);\s*setPage\(0\)/);
  assert.match(page, /const hasCardParam = hasCardOnly \|\| undefined;/);
  assert.match(page, /hasActiveFilters = Boolean\(/);
  assert.match(page, /Búsqueda: &ldquo;\{search\.trim\(\)\}&rdquo;/);
  assert.match(page, /Estado: \{selectedStatus\}/);
  assert.match(page, /Cartera: \{activePortfolioName\}/);
  assert.match(page, /Día de pago: \{paymentDay\}/);
  assert.match(page, /onClick=\{\(\) => handleStatusChange\('Todos'\)\}/);
  assert.match(page, /onClick=\{\(\) => handlePortfolioChange\(''\)\}/);
  assert.match(page, /onClick=\{\(\) => handlePaymentDayChange\(''\)\}/);
  assert.match(page, /onClick=\{resetAllFilters\}/);
  assert.ok(page.includes('Limpiar todo'));
  assert.match(page, /<ScaledMoney value=\{Number\(data\.totalPrincipal\)\} decimals=\{0\}/);
  assert.match(page, /\{total\} \{total === 1 \? 'resultado' : 'resultados'\}/);
});

test('inline quick collect modal opens from rows, cards and drawer and refreshes list and summary', () => {
  assert.ok(page.includes("import { QuickCollectLoanModal } from './quick-collect-loan-modal';"));
  assert.match(page, /const \[quickCollectLoanId, setQuickCollectLoanId\] = useState<string \| null>\(null\);/);
  assert.match(page, /<QuickCollectLoanModal\s+open=\{Boolean\(quickCollectLoanId\)\}\s+loanId=\{quickCollectLoanId\}/);
  assert.match(page, /advancedHref=\{[\s\S]*?\/prestamos\/cobrar\?loanId=\$\{encodeURIComponent\(quickCollectLoanId\)\}/);
  assert.match(page, /onClose=\{\(\) => setQuickCollectLoanId\(null\)\}/);
  assert.match(page, /onPaymentRecorded=\{\(\) => \{\s*retry\(\);\s*summary\.retry\(\);\s*\}\}/);
  assert.match(page, /onQuickCollect=\{\(loanId\) => setQuickCollectLoanId\(loanId\)\}/);
  assert.match(page, /<LoanQuickDrawer[\s\S]*?onQuickCollect=\{\(loanId\) => setQuickCollectLoanId\(loanId\)\}/);
  assert.match(drawer, /onQuickCollect\?: \(loanId: string\) => void;/);
  assert.match(drawer, /onClick=\{\(\) => \{\s*onClose\(\);\s*onQuickCollect\(loan\.id\);\s*\}\}/);
  assert.ok(drawer.includes('Cobro avanzado'));
});

test('repayment progress uses semantic tone and rows expose quick WhatsApp action', () => {
  assert.match(page, /function getProgressTone\([\s\S]*?if \(!collectible\) return 'default';[\s\S]*?if \(loan\.collectionStatus === 'EXPIRED'\) return 'danger';[\s\S]*?if \(loan\.collectionStatus === 'LATE'\) return 'warning';[\s\S]*?return 'default';/);
  assert.match(page, /const progressTone = getProgressTone\(loan, collectible\);/);
  assert.match(page, /tone=\{progressTone\}/);
  assert.match(drawer, /tone=\{progressTone\}/);
  assert.match(drawer, /const progressTone = !collectible\s*\?\s*'default'\s*:\s*loan\.collectionStatus === 'EXPIRED'\s*\?\s*'danger'\s*:\s*loan\.collectionStatus === 'LATE'\s*\?\s*'warning'\s*:\s*'default';/);
  assert.match(ui, /tone\?: 'default' \| 'warning' \| 'danger';/);
  assert.match(ui, /warning:\s*'\[&::-webkit-progress-value\]:bg-amber-400/);
  assert.match(ui, /danger:\s*'\[&::-webkit-progress-value\]:bg-rose-500/);
  assert.match(page, /function getWhatsappDigits\(/);
  assert.match(page, /href=\{`https:\/\/wa\.me\/\$\{whatsapp\}`\}/);
  assert.match(page, /aria-label=\{`Enviar WhatsApp a \$\{name\}`\}/);
  assert.equal(page.match(/target="_blank"/g)?.length, 2);
  assert.equal(page.match(/rel="noopener noreferrer"/g)?.length, 2);
  assert.ok(drawer.includes('https://wa.me/${whatsapp}'));
});

test('list preserves cache keys, debounce, sorting, pagination, export and quick view integration', () => {
  assert.ok(page.includes('`loans:${searchKey}:${sortParam}:${page}`'));
  assert.ok(page.includes("'loans:cockpit-summary:v1'"));
  assert.match(page, /clearTimeout\(searchTimer\.current\)/);
  assert.match(page, /setSearch\(value\);\s*setPage\(0\);\s*\}, 200\)/);
  assert.match(page, /page \* PAGE_SIZE,\s*sortParam/);
  assert.match(page, /setSort\(event\.target\.value\);\s*setPage\(0\)/);
  assert.match(page, /while \(offset < expected\)/);
  assert.match(page, /downloadWorkbookXlsx\(/);
  assert.match(page, /<LoansImportModal/);
  assert.match(page, /onClick=\{\(\) => \{\s*setPage\(\(value\) => value - 1\);\s*setHighlightedIndex\(-1\);\s*\}\}/);
  assert.match(page, /onClick=\{\(\) => \{\s*setPage\(\(value\) => value \+ 1\);\s*setHighlightedIndex\(-1\);\s*\}\}/);
  assert.match(page, /returnFocus=\{previewTrigger\}/);
  assert.match(page, /const statusFilters = \['Todos', 'En mora', \.\.\.portfolioStatuses\.map/);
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
  assert.ok(page.includes('Limpiar filtros'));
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
  assert.ok(page.includes('const searchKey = `${search}|${selectedStatus}|${paymentDay}|${portfolioId}|${hasCardOnly ? \'card\' : \'all\'}`;'));
  assert.ok(page.includes('const paymentDayParam = paymentDay ? Number(paymentDay) : undefined;'));
  assert.match(page, /aria-label="Filtrar por día de pago"/);
  assert.ok(page.includes('<option value="">Día de pago: Todos</option>'));
  assert.ok(page.includes('{paymentDayOptions.map((day) => ('));
  assert.match(page, /<option key=\{day\} value=\{String\(day\)\}>\s*Día \{day\}\s*<\/option>/);
  assert.match(page, /function handlePaymentDayChange\(value: string\) \{\s*setPaymentDay\(value\);\s*setPage\(0\)/);
  assert.equal(page.match(/sortParam,\s*paymentDayParam,/g)?.length, 2);
  assert.match(page, /function resetAllFilters\(\) \{\s*clearTimeout\(searchTimer\.current\);\s*setSearch\(''\);\s*setSearchInput\(''\);\s*setSelectedStatus\('Todos'\);\s*setPortfolioId\(''\);\s*setPaymentDay\(''\);\s*setHasCardOnly\(false\);/);
  assert.match(apiSource, /sort\?: 'recent' \| 'oldest' \| 'amount_desc' \| 'amount_asc' \| 'urgent',\s*paymentDay\?: number,\s*portfolioId\?: string,\s*hasCard\?: boolean,/);
  assert.match(apiSource, /if \(sort && sort !== 'recent'\) params\.sort = sort;/);
  assert.match(apiSource, /params\.paymentDay = String\(paymentDay\)/);
  assert.match(apiSource, /if \(portfolioId\) params\.portfolioId = portfolioId;/);
  assert.match(apiSource, /if \(hasCard === true\) params\.hasCard = 'true';/);
  assert.match(page, /getLoans\(\s*statusParam === 'Todos' \? undefined : statusParam,\s*search \|\| undefined,\s*PAGE_SIZE,\s*page \* PAGE_SIZE,\s*sortParam,\s*paymentDayParam,\s*portfolioParam,\s*hasCardParam,/);
});

test('components use clean UTF-8 and exclude legacy colors and disruptive alerts', () => {
  for (const [index, source] of sources.entries()) {
    assert.doesNotMatch(source, /#[\da-f]{3,8}\b/i, files[index]);
    assert.doesNotMatch(source, /bg-black|bg-text-primary|bg-surface-muted-ui|iwm-cash-card-gradient|\balert\s*\(/, files[index]);
    assert.doesNotMatch(source, /\uFFFD|\u00C3[\u0080-\u00BF]|\u00C2[\u0080-\u00BF]|\u00E2\u20AC|Pr\?st|r\?pida|Distribuci\?n|aqu\?/, files[index]);
  }
});
