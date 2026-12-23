import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  buttonSizes,
  buttonVariants,
  controlDensities,
  getStatusTone,
  navItems,
  statusToneDots,
  statusTones,
} from './visual-system.ts';

const css = readFileSync(new URL('../../app/globals.css', import.meta.url), 'utf8');

function cssVar(name: string) {
  const match = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css);
  assert.ok(match, `Missing --${name}`);
  return match[1];
}

function luminance(hex: string) {
  const values = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  const [r, g, b] = values.map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(foreground: string, background: string) {
  const light = Math.max(luminance(foreground), luminance(background));
  const dark = Math.min(luminance(foreground), luminance(background));
  return (light + 0.05) / (dark + 0.05);
}

test('exposes the supported button variants', () => {
  assert.deepEqual(Object.keys(buttonVariants), ['primary', 'secondary', 'outline', 'ghost', 'danger', 'soft']);
});

test('keeps explicit density variants for compact default and comfortable screens', () => {
  assert.match(controlDensities.compact, /h-\[42px\]/);
  assert.match(controlDensities.default, /h-11/);
  assert.match(controlDensities.comfortable, /h-\[52px\]/);
  assert.match(buttonSizes.default, /h-11/);
});

test('does not draw a rectangular outline over custom form focus styles', () => {
  assert.match(
    css,
    /:where\(input, select, textarea\)\.outline-none:focus-visible\s*{\s*outline: none !important;/,
  );
});

test('maps shared badges to the loan status palette', () => {
  assert.deepEqual(statusTones, {
    success: 'bg-state-success-bg text-state-success ring-1 ring-inset ring-emerald-600/20',
    pending: 'bg-state-info-bg text-state-info ring-1 ring-inset ring-blue-600/20',
    warning:
      'bg-amber-300 text-amber-950 ring-1 ring-inset ring-amber-400/80 dark:bg-amber-400 dark:text-amber-950 dark:ring-amber-300/70',
    danger: 'bg-rose-700 text-white dark:bg-rose-600 dark:text-white',
    info: 'bg-surface-muted-ui text-text-primary ring-1 ring-inset ring-border-strong/50',
    neutral: 'bg-state-neutral-bg text-state-neutral',
  });
});

test('keeps status dots visible against their badge backgrounds', () => {
  assert.deepEqual(statusToneDots, {
    success: 'bg-state-success-dot',
    pending: 'bg-state-info-dot',
    warning: 'bg-amber-700',
    danger: 'bg-rose-200',
    info: 'bg-text-primary dark:bg-text-secondary',
    neutral: 'bg-state-neutral-dot',
  });
});

test('normalizes Spanish status labels to semantic tones', () => {
  assert.equal(getStatusTone('Al día'), 'success');
  assert.equal(getStatusTone('A tiempo'), 'success');
  assert.equal(getStatusTone(' Activo '), 'success');
  assert.equal(getStatusTone('Aprobado'), 'success');
  assert.equal(getStatusTone('Aprobada'), 'success');
  assert.equal(getStatusTone('Atrasado'), 'warning');
  assert.equal(getStatusTone('Atrasada'), 'warning');
  assert.equal(getStatusTone('Vencido'), 'danger');
  assert.equal(getStatusTone('Vencida'), 'danger');
  assert.equal(getStatusTone('Rechazado'), 'danger');
  assert.equal(getStatusTone('Rechazada'), 'danger');
  assert.equal(getStatusTone('Pendiente'), 'pending');
  assert.equal(getStatusTone('Pausado'), 'warning');
  assert.equal(getStatusTone('En revisión'), 'warning');
  assert.equal(getStatusTone('Saldado'), 'info');
  assert.equal(getStatusTone('Saldada'), 'info');
  assert.equal(getStatusTone('Pagado'), 'info');
  assert.equal(getStatusTone('Pagada'), 'info');
  assert.equal(getStatusTone('Terminado'), 'info');
  assert.equal(getStatusTone('Inactivo'), 'neutral');
  assert.equal(getStatusTone('Retirado'), 'neutral');
});

test('keeps sidebar order', () => {
  assert.deepEqual(
    navItems.map((item) => item.href),
    ['/inicio', '/clientes', '/prestamos', '/cobranza', '/nomina', '/solicitudes', '/recibos', '/caja', '/inversionistas', '/carteras', '/reportes', '/configuracion'],
  );
});

test('keeps semantic text colors readable on their backgrounds', () => {
  for (const [foreground, background] of [
    ['text-primary', 'card'],
    ['text-secondary', 'card'],
    ['primary', 'card'],
    ['primary-accent', 'card'],
    ['state-success', 'state-success-bg'],
    ['state-warning', 'state-warning-bg'],
    ['state-danger', 'state-danger-bg'],
    ['state-info', 'state-info-bg'],
    ['state-neutral', 'state-neutral-bg'],
    ['text-inverse', 'primary'],
    ['text-inverse', 'primary-accent'],
  ]) {
    assert.ok(
      contrast(cssVar(foreground), cssVar(background)) >= 4.5,
      `${foreground} on ${background} is below AA contrast`,
    );
  }
});

test('uses flat solid fills without linear-gradient for signature surface classes', () => {
  for (const className of [
    'iwm-cash-card-gradient',
    'iwm-liquidity-gradient',
    'iwm-net-margin-gradient',
    'iwm-investor-hero-gradient',
    'iwm-client-hero-gradient',
    'iwm-collection-hero-gradient',
  ]) {
    const match = new RegExp(`\\.${className}\\s*\\{([^}]*)\\}`).exec(css);
    assert.ok(match, `Missing .${className} rule`);
    const body = match[1];
    assert.doesNotMatch(body, /linear-gradient\(/, `.${className} must not use linear-gradient(`);
    assert.match(body, /background:\s*#[0-9a-fA-F]{6}\s*;/, `.${className} must use a flat solid hex background`);
  }
});
