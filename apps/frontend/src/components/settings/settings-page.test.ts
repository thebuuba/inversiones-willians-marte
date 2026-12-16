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

test('settings hero has a crisp title, frosted role badge and integrated pill navigation', () => {
  assert.match(settings, /<section className="iwm-client-hero-gradient relative overflow-hidden rounded-panel p-6 text-white shadow-xl shadow-teal-900\/20"/);
  assert.match(settings, /<h1[^>]*>Configuración<\/h1>/);
  assert.doesNotMatch(settings, /PanelHeader|eyebrow=/);
  assert.match(settings, /rounded-full[^"\n]*bg-white\/15/);
  assert.match(settings, /<nav[^>]*aria-label="Secciones de configuración"/);
  assert.match(settings, /bg-primary text-text-inverse shadow-action/);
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
  for (const tint of ['bg-primary-soft', 'bg-emerald-500/12', 'bg-violet-500/12', 'bg-amber-400/20']) {
    assert.ok(settings.includes(`size-10 shrink-0 items-center justify-center rounded-full ${tint}`));
  }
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

test('theme pills preserve both choices, storage and selected-state semantics', () => {
  assert.match(theme, /value: 'light', label: 'Claro'/);
  assert.match(theme, /value: 'dark', label: 'Oscuro'/);
  assert.match(theme, /rounded-full border/);
  assert.match(theme, /border-primary bg-primary-soft text-primary/);
  assert.match(theme, /aria-checked=\{selected\}/);
  assert.match(theme, /localStorage\.setItem\('theme', preference\)/);
  assert.match(theme, /document\.documentElement\.dataset\.theme = theme/);
});
