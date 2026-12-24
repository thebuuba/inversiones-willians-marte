// ---------------------------------------------------------------------------
// 1. Dominican Cédula Validator & Formatter (JCE Modulo 10)
// ---------------------------------------------------------------------------

const CEDULA_WEIGHTS = [1, 2, 1, 2, 1, 2, 1, 2, 1, 2] as const;

export interface CedulaValidationResult {
  valid: boolean;
  formatted: string;
  reason?: string;
}

export function stripCedulaDigits(value?: string | null): string {
  return (value ?? '').replace(/\D/g, '');
}

export function formatDominicanCedula(value?: string | null): string {
  const digits = stripCedulaDigits(value);
  if (digits.length === 11) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 10)}-${digits.slice(10)}`;
  }
  return (value ?? '').trim();
}

export function validateDominicanCedula(value?: string | null): CedulaValidationResult {
  const raw = (value ?? '').trim();
  if (!raw) {
    return { valid: false, formatted: '', reason: 'La cédula es requerida.' };
  }

  const digits = stripCedulaDigits(raw);
  const formatted = formatDominicanCedula(raw);

  if (digits.length !== 11) {
    return {
      valid: false,
      formatted,
      reason: 'La cédula debe tener exactamente 11 dígitos.',
    };
  }

  if (digits === '00000000000') {
    return {
      valid: false,
      formatted,
      reason: 'La cédula no puede ser todo ceros.',
    };
  }

  const prefix = Number(digits.slice(0, 3));
  if (prefix < 1 || prefix > 402) {
    return {
      valid: false,
      formatted,
      reason: 'Los primeros 3 dígitos de la cédula no corresponden a un código válido (001–402).',
    };
  }

  let sum = 0;
  for (let i = 0; i < 10; i += 1) {
    const product = Number(digits[i]) * CEDULA_WEIGHTS[i];
    sum += product >= 10 ? Math.floor(product / 10) + (product % 10) : product;
  }

  const expectedCheckDigit = (10 - (sum % 10)) % 10;
  const actualCheckDigit = Number(digits[10]);

  if (actualCheckDigit !== expectedCheckDigit) {
    return {
      valid: false,
      formatted,
      reason: 'El dígito verificador de la cédula es inválido.',
    };
  }

  return { valid: true, formatted };
}

// ---------------------------------------------------------------------------
// 2. Dominican Republic Official Holidays & Working Days
// ---------------------------------------------------------------------------

export interface DominicanHoliday {
  date: string;
  name: string;
}

function formatUtcDateIso(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addUtcDays(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

/**
 * Computes Easter Sunday in UTC using the Anonymous Gregorian algorithm.
 */
export function getEasterSundayUtc(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

export function getDominicanHolidays(year: number): Array<{ date: string; name: string }> {
  const easter = getEasterSundayUtc(year);
  const goodFriday = addUtcDays(easter, -2);
  const corpusChristi = addUtcDays(easter, 60);
  const y = String(year);

  const holidays: DominicanHoliday[] = [
    { date: `${y}-01-01`, name: 'Año Nuevo' },
    { date: `${y}-01-06`, name: 'Día de los Santos Reyes' },
    { date: `${y}-01-21`, name: 'Día de Nuestra Señora de la Altagracia' },
    { date: `${y}-01-26`, name: 'Día de Juan Pablo Duarte' },
    { date: `${y}-02-27`, name: 'Día de la Independencia' },
    { date: formatUtcDateIso(goodFriday), name: 'Viernes Santo' },
    { date: `${y}-05-01`, name: 'Día del Trabajo' },
    { date: formatUtcDateIso(corpusChristi), name: 'Corpus Christi' },
    { date: `${y}-08-16`, name: 'Día de la Restauración' },
    { date: `${y}-09-24`, name: 'Día de Nuestra Señora de las Mercedes' },
    { date: `${y}-11-06`, name: 'Día de la Constitución' },
    { date: `${y}-12-25`, name: 'Día de Navidad' },
  ];

  return holidays.sort((a, b) => a.date.localeCompare(b.date));
}

export function isDominicanNonWorkingDay(
  isoDate: string,
  customHolidays?: string[] | null,
): boolean {
  const dayPart = isoDate.trim().slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayPart);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return false;
  }

  if (date.getUTCDay() === 0) return true;

  if (getDominicanHolidays(year).some((holiday) => holiday.date === dayPart)) {
    return true;
  }

  if (customHolidays && customHolidays.length > 0) {
    const normalizedCustom = new Set(customHolidays.map((entry) => entry.trim().slice(0, 10)));
    if (normalizedCustom.has(dayPart)) {
      return true;
    }
  }

  return false;
}

export function adjustToNextWorkingDay(date: Date, customHolidays?: string[] | null): Date {
  const candidate = new Date(date.getTime());
  for (let i = 0; i < 14; i += 1) {
    if (!isDominicanNonWorkingDay(formatUtcDateIso(candidate), customHolidays)) {
      break;
    }
    candidate.setUTCDate(candidate.getUTCDate() + 1);
  }
  return candidate;
}

// ---------------------------------------------------------------------------
// 3. Smart WhatsApp Templates
// ---------------------------------------------------------------------------

export type WhatsAppTemplateKey =
  | 'upcoming_reminder'
  | 'overdue_notice'
  | 'payment_receipt'
  | 'account_statement';

export type WhatsAppTemplates = Record<WhatsAppTemplateKey, string>;

export const DEFAULT_WHATSAPP_TEMPLATES: WhatsAppTemplates = {
  upcoming_reminder:
    'Hola {cliente}, le recordamos de {empresa} que su cuota del préstamo #{prestamo} por {monto} vence el {fecha}. Balance actual: {balance}.',
  overdue_notice:
    'Hola {cliente}, le escribimos de {empresa} porque su préstamo #{prestamo} presenta un monto pendiente de {monto} ({dias_atraso} días de atraso). Por favor comuníquese con nosotros para coordinar su pago.',
  payment_receipt:
    'Hola {cliente}, confirmamos su pago recibido en {empresa}.\nRecibo: #{recibo}\nPréstamo: #{prestamo}\nMonto: {monto} ({metodo})\nFecha: {fecha}\nBalance restante: {balance}\n¡Gracias por su pago!',
  account_statement:
    'Estado de cuenta · {empresa}\nCliente: {cliente}\nPréstamo: #{prestamo}\nBalance pendiente: {balance}\nPróxima cuota: {cuota} ({fecha})\nMonto al día / atrasado: {monto}',
};

export function mergeWhatsAppTemplates(
  custom?: Partial<WhatsAppTemplates> | null,
): WhatsAppTemplates {
  const merged: WhatsAppTemplates = { ...DEFAULT_WHATSAPP_TEMPLATES };
  if (!custom) return merged;

  const keys = Object.keys(DEFAULT_WHATSAPP_TEMPLATES) as WhatsAppTemplateKey[];
  for (const key of keys) {
    const value = custom[key];
    if (typeof value === 'string' && value.trim().length > 0) {
      merged[key] = value;
    }
  }

  return merged;
}

export function renderWhatsAppTemplate(
  template: string,
  variables: Record<string, string | number | null | undefined>,
): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) => {
    if (!Object.prototype.hasOwnProperty.call(variables, key)) {
      return match;
    }
    const value = variables[key];
    return value == null ? '' : String(value);
  });
}

export function normalizeDominicanPhone(phone?: string | null): string | null {
  const raw = (phone ?? '').trim();
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 7 || /^0+$/.test(digits)) return null;
  if (digits.length === 11 && digits.startsWith('1')) {
    const local = digits.slice(1);
    return `${local.slice(0, 3)}-${local.slice(3, 6)}-${local.slice(6)}`;
  }
  if (digits.length === 10) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return raw;
}

export function normalizePersonLookupKey(name?: string | null): string {
  return String(name ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function formatDominicanWhatsAppPhone(phone?: string | null): string | null {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (digits.length < 7 || /^0+$/.test(digits)) return null;
  if (digits.length === 10) {
    return `1${digits}`;
  }
  return digits;
}

export function buildWhatsAppUrl(
  phone: string | null | undefined,
  message: string,
): string | null {
  const formattedPhone = formatDominicanWhatsAppPhone(phone);
  if (!formattedPhone) return null;
  return `https://wa.me/${formattedPhone}?text=${encodeURIComponent(message)}`;
}

// ---------------------------------------------------------------------------
// 4. Granular User Permissions
// ---------------------------------------------------------------------------

export interface UserPermissions {
  canVoidPayments: boolean;
  canEditLoanConditions: boolean;
  canWaiveLateFees: boolean;
  canManageInvestors: boolean;
  canCloseCash: boolean;
  canExportReports: boolean;
  canWriteOffLoans: boolean;
}

export const USER_PERMISSION_LABELS: Record<keyof UserPermissions, string> = {
  canVoidPayments: 'Anular pagos',
  canEditLoanConditions: 'Editar condiciones de préstamo',
  canWaiveLateFees: 'Exonerar moras y descuentos',
  canManageInvestors: 'Gestionar inversionistas',
  canCloseCash: 'Cerrar caja y arqueo',
  canExportReports: 'Exportar reportes',
  canWriteOffLoans: 'Castigar préstamos incobrables',
};

export const DEFAULT_ADMIN_PERMISSIONS: Readonly<UserPermissions> = {
  canVoidPayments: true,
  canEditLoanConditions: true,
  canWaiveLateFees: true,
  canManageInvestors: true,
  canCloseCash: true,
  canExportReports: true,
  canWriteOffLoans: true,
};

export const DEFAULT_COLLECTOR_PERMISSIONS: Readonly<UserPermissions> = {
  canVoidPayments: false,
  canEditLoanConditions: false,
  canWaiveLateFees: false,
  canManageInvestors: false,
  canCloseCash: false,
  canExportReports: false,
  canWriteOffLoans: false,
};

export function resolveUserPermissions(role?: string | null, raw?: unknown): UserPermissions {
  if (String(role ?? '').trim().toUpperCase() === 'ADMIN') {
    return { ...DEFAULT_ADMIN_PERMISSIONS };
  }

  const resolved: UserPermissions = { ...DEFAULT_COLLECTOR_PERMISSIONS };
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const record = raw as Record<string, unknown>;
    const keys = Object.keys(DEFAULT_COLLECTOR_PERMISSIONS) as Array<keyof UserPermissions>;
    for (const key of keys) {
      if (typeof record[key] === 'boolean') {
        resolved[key] = record[key];
      }
    }
  }

  return resolved;
}
