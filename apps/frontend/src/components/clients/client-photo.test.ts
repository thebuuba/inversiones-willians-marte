import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { MAX_CLIENT_PHOTO_BYTES, validateClientPhoto } from './client-photo.ts';

test('accepts supported client profile photographs', () => {
  assert.equal(validateClientPhoto({ type: 'image/jpeg', size: 500_000 }), null);
  assert.equal(validateClientPhoto({ type: 'image/png', size: 500_000 }), null);
});

test('rejects unsupported or oversized client profile photographs', () => {
  assert.match(validateClientPhoto({ type: 'image/gif', size: 100 }) ?? '', /JPG/);
  assert.match(
    validateClientPhoto({ type: 'image/jpeg', size: MAX_CLIENT_PHOTO_BYTES + 1 }) ?? '',
    /5 MB/,
  );
});

test('offers QR capture in the shared create and edit client photo uploader', async () => {
  const source = await readFile(new URL('./add-client-page.tsx', import.meta.url), 'utf8');

  assert.match(source, /'Celular'/);
  assert.match(source, /captura-foto-cliente/);
  assert.match(source, /getClientPhotoCaptureStatus/);
});

test('shows the square face crop without applying a second preview crop', async () => {
  const source = await readFile(new URL('./add-client-page.tsx', import.meta.url), 'utf8');

  assert.match(source, /aria-label="Foto del cliente"[\s\S]{0,160}aspect-square/);
  assert.doesNotMatch(source, /aria-label="Foto del cliente"[\s\S]{0,160}bg-cover/);
});

test('places save, save-and-new-loan, and save-and-new-client actions at the bottom of the client form', async () => {
  const source = await readFile(new URL('./add-client-page.tsx', import.meta.url), 'utf8');

  for (const label of [
    'Guardar cliente',
    'Guardar y nuevo préstamo',
    'Guardar y nuevo cliente',
    '/prestamos/nuevo?cliente=',
    'Tarjeta de cobro',
  ]) {
    assert.ok(source.includes(label), label);
  }
  const notesIndex = source.indexOf('<AdditionalNotesCard');
  const footerIndex = source.indexOf('<FormFooterActions');
  assert.ok(notesIndex > 0 && footerIndex > notesIndex);
  assert.doesNotMatch(source, /<PolymetFormHeader[\s\S]{0,220}actions=/);
  assert.doesNotMatch(source, /Dependientes|Día de nómina/);
});
