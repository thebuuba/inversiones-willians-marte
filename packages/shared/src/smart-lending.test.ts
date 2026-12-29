import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  stripCedulaDigits,
  formatDominicanCedula,
  validateDominicanCedula,
  getEasterSundayUtc,
  getDominicanHolidays,
  isDominicanNonWorkingDay,
  adjustToNextWorkingDay,
  DEFAULT_WHATSAPP_TEMPLATES,
  mergeWhatsAppTemplates,
  renderWhatsAppTemplate,
  normalizeDominicanPhone,
  normalizePersonLookupKey,
  formatDominicanWhatsAppPhone,
  buildWhatsAppUrl,
  USER_PERMISSION_LABELS,
  DEFAULT_ADMIN_PERMISSIONS,
  DEFAULT_COLLECTOR_PERMISSIONS,
  resolveUserPermissions,
} from './smart-lending.ts';

function computeValidCedula(first10: string): string {
  const weights = [1, 2, 1, 2, 1, 2, 1, 2, 1, 2];
  let sum = 0;
  for (let i = 0; i < 10; i += 1) {
    const product = Number(first10[i]) * weights[i];
    sum += product >= 10 ? Math.floor(product / 10) + (product % 10) : product;
  }
  const check = (10 - (sum % 10)) % 10;
  return `${first10}${check}`;
}

describe('Dominican Cédula helpers', () => {
  it('strips non-digit characters safely', () => {
    assert.equal(stripCedulaDigits('001-1234567-8'), '00112345678');
    assert.equal(stripCedulaDigits(' 402 9876543 2 '), '40298765432');
    assert.equal(stripCedulaDigits(null), '');
    assert.equal(stripCedulaDigits(undefined), '');
  });

  it('formats 11-digit cédulas and preserves other inputs trimmed', () => {
    assert.equal(formatDominicanCedula('00112345678'), '001-1234567-8');
    assert.equal(formatDominicanCedula('402 2345678 9'), '402-2345678-9');
    assert.equal(formatDominicanCedula('  12345  '), '12345');
    assert.equal(formatDominicanCedula('  ABC-123  '), 'ABC-123');
    assert.equal(formatDominicanCedula(null), '');
  });

  it('validates real JCE Modulo 10 cédulas and rejects invalid ones', () => {
    const valid001 = computeValidCedula('0011391820');
    const valid402 = computeValidCedula('4022345678');
    const validZeroCheck = computeValidCedula('0010000000'); // check digit calculation

    const res001 = validateDominicanCedula(valid001);
    assert.equal(res001.valid, true);
    assert.equal(res001.formatted, formatDominicanCedula(valid001));
    assert.equal(res001.reason, undefined);

    const res402 = validateDominicanCedula(formatDominicanCedula(valid402));
    assert.equal(res402.valid, true);
    assert.equal(res402.formatted, formatDominicanCedula(valid402));

    assert.equal(validateDominicanCedula(validZeroCheck).valid, true);

    // Wrong check digit
    const wrongCheckDigit = (Number(valid001[10]) + 1) % 10;
    const tampered = `${valid001.slice(0, 10)}${wrongCheckDigit}`;
    const resTampered = validateDominicanCedula(tampered);
    assert.equal(resTampered.valid, false);
    assert.ok(resTampered.reason);

    // Empty / short / all zeros / invalid prefix
    assert.equal(validateDominicanCedula('').valid, false);
    assert.equal(validateDominicanCedula(null).valid, false);
    assert.equal(validateDominicanCedula('001-1234').valid, false);
    assert.equal(validateDominicanCedula('000-0000000-0').valid, false);
    assert.equal(validateDominicanCedula(computeValidCedula('0001234567')).valid, false);
    assert.equal(validateDominicanCedula(computeValidCedula('5001234567')).valid, false);
  });
});

describe('Dominican holidays & working day helpers', () => {
  it('computes Easter Sunday in UTC accurately', () => {
    assert.equal(getEasterSundayUtc(2024).toISOString().slice(0, 10), '2024-03-31');
    assert.equal(getEasterSundayUtc(2025).toISOString().slice(0, 10), '2025-04-20');
    assert.equal(getEasterSundayUtc(2026).toISOString().slice(0, 10), '2026-04-05');
  });

  it('returns the 12 official Dominican holidays sorted chronologically', () => {
    const holidays2026 = getDominicanHolidays(2026);
    assert.equal(holidays2026.length, 12);

    const dates = holidays2026.map((h) => h.date);
    assert.deepEqual(dates, [...dates].sort());

    assert.ok(dates.includes('2026-01-01')); // Año Nuevo
    assert.ok(dates.includes('2026-01-06')); // Santos Reyes
    assert.ok(dates.includes('2026-01-21')); // Altagracia
    assert.ok(dates.includes('2026-01-26')); // Duarte
    assert.ok(dates.includes('2026-02-27')); // Independencia
    assert.ok(dates.includes('2026-04-03')); // Viernes Santo (Easter 2026-04-05 - 2)
    assert.ok(dates.includes('2026-05-01')); // Trabajo
    assert.ok(dates.includes('2026-06-04')); // Corpus Christi (Easter 2026-04-05 + 60)
    assert.ok(dates.includes('2026-08-16')); // Restauración
    assert.ok(dates.includes('2026-09-24')); // Mercedes
    assert.ok(dates.includes('2026-11-06')); // Constitución
    assert.ok(dates.includes('2026-12-25')); // Navidad
  });

  it('detects Sundays, official holidays, and custom holidays', () => {
    assert.equal(isDominicanNonWorkingDay('2026-04-05'), true); // Sunday (Easter)
    assert.equal(isDominicanNonWorkingDay('2026-04-03'), true); // Viernes Santo
    assert.equal(isDominicanNonWorkingDay('2026-04-04'), false); // Saturday
    assert.equal(isDominicanNonWorkingDay('2026-04-06T15:30:00.000Z'), false); // Monday
    assert.equal(isDominicanNonWorkingDay('2026-04-06', ['2026-04-06']), true); // Custom
    assert.equal(isDominicanNonWorkingDay('2026-04-06', ['2026-04-06T00:00:00Z']), true);
    assert.equal(isDominicanNonWorkingDay('invalid-date'), false);
    assert.equal(isDominicanNonWorkingDay('2026-02-30'), false);
  });

  it('adjusts dates to the next working day preserving UTC time-of-day', () => {
    // 2026-04-03 is Friday (Viernes Santo), 04-04 is Saturday (working day)
    const goodFriday = new Date('2026-04-03T14:25:30.000Z');
    const adjustedFromGoodFriday = adjustToNextWorkingDay(goodFriday);
    assert.equal(adjustedFromGoodFriday.toISOString(), '2026-04-04T14:25:30.000Z');
    // Original Date must not be mutated
    assert.equal(goodFriday.toISOString(), '2026-04-03T14:25:30.000Z');

    // Sunday + custom Monday holiday -> Tuesday
    const sunday = new Date('2026-04-05T09:00:00.000Z');
    const adjusted = adjustToNextWorkingDay(sunday, ['2026-04-06']);
    assert.equal(adjusted.toISOString(), '2026-04-07T09:00:00.000Z');

    // Already a working day stays unchanged (new instance)
    const tuesday = new Date('2026-04-07T11:11:11.000Z');
    const adjustedSame = adjustToNextWorkingDay(tuesday);
    assert.equal(adjustedSame.toISOString(), '2026-04-07T11:11:11.000Z');
    assert.notEqual(adjustedSame, tuesday);
  });

  it('stops advancing after 14 iterations safety guard', () => {
    const start = new Date('2026-04-06T08:00:00.000Z');
    const twentyHolidays = Array.from({ length: 20 }, (_, idx) => {
      const d = new Date(start.getTime());
      d.setUTCDate(d.getUTCDate() + idx);
      return d.toISOString().slice(0, 10);
    });
    const result = adjustToNextWorkingDay(start, twentyHolidays);
    assert.equal(result.toISOString(), '2026-04-20T08:00:00.000Z');
  });
});

describe('Smart WhatsApp template helpers', () => {
  it('merges custom templates over defaults while ignoring empty overrides', () => {
    const merged = mergeWhatsAppTemplates({
      upcoming_reminder: 'Custom recordatorio para {cliente}',
      overdue_notice: '   ',
    });
    assert.equal(merged.upcoming_reminder, 'Custom recordatorio para {cliente}');
    assert.equal(merged.overdue_notice, DEFAULT_WHATSAPP_TEMPLATES.overdue_notice);
    assert.equal(merged.payment_receipt, DEFAULT_WHATSAPP_TEMPLATES.payment_receipt);
    assert.equal(merged.account_statement, DEFAULT_WHATSAPP_TEMPLATES.account_statement);

    assert.deepEqual(mergeWhatsAppTemplates(null), DEFAULT_WHATSAPP_TEMPLATES);
  });

  it('renders template placeholders cleanly', () => {
    const rendered = renderWhatsAppTemplate(DEFAULT_WHATSAPP_TEMPLATES.upcoming_reminder, {
      cliente: 'Juan Pérez',
      empresa: 'Inversiones Willians Marte',
      prestamo: 104,
      monto: 'RD$2,500',
      fecha: '15/05/2026',
      balance: 'RD$10,000',
    });
    assert.equal(
      rendered,
      'Hola Juan Pérez, le recordamos de Inversiones Willians Marte que su cuota del préstamo #104 por RD$2,500 vence el 15/05/2026. Balance actual: RD$10,000.',
    );

    // Null/undefined values become empty string, unknown tokens stay intact
    assert.equal(
      renderWhatsAppTemplate('Hola {cliente} ({nota}) {desconocido}', {
        cliente: 'Ana',
        nota: null,
      }),
      'Hola Ana () {desconocido}',
    );
  });

  it('formats Dominican WhatsApp phones and builds wa.me URLs', () => {
    assert.equal(formatDominicanWhatsAppPhone('(809) 555-1234'), '18095551234');
    assert.equal(formatDominicanWhatsAppPhone('829-555-9999'), '18295559999');
    assert.equal(formatDominicanWhatsAppPhone('+1 849 555 0000'), '18495550000');
    assert.equal(formatDominicanWhatsAppPhone('(000) 000-0000'), null);
    assert.equal(formatDominicanWhatsAppPhone('0000000000'), null);
    assert.equal(formatDominicanWhatsAppPhone('123456'), null);
    assert.equal(formatDominicanWhatsAppPhone(''), null);
    assert.equal(formatDominicanWhatsAppPhone(null), null);

    assert.equal(normalizeDominicanPhone('(809) 310-7834'), '809-310-7834');
    assert.equal(normalizeDominicanPhone('8296333333'), '829-633-3333');
    assert.equal(normalizeDominicanPhone('+1 (849) 276-5286'), '849-276-5286');
    assert.equal(normalizeDominicanPhone('(000) 000-0000'), null);
    assert.equal(normalizeDominicanPhone('(000) 000-000'), null);
    assert.equal(normalizeDominicanPhone('00000000'), null);
    assert.equal(normalizeDominicanPhone(''), null);

    assert.equal(normalizePersonLookupKey('  LEONEL   MERETTE MARTÍNEZ '), 'leonel merette martinez');
    assert.equal(normalizePersonLookupKey('Diógenes Antonio López'), 'diogenes antonio lopez');

    assert.equal(
      buildWhatsAppUrl('809-555-1234', 'Hola mundo & más'),
      'https://wa.me/18095551234?text=Hola%20mundo%20%26%20m%C3%A1s',
    );
    assert.equal(buildWhatsAppUrl('123', 'Hola'), null);
  });
});

describe('Granular user permissions helpers', () => {
  it('defines labels and safe defaults', () => {
    const legacyKeys = Object.keys(USER_PERMISSION_LABELS) as Array<keyof typeof USER_PERMISSION_LABELS>;
    assert.equal(legacyKeys.length, 7);
    for (const key of legacyKeys) {
      assert.equal(DEFAULT_ADMIN_PERMISSIONS[key], true);
      assert.equal(DEFAULT_COLLECTOR_PERMISSIONS[key], false);
      assert.equal(typeof USER_PERMISSION_LABELS[key], 'string');
      assert.ok(USER_PERMISSION_LABELS[key].length > 0);
    }
  });

  it('always grants all permissions to ADMIN regardless of raw overrides', () => {
    const adminPerms = resolveUserPermissions('ADMIN', { canVoidPayments: false, canCloseCash: false });
    assert.deepEqual(adminPerms, DEFAULT_ADMIN_PERMISSIONS);
    const adminLower = resolveUserPermissions('admin', null);
    assert.deepEqual(adminLower, DEFAULT_ADMIN_PERMISSIONS);
  });

  it('merges valid boolean flags for COLLECTOR and ignores invalid entries', () => {
    const collectorDefault = resolveUserPermissions('COLLECTOR');
    assert.deepEqual(collectorDefault, DEFAULT_COLLECTOR_PERMISSIONS);

    const collectorCustom = resolveUserPermissions('COLLECTOR', {
      canCloseCash: true,
      canExportReports: true,
      canVoidPayments: 'true',
      unknownFlag: true,
    });
    assert.equal(collectorCustom.canVoidPayments, false);
    assert.equal(collectorCustom.canEditLoanConditions, false);
    assert.equal(collectorCustom.canWaiveLateFees, false);
    assert.equal(collectorCustom.canManageInvestors, false);
    assert.equal(collectorCustom.canCloseCash, true);
    assert.equal(collectorCustom['cash.closeSession'], true);
    assert.equal(collectorCustom.canExportReports, true);
    assert.equal(collectorCustom['reports.export'], true);
    assert.equal(collectorCustom.canWriteOffLoans, false);

    assert.deepEqual(resolveUserPermissions('COLLECTOR', []), DEFAULT_COLLECTOR_PERMISSIONS);
    assert.deepEqual(resolveUserPermissions(null, { canCloseCash: true }), {
      ...DEFAULT_COLLECTOR_PERMISSIONS,
      'cash.closeSession': true,
      canCloseCash: true,
    });
  });
});
