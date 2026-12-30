import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const modalSource = readFileSync(
  new URL('./clients-import-modal.tsx', import.meta.url),
  'utf8',
);
const addClientSource = readFileSync(
  new URL('./add-client-page.tsx', import.meta.url),
  'utf8',
);
const detailSource = readFileSync(
  new URL('./client-detail-page.tsx', import.meta.url),
  'utf8',
);

test('clients import modal follows Polymet Dialog tokens, Excel helpers, and clean UTF-8 without hex colors or alert/confirm', () => {
  assert.match(modalSource, /@radix-ui\/react-dialog/);
  assert.match(modalSource, /rounded-\[20px\]/);
  assert.match(modalSource, /shadow-modal/);
  assert.match(modalSource, /iwm-client-hero-gradient/);
  assert.match(modalSource, /parseSpreadsheetFile/);
  assert.match(modalSource, /mapImportedClientRows/);
  assert.match(modalSource, /downloadWorkbookXlsx/);
  assert.match(modalSource, /importClients/);
  assert.match(modalSource, /Descargar plantilla \(\.xlsx\)/);
  assert.match(modalSource, /accept="\.xlsx,\.csv"/);
  assert.doesNotMatch(modalSource, /#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})\b/i);
  assert.doesNotMatch(modalSource, /\b(?:alert|confirm)\s*\(/);
});

test('add-client-page validates Dominican Cédula Modulo 10 with one-click Formatear chip and Credit Control fields', () => {
  assert.match(addClientSource, /validateDominicanCedula/);
  assert.match(addClientSource, /formatDominicanCedula/);
  assert.match(addClientSource, /Cédula válida/);
  assert.match(addClientSource, /Formatear/);
  assert.match(addClientSource, /Control de crédito/);
  assert.match(addClientSource, /Límite de crédito \(RD\$\)/);
  assert.match(addClientSource, /Lista negra/);
  assert.match(addClientSource, /Motivo de bloqueo/);
});

test('client-detail-page displays blacklist/credit limit badges and smart WhatsApp reminder with wa.me fallback', () => {
  assert.match(detailSource, /Lista negra/);
  assert.match(detailSource, /Límite:/);
  assert.match(detailSource, /buildReminderWhatsApp/);
  assert.match(detailSource, /openWhatsAppLink/);
  assert.match(detailSource, /openWhatsAppLink\(reminder.url \?\? whatsAppHref\)/);
  assert.match(detailSource, /getClientContactLinks\(activeClient.phone\)/);
});
