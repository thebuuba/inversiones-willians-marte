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
const users = settings.slice(settings.indexOf('function UsersRolesTab('), settings.indexOf('export function SettingsPage('));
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
  assert.match(page, /\{roleMeta\.label\}/);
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

test('all three tabs retain their components and granular permission props', () => {
  assert.ok(settings.includes("activeTab === 'General' && tabAccess.General"));
  assert.ok(settings.includes('<GeneralTab'));
  assert.ok(settings.includes("activeTab === 'Préstamos' && tabAccess['Préstamos']"));
  assert.ok(settings.includes('<LoansSettingsTab canManageSettings={canManageSettings}'));
  assert.ok(settings.includes("activeTab === 'Usuarios y roles' && tabAccess['Usuarios y roles']"));
  assert.ok(settings.includes('<UsersRolesTab canManageUsers={canManageUsers}'));
  assert.match(page, /const \{ roleMeta, can \} = usePermissions\(\)/);
  assert.match(users, /if \(!canManageUsers\) return;/);
  assert.match(general, /disabled=\{!canManageSettings\}/);
  assert.match(loans, /showNew && canManageSettings/);
  assert.match(loans, /deletingProduct && canManageSettings/);
  assert.match(users, /<RoleTemplatesPanel \/>/);
});

test('settings page exposes only General, Préstamos and Usuarios y roles tabs', () => {
  const tabsBlock = settings.slice(settings.indexOf('const tabs = ['), settings.indexOf('] as const;'));
  assert.ok(tabsBlock.includes("label: 'General'"));
  assert.ok(tabsBlock.includes("label: 'Préstamos'"));
  assert.ok(tabsBlock.includes("label: 'Usuarios y roles'"));
  assert.doesNotMatch(settings, /AuditTab/);
  assert.doesNotMatch(settings, /Auditoría/);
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

test('team cards show initials, email, 4 roles, scope, permissions summary and action footers', () => {
  assert.match(users, /Crear usuario/);
  assert.match(users, /Plantillas por rol/);
  assert.match(users, /aria-label="Miembros del equipo"\s+className="grid grid-cols-1 gap-4 md:grid-cols-2"/);
  assert.match(users, /<article\s*key=\{u\.id\}/);
  assert.match(users, /rounded-full text-sm font-bold/);
  assert.match(users, /part\.charAt\(0\)/);
  assert.match(users, /USER_ROLE_META\[userRole\]/);
  assert.match(users, /Todas las carteras/);
  assert.match(users, /\{activeCount\}\/\{totalCount\} permisos/);
  assert.match(users, /u\.active \? 'Activo' : 'Inactivo'/);
  assert.match(users, /<footer[^>]*border-t border-border-soft/);
  assert.match(users, /onClick=\{\(\) => setPermissionsUser\(u\)\}/);
  assert.match(users, /onClick=\{\(\) => askToggleActive\(u\)\}/);
  assert.match(users, /await toggleActiveUser\(u\.id\);/);
  assert.match(users, /No pudimos cambiar el estado del usuario/);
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
  ]) {
    assert.ok(settings.includes(`label: '${label}', description: '${description}', icon: ${icon}`));
  }
  for (const tint of ['bg-primary-soft', 'bg-state-success-bg', 'bg-violet-500/12']) {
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
  for (const title of ['Crear usuario', 'Nuevo producto de préstamo', 'Eliminar producto', 'Desactivar usuario']) {
    assert.ok(settings.includes(title));
  }
});

test('company settings, loan products, users and role templates API operations remain present', () => {
  for (const call of [
    'getSettings()', 'updateSettings({', 'getLoanProducts()', 'createLoanProduct({',
    'deleteLoanProduct(id)', 'getUsers()', 'getPortfolios()', 'getRoleTemplates()', 'createUser(payload)',
    'toggleActiveUser(u.id)',
  ]) {
    assert.ok(settings.includes(call), `Missing API call: ${call}`);
  }
  for (const field of ['companyName', 'companyTaxId', 'companyEmail', 'companyPhone', 'companyAddress', 'graceDays']) {
    assert.ok(settings.includes(field));
  }
  assert.doesNotMatch(settings, /getAudit\b/);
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
