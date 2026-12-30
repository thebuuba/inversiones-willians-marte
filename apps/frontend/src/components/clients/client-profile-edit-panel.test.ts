import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const panelSource = readFileSync(
  new URL('./client-profile-edit-panel.tsx', import.meta.url),
  'utf8',
);
const detailSource = readFileSync(
  new URL('./client-detail-page.tsx', import.meta.url),
  'utf8',
);

test('ClientProfileEditPanel wires form helpers, client mutation and payroll options', () => {
  assert.match(panelSource, /\bgetClientFormFromClient\b/);
  assert.match(panelSource, /\bgetClientPayload\b/);
  assert.match(panelSource, /\bupdateClient\b/);
  assert.match(panelSource, /\binvalidateAfterClientMutation\b/);
  assert.match(panelSource, /\bPAYROLL_DAY_OPTIONS\b/);
  assert.match(panelSource, /Foto y edición completa/);
  assert.match(panelSource, /href=\{`\/clientes\/\$\{client\.id\}\/editar`\}/);
  assert.match(panelSource, /Guardar cambios/);
  assert.match(panelSource, /Cancelar/);
});

test('ClientProfileEditPanel never wraps DatePickerInput inside a label', () => {
  assert.match(panelSource, /\bDatePickerInput\b/);
  assert.doesNotMatch(
    panelSource,
    /<label[^>]*>(?:(?!<\/label>)[\s\S])*?<DatePickerInput/,
  );
});

test('ClientProfileEditPanel follows Polymet tokens without hardcoded colors, alert(), confirm() or broken UTF-8', () => {
  assert.doesNotMatch(panelSource, /bg-text-primary/);
  assert.doesNotMatch(panelSource, /bg-black/);
  assert.doesNotMatch(
    panelSource,
    /#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})\b/i,
  );
  assert.doesNotMatch(panelSource, /alert\(/);
  assert.doesNotMatch(panelSource, /confirm\(/);
  assert.doesNotMatch(
    panelSource,
    /\uFFFD|\u00C3[\u00A1\u00A9\u00AD\u00B3\u00BA\u00B1]|\u00E2\u20AC/,
  );
});

test('ClientDetailPage wires inline profile editing and the global documents vault link', () => {
  assert.match(detailSource, /\bconst \[editingProfile, setEditingProfile\] = useState\(false\)/);
  assert.match(detailSource, /\bClientProfileEditPanel\b/);
  assert.match(detailSource, /Editar perfil/);
  assert.match(detailSource, /Cancelar edición/);
  assert.match(detailSource, /Bóveda global/);
  assert.match(detailSource, /href="\/documentos"/);
});
