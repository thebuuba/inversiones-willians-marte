import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const files = ['settings-page.tsx', 'theme-selector.tsx'] as const;
const sources = Object.fromEntries(files.map((file) => {
  const bytes = readFileSync(new URL(`./${file}`, import.meta.url));
  return [file, new TextDecoder('utf-8', { fatal: true }).decode(bytes)];
}));
const settings = sources['settings-page.tsx'];
const theme = sources['theme-selector.tsx'];
const general = settings.slice(settings.indexOf('function GeneralTab('), settings.indexOf('function LoansSettingsTab('));
const loans = settings.slice(settings.indexOf('function LoansSettingsTab('), settings.indexOf('function UsersRolesTab('));
const users = settings.slice(settings.indexOf('function UsersRolesTab('), settings.indexOf('function AuditTab('));
const audit = settings.slice(settings.indexOf('function AuditTab('), settings.indexOf('export function SettingsPage('));
const page = settings.slice(settings.indexOf('export function SettingsPage('));

for (const file of files) {
  test(`${file}: uses approved tokens and clean UTF-8`, () => {
    const source = sources[file];
    assert.doesNotMatch(source, /#[\da-f]{3,8}\b/i);
    assert.doesNotMatch(source, /\bbg-(?:black|text-primary|surface-muted-ui)\b/);
    assert.doesNotMatch(source, /\balert\s*\(/);
    assert.doesNotMatch(source, /\uFFFD|\u00C3[\u0080-\u00BF]|\u00C2[\u0080-\u00BF]|\u00E2\u20AC/);
    assert.doesNotMatch(source, /\w\?\w/);
    for (const token of ['rounded-panel', 'bg-card', 'shadow-card', 'border-border-soft/70', 'dark:ring-white/5']) {
      assert.ok(source.includes(token), `${file}: missing ${token}`);
    }
    assert.match(source, /rounded-full/);
  });
}

test('compact settings hero shows title, live section, frosted role and system pill', () => {
  assert.match(settings, /<section className="iwm-client-hero-gradient relative overflow-hidden rounded-panel p-6 text-white shadow-xl shadow-teal-900\/20"/);
  assert.match(settings, /<h1[^>]*>Configuración<\/h1>/);
  assert.doesNotMatch(settings, /PanelHeader|eyebrow=/);
  assert.match(settings, /rounded-full[^"\n]*bg-white\/15/);
  assert.match(page, /aria-live="polite"[^>]*>\{activeTab\}/);
  assert.match(page, /isAdmin \? 'Administrador' : 'Cobrador'/);
  assert.match(page, /Sistema activo/);
  assert.ok(page.indexOf('</section>') < page.indexOf('<nav'), 'Navigation belongs outside the hero');
});

test('settings shell has a sticky vertical navigation rail and focused workspace', () => {
  assert.ok(page.includes('grid grid-cols-1 items-start gap-6 lg:grid-cols-[270px_minmax(0,1fr)]'));
  assert.match(page, /<nav[^>]*aria-label="Secciones de configuración"[^>]*rounded-panel[^>]*bg-card[^>]*shadow-card[^>]*lg:sticky lg:top-\[84px\]/);
  assert.match(page, /flex w-full items-center gap-3 rounded-xl p-3 text-left/);
  assert.match(page, /aria-current=\{active \? 'page' : undefined\}/);
  assert.match(page, /aria-controls="settings-workspace"/);
  assert.match(page, /onClick=\{\(\) => setActiveTab\(label\)\}/);
  assert.match(page, /<section id="settings-workspace" aria-labelledby=/);
  assert.match(page, /bg-primary text-text-inverse shadow-action/);
  assert.match(page, /text-text-primary hover:bg-surface-subtle/);
  assert.match(page, /bg-white\/20 text-white/);
  assert.doesNotMatch(page, /min-h-10 flex-1 whitespace-nowrap|relative mt-6 flex flex-wrap/);
});

test('all four tabs retain their components and admin permission prop', () => {
  for (const [label, component] of [
    ['General', 'GeneralTab'],
    ['Préstamos', 'LoansSettingsTab'],
    ['Usuarios y roles', 'UsersRolesTab'],
    ['Auditoría', 'AuditTab'],
  ]) {
    assert.ok(settings.includes(`activeTab === '${label}' && <${component} isAdmin={isAdmin}`));
    assert.ok(settings.includes(`function ${component}({ isAdmin }`));
  }
  assert.match(settings, /const isAdmin = user\?\.role === 'ADMIN'/);
  assert.equal((settings.match(/if \(!isAdmin\) \{/g) ?? []).length, 2);
  for (const source of [users, audit]) {
    assert.match(source, /useEffect\(\(\) => \{\s*if \(!isAdmin\) return;/);
    assert.match(source, /async function load\(\) \{\s*if \(!isAdmin\) return;/);
    assert.match(source, /if \(!isAdmin\) \{\s*return \(\s*<Card/);
  }
  for (const [source, handler] of [
    [general, 'handleSave'], [loans, 'saveGrace'], [loans, 'handleCreateProduct'],
    [loans, 'handleDeleteProduct'], [users, 'handleCreateUser'], [users, 'openAssignments'],
    [users, 'saveAssignments'], [users, 'handleToggleActiveUser'],
  ]) {
    const handlerSource = source.slice(source.indexOf(`async function ${handler}(`));
    assert.match(handlerSource, /^async function [^{]+\{\s*(?:e\.preventDefault\(\);\s*)?if \(!isAdmin(?:\s*\|\|[^\n]*)?\) return;/, `${handler}: missing permission guard`);
  }
  assert.match(general, /disabled=\{!isAdmin\}/);
  assert.match(loans, /showNew && isAdmin/);
  assert.match(loans, /deletingProduct && isAdmin/);
  assert.match(users, /u\.role !== 'ADMIN' &&/);
});

test('company identity has a live letterhead preview above the two-column form', () => {
  const preview = general.slice(general.indexOf('<section aria-label="Vista previa del membrete"'), general.indexOf('<form onSubmit={handleSave}'));
  assert.match(preview, /Vista previa del membrete/);
  assert.match(preview, /En vivo/);
  for (const field of ['companyName', 'companyTaxId', 'companyPhone', 'companyAddress']) {
    assert.ok(preview.includes(`form.${field}`), `Preview missing live field ${field}`);
  }
  for (const label of ['RNC:', 'Teléfono:', 'Dirección:']) assert.ok(preview.includes(label));
  assert.match(preview, /tabular-nums/);
  assert.match(general, /<form onSubmit=\{handleSave\} className="grid grid-cols-1 gap-4 sm:grid-cols-2"/);
  assert.ok(general.indexOf('<ThemeSelector />') > general.indexOf('</form>'));
  assert.doesNotMatch(general, /xl:col-span/);
});

test('grace policy has an inline save action and product cards use a responsive grid', () => {
  assert.match(loans, /Política de gracia/);
  assert.match(loans, /xl:flex-row xl:items-center xl:justify-between/);
  assert.match(loans, /<form onSubmit=\{saveGrace\} className="flex shrink-0 flex-wrap items-end gap-3"/);
  assert.match(loans, /min=\{0\}\s*max=\{30\}/);
  assert.match(loans, /Catálogo de productos/);
  assert.match(loans, /aria-label="Productos de préstamo" className="grid grid-cols-1 gap-4 md:grid-cols-2"/);
  assert.match(loans, /<article\s*key=\{prod\.id\}/);
  assert.match(loans, /rounded-full bg-state-success-bg text-state-success/);
  assert.match(loans, /tabular-nums">\{prod\.interestRate\}%/);
  for (const label of ['Mín / Máx:', 'Frecuencia:', 'Plazo máx.:']) assert.ok(loans.includes(label));
  for (const field of ['minAmount', 'maxAmount', 'maxTerm']) {
    assert.ok(loans.includes(`prod.${field} != null`), `Preserve zero values for ${field}`);
  }
  assert.match(loans, /setDeletingProduct\(prod\)/);
});

test('team cards show initials, email, roles, statuses and working action footers', () => {
  assert.match(users, /Nuevo usuario/);
  assert.match(users, /aria-label="Miembros del equipo" className="grid grid-cols-1 gap-4 md:grid-cols-2"/);
  assert.match(users, /<article\s*key=\{u\.id\}/);
  assert.match(users, /rounded-full text-sm font-bold/);
  assert.match(users, /part\.charAt\(0\)/);
  assert.match(users, /u\.email \|\| 'Sin correo registrado'/);
  assert.match(users, /u\.role === 'ADMIN' \? 'ADMIN' : 'COLLECTOR'/);
  assert.match(users, /bg-violet-500\/12 text-violet-700 dark:text-violet-300/);
  assert.match(users, /bg-primary-soft text-primary/);
  assert.match(users, /u\.active \? 'Activo' : 'Inactivo'/);
  assert.match(users, /<footer[^>]*border-t border-border-soft/);
  assert.match(users, /onClick=\{\(\) => void openAssignments\(u\)\}/);
  assert.match(users, /onClick=\{\(\) => void handleToggleActiveUser\(u\)\}/);
  assert.match(users, /await toggleActiveUser\(u\.id\);/);
  assert.match(users, /No pudimos cambiar el estado del usuario/);
});

test('audit uses a connected timeline with actor, action, entity and relative time', () => {
  assert.match(audit, /<ol aria-label="Actividad de auditoría" className="ml-4 space-y-4 border-l-2 border-border-soft pl-5"/);
  assert.match(audit, /<li key=\{entry\.id\}/);
  assert.match(audit, /size-3 rounded-full bg-primary ring-4 ring-card/);
  assert.match(audit, /rounded-full bg-primary-soft[\s\S]*?entry\.user\?\.name/);
  assert.match(audit, /const row = toDashboardAuditRow\(entry\)/);
  assert.match(audit, /<h3[^>]*>\{actionTitle\}<\/h3>/);
  assert.match(audit, /row\.entity/);
  assert.match(audit, /<time dateTime=\{entry\.createdAt\}[^>]*text-right[^>]*tabular-nums/);
  assert.match(audit, /formatRelativeDate\(entry\.createdAt\)/);
  assert.match(audit, /Actualizar/);
  assert.match(audit, /loading \? \([\s\S]*?animate-pulse[\s\S]*?\) : error \? \([\s\S]*?role="alert"[\s\S]*?Reintentar[\s\S]*?entries\.length === 0/);
  assert.match(audit, /No pudimos cargar el registro de auditoría/);
});

test('primary submit actions use teal pill buttons and action shadows', () => {
  const submits = [...settings.matchAll(/<button\b[^>]*type="submit"[^>]*>/g)];
  assert.equal(submits.length, 4);
  for (const [button] of submits) {
    for (const token of ['rounded-full', 'bg-primary', 'text-text-inverse', 'shadow-action', 'hover:bg-primary-hover']) {
      assert.ok(button.includes(token), `Submit button missing ${token}`);
    }
  }
  assert.match(settings, /rounded-xl border border-transparent bg-surface-subtle/);
  assert.match(settings, /focus:border-primary\/40 focus:bg-card focus:ring-2 focus:ring-primary\/15/);
});

test('category headers use circular medallions in their assigned tints', () => {
  for (const [label, description, icon] of [
    ['General', 'Empresa y apariencia', 'Building2'],
    ['Préstamos', 'Mora y productos', 'Landmark'],
    ['Usuarios y roles', 'Equipo y carteras', 'UsersRound'],
    ['Auditoría', 'Registro de actividad', 'ShieldCheck'],
  ]) {
    assert.ok(settings.includes(`label: '${label}', description: '${description}', icon: ${icon}`));
  }
  for (const tint of ['bg-primary-soft', 'bg-state-success-bg', 'bg-violet-500/12', 'bg-state-warning-bg']) {
    assert.ok(settings.includes(tint));
  }
  assert.match(page, /size-10 shrink-0 items-center justify-center rounded-full/);
});

test('all four dialogs share a luminous header, blurred backdrop and native modal behavior', () => {
  assert.match(settings, /dialog\.showModal\(\)/);
  assert.match(settings, /onCancel=/);
  assert.match(settings, /bg-slate-950\/45 p-4 backdrop-blur-xs/);
  assert.match(settings, /rounded-\[20px\] bg-card[^"\n]*shadow-modal/);
  assert.match(settings, /<header className="iwm-client-hero-gradient[^"\n]*text-white"/);
  assert.match(settings, /aria-label="Cerrar"[\s\S]*?rounded-full bg-white\/15/);
  assert.equal((settings.match(/<SettingsModal\b/g) ?? []).length, 4);
  for (const title of ['Nuevo usuario', 'Nuevo producto de préstamo', 'Eliminar producto', 'Carteras de']) {
    assert.ok(settings.includes(title));
  }
});

test('company settings, loan products, user assignments and audit API operations remain present', () => {
  for (const call of [
    'getSettings()', 'updateSettings({', 'getLoanProducts()', 'createLoanProduct({',
    'deleteLoanProduct(id)', 'getUsers()', 'getPortfolios()', 'createUser(form)',
    'getUserPortfolioAssignments(u.id)',
    'updateUserPortfolioAssignments(assigningUser.id, selectedPortfolios)',
    'toggleActiveUser(u.id)', 'getAudit(20)',
  ]) {
    assert.ok(settings.includes(call), `Missing API call: ${call}`);
  }
  for (const field of ['companyName', 'companyTaxId', 'companyEmail', 'companyPhone', 'companyAddress', 'graceDays']) {
    assert.ok(settings.includes(field));
  }
  assert.match(settings, /animate-pulse rounded-xl bg-surface-subtle/);
  assert.match(settings, /Sin registros de auditoría/);
  assert.match(settings, /No pudimos cargar el registro de auditoría/);
  assert.match(settings, /Reintentar/);
});

test('theme preview cards preserve both choices, storage and keyboard radio semantics', () => {
  assert.match(theme, /value: 'light', label: 'Claro'/);
  assert.match(theme, /value: 'dark', label: 'Oscuro'/);
  assert.match(theme, /rounded-2xl border p-3/);
  assert.match(theme, /data-theme=\{value\}/);
  assert.match(theme, /flex h-32 overflow-hidden rounded-xl/);
  assert.match(theme, /bg-brand-50/);
  assert.match(theme, /bg-page/);
  assert.match(theme, /border-primary bg-primary-soft text-primary/);
  assert.match(theme, /aria-checked=\{selected\}/);
  assert.match(theme, /role="radiogroup"/);
  assert.match(theme, /role="radio"/);
  assert.match(theme, /tabIndex=\{selected \? 0 : -1\}/);
  for (const key of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End']) assert.ok(theme.includes(key));
  assert.match(theme, /localStorage\.setItem\('theme', preference\)/);
  assert.match(theme, /document\.documentElement\.dataset\.theme = theme/);
});
