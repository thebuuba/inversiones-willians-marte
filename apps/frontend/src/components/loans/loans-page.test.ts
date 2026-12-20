import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const files = ['loans-page.tsx', 'loan-quick-drawer.tsx'] as const;
const sources = files.map((file) => {
  const bytes = readFileSync(new URL(`./${file}`, import.meta.url));
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
});
const [page, drawer] = sources;

test('loans hero uses the luminous panel, four KPIs and working action pills', () => {
  assert.match(page, /iwm-client-hero-gradient relative overflow-hidden rounded-panel p-6 text-white shadow-xl shadow-teal-900\/20/);
  assert.match(page, /<h1[^>]*>Préstamos<\/h1>/);
  assert.match(page, /rounded-full bg-white px-4 py-2\.5 text-sm font-bold text-primary/);
  assert.match(page, /rounded-full bg-white\/15/);
  for (const route of ['/prestamos/nuevo', '/prestamos/cobrar', '/simulador']) {
    assert.ok(page.includes(`href="${route}"`));
  }
  assert.match(page, /onClick=\{onExport\} disabled=\{exporting\}/);
  assert.match(page, /grid-cols-2[^"\n]*lg:grid-cols-4/);
  assert.match(page, /money\(summary\.principal\)/);
  assert.match(page, /money\(summary\.balance\)/);
  assert.match(page, /summary\?\.active/);
  assert.match(page, /summary\?\.risk/);
  assert.match(page, /de \$\{summary\.total\} totales/);
  assert.match(page, /summary\.riskShare\.toFixed\(1\)/);
  assert.doesNotMatch(page, /OperationsCard|PortfolioHero|Tu cartera, su riesgo/);
});

test('white list panel keeps proportional, clickable health segments and teal filters', () => {
  assert.match(page, /rounded-panel border border-border-soft\/70 bg-card shadow-card overflow-hidden dark:ring-1 dark:ring-white\/5/);
  assert.match(page, /aria-label="Distribución por estado"/);
  assert.match(page, /flexGrow: count, flexBasis: 0/);
  assert.match(page, /onClick=\{\(\) => onStatus\(item\.filter\)\}/);
  assert.match(page, /selectedStatus === status \? 'bg-primary text-text-inverse shadow-action'/);
  assert.match(page, /aria-pressed=\{selected === item\.filter\}/);
  assert.match(page, /backgroundColor: statusColors\[item\.filter\]/);
  assert.doesNotMatch(page, /backgroundColor: item\.color/);
  assert.match(page, /bg-surface-subtle text-text-secondary hover:bg-primary-soft hover:text-primary/);
  assert.match(page, /!summary\.loading && !summary\.error && summary\.data/);
});

test('three bands place the medallion strip between the hero and the structured table', () => {
  const content = page.slice(page.indexOf('export function LoansPage()'));
  const hero = content.indexOf('<LoansHero');
  const strip = content.indexOf('<LoanHealthStrip');
  const table = content.indexOf('<section aria-label="Lista de préstamos"');
  assert.ok(hero >= 0 && hero < strip && strip < table);
  const toolbar = content.slice(table, content.indexOf('hidden xl:grid', table));
  assert.match(toolbar, /p-5 border-b border-border-soft\/80/);
  for (const control of ['Buscar préstamos', 'Filtrar por estado', 'Ordenar préstamos', '<PortfolioHealth']) {
    assert.ok(toolbar.includes(control), `Missing toolbar control: ${control}`);
  }
  assert.match(toolbar, /rounded-full border border-border-soft bg-surface-subtle/);
  assert.match(toolbar, /h-9 max-w-full rounded-full border border-border-soft bg-card/);
});

test('health strip has exactly four semantic circular medallions that toggle their filters', () => {
  const config = page.slice(page.indexOf('const healthMedallions ='), page.indexOf('const statusColors:'));
  const strip = page.slice(page.indexOf('function LoanHealthStrip('), page.indexOf('function PortfolioHealth('));
  const medallions = [
    { filter: 'Al día', icon: 'CheckCircle2', tone: 'success' },
    { filter: 'Pendientes', icon: 'Clock', tone: 'info' },
    { filter: 'Atrasados', icon: 'AlertTriangle', tone: 'warning' },
    { filter: 'Vencidos', icon: 'AlertCircle', tone: 'danger' },
  ];
  assert.equal(config.match(/filter:/g)?.length, 4);
  for (const { filter, icon, tone } of medallions) {
    assert.ok(config.includes(`filter: '${filter}', icon: ${icon}, tone: 'bg-state-${tone}-bg text-state-${tone}'`));
  }
  assert.match(strip, /aria-label="Salud de la cartera"/);
  assert.match(strip, /grid grid-cols-2 gap-3\.5 lg:grid-cols-4/);
  assert.match(strip, /healthMedallions\.map\(\(item\) =>/);
  assert.match(strip, /rounded-panel border bg-card p-4 shadow-card transition/);
  assert.match(strip, /h-11 w-11 shrink-0 items-center justify-center rounded-full/);
  assert.match(strip, /<Icon aria-hidden="true"/);
  assert.match(strip, /type="button"/);
  assert.match(strip, /aria-pressed=\{selected === item\.filter\}/);
  assert.match(strip, /onClick=\{\(\) => onStatus\(selected === item\.filter \? 'Todos' : item\.filter\)\}/);
  assert.match(strip, /selected === item\.filter \? 'border-primary ring-2 ring-primary\/15'/);
  assert.match(strip, /focus-visible:outline-primary/);
  assert.match(page, /<LoanHealthStrip[\s\S]*?selected=\{selectedStatus\}\s*onStatus=\{handleStatusChange\}/);
});

test('health counts show loading skeletons and unavailable marks instead of fabricated zeros', () => {
  const strip = page.slice(page.indexOf('function LoanHealthStrip('), page.indexOf('function PortfolioHealth('));
  assert.match(strip, /aria-busy=\{loading\}/);
  assert.match(strip, /loading \? \(/);
  assert.match(strip, /role="status"\s*aria-label=\{`Cargando \$\{item\.filter\.toLowerCase\(\)\}`\}/);
  assert.match(strip, /<SkeletonBone className="h-8 w-14 rounded-full" \/>/);
  assert.match(strip, /text-2xl font-bold text-text-primary tabular-nums/);
  assert.match(strip, /summary\?\.counts\[item\.filter\] \?\? '—'/);
  assert.doesNotMatch(strip, /\?\? 0|\|\| 0/);
  assert.match(page, /<LoanHealthStrip\s*summary=\{summary\.error \? null : summary\.data\}\s*loading=\{summary\.loading && !summary\.error\}/);
});

test('desktop column header and rich rows share the five-column grid and action width', () => {
  const columns = 'xl:grid-cols-[minmax(0,1.65fr)_minmax(125px,0.85fr)_minmax(125px,0.85fr)_minmax(140px,0.95fr)_auto]';
  assert.equal(page.split(columns).length - 1, 2);
  const header = page.slice(page.indexOf('<div className="hidden xl:grid'), page.indexOf('{error ? ('));
  assert.ok(header.includes(`hidden xl:grid ${columns} gap-4 bg-surface-subtle/70 px-5 py-2.5 text-xs font-bold uppercase tracking-[0.08em] text-text-muted`));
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
  assert.match(row, /gap-4 border-t border-border-soft p-5/);
  assert.match(row, /xl:w-52/);
  const cells = ['#{formatLoanCode(loan.loanNumber)}', '<RepaymentProgress', 'formatShortDate(loan.nextPaymentDate)', 'money(loan.balance, 2)', '<LoanStatusBadge'];
  previousIndex = -1;
  for (const cell of cells) {
    const index = row.indexOf(cell);
    assert.ok(index > previousIndex, `Missing or misplaced cell: ${cell}`);
    previousIndex = index;
  }
  assert.match(row, /Capital \{money\(loan\.principal, 2\)\}/);
  assert.match(row, /collectible && \(/);
  assert.match(row, /href=\{`\/prestamos\/cobrar\?loanId=\$\{encodeURIComponent\(loan\.id\)\}`\}/);
  assert.match(row, /rounded-full bg-primary-soft/);
  assert.match(row, /rounded-full border border-border-soft bg-card/);
  assert.match(row, /<Eye[^>]*\/>\s*Vista rápida/);
  assert.match(row, /onPreview\(loan, event\.currentTarget\)/);
});

test('rows put the loan number before the avatar and use shared short dates', () => {
  const row = page.slice(page.indexOf('function RichLoanRow('), page.indexOf('function normalizeStatusFilter('));
  assert.ok(row.indexOf('#{formatLoanCode(loan.loanNumber)}') < row.indexOf('{loanInitials(name)}'));
  assert.match(row, /rounded-full bg-primary-soft/);
  assert.match(row, /title="Vista rápida"/);
  for (const source of sources) {
    assert.match(source, /import \{ formatShortDate \} from '@\/lib\/date-format'/);
    assert.match(source, /formatShortDate\(loan\.nextPaymentDate\)/);
    assert.doesNotMatch(source, /toLocaleDateString/);
  }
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
  assert.match(drawer, /getAmountToBringCurrent\(detail\.data\.schedule, today, detail\.data\.lateFees \?\? \[\]\) \|\|\s*getNextScheduledAmount\(detail\.data\.schedule\)/);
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
  assert.match(page, /buildCsv\(/);
  assert.match(page, /URL\.revokeObjectURL\(url\)/);
  assert.match(page, /onClick=\{\(\) => setPage\(\(value\) => value - 1\)\}/);
  assert.match(page, /onClick=\{\(\) => setPage\(\(value\) => value \+ 1\)\}/);
  assert.match(page, /returnFocus=\{previewTrigger\}/);
  assert.match(page, /const statusFilters = \['Todos', \.\.\.portfolioStatuses\.map/);
  for (const [label, value] of [
    ['Al día', 'CURRENT'], ['Pendientes', 'PENDING'], ['Atrasados', 'LATE'],
    ['Vencidos', 'EXPIRED'], ['Pagados', 'PAID'],
  ]) {
    assert.ok(page.includes(`if (status === '${label}') return '${value}';`));
  }
  assert.match(page, /function handleStatusChange\(value: string\) \{\s*setSelectedStatus\(value\);\s*setPage\(0\)/);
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

test('both components use clean UTF-8 and exclude legacy colors and disruptive alerts', () => {
  for (const [index, source] of sources.entries()) {
    assert.doesNotMatch(source, /#[\da-f]{3,8}\b/i, files[index]);
    assert.doesNotMatch(source, /bg-black|bg-text-primary|bg-surface-muted-ui|iwm-cash-card-gradient|\balert\s*\(/, files[index]);
    assert.doesNotMatch(source, /\uFFFD|\u00C3[\u0080-\u00BF]|\u00C2[\u0080-\u00BF]|\u00E2\u20AC|Pr\?st|r\?pida|Distribuci\?n|aqu\?/, files[index]);
  }
});
