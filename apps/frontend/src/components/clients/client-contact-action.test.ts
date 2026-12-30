import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { getClientContactLinks } from './client-contact-links';

const source = readFileSync(new URL('./client-detail-page.tsx', import.meta.url), 'utf8');

test('local and international formats reach the same Dominican contact without duplicating +1', () => {
  for (const phone of ['(809) 555-0182', '+1 (809) 555-0182', '18095550182', '0018095550182']) {
    assert.deepEqual(getClientContactLinks(phone), {
      callHref: 'tel:+18095550182',
      whatsAppHref: 'https://wa.me/18095550182',
    });
  }
  assert.deepEqual(getClientContactLinks('+34 612 345 678'), {
    callHref: 'tel:+34612345678', whatsAppHref: 'https://wa.me/34612345678',
  });
});

test('missing or invalid numbers never produce broken contact destinations', () => {
  for (const phone of [undefined, null, '', '   ', 'sin teléfono', '123', '1234567890123456']) {
    assert.deepEqual(getClientContactLinks(phone), { callHref: null, whatsAppHref: null });
  }
});

test('hero actions call and open a blank WhatsApp chat, while retaining management separately', () => {
  const call = source.match(/<a\s+href=\{callHref \?\? undefined\}[\s\S]*?<\/a>/)?.[0];
  const chat = source.match(/<a\s+href=\{whatsAppHref \?\? undefined\}[\s\S]*?<\/a>/)?.[0];
  assert.ok(call);
  assert.ok(chat);
  assert.match(call, /aria-label="Llamar"/);
  assert.match(chat, /aria-label="Enviar WhatsApp"/);
  assert.match(chat, /target="_blank"/);
  assert.match(chat, /rel="noopener noreferrer"/);
  for (const link of [call, chat]) {
    assert.match(link, /aria-disabled=/);
    assert.doesNotMatch(link, /onClick|handleSmartWhatsApp|setContactOpen/);
  }
  assert.match(source, /Registrar gestión/);
  assert.match(source, /Enviar recordatorio de cobro/);
  assert.match(source, /<InteractionModal/);
  assert.match(source, /clientId=\{activeClient\.id\}/);
  assert.match(source, /phone=\{activeClient\.phone\}/);
});
