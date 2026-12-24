import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAccountStatementWhatsApp,
  buildPaymentReceiptWhatsApp,
  buildReminderWhatsApp,
  clearWhatsAppSettingsCache,
  formatDominicanDate,
  openWhatsAppLink,
  primeWhatsAppSettings,
} from './whatsapp-smart.ts';

test('formatDominicanDate renders Spanish long dates and preserves plain ISO dates', () => {
  assert.equal(formatDominicanDate('2026-12-15'), '15 de diciembre de 2026');
  assert.equal(formatDominicanDate('2026-01-05'), '5 de enero de 2026');
  assert.equal(formatDominicanDate('invalid'), '—');
  assert.equal(formatDominicanDate(null), '—');
  assert.equal(formatDominicanDate(null, 'sin fecha'), 'sin fecha');
  assert.equal(formatDominicanDate(new Date('2026-07-04T16:00:00.000Z')), '4 de julio de 2026');
});

test('buildReminderWhatsApp uses upcoming_reminder with RD$ and Dominican date', async () => {
  clearWhatsAppSettingsCache();
  primeWhatsAppSettings({ companyName: 'IWM Pruebas', whatsappTemplates: null });

  const result = await buildReminderWhatsApp({
    phone: '809-555-1234',
    clientName: 'Juan Pérez',
    loanNumber: 48,
    amount: 1500,
    balance: 4500,
    dueDate: '2026-12-15',
  });

  assert.match(result.text, /Juan Pérez/);
  assert.match(result.text, /IWM Pruebas/);
  assert.match(result.text, /#48/);
  assert.match(result.text, /RD\$1,500/);
  assert.match(result.text, /RD\$4,500/);
  assert.match(result.text, /15 de diciembre de 2026/);
  assert.match(result.text, /vence/);
  assert.equal(result.url, `https://wa.me/18095551234?text=${encodeURIComponent(result.text)}`);
});

test('buildReminderWhatsApp switches to overdue_notice when overdueDays > 0', async () => {
  primeWhatsAppSettings({ companyName: 'IWM Pruebas', whatsappTemplates: null });

  const result = await buildReminderWhatsApp({
    phone: '8295551234',
    clientName: 'María Gómez',
    loanNumber: '91',
    amount: 2300.5,
    overdueDays: 7,
    dueDate: '2026-12-01',
  });

  assert.match(result.text, /#91/);
  assert.match(result.text, /RD\$2,300\.50/);
  assert.match(result.text, /7 días de atraso/);
  assert.match(result.text, /monto pendiente/);
  assert.equal(result.url, `https://wa.me/18295551234?text=${encodeURIComponent(result.text)}`);
});

test('buildReminderWhatsApp returns null url for invalid phone numbers', async () => {
  primeWhatsAppSettings({ companyName: 'IWM', whatsappTemplates: null });
  const result = await buildReminderWhatsApp({
    phone: '123',
    clientName: 'Cliente',
    loanNumber: 1,
    amount: 100,
    dueDate: '2026-12-15',
  });
  assert.equal(result.url, null);
  assert.ok(result.text.length > 0);
});

test('buildPaymentReceiptWhatsApp renders receipt fields with IWM formatting', async () => {
  primeWhatsAppSettings({ companyName: 'IWM Pruebas', whatsappTemplates: null });
  const result = await buildPaymentReceiptWhatsApp({
    phone: '8095550000',
    clientName: 'Ana Martínez',
    receiptNumber: 12,
    loanNumber: 48,
    amount: 2500,
    paymentMethod: 'Transferencia',
    paymentDate: '2026-12-20',
    remainingBalance: 4000,
  });

  assert.match(result.text, /#12/);
  assert.match(result.text, /#48/);
  assert.match(result.text, /RD\$2,500/);
  assert.match(result.text, /Transferencia/);
  assert.match(result.text, /20 de diciembre de 2026/);
  assert.match(result.text, /RD\$4,000/);
  assert.match(result.text, /IWM Pruebas/);
  assert.ok(result.url?.startsWith('https://wa.me/18095550000?text='));
});

test('buildAccountStatementWhatsApp renders statement fields', async () => {
  primeWhatsAppSettings({ companyName: 'IWM Pruebas', whatsappTemplates: null });
  const result = await buildAccountStatementWhatsApp({
    phone: '8095551111',
    clientName: 'Carlos Pérez',
    loanNumber: 7,
    balance: 12000,
    installmentAmount: 1500,
    nextDueDate: '2026-12-30',
    overdueAmount: 3000,
  });

  assert.match(result.text, /Estado de cuenta · IWM Pruebas/);
  assert.match(result.text, /Carlos Pérez/);
  assert.match(result.text, /#7/);
  assert.match(result.text, /RD\$12,000/);
  assert.match(result.text, /RD\$1,500/);
  assert.match(result.text, /RD\$3,000/);
  assert.match(result.text, /30 de diciembre de 2026/);
});

test('custom WhatsApp templates from settings are applied and placeholders replaced', async () => {
  primeWhatsAppSettings({
    companyName: 'Financiera Custom',
    whatsappTemplates: {
      upcoming_reminder: 'Hola {cliente} de {empresa}: pague {monto} el {fecha}.',
    },
  });
  const result = await buildReminderWhatsApp({
    phone: '8095552222',
    clientName: 'Lucía',
    loanNumber: 5,
    amount: 1000,
    dueDate: '2026-12-10',
  });
  assert.equal(result.text, 'Hola Lucía de Financiera Custom: pague RD$1,000 el 10 de diciembre de 2026.');
});

test('inline settings override the cached settings', async () => {
  const result = await buildReminderWhatsApp({
    phone: '8095553333',
    clientName: 'Pedro',
    loanNumber: 3,
    amount: 500,
    dueDate: '2026-12-11',
    settings: {
      companyName: 'Override Co',
      whatsappTemplates: { upcoming_reminder: '{empresa}|{cliente}|{monto}|{fecha}' },
    },
  });
  assert.equal(result.text, 'Override Co|Pedro|RD$500|11 de diciembre de 2026');
});

test('openWhatsAppLink opens safe URLs with noopener,noreferrer and rejects unsafe input', () => {
  assert.equal(openWhatsAppLink('https://wa.me/18095550000'), false);

  const calls: Array<{ url: string; target: string; features: string }> = [];
  const globalWithWindow = globalThis as unknown as {
    window?: { open: (url: string, target: string, features: string) => unknown };
  };
  globalWithWindow.window = {
    open: (url, target, features) => {
      calls.push({ url, target, features });
    },
  };
  try {
    assert.equal(openWhatsAppLink('https://wa.me/18095550000?text=hola'), true);
    assert.equal(openWhatsAppLink('javascript:alert(1)'), false);
    assert.equal(openWhatsAppLink(''), false);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], {
      url: 'https://wa.me/18095550000?text=hola',
      target: '_blank',
      features: 'noopener,noreferrer',
    });
  } finally {
    delete globalWithWindow.window;
  }
});
