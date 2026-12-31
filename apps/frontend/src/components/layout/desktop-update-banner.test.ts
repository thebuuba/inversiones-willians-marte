import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) =>
  new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(new URL(path, import.meta.url)));

const bannerSource = read('./desktop-update-banner.tsx');
const appShellSource = read('./app-shell.tsx');
const syncPillSource = read('./sync-status-pill.tsx');
const syncModalSource = read('./sync-center-modal.tsx');

test('DesktopUpdateBanner follows Luminous Polymet tokens and clean Spanish UTF-8 copy', () => {
  assert.doesNotMatch(
    bannerSource,
    /#[\da-f]{3,8}\b|\bbg-(?:black|text-primary|surface-muted-ui)\b|\b(?:alert|confirm|prompt)\s*\(|\uFFFD|Ã[\u0080-\u00bf]/i,
  );
  for (const copy of [
    'Actualización disponible',
    'Actualizar ahora',
    'Más tarde',
    'Descargando actualización',
    'Instalando actualización',
    'La aplicación se reiniciará automáticamente al finalizar.',
    'Reintentar',
  ]) {
    assert.ok(bannerSource.includes(copy), `Missing banner copy: ${copy}`);
  }
  for (const token of [
    'rounded-panel',
    'bg-card',
    'bg-primary-soft',
    'bg-action-primary',
    'bg-surface-subtle',
    'bg-state-danger-bg',
    'text-state-danger',
    'tabular-nums',
  ]) {
    assert.ok(bannerSource.includes(token), `Missing Polymet token: ${token}`);
  }
  assert.ok(bannerSource.includes('ArrowRight'));
  assert.ok(bannerSource.includes('Sparkles'));
  assert.ok(bannerSource.includes('status.currentVersion'));
});

test('DesktopUpdateBanner is wired into AppShell and update controls are wired into Sync UI', () => {
  assert.match(appShellSource, /import \{ DesktopUpdateBanner \} from '@\/components\/layout\/desktop-update-banner'/);
  assert.match(appShellSource, /<DesktopUpdateBanner \/>/);

  assert.match(syncPillSource, /subscribeDesktopUpdateStatus/);
  assert.match(syncPillSource, /updateBadge/);

  assert.match(syncModalSource, /Actualizaciones de la aplicación/);
  assert.match(syncModalSource, /Buscar actualizaciones/);
  assert.match(syncModalSource, /Actualizar ahora/);
  assert.match(syncModalSource, /Tu aplicación está al día/);
});
